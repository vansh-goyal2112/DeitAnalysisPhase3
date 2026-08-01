const API_URL =
  "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api/nutritional-insights";

const RECIPES_API_URL =
  "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api/recipes";

let barChart = null;
let pieChart = null;
let scatterChart = null;

let currentPage = 1;
let totalPages = 1;

const pageSize = 5;


/* =========================================================
   GENERAL HELPERS
========================================================= */

function getElement(elementId) {
  return document.getElementById(elementId);
}


function setElementText(elementId, value) {
  const element = getElement(elementId);

  if (element) {
    element.textContent = value;
  }
}


function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


function formatDateTime(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}


/* =========================================================
   DASHBOARD INSIGHTS
========================================================= */

async function loadData() {
  setElementText("cacheStatus", "Loading...");

  try {
    const response = await fetch(API_URL);

    if (!response.ok) {
      throw new Error(
        `Insights request failed with status ${response.status}`
      );
    }

    const data = await response.json();

    updateMetadata(data);

    showBarChart(data.barChart);
    showPieChart(data.pieChart);
    showScatterChart(data.scatterPlot);
    showHeatmap(data.heatmap);

  } catch (error) {
    console.error(
      "Unable to load nutritional insights:",
      error
    );

    setElementText("records", "Unable to load");
    setElementText("execution", "Unable to load");
    setElementText("cacheStatus", "Error");
    setElementText(
      "cacheGeneratedAt",
      "Unable to load"
    );
  }
}


function updateMetadata(data) {
  setElementText(
    "records",
    data.totalRecords ?? "-"
  );

  const requestTime =
    data.requestTimeSeconds ??
    data.executionTime ??
    "-";

  if (
    typeof requestTime === "string" &&
    requestTime.includes("seconds")
  ) {
    setElementText(
      "execution",
      requestTime
    );
  } else {
    setElementText(
      "execution",
      `${requestTime} seconds`
    );
  }

  setElementText(
    "cacheStatus",
    data.cacheStatus ?? "-"
  );

  setElementText(
    "cacheGeneratedAt",
    formatDateTime(data.cacheGeneratedAt)
  );
}


/* =========================================================
   BAR CHART
========================================================= */

function showBarChart(chartData) {
  const canvas = getElement("barChart");

  if (!canvas || !chartData) {
    return;
  }

  if (barChart) {
    barChart.destroy();
  }

  barChart = new Chart(canvas, {
    type: "bar",

    data: {
      labels: chartData.labels,

      datasets: [
        {
          label: "Protein",
          data: chartData.protein
        },
        {
          label: "Carbs",
          data: chartData.carbs
        },
        {
          label: "Fat",
          data: chartData.fat
        }
      ]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      plugins: {
        legend: {
          position: "top"
        }
      },

      scales: {
        x: {
          title: {
            display: true,
            text: "Diet Type"
          }
        },

        y: {
          beginAtZero: true,

          title: {
            display: true,
            text: "Average Macronutrients (g)"
          }
        }
      }
    }
  });
}


/* =========================================================
   PIE CHART
========================================================= */

function showPieChart(chartData) {
  const canvas = getElement("pieChart");

  if (!canvas || !chartData) {
    return;
  }

  if (pieChart) {
    pieChart.destroy();
  }

  pieChart = new Chart(canvas, {
    type: "pie",

    data: {
      labels: chartData.labels,

      datasets: [
        {
          label: "Recipes",
          data: chartData.values
        }
      ]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      plugins: {
        legend: {
          position: "bottom"
        }
      }
    }
  });
}


/* =========================================================
   SCATTER CHART
========================================================= */

function showScatterChart(chartData) {
  const canvas = getElement("scatterChart");

  if (!canvas || !chartData) {
    return;
  }

  if (scatterChart) {
    scatterChart.destroy();
  }

  scatterChart = new Chart(canvas, {
    type: "scatter",

    data: {
      datasets: [
        {
          label: "Protein vs Carbs",
          data: chartData.points
        }
      ]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,

      scales: {
        x: {
          title: {
            display: true,
            text: "Carbohydrates (g)"
          }
        },

        y: {
          title: {
            display: true,
            text: "Protein (g)"
          }
        }
      },

      plugins: {
        tooltip: {
          callbacks: {
            label(context) {
              const point = context.raw;

              const recipe =
                point.recipe
                  ? `Recipe: ${point.recipe}`
                  : "";

              const dietType =
                point.dietType
                  ? `Diet: ${point.dietType}`
                  : "";

              return [
                recipe,
                dietType,
                `Carbs: ${point.x}g`,
                `Protein: ${point.y}g`
              ].filter(Boolean);
            }
          }
        }
      }
    }
  });
}


