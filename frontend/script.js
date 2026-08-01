const API_URL =
  "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api/nutritional-insights";

const RECIPES_API_URL =
  "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api/recipes";

let barChart;
let pieChart;
let scatterChart;

let currentPage = 1;
const pageSize = 5;
let totalPages = 1;

/* =========================================================
   DASHBOARD INSIGHTS
========================================================= */

async function loadData() {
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
    console.error("Unable to load nutritional insights:", error);

    document.getElementById("records").innerText =
      "Unable to load";

    document.getElementById("execution").innerText =
      "Unable to load";

    document.getElementById("cacheStatus").innerText =
      "Error";

    document.getElementById("cacheGeneratedAt").innerText =
      "Unable to load";
  }
}

function updateMetadata(data) {
  document.getElementById("records").innerText =
    data.totalRecords ?? "-";

  document.getElementById("execution").innerText =
    `${data.requestTimeSeconds ?? data.executionTime ?? "-"} seconds`;

  document.getElementById("cacheStatus").innerText =
    data.cacheStatus ?? "-";

  document.getElementById("cacheGeneratedAt").innerText =
    formatDateTime(data.cacheGeneratedAt);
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
   CHARTS
========================================================= */

function showBarChart(chartData) {
  if (!chartData) {
    return;
  }

  const ctx = document.getElementById("barChart");

  if (barChart) {
    barChart.destroy();
  }

  barChart = new Chart(ctx, {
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
      maintainAspectRatio: false
    }
  });
}

function showPieChart(chartData) {
  if (!chartData) {
    return;
  }

  const ctx = document.getElementById("pieChart");

  if (pieChart) {
    pieChart.destroy();
  }

  pieChart = new Chart(ctx, {
    type: "pie",
    data: {
      labels: chartData.labels,
      datasets: [
        {
          data: chartData.values
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false
    }
  });
}

function showScatterChart(chartData) {
  if (!chartData) {
    return;
  }

  const ctx = document.getElementById("scatterChart");

  if (scatterChart) {
    scatterChart.destroy();
  }

  scatterChart = new Chart(ctx, {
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
      }
    }
  });
}

function showHeatmap(heatmapData) {
  const container = document.getElementById("heatmap");

  if (!heatmapData) {
    container.innerHTML = "<p>No heatmap data available.</p>";
    return;
  }

  let html = "<table>";
  html += "<tr><th></th>";

  heatmapData.labels.forEach(label => {
    html += `<th>${escapeHtml(label)}</th>`;
  });

  html += "</tr>";

  heatmapData.values.forEach((row, index) => {
    html += `<tr><th>${escapeHtml(
      heatmapData.labels[index]
    )}</th>`;

    row.forEach(value => {
      html += `<td>${value}</td>`;
    });

    html += "</tr>";
  });

  html += "</table>";

  container.innerHTML = html;
}

/* =========================================================
   RECIPE SEARCH
========================================================= */

async function loadRecipes(page = 1) {
  const searchInput =
    document.getElementById("searchInput");

  const dietFilter =
    document.getElementById("dietFilter");

  const searchStatus =
    document.getElementById("searchStatus");

  const keyword = searchInput.value.trim();
  const dietType = dietFilter.value;

  const queryParams = new URLSearchParams({
    dietType: dietType,
    keyword: keyword,
    page: page.toString(),
    pageSize: pageSize.toString()
  });

  searchStatus.innerText = "Loading recipes...";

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

    currentPage = data.page;
    totalPages = data.totalPages;

    fillRecipeDietDropdown(
      data.availableDietTypes
    );

    showRecipes(data.recipes);
    updatePagination();

    searchStatus.innerText =
      `${data.totalRecords} recipe(s) found. ` +
      `Showing page ${data.page} of ${data.totalPages}.`;
  } catch (error) {
    console.error("Recipe search failed:", error);

    searchStatus.innerText =
      "Unable to load recipes. Please try again.";

    document.getElementById(
      "recipeResults"
    ).innerHTML = "";
  }
}

