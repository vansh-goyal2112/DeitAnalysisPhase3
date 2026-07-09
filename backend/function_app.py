import azure.functions as func
import pandas as pd
import io
import json
import os
import time
from azure.storage.blob import BlobServiceClient

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)

@app.route(route="nutritional-insights")
def nutritional_insights(req: func.HttpRequest) -> func.HttpResponse:
    start_time = time.time()

    try:
        connection_string = os.environ["AzureWebJobsStorage"]

        blob_service_client = BlobServiceClient.from_connection_string(connection_string)

        blob_client = blob_service_client.get_blob_client(
            container="datasets",
            blob="All_Diets.csv"
        )

        csv_data = blob_client.download_blob().readall()
        df = pd.read_csv(io.BytesIO(csv_data))

        df["Diet_type"] = df["Diet_type"].astype(str).str.strip().str.title()
        df["Cuisine_type"] = df["Cuisine_type"].astype(str).str.strip().str.title()

        numeric_columns = ["Protein(g)", "Carbs(g)", "Fat(g)"]

        for column in numeric_columns:
            df[column] = pd.to_numeric(df[column], errors="coerce")
            df[column] = df[column].fillna(df[column].mean())

        avg_macros = df.groupby("Diet_type")[numeric_columns].mean().reset_index()

        diet_counts = df["Diet_type"].value_counts().reset_index()

        sample = df.head(60)

        result = {
            "totalRecords": int(len(df)),
            "executionTime": f"{round(time.time() - start_time, 2)} seconds",

            "barChart": {
                "labels": avg_macros["Diet_type"].tolist(),
                "protein": avg_macros["Protein(g)"].round(2).tolist(),
                "carbs": avg_macros["Carbs(g)"].round(2).tolist(),
                "fat": avg_macros["Fat(g)"].round(2).tolist()
            },

            "pieChart": {
                "labels": diet_counts["Diet_type"].tolist(),
                "values": diet_counts["count"].tolist()
            },

            "scatterPlot": {
                "points": [
                    {
                        "x": float(row["Carbs(g)"]),
                        "y": float(row["Protein(g)"])
                    }
                    for _, row in sample.iterrows()
                ]
            },

            "heatmap": {
                "labels": ["Protein", "Carbs", "Fat"],
                "values": df[numeric_columns].corr().round(2).values.tolist()
            }
        }

        return func.HttpResponse(
            json.dumps(result),
            status_code=200,
            mimetype="application/json"
        )

    except Exception as error:
        return func.HttpResponse(
            json.dumps({"error": str(error)}),
            status_code=500,
            mimetype="application/json"
        )