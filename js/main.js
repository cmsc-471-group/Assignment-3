/**
 * main.js
 * Loads 2022 & 2024 GeoJSON + state CSVs, wires controls, and updates the map.
 */

const REDRAWN_STATES = new Set(["AL", "GA", "LA", "NY", "NC"]);

const state = {
  mode: "2022", // "2022" | "2024" | "compare"
  selectedState: "ALL",
  metric: "margin_pct",
  highlightRedrawn: false,
  c2Step: "baseline", // "baseline" | "trails" | "seatgap" | "compact"
  geo: {},
  lookup2022: new Map(),
  lookup2024: new Map(),
  flippedGeoids: new Set(),
  statesByYear: {},
};

let districtMap;
let compareMap;
let redrawnChart;

function parseStateRow(d) {
  return {
    state_fips: d.state_fips,
    state_abbr: d.state_abbr,
    state_name: d.state_name,
    seats: +d.seats,
    contested_seats: +d.contested_seats,
    dem_seats: +d.dem_seats,
    rep_seats: +d.rep_seats,
    dem_votes: +d.dem_votes,
    rep_votes: +d.rep_votes,
    total_votes: +d.total_votes,
    dem_vote_share: +d.dem_vote_share,
    dem_seat_share: +d.dem_seat_share,
    seat_vote_gap: +d.seat_vote_gap,
    efficiency_gap: +d.efficiency_gap,
    mean_polsby_popper: +d.mean_polsby_popper,
  };
}

function populateStateDropdown(stateRows) {
  const select = d3.select("#state-select");
  const sorted = [...stateRows].sort((a, b) =>
    a.state_name.localeCompare(b.state_name)
  );
  select
    .selectAll("option.state-opt")
    .data(sorted, (d) => d.state_abbr)
    .join("option")
    .attr("class", "state-opt")
    .attr("value", (d) => d.state_abbr)
    .text((d) =>
      REDRAWN_STATES.has(d.state_abbr)
        ? `${d.state_name} (${d.seats} seats) [Redrawn]`
        : `${d.state_name} (${d.seats} seats)`
    );
}

function updateLegend() {
  const legend = d3.select("#legend");
  const swatch = (color, label, outline = false) =>
    `<span class="legend-item"><span class="legend-swatch${outline ? " outline" : ""}" style="${
      outline ? `border-color:${color}` : `background:${color}`
    }"></span>${label}</span>`;

  let html;
  if (state.metric === "polsby_popper") {
    html = `
      <span class="legend-title">Compactness</span>
      <span class="legend-item">
        <span>0.00 (irregular)</span>
        <span class="legend-bar" style="background: linear-gradient(to right, #ffffd9, #41b6c4, #081d58);"></span>
        <span>0.60+ (compact)</span>
      </span>`;
  } else {
    html = `
      <span class="legend-title">Winner &amp; margin</span>
      ${swatch("#b91c1c", "Safe R (&gt;15 pts)")}
      ${swatch("#f87171", "Lean R (&le;15 pts)")}
      ${swatch("#60a5fa", "Lean D (&le;15 pts)")}
      ${swatch("#1d4ed8", "Safe D (&gt;15 pts)")}`;
  }

  const extras = [];
  if (state.mode === "compare") {
    extras.push(swatch("#eab308", "Seat flipped", true));
  }
  if (state.highlightRedrawn) extras.push(swatch("#d97706", "Redrawn state", true));
  if (extras.length) html += `<span class="legend-break"></span>${extras.join("")}`;

  legend.html(html);
}

function formatEg(st) {
  if (st.seats < 2) return "N/A";
  const pct = (Math.abs(st.efficiency_gap) * 100).toFixed(1);
  if (st.efficiency_gap > 0) return `D +${pct}%`;
  if (st.efficiency_gap < 0) return `R +${pct}%`;
  return "0.0%";
}

