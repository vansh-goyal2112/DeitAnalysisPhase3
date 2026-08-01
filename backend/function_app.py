import bcrypt
import jwt
import uuid
import re

from datetime import datetime, timedelta, timezone
from azure.cosmos import CosmosClient
from azure.cosmos.exceptions import CosmosResourceNotFoundError

import azure.functions as func
import pandas as pd
import io
import json
import os
import time
import logging
from azure.storage.blob import BlobServiceClient, ContentSettings


app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


def clean_dataset(csv_bytes: bytes) -> pd.DataFrame:
    """
    Convert the uploaded CSV bytes into a cleaned Pandas DataFrame.
    This function is called only by the blob-triggered processing function.
    """

    df = pd.read_csv(io.BytesIO(csv_bytes))

    required_columns = [
        "Diet_type",
        "Recipe_name",
        "Cuisine_type",
        "Protein(g)",
        "Carbs(g)",
        "Fat(g)"
    ]

    missing_columns = [
        column for column in required_columns
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            "Missing required columns: " + ", ".join(missing_columns)
        )

    df["Diet_type"] = (
        df["Diet_type"]
        .fillna("Unknown")
        .astype(str)
        .str.strip()
        .str.title()
    )

    df["Recipe_name"] = (
        df["Recipe_name"]
        .fillna("Unknown Recipe")
        .astype(str)
        .str.strip()
    )

    df["Cuisine_type"] = (
        df["Cuisine_type"]
        .fillna("Unknown")
        .astype(str)
        .str.strip()
        .str.title()
    )

    numeric_columns = [
        "Protein(g)",
        "Carbs(g)",
        "Fat(g)"
    ]

    for column in numeric_columns:
        df[column] = pd.to_numeric(
            df[column],
            errors="coerce"
        )

        column_mean = df[column].mean()

        if pd.isna(column_mean):
            column_mean = 0

        df[column] = df[column].fillna(column_mean)

    df = df.drop_duplicates().reset_index(drop=True)

    return df


def calculate_chart_results(
    df: pd.DataFrame,
    source_blob_name: str,
    source_etag: str | None
) -> dict:
    """
    Calculate all dashboard values once and create a cache object.
    """

    numeric_columns = [
        "Protein(g)",
        "Carbs(g)",
        "Fat(g)"
    ]

    avg_macros = (
        df.groupby("Diet_type")[numeric_columns]
        .mean()
        .reset_index()
    )

    diet_counts = (
        df["Diet_type"]
        .value_counts()
        .rename_axis("Diet_type")
        .reset_index(name="count")
    )

    scatter_sample = df.head(60)

    correlation_values = (
        df[numeric_columns]
        .corr()
        .fillna(0)
        .round(2)
        .values
        .tolist()
    )

    generated_time = pd.Timestamp.utcnow().isoformat()

    return {
        "cacheStatus": "generated",
        "cacheGeneratedAt": generated_time,
        "sourceBlob": source_blob_name,
        "sourceETag": source_etag,
        "totalRecords": int(len(df)),

        "barChart": {
            "labels": avg_macros["Diet_type"].tolist(),
            "protein": (
                avg_macros["Protein(g)"]
                .round(2)
                .tolist()
            ),
            "carbs": (
                avg_macros["Carbs(g)"]
                .round(2)
                .tolist()
            ),
            "fat": (
                avg_macros["Fat(g)"]
                .round(2)
                .tolist()
            )
        },

        "pieChart": {
            "labels": diet_counts["Diet_type"].tolist(),
            "values": diet_counts["count"].astype(int).tolist()
        },

        "scatterPlot": {
            "points": [
                {
                    "x": float(row["Carbs(g)"]),
                    "y": float(row["Protein(g)"]),
                    "recipe": str(row["Recipe_name"]),
                    "dietType": str(row["Diet_type"])
                }
                for _, row in scatter_sample.iterrows()
            ]
        },

        "heatmap": {
            "labels": [
                "Protein",
                "Carbs",
                "Fat"
            ],
            "values": correlation_values
        }
    }