function fillRecipeDietDropdown(dietTypes) {
  const select =
    document.getElementById("dietFilter");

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
    .some(option => option.value === currentValue);

  if (optionExists) {
    select.value = currentValue;
  }
}

function showRecipes(recipes) {
  const container =
    document.getElementById("recipeResults");

  if (!recipes || recipes.length === 0) {
    container.innerHTML = `
      <div class="recipe-card">
        <p>No recipes matched the selected filters.</p>
      </div>
    `;

    return;
  }

  container.innerHTML = recipes
    .map(recipe => `
      <article class="recipe-card">
        <h3>${escapeHtml(recipe.recipeName)}</h3>

        <p>
          <strong>Diet Type:</strong>
          ${escapeHtml(recipe.dietType)}
        </p>

        <p>
          <strong>Cuisine:</strong>
          ${escapeHtml(recipe.cuisineType)}
        </p>

        <div class="recipe-macros">
          <span>
            Protein: ${recipe.protein}g
          </span>

          <span>
            Carbs: ${recipe.carbs}g
          </span>

          <span>
            Fat: ${recipe.fat}g
          </span>
        </div>
      </article>
    `)
    .join("");
}

function updatePagination() {
  const previousButton =
    document.getElementById("previousButton");

  const nextButton =
    document.getElementById("nextButton");

  const pageInfo =
    document.getElementById("pageInfo");

  pageInfo.innerText =
    `Page ${currentPage} of ${totalPages}`;

  previousButton.disabled =
    currentPage <= 1;

  nextButton.disabled =
    currentPage >= totalPages;
}

/* =========================================================
   SECURITY HELPERS
========================================================= */

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/* =========================================================
   PLACEHOLDER ACTIONS
========================================================= */

function showClusterMessage() {
  alert(
    "Cluster analysis is planned as a future enhancement."
  );
}

function showCleanupInformation() {
  alert(
    "Cloud resources should only be removed after the project is graded."
  );
}

function showAuthenticationMessage() {
  alert(
    "Authentication will be connected in the next Phase 3 milestone."
  );
}

/* =========================================================
   EVENT LISTENERS
========================================================= */

document
  .getElementById("searchButton")
  .addEventListener("click", () => {
    currentPage = 1;
    loadRecipes(currentPage);
  });

document
  .getElementById("clearButton")
  .addEventListener("click", () => {
    document.getElementById(
      "searchInput"
    ).value = "";

    document.getElementById(
      "dietFilter"
    ).value = "All";

    currentPage = 1;
    loadRecipes(currentPage);
  });

document
  .getElementById("previousButton")
  .addEventListener("click", () => {
    if (currentPage > 1) {
      loadRecipes(currentPage - 1);
    }
  });

document
  .getElementById("nextButton")
  .addEventListener("click", () => {
    if (currentPage < totalPages) {
      loadRecipes(currentPage + 1);
    }
  });

document
  .getElementById("dietFilter")
  .addEventListener("change", () => {
    currentPage = 1;
    loadRecipes(currentPage);
  });

document
  .getElementById("searchInput")
  .addEventListener("keydown", event => {
    if (event.key === "Enter") {
      currentPage = 1;
      loadRecipes(currentPage);
    }
  });

document
  .getElementById("cleanupButton")
  .addEventListener(
    "click",
    showCleanupInformation
  );

document
  .getElementById("emailLoginButton")
  .addEventListener(
    "click",
    showAuthenticationMessage
  );

document
  .getElementById("googleLoginButton")
  .addEventListener(
    "click",
    showAuthenticationMessage
  );

document
  .getElementById("githubLoginButton")
  .addEventListener(
    "click",
    showAuthenticationMessage
  );

document
  .getElementById("logoutButton")
  .addEventListener(
    "click",
    showAuthenticationMessage
  );

/* =========================================================
   INITIAL PAGE LOAD
========================================================= */

loadData();
loadRecipes();