function buildAnnotationHtml() {
  if (state.mode === "compare") {
    const features24 = state.geo[2024].features;
    const targetFeatures =
      state.selectedState === "ALL"
        ? features24
        : features24.filter((f) => f.properties.state_abbr === state.selectedState);

    let rToD = 0;
    let dToR = 0;
    targetFeatures.forEach((f) => {
      const prev = state.lookup2022.get(f.properties.geoid);
      if (!prev) return;
      if (prev.winner_party === "R" && f.properties.winner_party === "D") rToD += 1;
      if (prev.winner_party === "D" && f.properties.winner_party === "R") dToR += 1;
    });

    if (state.selectedState === "ALL") {
      return (
        `<strong>Side-by-Side (2022 vs. 2024):</strong> Net +2 Democratic seats (213 D / 222 R &rarr; 215 D / 220 R), with ` +
        `<strong>${rToD} R&rarr;D flips</strong> and <strong>${dToR} D&rarr;R flips</strong>. ` +
        `The ${state.flippedGeoids.size} flipped districts are highlighted with bold outlines. Click any district to zoom both maps to that state.`
      );
    }

    const st22 = state.statesByYear[2022].find((d) => d.state_abbr === state.selectedState);
    const st24 = state.statesByYear[2024].find((d) => d.state_abbr === state.selectedState);
    if (!st22 || !st24) return "";
    const redrawnTag = REDRAWN_STATES.has(st24.state_abbr)
      ? " <em>(Redrawn between 2022 &amp; 2024)</em>"
      : "";
    return (
      `<strong>${st24.state_name} (2022 &rarr; 2024)${redrawnTag}:</strong> ` +
      `Seats ${st22.dem_seats}D/${st22.rep_seats}R &rarr; ${st24.dem_seats}D/${st24.rep_seats}R ` +
      `(${rToD} R&rarr;D, ${dToR} D&rarr;R) &middot; ` +
      `Efficiency Gap: ${formatEg(st22)} &rarr; <strong>${formatEg(st24)}</strong> &middot; ` +
      `Compactness: ${st22.mean_polsby_popper.toFixed(3)} &rarr; ${st24.mean_polsby_popper.toFixed(3)}.`
    );
  }

  const year = +state.mode;
  const rows = state.statesByYear[year] || [];

  if (state.selectedState === "ALL") {
    const demSeats = d3.sum(rows, (d) => d.dem_seats);
    const repSeats = d3.sum(rows, (d) => d.rep_seats);
    const avgPP = d3.mean(rows, (d) => d.mean_polsby_popper) || 0;
    return (
      `<strong>${year} National House Summary:</strong> ${demSeats} Democrats / ${repSeats} Republicans across 435 districts (mean Polsby-Popper: ${avgPP.toFixed(3)}). Click any district or choose a state above to zoom in.`
    );
  }

  const st = rows.find((d) => d.state_abbr === state.selectedState);
  if (!st) return "";

  const redrawnTag = REDRAWN_STATES.has(st.state_abbr)
    ? " &middot; <em>Redrawn between 2022 and 2024</em>"
    : "";

  return (
    `<strong>${st.state_name} (${year}):</strong> ${st.dem_seats} D / ${st.rep_seats} R seats ` +
    `(Dem vote share: ${(st.dem_vote_share * 100).toFixed(1)}%, Dem seat share: ${(st.dem_seat_share * 100).toFixed(1)}%) &middot; ` +
    `Efficiency Gap: <strong>${formatEg(st)}</strong> &middot; Mean compactness: ${st.mean_polsby_popper.toFixed(3)}${redrawnTag}. ` +
    `Click the state again to zoom back out.`
  );
}

function updateAnnotation() {
  let html = buildAnnotationHtml();
  if (state.metric === "polsby_popper") {
    html +=
      `<br><strong>What is Polsby-Popper?</strong> Polsby-Popper (4&pi; &middot; Area / Perimeter&sup2;) scores how circular a district is from 0 (stretched/jagged) to 1 (a circle), though coastal districts naturally score lower because of shorelines. It lets you see if weirdly shaped districts actually had lopsided races or got cleaner after 2024.`;
  }
  d3.select("#annotation p").html(html);
}