/* =========================================================
   HEATMAP
========================================================= */

function showHeatmap(heatmapData) {
  const container = getElement("heatmap");

  if (!container) {
    return;
  }

  if (!heatmapData) {
    container.innerHTML =
      "<p>No heatmap data is available.</p>";

    return;
  }

  let html = "<table>";

  html += "<thead>";
  html += "<tr>";
  html += "<th>Nutrient</th>";

  heatmapData.labels.forEach(label => {
    html += `
      <th>${escapeHtml(label)}</th>
    `;
  });

  html += "</tr>";
  html += "</thead>";

  html += "<tbody>";

  heatmapData.values.forEach(
    (row, rowIndex) => {
      html += "<tr>";

      html += `
        <th>
          ${escapeHtml(
            heatmapData.labels[rowIndex]
          )}
        </th>
      `;

      row.forEach(value => {
        html += `
          <td>${value}</td>
        `;
      });

      html += "</tr>";
    }
  );

  html += "</tbody>";
  html += "</table>";

  container.innerHTML = html;
}
/* =========================================================
   RECIPE SEARCH
========================================================= */

async function loadRecipes(page = 1) {
  const searchInput = getElement("searchInput");
  const dietFilter = getElement("dietFilter");
  const searchStatus = getElement("searchStatus");

  if (
    !searchInput ||
    !dietFilter ||
    !searchStatus
  ) {
    return;
  }

  const keyword = searchInput.value.trim();
  const dietType = dietFilter.value;

  const queryParams = new URLSearchParams({
    dietType,
    keyword,
    page: String(page),
    pageSize: String(pageSize)
  });

  searchStatus.textContent =
    "Loading recipes...";

  try {
    const response = await fetch(
      `${RECIPES_API_URL}?${queryParams.toString()}`
    );

    if (!response.ok) {
      throw new Error(
        `Recipe request failed with status ${response.status}`
      );
    }

    const data = await response.json();

    currentPage =
      Number(data.page) || 1;

    totalPages =
      Number(data.totalPages) || 1;

    fillRecipeDietDropdown(
      data.availableDietTypes || []
    );

    showRecipes(
      data.recipes || []
    );

    updatePagination();

    searchStatus.textContent =
      `${data.totalRecords ?? 0} recipe(s) found. ` +
      `Showing page ${currentPage} of ${totalPages}.`;

  } catch (error) {
    console.error(
      "Recipe search failed:",
      error
    );

    searchStatus.textContent =
      "Unable to load recipes. Please try again.";

    const recipeResults =
      getElement("recipeResults");

    if (recipeResults) {
      recipeResults.innerHTML = "";
    }
  }
}


function fillRecipeDietDropdown(dietTypes) {
  const select =
    getElement("dietFilter");

  if (!select) {
    return;
  }

  const currentValue = select.value;

  select.innerHTML =
    '<option value="All">All Diet Types</option>';

  dietTypes.forEach(dietType => {
    const option =
      document.createElement("option");

    option.value = dietType;
    option.textContent = dietType;

    select.appendChild(option);
  });

  const optionExists = Array
    .from(select.options)
    .some(
      option =>
        option.value === currentValue
    );

  if (optionExists) {
    select.value = currentValue;
  }
}


function showRecipes(recipes) {
  const container =
    getElement("recipeResults");

  if (!container) {
    return;
  }

  if (
    !Array.isArray(recipes) ||
    recipes.length === 0
  ) {
    container.innerHTML = `
      <article class="recipe-card">
        <h3>No recipes found</h3>

        <p>
          No recipes matched the selected
          diet type or search keyword.
        </p>
      </article>
    `;

    return;
  }

  container.innerHTML = recipes
    .map(recipe => {
      const recipeName =
        escapeHtml(
          recipe.recipeName || "Unnamed Recipe"
        );

      const dietType =
        escapeHtml(
          recipe.dietType || "Unknown"
        );

      const cuisineType =
        escapeHtml(
          recipe.cuisineType || "Unknown"
        );

      const protein =
        Number(recipe.protein ?? 0);

      const carbs =
        Number(recipe.carbs ?? 0);

      const fat =
        Number(recipe.fat ?? 0);

      return `
        <article class="recipe-card">
          <h3>${recipeName}</h3>

          <p>
            <strong>Diet Type:</strong>
            ${dietType}
          </p>

          <p>
            <strong>Cuisine:</strong>
            ${cuisineType}
          </p>

          <div class="recipe-macros">
            <span>
              Protein: ${protein}g
            </span>

            <span>
              Carbs: ${carbs}g
            </span>

            <span>
              Fat: ${fat}g
            </span>
          </div>
        </article>
      `;
    })
    .join("");
}


