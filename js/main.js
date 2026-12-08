/**
 * main.js
 * Entry point: loads data, builds charts, and wires up interactions.
 */

// TODO: point this at your processed dataset in data/processed/
const DATA_PATH = "data/processed/TODO.csv";

// Shared app state. Controls update this, then call render().
// TODO: add the state your interactions need (filters, selected item, step...).
const state = {
  data: [],
};

let mainChart;

/**
 * Parse one CSV row into typed values.
 * TODO: convert fields to the right types for your schema,
 * e.g. { year: +d.year, value: +d.value, name: d.name }.
 */
function parseRow(d) {
  return d;
}

/**
 * Hook up HTML controls (sliders, dropdowns, buttons) to state.
 * TODO: implement once your interactions are decided.
 */
function setupControls() {
  // Example:
  // d3.select("#todo-slider").on("input", (event) => {
  //   state.someValue = +event.target.value;
  //   render();
  // });
}

/**
 * Apply current state to the data and redraw all views.
 */
function render() {
  // TODO: filter/aggregate state.data based on state
  const viewData = state.data;
  mainChart.update(viewData);

  // TODO: update annotation text to match the current view
  // d3.select("#annotation p").text(...);
}

async function init() {
  try {
    state.data = await d3.csv(DATA_PATH, parseRow);
  } catch (err) {
    console.error(`Could not load ${DATA_PATH}. Did you add the dataset?`, err);
    state.data = [];
  }

  // TODO: adjust size/margins for your design
  mainChart = new Chart("#chart", { width: 900, height: 500 });

  setupControls();
  render();
}

init();