function setupControls() {
  d3.selectAll(".year-btn").on("click", function () {
    state.mode = this.dataset.mode;
    d3.selectAll(".year-btn").classed("active", false);
    d3.select(this).classed("active", true);
    render();
  });

  d3.select("#state-select").on("change", (event) => {
    state.selectedState = event.target.value;
    if (districtMap) districtMap.resetZoom();
    if (compareMap) compareMap.resetZoom();
    render();
  });

  d3.select("#metric-select").on("change", (event) => {
    state.metric = event.target.value;
    render();
  });

  d3.select("#redrawn-toggle").on("change", (event) => {
    state.highlightRedrawn = event.target.checked;
    render();
  });

  d3.selectAll(".zoom-btn").on("click", function () {
    const action = this.dataset.zoom;
    const apply = (map) => {
      if (!map) return;
      if (action === "in") map.zoomBy(1.6);
      else if (action === "out") map.zoomBy(1 / 1.6);
      else map.resetZoom();
    };
    apply(districtMap);
    if (state.mode === "compare") {
      apply(compareMap);
    }
  });

  const STORY_ORDER = ["baseline", "trails", "seatgap", "compact"];
  const setStoryStep = (step) => {
    state.c2Step = step;
    d3.selectAll(".story-step").classed("active", false);
    d3.select(`.story-step[data-step="${step}"]`).classed("active", true);
    const idx = STORY_ORDER.indexOf(step);
    d3.select("#story-prev").property("disabled", idx <= 0);
    d3.select("#story-next").property("disabled", idx >= STORY_ORDER.length - 1);
    renderChart2();
  };

  d3.selectAll(".story-step").on("click", function () {
    setStoryStep(this.dataset.step);
  });

  d3.select("#story-prev").on("click", () => {
    const idx = STORY_ORDER.indexOf(state.c2Step);
    if (idx > 0) setStoryStep(STORY_ORDER[idx - 1]);
  });

  d3.select("#story-next").on("click", () => {
    const idx = STORY_ORDER.indexOf(state.c2Step);
    if (idx < STORY_ORDER.length - 1) setStoryStep(STORY_ORDER[idx + 1]);
  });
}

function renderChart2() {
  if (!redrawnChart || !state.geo[2022] || !state.geo[2024]) {
    return;
  }
  const stats2022 = new Map(state.statesByYear[2022].map((d) => [d.state_abbr, d]));
  const stats2024 = new Map(state.statesByYear[2024].map((d) => [d.state_abbr, d]));

  redrawnChart.update({
    step: state.c2Step,
    features2022: state.geo[2022].features,
    features2024: state.geo[2024].features,
    selectedState: state.selectedState,
    flippedGeoids: state.flippedGeoids,
    lookup2022: state.lookup2022,
    lookup2024: state.lookup2024,
    redrawnStates: REDRAWN_STATES,
    stats2022,
    stats2024,
  });

  const note = d3.select("#chart2-note p");
  if (state.c2Step === "baseline") {
    note.text(
      "Step 1 (2022 Baseline): Before court-ordered redraws, these 5 states held 29 Democratic and 38 Republican seats."
    );
  } else if (state.c2Step === "trails") {
    note.text(
      "Step 2 (2024 Shift Trails): Trails trace how districts shifted from their 2022 hollow ring to their 2024 position. Notice NC's 3 flipped seats moving right while AL-02, LA-06, and NY seats crossed left."
    );
  } else if (state.c2Step === "seatgap") {
    note.text(
      "Step 3 (Seat vs. Vote Gap): Points above the 45° diagonal show a pro-Democratic seat bonus; points below show a pro-Republican bonus. Arrows trace how the 5 redrawn states moved from 2022 (hollow dot) to 2024 (solid dot) against all other multi-seat states."
    );
  } else {
    note.text(
      "Step 4 (Compactness vs. Margin): Each dot is a 2024 district. If odd shapes meant gerrymandering, the least compact districts on the left would cluster at lopsided margins, but they don't (the correlation is about 0). Many of the lowest scores, like AK-AL, LA-01, MA-09 and MI-01, come from jagged coastlines and islands, which Polsby-Popper punishes no matter who drew the lines."
    );
  }
}