/* =========================================================
   PAGINATION
========================================================= */

function updatePagination() {
  const previousButton =
    getElement("previousButton");

  const nextButton =
    getElement("nextButton");

  const pageInfo =
    getElement("pageInfo");

  if (pageInfo) {
    pageInfo.textContent =
      `Page ${currentPage} of ${totalPages}`;
  }

  if (previousButton) {
    previousButton.disabled =
      currentPage <= 1;
  }

  if (nextButton) {
    nextButton.disabled =
      currentPage >= totalPages;
  }
}


function goToPreviousPage() {
  if (currentPage <= 1) {
    return;
  }

  loadRecipes(currentPage - 1);
}


function goToNextPage() {
  if (currentPage >= totalPages) {
    return;
  }

  loadRecipes(currentPage + 1);
}


function resetRecipeFilters() {
  const searchInput =
    getElement("searchInput");

  const dietFilter =
    getElement("dietFilter");

  if (searchInput) {
    searchInput.value = "";
  }

  if (dietFilter) {
    dietFilter.value = "All";
  }

  currentPage = 1;

  loadRecipes(currentPage);
}


/* =========================================================
   OPTIONAL DASHBOARD ACTIONS
========================================================= */

function showClusterMessage() {
  alert(
    "Cluster analysis is planned as a future enhancement."
  );
}


function showCleanupInformation() {
  alert(
    "Cloud resources should only be removed after the project has been graded."
  );
}


function showAuthenticationMessage() {
  alert(
    "Authentication is handled through the login and registration pages."
  );
}
/* =========================================================
   SAFE EVENT LISTENER HELPER
========================================================= */

function addClickListener(
  elementId,
  handler
) {
  const element = getElement(elementId);

  if (element) {
    element.addEventListener(
      "click",
      handler
    );
  }
}


/* =========================================================
   DASHBOARD EVENT LISTENERS
========================================================= */

addClickListener(
  "refreshInsightsButton",
  loadData
);


addClickListener(
  "searchButton",
  () => {
    currentPage = 1;
    loadRecipes(currentPage);
  }
);


addClickListener(
  "clearButton",
  resetRecipeFilters
);


addClickListener(
  "previousButton",
  goToPreviousPage
);


addClickListener(
  "nextButton",
  goToNextPage
);


addClickListener(
  "cleanupButton",
  showCleanupInformation
);


addClickListener(
  "emailLoginButton",
  showAuthenticationMessage
);


addClickListener(
  "googleLoginButton",
  showAuthenticationMessage
);


addClickListener(
  "githubLoginButton",
  showAuthenticationMessage
);


const logoutButton =
  getElement("logoutButton");

if (logoutButton) {
  logoutButton.addEventListener(
    "click",
    event => {
      event.preventDefault();

      if (
        typeof logoutUser === "function"
      ) {
        logoutUser();
      } else {
        console.error(
          "logoutUser() was not found. " +
          "Make sure auth.js loads before script.js."
        );
      }
    }
  );
}


/* =========================================================
   FILTER EVENT LISTENERS
========================================================= */

const dietFilter =
  getElement("dietFilter");

if (dietFilter) {
  dietFilter.addEventListener(
    "change",
    () => {
      currentPage = 1;
      loadRecipes(currentPage);
    }
  );
}


const searchInput =
  getElement("searchInput");

if (searchInput) {
  searchInput.addEventListener(
    "keydown",
    event => {
      if (event.key === "Enter") {
        event.preventDefault();

        currentPage = 1;
        loadRecipes(currentPage);
      }
    }
  );
}


/* =========================================================
   PAGE INITIALIZATION
========================================================= */

async function initializeDashboard() {
  try {
    let accessAllowed = true;

    if (
      typeof protectDashboard === "function"
    ) {
      accessAllowed =
        await protectDashboard();
    }

    if (!accessAllowed) {
      return;
    }

    await Promise.all([
      loadData(),
      loadRecipes()
    ]);

  } catch (error) {
    console.error(
      "Dashboard initialization failed:",
      error
    );
  }
}


document.addEventListener(
  "DOMContentLoaded",
  initializeDashboard
);