def get_blob_service_client() -> BlobServiceClient:
    connection_string = os.environ["AzureWebJobsStorage"]

    return BlobServiceClient.from_connection_string(
        connection_string
    )

def get_users_container():
    """
    Connect to the Cosmos DB Users container using
    values stored in environment variables.
    """

    cosmos_endpoint = os.environ["COSMOS_ENDPOINT"]
    cosmos_key = os.environ["COSMOS_KEY"]
    database_name = os.environ.get(
        "COSMOS_DATABASE",
        "DietDashboardDB"
    )
    container_name = os.environ.get(
        "COSMOS_USERS_CONTAINER",
        "Users"
    )

    cosmos_client = CosmosClient(
        cosmos_endpoint,
        credential=cosmos_key
    )

    database = cosmos_client.get_database_client(
        database_name
    )

    return database.get_container_client(
        container_name
    )


def normalize_email(email: str) -> str:
    return email.strip().lower()


def is_valid_email(email: str) -> bool:
    email_pattern = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"

    return re.match(
        email_pattern,
        email
    ) is not None


def find_user_by_email(email: str):
    """
    Search for a user using email as the partition key.
    """

    users_container = get_users_container()

    query = """
        SELECT TOP 1 *
        FROM users
        WHERE users.email = @email
    """

    parameters = [
        {
            "name": "@email",
            "value": email
        }
    ]

    users = list(
        users_container.query_items(
            query=query,
            parameters=parameters,
            partition_key=email
        )
    )

    if not users:
        return None

    return users[0]


def hash_password(password: str) -> str:
    """
    Hash a password using bcrypt.
    Only the generated hash is stored in Cosmos DB.
    """

    password_bytes = password.encode("utf-8")

    hashed_password = bcrypt.hashpw(
        password_bytes,
        bcrypt.gensalt()
    )

    return hashed_password.decode("utf-8")


def verify_password(
    password: str,
    stored_hash: str
) -> bool:
    try:
        return bcrypt.checkpw(
            password.encode("utf-8"),
            stored_hash.encode("utf-8")
        )
    except (ValueError, TypeError):
        return False


def create_access_token(user: dict) -> str:
    """
    Create a JWT that expires after one hour.
    """

    jwt_secret = os.environ["JWT_SECRET"]

    now = datetime.now(timezone.utc)

    payload = {
        "sub": user["id"],
        "name": user["name"],
        "email": user["email"],
        "provider": user.get(
            "provider",
            "email"
        ),
        "iat": now,
        "exp": now + timedelta(hours=1)
    }

    return jwt.encode(
        payload,
        jwt_secret,
        algorithm="HS256"
    )


def decode_access_token(token: str) -> dict:
    jwt_secret = os.environ["JWT_SECRET"]

    return jwt.decode(
        token,
        jwt_secret,
        algorithms=["HS256"]
    )


def get_bearer_token(
    req: func.HttpRequest
) -> str | None:
    authorization_header = req.headers.get(
        "Authorization",
        ""
    )

    if not authorization_header.startswith(
        "Bearer "
    ):
        return None

    return authorization_header[7:].strip()


def json_response(
    body: dict,
    status_code: int = 200
) -> func.HttpResponse:
    return func.HttpResponse(
        json.dumps(body),
        status_code=status_code,
        mimetype="application/json"
    )

