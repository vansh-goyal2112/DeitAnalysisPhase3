const API_URL = "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api/nutritional-insights";

let barChart;
let pieChart;
let scatterChart;

async function loadData() {
  const response = await fetch(API_URL);
  const data = await response.json();

  document.getElementById("records").innerText = "Total Records: " + data.totalRecords;
  document.getElementById("execution").innerText = "Function Execution Time: " + data.executionTime;

  fillDietDropdown(data.barChart.labels);
  showBarChart(data.barChart);
  showPieChart(data.pieChart);
  showScatterChart(data.scatterPlot);
  showHeatmap(data.heatmap);
}

function fillDietDropdown(labels) {
  const select = document.getElementById("dietFilter");

  if (select.options.length > 1) {
    return;
  }

  labels.forEach(label => {
    const option = document.createElement("option");
    option.value = label;
    option.textContent = label;
    select.appendChild(option);
  });
}

function showBarChart(chartData) {
  const ctx = document.getElementById("barChart");

  if (barChart) {
    barChart.destroy();
  }

  barChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: chartData.labels,
      datasets: [
        { label: "Protein", data: chartData.protein },
        { label: "Carbs", data: chartData.carbs },
        { label: "Fat", data: chartData.fat }
      ]
    }
  });
}

function showPieChart(chartData) {
  const ctx = document.getElementById("pieChart");

  if (pieChart) {
    pieChart.destroy();
  }

  pieChart = new Chart(ctx, {
    type: "pie",
    data: {
      labels: chartData.labels,
      datasets: [
        { data: chartData.values }
      ]
    }
  });
}

function showScatterChart(chartData) {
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
    }
  });
}

function showHeatmap(heatmapData) {
  const container = document.getElementById("heatmap");

  let html = "<table>";
  html += "<tr><th></th>";

  heatmapData.labels.forEach(label => {
    html += `<th>${label}</th>`;
  });

  html += "</tr>";

  heatmapData.values.forEach((row, index) => {
    html += `<tr><th>${heatmapData.labels[index]}</th>`;

    row.forEach(value => {
      html += `<td>${value}</td>`;
    });

    html += "</tr>";
  });

  html += "</table>";

  container.innerHTML = html;
}

function showRecipeMessage() {
  alert("Recipes data is included in the nutritional insights dataset.");
}

function showClusterMessage() {
  alert("Clusters represent grouped diet and nutrition patterns.");
}

loadData();