function render() {
  const isCompare = state.mode === "compare";
  d3.select("#map-grid").classed("side-by-side", isCompare);
  d3.select("#map-title-left").attr("hidden", isCompare ? null : true);
  d3.select("#map-panel-right").attr("hidden", isCompare ? null : true);

  const leftYear = isCompare ? 2022 : +state.mode;
  const leftGeo = state.geo[leftYear];
  if (!leftGeo) return;

  const flippedGeoids = isCompare ? state.flippedGeoids : null;
  const compareYearData = isCompare
    ? { lookup2022: state.lookup2022, lookup2024: state.lookup2024 }
    : null;

  districtMap.update(leftGeo, {
    selectedState: state.selectedState,
    metric: state.metric,
    highlightRedrawn: state.highlightRedrawn,
    redrawnStates: REDRAWN_STATES,
    flippedGeoids,
    compareYearData,
  });

  if (isCompare && state.geo[2024]) {
    compareMap.update(state.geo[2024], {
      selectedState: state.selectedState,
      metric: state.metric,
      highlightRedrawn: state.highlightRedrawn,
      redrawnStates: REDRAWN_STATES,
      flippedGeoids,
      compareYearData,
    });
  }

  updateLegend();
  updateAnnotation();
  renderChart2();
}

async function init() {
  try {
    const [geo2022, geo2024, states2022, states2024] = await Promise.all([
      d3.json("data/processed/districts_2022.geojson"),
      d3.json("data/processed/districts_2024.geojson"),
      d3.csv("data/processed/house_2022_states.csv", parseStateRow),
      d3.csv("data/processed/house_2024_states.csv", parseStateRow),
    ]);
    state.geo = { 2022: geo2022, 2024: geo2024 };
    state.statesByYear = { 2022: states2022, 2024: states2024 };
    geo2022.features.forEach((f) =>
      state.lookup2022.set(f.properties.geoid, f.properties)
    );
    geo2024.features.forEach((f) => {
      const p24 = f.properties;
      state.lookup2024.set(p24.geoid, p24);
      const p22 = state.lookup2022.get(p24.geoid);
      if (!p22 || p22.winner_party !== p24.winner_party) {
        state.flippedGeoids.add(p24.geoid);
      }
    });
    populateStateDropdown(states2024);
  } catch (err) {
    console.error("Failed to load processed data:", err);
    d3.select("#annotation p").text(
      "Could not load data/processed/ files. Make sure you are running a local web server (python -m http.server 8000)."
    );
    return;
  }

  const onSelectState = (abbr) => {
    state.selectedState = abbr;
    d3.select("#state-select").property("value", abbr);
    render();
  };

  const onHoverGeoid = (geoid) => {
    districtMap.setHoveredGeoid(geoid);
    if (state.mode === "compare") {
      compareMap.setHoveredGeoid(geoid);
    }
    if (redrawnChart) {
      redrawnChart.setHoveredGeoid(geoid);
    }
  };

  let syncingZoom = false;
  const syncZoomFrom = (source) => (transform) => {
    if (syncingZoom || state.mode !== "compare") return;
    syncingZoom = true;
    const target = source === "left" ? compareMap : districtMap;
    if (target) target.setZoomTransform(transform);
    syncingZoom = false;
  };

  districtMap = new DistrictMap("#chart", {
    width: 960,
    height: 560,
    onSelectState: (abbr) => {
      districtMap.resetZoom();
      if (compareMap) compareMap.resetZoom();
      onSelectState(abbr);
    },
    onHoverGeoid,
    onZoom: syncZoomFrom("left"),
  });

  compareMap = new DistrictMap("#chart-compare", {
    width: 960,
    height: 560,
    onSelectState: (abbr) => {
      districtMap.resetZoom();
      compareMap.resetZoom();
      onSelectState(abbr);
    },
    onHoverGeoid,
    onZoom: syncZoomFrom("right"),
  });

  redrawnChart = new RedrawnComparisonChart("#chart-2", {
    width: 960,
    height: 430,
    onSelectState,
    onHoverGeoid,
  });

  setupControls();
  render();
}

init();