@app.function_name(name="process_diets_blob")
@app.blob_trigger(
    arg_name="source_blob",
    path="datasets/All_Diets.csv",
    connection="AzureWebJobsStorage",
    source="EventGrid"
)
def process_diets_blob(
    source_blob: func.InputStream
) -> None:
    """
    Runs once whenever All_Diets.csv is uploaded or replaced.
    """

    processing_start = time.time()

    try:
        logging.info(
            "Blob processing started. Blob name: %s, size: %s bytes",
            source_blob.name,
            source_blob.length
        )

        csv_bytes = source_blob.read()

        cleaned_df = clean_dataset(csv_bytes)

        blob_service_client = get_blob_service_client()

        source_blob_client = blob_service_client.get_blob_client(
            container="datasets",
            blob="All_Diets.csv"
        )

        source_properties = source_blob_client.get_blob_properties()

        source_etag = str(source_properties.etag)

        chart_results = calculate_chart_results(
            cleaned_df,
            source_blob.name,
            source_etag
        )

        processing_seconds = round(
            time.time() - processing_start,
            3
        )

        chart_results["processingTimeSeconds"] = processing_seconds

        cleaned_csv = cleaned_df.to_csv(
            index=False
        )

        cleaned_blob_client = (
            blob_service_client.get_blob_client(
                container="datasets",
                blob="processed/cleaned_diets.csv"
            )
        )

        cleaned_blob_client.upload_blob(
            cleaned_csv,
            overwrite=True,
            content_settings=ContentSettings(
                content_type="text/csv"
            )
        )

        cache_blob_client = (
            blob_service_client.get_blob_client(
                container="datasets",
                blob="cache/chart_results.json"
            )
        )

        cache_blob_client.upload_blob(
            json.dumps(chart_results, indent=2),
            overwrite=True,
            content_settings=ContentSettings(
                content_type="application/json"
            )
        )

        logging.info(
            "Blob processing completed successfully in %s seconds. "
            "Cleaned rows: %s",
            processing_seconds,
            len(cleaned_df)
        )

    except Exception:
        logging.exception(
            "Blob processing failed."
        )

        raise


@app.route(
    route="nutritional-insights",
    methods=["GET"]
)
def nutritional_insights(
    req: func.HttpRequest
) -> func.HttpResponse:
    """
    Reads the previously generated cache.
    It does not clean or recalculate the original CSV.
    """

    request_start = time.time()

    try:
        blob_service_client = get_blob_service_client()

        cache_blob_client = (
            blob_service_client.get_blob_client(
                container="datasets",
                blob="cache/chart_results.json"
            )
        )

        cache_bytes = (
            cache_blob_client
            .download_blob()
            .readall()
        )

        cached_results = json.loads(
            cache_bytes.decode("utf-8")
        )

        cached_results["cacheStatus"] = "cache-hit"
        cached_results["requestTimeSeconds"] = round(
            time.time() - request_start,
            3
        )

        return func.HttpResponse(
            json.dumps(cached_results),
            status_code=200,
            mimetype="application/json"
        )

    except Exception as error:
        logging.exception(
            "Unable to return cached nutritional insights."
        )

        return func.HttpResponse(
            json.dumps({
                "error": str(error),
                "message": (
                    "Cached results are not available yet. "
                    "Upload or replace All_Diets.csv to generate the cache."
                )
            }),
            status_code=500,
            mimetype="application/json"
        )
@app.route(
    route="recipes",
    methods=["GET"]
)
def get_recipes(
    req: func.HttpRequest
) -> func.HttpResponse:
    """
    Return recipes from the previously cleaned CSV.

    Supported query parameters:
    - dietType
    - keyword
    - page
    - pageSize
    """

    request_start = time.time()

    try:
        diet_type = req.params.get(
            "dietType",
            ""
        ).strip()

        keyword = req.params.get(
            "keyword",
            ""
        ).strip()

        try:
            page = int(
                req.params.get("page", "1")
            )
        except ValueError:
            page = 1

        try:
            page_size = int(
                req.params.get("pageSize", "10")
            )
        except ValueError:
            page_size = 10

        if page < 1:
            page = 1

        if page_size < 1:
            page_size = 10

        if page_size > 50:
            page_size = 50

        blob_service_client = get_blob_service_client()

        cleaned_blob_client = (
            blob_service_client.get_blob_client(
                container="datasets",
                blob="processed/cleaned_diets.csv"
            )
        )

        cleaned_bytes = (
            cleaned_blob_client
            .download_blob()
            .readall()
        )

        df = pd.read_csv(
            io.BytesIO(cleaned_bytes)
        )

        available_diet_types = sorted(
            df["Diet_type"]
            .dropna()
            .astype(str)
            .unique()
            .tolist()
        )

        filtered_df = df.copy()

        if diet_type and diet_type.lower() != "all":
            filtered_df = filtered_df[
                filtered_df["Diet_type"]
                .astype(str)
                .str.lower()
                == diet_type.lower()
            ]

        if keyword:
            keyword_lower = keyword.lower()

            recipe_matches = (
                filtered_df["Recipe_name"]
                .fillna("")
                .astype(str)
                .str.lower()
                .str.contains(
                    keyword_lower,
                    regex=False
                )
            )

            cuisine_matches = (
                filtered_df["Cuisine_type"]
                .fillna("")
                .astype(str)
                .str.lower()
                .str.contains(
                    keyword_lower,
                    regex=False
                )
            )

            filtered_df = filtered_df[
                recipe_matches | cuisine_matches
            ]

        total_records = int(
            len(filtered_df)
        )

        total_pages = max(
            1,
            (
                total_records + page_size - 1
            ) // page_size
        )

        if page > total_pages:
            page = total_pages

        start_index = (
            page - 1
        ) * page_size

        end_index = (
            start_index + page_size
        )

        page_df = filtered_df.iloc[
            start_index:end_index
        ]

        recipes = []

        for _, row in page_df.iterrows():
            recipes.append({
                "recipeName": str(
                    row["Recipe_name"]
                ),
                "dietType": str(
                    row["Diet_type"]
                ),
                "cuisineType": str(
                    row["Cuisine_type"]
                ),
                "protein": round(
                    float(row["Protein(g)"]),
                    2
                ),
                "carbs": round(
                    float(row["Carbs(g)"]),
                    2
                ),
                "fat": round(
                    float(row["Fat(g)"]),
                    2
                )
            })

        response_data = {
            "dietType": (
                diet_type
                if diet_type
                else "All"
            ),
            "keyword": keyword,
            "page": page,
            "pageSize": page_size,
            "totalRecords": total_records,
            "totalPages": total_pages,
            "availableDietTypes": available_diet_types,
            "recipes": recipes,
            "requestTimeSeconds": round(
                time.time() - request_start,
                3
            )
        }

        return func.HttpResponse(
            json.dumps(response_data),
            status_code=200,
            mimetype="application/json"
        )

    except Exception as error:
        logging.exception(
            "Unable to retrieve recipes."
        )

        return func.HttpResponse(
            json.dumps({
                "error": str(error),
                "message": (
                    "Unable to search the cleaned "
                    "recipe dataset."
                )
            }),
            status_code=500,
            mimetype="application/json"
        )

@app.route(
    route="register",
    methods=["POST"]
)
def register_user(
    req: func.HttpRequest
) -> func.HttpResponse:
    """
    Register a user using name, email, and password.
    The plaintext password is never stored.
    """

    try:
        try:
            request_body = req.get_json()
        except ValueError:
            return json_response(
                {
                    "error": "Invalid JSON request."
                },
                400
            )

        name = str(
            request_body.get("name", "")
        ).strip()

        email = normalize_email(
            str(request_body.get("email", ""))
        )

        password = str(
            request_body.get("password", "")
        )

        if len(name) < 2:
            return json_response(
                {
                    "error": (
                        "Name must contain at least "
                        "2 characters."
                    )
                },
                400
            )

        if not is_valid_email(email):
            return json_response(
                {
                    "error": (
                        "Enter a valid email address."
                    )
                },
                400
            )

        if len(password) < 8:
            return json_response(
                {
                    "error": (
                        "Password must contain at least "
                        "8 characters."
                    )
                },
                400
            )

        if len(password.encode("utf-8")) > 72:
            return json_response(
                {
                    "error": (
                        "Password is too long. "
                        "Use 72 bytes or fewer."
                    )
                },
                400
            )

        existing_user = find_user_by_email(
            email
        )

        if existing_user:
            return json_response(
                {
                    "error": (
                        "An account with this email "
                        "already exists."
                    )
                },
                409
            )

        password_hash = hash_password(
            password
        )

        now = datetime.now(
            timezone.utc
        ).isoformat()

        user_document = {
            "id": str(uuid.uuid4()),
            "name": name,
            "email": email,
            "passwordHash": password_hash,
            "provider": "email",
            "createdAt": now,
            "updatedAt": now
        }

        users_container = get_users_container()

        created_user = users_container.create_item(
            body=user_document
        )

        access_token = create_access_token(
            created_user
        )

        return json_response(
            {
                "message": (
                    "Registration completed successfully."
                ),
                "token": access_token,
                "user": {
                    "id": created_user["id"],
                    "name": created_user["name"],
                    "email": created_user["email"],
                    "provider": created_user["provider"]
                }
            },
            201
        )

    except Exception as error:
        logging.exception(
            "User registration failed."
        )

        return json_response(
            {
                "error": str(error),
                "message": (
                    "Unable to register the user."
                )
            },
            500
        )

@app.route(
    route="login",
    methods=["POST"]
)
def login_user(
    req: func.HttpRequest
) -> func.HttpResponse:
    """
    Authenticate an email/password user and return a JWT.
    """

    try:
        try:
            request_body = req.get_json()
        except ValueError:
            return json_response(
                {
                    "error": "Invalid JSON request."
                },
                400
            )

        email = normalize_email(
            str(request_body.get("email", ""))
        )

        password = str(
            request_body.get("password", "")
        )

        if not email or not password:
            return json_response(
                {
                    "error": (
                        "Email and password are required."
                    )
                },
                400
            )

        user = find_user_by_email(
            email
        )

        # Use the same generic message for both cases.
        if not user:
            return json_response(
                {
                    "error": (
                        "Invalid email or password."
                    )
                },
                401
            )

        if user.get("provider") != "email":
            return json_response(
                {
                    "error": (
                        "This account uses third-party login."
                    )
                },
                400
            )

        stored_password_hash = user.get(
            "passwordHash",
            ""
        )

        password_matches = verify_password(
            password,
            stored_password_hash
        )

        if not password_matches:
            return json_response(
                {
                    "error": (
                        "Invalid email or password."
                    )
                },
                401
            )

        access_token = create_access_token(
            user
        )

        return json_response(
            {
                "message": "Login successful.",
                "token": access_token,
                "user": {
                    "id": user["id"],
                    "name": user["name"],
                    "email": user["email"],
                    "provider": user["provider"]
                }
            }
        )

    except Exception as error:
        logging.exception(
            "User login failed."
        )

        return json_response(
            {
                "error": str(error),
                "message": (
                    "Unable to complete login."
                )
            },
            500
        )
    
@app.route(
    route="me",
    methods=["GET"]
)
def get_current_user(
    req: func.HttpRequest
) -> func.HttpResponse:
    """
    Validate the Authorization bearer token and return
    the logged-in user's profile.
    """

    token = get_bearer_token(
        req
    )

    if not token:
        return json_response(
            {
                "error": (
                    "Authorization token is required."
                )
            },
            401
        )

    try:
        payload = decode_access_token(
            token
        )

        return json_response(
            {
                "user": {
                    "id": payload["sub"],
                    "name": payload["name"],
                    "email": payload["email"],
                    "provider": payload.get(
                        "provider",
                        "email"
                    )
                }
            }
        )

    except jwt.ExpiredSignatureError:
        return json_response(
            {
                "error": (
                    "Your login session has expired."
                )
            },
            401
        )

    except jwt.InvalidTokenError:
        return json_response(
            {
                "error": (
                    "The authentication token is invalid."
                )
            },
            401
        )