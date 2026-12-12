/**
 * chart.js
 * D3 Congressional District choropleth map with 2022/2024 views, side-by-side compare, and state zoom.
 */
class DistrictMap {
  /**
   * @param {string} selector  CSS selector of the container div
   * @param {object} options   { width, height, onSelectState, onHoverGeoid }
   */
  constructor(selector, options = {}) {
    this.container = d3.select(selector);
    this.width = options.width ?? 960;
    this.height = options.height ?? 560;
    this.onSelectState = options.onSelectState ?? (() => {});
    this.onHoverGeoid = options.onHoverGeoid ?? (() => {});

    this.svg = this.container
      .append("svg")
      .attr("viewBox", `0 0 ${this.width} ${this.height}`)
      .attr("preserveAspectRatio", "xMidYMid meet");

    this.zoomG = this.svg.append("g").attr("class", "zoom-layer");
    this.mapG = this.zoomG.append("g").attr("class", "districts-layer");

    this.projection = d3.geoAlbersUsa();
    this.path = d3.geoPath().projection(this.projection);

    this.onZoom = options.onZoom ?? (() => {});
    this.zoom = d3
      .zoom()
      .scaleExtent([1, 40])
      .translateExtent([
        [0, 0],
        [this.width, this.height],
      ])
      .on("zoom", (event) => {
        this.zoomG.attr("transform", event.transform);
        if (event.sourceEvent) {
          this.onZoom(event.transform);
        }
      });
    this.svg.call(this.zoom);

    // 4-tier partisan scale keyed by winner_party (handles RCV seats like AK-2022)
    this.marginColor = (p) => {
      const strong = Math.abs(p.margin_pct) > 0.15;
      if (p.winner_party === "D") return strong ? "#1d4ed8" : "#60a5fa";
      if (p.winner_party === "R") return strong ? "#b91c1c" : "#f87171";
      return "#d1d5db";
    };
    // Sequential: 0 (irregular) -> 0.6 (compact)
    this.compactColor = d3.scaleSequential(d3.interpolateYlGnBu).domain([0, 0.6]);
  }

  fillFor(d, { metric }) {
    if (metric === "polsby_popper") {
      return this.compactColor(d.properties.polsby_popper);
    }
    return this.marginColor(d.properties);
  }

  setHoveredGeoid(geoid) {
    this.mapG
      .selectAll("path.district")
      .classed("hovered", (d) => geoid !== null && d.properties.geoid === geoid)
      .filter((d) => geoid !== null && d.properties.geoid === geoid)
      .raise();
  }

  zoomBy(factor) {
    this.svg.transition().duration(250).call(this.zoom.scaleBy, factor);
  }

  resetZoom() {
    this.svg.transition().duration(250).call(this.zoom.transform, d3.zoomIdentity);
  }

  setZoomTransform(transform) {
    this.svg.call(this.zoom.transform, transform);
  }

  /**
   * Redraw the map for the active year, state filter, and metric.
   */
  update(
    geojson,
    {
      selectedState,
      metric,
      highlightRedrawn,
      redrawnStates,
      flippedGeoids = null,
      compareYearData = null,
      duration = 600,
    }
  ) {
    const allFeatures = geojson.features;
    const focusFeatures =
      selectedState === "ALL"
        ? allFeatures
        : allFeatures.filter((f) => f.properties.state_abbr === selectedState);

    const fitCollection = { type: "FeatureCollection", features: focusFeatures };
    const pad = selectedState === "ALL" ? 16 : 36;
    this.projection.fitExtent(
      [
        [pad, pad],
        [this.width - pad, this.height - pad],
      ],
      fitCollection
    );

    const visibleFeatures = selectedState === "ALL" ? allFeatures : focusFeatures;
    const t = this.svg.transition().duration(duration).ease(d3.easeCubicInOut);

    const classFor = (d) => {
      const classes = ["district"];
      if (highlightRedrawn && redrawnStates.has(d.properties.state_abbr)) {
        classes.push("redrawn-outline");
      } else if (flippedGeoids && flippedGeoids.has(d.properties.geoid)) {
        classes.push("flipped-highlight");
      }
      return classes.join(" ");
    };

    const targetOpacity = (d) => {
      if (highlightRedrawn && !redrawnStates.has(d.properties.state_abbr)) {
        return 0.18;
      }
      return 1;
    };

    const paths = this.mapG
      .selectAll("path.district")
      .data(visibleFeatures, (d) => d.properties.geoid)
      .join(
        (enter) =>
          enter
            .append("path")
            .attr("class", classFor)
            .attr("d", this.path)
            .attr("fill", (d) => this.fillFor(d, { metric, flippedGeoids }))
            .style("opacity", targetOpacity),
        (update) =>
          update
            .attr("class", classFor)
            .style("opacity", targetOpacity)
            .call((sel) =>
              sel
                .transition(t)
                .attr("d", this.path)
                .attr("fill", (d) => this.fillFor(d, { metric, flippedGeoids }))
            ),
        (exit) => exit.remove()
      )
      .on("mouseover", (event, d) => {
        this.onHoverGeoid(d.properties.geoid);
        const html = compareYearData
          ? formatCompareTooltipHtml(
              compareYearData.lookup2022.get(d.properties.geoid),
              compareYearData.lookup2024.get(d.properties.geoid),
              redrawnStates
            )
          : formatTooltipHtml(d.properties);
        Tooltip.show(event, html);
      })
      .on("mousemove", Tooltip.move)
      .on("mouseout", () => {
        this.onHoverGeoid(null);
        Tooltip.hide();
      })
      .on("click", (_, d) => {
        const clicked = d.properties.state_abbr;
        this.onSelectState(selectedState === clicked ? "ALL" : clicked);
      });

    if (flippedGeoids) {
      paths.filter((d) => flippedGeoids.has(d.properties.geoid)).raise();
    }
  }
}

function formatMargin(m) {
  const pct = (Math.abs(m) * 100).toFixed(1);
  if (m > 0) return `D +${pct}%`;
  if (m < 0) return `R +${pct}%`;
  return "Even";
}

function formatYearCol(title, p) {
  if (!p) return `<div><div class="tooltip-col-title">${title}</div>N/A</div>`;
  const votesLine = p.unopposed
    ? "Unopposed"
    : `D: ${p.dem_votes.toLocaleString()}<br>R: ${p.rep_votes.toLocaleString()}`;
  return `
    <div>
      <div class="tooltip-col-title">${title}</div>
      <strong>${p.winner_name || p.winner_party}</strong> (${p.winner_party})<br>
      Margin: ${formatMargin(p.margin_pct)}<br>
      ${votesLine}
    </div>
  `;
}

function formatSignedInt(n) {
  const rounded = Math.round(n);
  return rounded >= 0 ? `+${rounded.toLocaleString()}` : rounded.toLocaleString();
}

function formatCompareTooltipHtml(p22, p24, redrawnStates) {
  const ref = p24 || p22;
  if (!ref) return "";
  let status = `Held by <strong>${ref.winner_party}</strong>`;
  if (p22 && p24 && p22.winner_party !== p24.winner_party) {
    const color = p24.winner_party === "D" ? "#1d4ed8" : "#b91c1c";
    status = `<strong style="color:${color}">Flipped ${p22.winner_party} &rarr; ${p24.winner_party}</strong>`;
  }

  let footer = "";
  if (p22 && p24) {
    const isRedrawn = redrawnStates.has(ref.state_abbr);
    const boundaryChanged =
      isRedrawn &&
      (Math.abs(p24.aland_km2 - p22.aland_km2) > 5 ||
        Math.abs(p24.polsby_popper - p22.polsby_popper) > 0.01);

    const redrawnBadge = boundaryChanged
      ? `<strong style="color:#b45309;">Redrawn district</strong>`
      : isRedrawn
      ? `In redrawn state (${ref.state_abbr})`
      : `Unchanged boundaries`;

    const shift = ((p24.margin_pct - p22.margin_pct) * 100).toFixed(1);
    const shiftStr =
      +shift > 0
        ? `+${shift} pts toward D`
        : +shift < 0
        ? `+${Math.abs(shift)} pts toward R`
        : "0.0 pts";

    const voteShiftStr =
      p22.unopposed || p24.unopposed
        ? "One year unopposed"
        : `&Delta;D ${formatSignedInt(p24.dem_votes - p22.dem_votes)} / &Delta;R ${formatSignedInt(
            p24.rep_votes - p22.rep_votes
          )}`;

    footer = `<div class="tooltip-footer">${redrawnBadge} &middot; ${shiftStr}<br>Vote change: ${voteShiftStr}</div>`;
  }

  return `
    <strong>${ref.state_abbr}-${ref.district}</strong> (${ref.namelsad}) &mdash; ${status}
    <div class="tooltip-compare-grid">
      ${formatYearCol("2022 (118th)", p22)}
      ${formatYearCol("2024 (119th)", p24)}
    </div>
    ${footer}
  `;
}

function formatTooltipHtml(p) {
  const votesLine = p.unopposed
    ? "Unopposed"
    : `D: ${p.dem_votes.toLocaleString()} &middot; R: ${p.rep_votes.toLocaleString()}`;

  return `
    <strong>${p.state_abbr}-${p.district}</strong> (${p.namelsad})<br>
    Winner: <strong>${p.winner_name || p.winner_party}</strong> (${p.winner_party})<br>
    Margin: ${formatMargin(p.margin_pct)} (${votesLine})<br>
    Polsby-Popper: ${p.polsby_popper.toFixed(3)}<br>
    Wasted votes &mdash; D: ${Math.round(p.wasted_dem).toLocaleString()}, R: ${Math.round(p.wasted_rep).toLocaleString()}
  `;
}

/**
 * Small-Multiple Redistricting Explorer for #chart-2.
 * Uses Tufte-style Small Multiples (1 panel per redrawn state) to eliminate clutter:
 * - Step 1 ("baseline"): Sorted 2022 district margin bars per state.
 * - Step 2 ("trails"): 2022 -> 2024 Slopegraph per state (bold lines cross 50/50; unchanged are muted).
 * - Step 3 ("seatgap"): Actual vs. Proportional Democratic seat share across the 5 redrawn states.
 * - Step 4 ("compact"): Polsby-Popper compactness vs. partisan margin for all 435 districts (2024).
 */
class RedrawnComparisonChart {
  constructor(selector, options = {}) {
    this.container = d3.select(selector);
    this.width = options.width ?? 960;
    this.height = options.height ?? 360;
    this.onSelectState = options.onSelectState ?? (() => {});
    this.onHoverGeoid = options.onHoverGeoid ?? (() => {});

    this.svg = this.container
      .append("svg")
      .attr("viewBox", `0 0 ${this.width} ${this.height}`)
      .attr("preserveAspectRatio", "xMidYMid meet");

    this.panelsG = this.svg.append("g").attr("class", "small-multiples");
    this.gapG = this.svg.append("g").attr("class", "seat-gap-layer");
    this.compactG = this.svg.append("g").attr("class", "compact-layer");
  }

  signedMargin(p) {
    if (!p) return 0;
    if (p.winner_party === "D") return Math.abs(p.margin_pct);
    if (p.winner_party === "R") return -Math.abs(p.margin_pct);
    return p.margin_pct;
  }

  colorFor(p) {
    const strong = Math.abs(p.margin_pct) > 0.15;
    if (p.winner_party === "D") return strong ? "#1d4ed8" : "#60a5fa";
    if (p.winner_party === "R") return strong ? "#b91c1c" : "#f87171";
    return "#9ca3af";
  }

  setHoveredGeoid(geoid) {
    this.panelsG
      .selectAll(".sm-mark")
      .classed("hovered", (d) => geoid !== null && d.geoid === geoid)
      .filter((d) => geoid !== null && d.geoid === geoid)
      .raise();
  }

  update({
    step,
    features2022,
    features2024,
    selectedState,
    flippedGeoids,
    lookup2022,
    lookup2024,
    redrawnStates,
    stats2022,
    stats2024,
  }) {
    const redrawn22 = features2022.filter((f) => redrawnStates.has(f.properties.state_abbr));
    const redrawn24 = features2024.filter((f) => redrawnStates.has(f.properties.state_abbr));
    const stateAbbrs = Array.from(redrawnStates).sort();

    if (step === "compact") {
      this.panelsG.selectAll("*").remove();
      this.gapG.selectAll("*").remove();
      this.compactG.style("opacity", 0).transition().duration(500).ease(d3.easeCubicOut).style("opacity", 1);
      this.renderCompactness(features2024, redrawnStates, selectedState);
      return;
    }
    this.compactG.selectAll("*").remove();

    if (step === "seatgap") {
      this.panelsG.selectAll("*").remove();
      this.gapG.style("opacity", 0).transition().duration(350).style("opacity", 1);
      this.renderSeatGap(stateAbbrs, stats2022, stats2024, selectedState);
      return;
    }

    this.gapG.selectAll("*").remove();
    this.panelsG.style("opacity", 1);

    const cols = 5;
    const outerPad = 14;
    const gap = 12;
    const panelW = (this.width - outerPad * 2 - gap * (cols - 1)) / cols;
    const panelH = this.height - 24;
    const innerPad = { top: 44, right: 12, bottom: 24, left: 42 };
    const iw = panelW - innerPad.left - innerPad.right;
    const ih = panelH - innerPad.top - innerPad.bottom;

    const yMargin = d3.scaleLinear().domain([-0.65, 0.65]).range([ih, 0]).clamp(true);

    const panelsData = stateAbbrs.map((abbr, idx) => {
      const f22 = redrawn22.filter((f) => f.properties.state_abbr === abbr);
      const f24 = redrawn24.filter((f) => f.properties.state_abbr === abbr);
      const s22 = stats2022.get(abbr);
      const s24 = stats2024.get(abbr);
      const items = f24
        .map((f) => {
          const p24 = f.properties;
          const p22 = lookup2022.get(p24.geoid);
          return {
            geoid: p24.geoid,
            state_abbr: abbr,
            district: p24.district,
            p22,
            p24,
            m22: this.signedMargin(p22),
            m24: this.signedMargin(p24),
            flipped: flippedGeoids.has(p24.geoid),
          };
        })
        .sort((a, b) => a.m24 - b.m24);

      return {
        abbr,
        name: s24 ? s24.state_name : abbr,
        s22,
        s24,
        f22,
        items,
        x0: outerPad + idx * (panelW + gap),
        y0: 12,
      };
    });

    const panels = this.panelsG
      .selectAll("g.sm-panel")
      .data(panelsData, (d) => d.abbr)
      .join("g")
      .attr("class", "sm-panel")
      .attr("transform", (d) => `translate(${d.x0},${d.y0})`);

    const t = this.svg.transition().duration(600).ease(d3.easeCubicInOut);

    panels.each((pd, i, nodes) => {
      const panel = d3.select(nodes[i]);
      const isSel = selectedState === pd.abbr;
      const isDimmed = selectedState !== "ALL" && !isSel;

      panel.style("opacity", isDimmed ? 0.3 : 1);

      // Card background
      panel
        .selectAll("rect.sm-bg")
        .data([pd])
        .join("rect")
        .attr("class", "sm-bg")
        .attr("width", panelW)
        .attr("height", panelH)
        .attr("rx", 6)
        .attr("fill", "#ffffff")
        .attr("stroke", isSel ? "#2563eb" : "#e2e8f0")
        .attr("stroke-width", isSel ? 2 : 1)
        .style("cursor", "pointer")
        .on("click", () => {
          this.onSelectState(isSel ? "ALL" : pd.abbr);
        });

      // State title & seat tally
      panel
        .selectAll("text.sm-title")
        .data([pd])
        .join("text")
        .attr("class", "sm-title")
        .attr("x", 10)
        .attr("y", 20)
        .attr("font-size", "13px")
        .attr("font-weight", "700")
        .attr("fill", isSel ? "#1d4ed8" : "#1f2937")
        .text(pd.name);

      const tallyText =
        step === "baseline"
          ? `2022: ${pd.s22.dem_seats}D / ${pd.s22.rep_seats}R`
          : `${pd.s22.dem_seats}D/${pd.s22.rep_seats}R → ${pd.s24.dem_seats}D/${pd.s24.rep_seats}R`;

      panel
        .selectAll("text.sm-sub")
        .data([pd])
        .join("text")
        .attr("class", "sm-sub")
        .attr("x", 10)
        .attr("y", 34)
        .attr("font-size", "11px")
        .attr("fill", "#64748b")
        .text(tallyText);

      // Animated seat-delta pill (+1D, -3D, +4D) in Step 2
      const demDelta = pd.s24.dem_seats - pd.s22.dem_seats;
      const deltaData = step === "trails" && demDelta !== 0 ? [demDelta] : [];
      const pillG = panel
        .selectAll("g.sm-delta-pill")
        .data(deltaData)
        .join(
          (enter) =>
            enter
              .append("g")
              .attr("class", "sm-delta-pill")
              .attr("transform", `translate(${panelW - 42}, 8)`)
              .style("opacity", 0)
              .call((sel) => sel.transition().duration(500).delay(350).style("opacity", 1)),
          (update) =>
            update
              .attr("transform", `translate(${panelW - 42}, 8)`)
              .style("opacity", 1),
          (exit) => exit.remove()
        );

      pillG
        .selectAll("rect")
        .data(deltaData)
        .join("rect")
        .attr("width", 34)
        .attr("height", 18)
        .attr("rx", 9)
        .attr("fill", (d) => (d > 0 ? "#dbeafe" : "#fee2e2"))
        .attr("stroke", (d) => (d > 0 ? "#2563eb" : "#dc2626"))
        .attr("stroke-width", 1);

      pillG
        .selectAll("text")
        .data(deltaData)
        .join("text")
        .attr("x", 17)
        .attr("y", 12.5)
        .attr("text-anchor", "middle")
        .attr("font-size", "10.5px")
        .attr("font-weight", "700")
        .attr("fill", (d) => (d > 0 ? "#1d4ed8" : "#b91c1c"))
        .text((d) => (d > 0 ? `+${d}D` : `${d}D`));

      const plot = panel
        .selectAll("g.sm-plot")
        .data([pd])
        .join("g")
        .attr("class", "sm-plot")
        .attr("transform", `translate(${innerPad.left},${innerPad.top})`);

      // 0% 50/50 horizontal reference line
      plot
        .selectAll("line.sm-zero")
        .data([pd])
        .join("line")
        .attr("class", "sm-zero")
        .attr("x1", 0)
        .attr("x2", iw)
        .attr("y1", yMargin(0))
        .attr("y2", yMargin(0))
        .attr("stroke", "#475569")
        .attr("stroke-width", 1.2)
        .attr("stroke-dasharray", "3,3");

      // Y-axis with clean padding
      const yAxis = d3
        .axisLeft(yMargin)
        .tickValues([-0.5, 0, 0.5])
        .tickFormat((v) => (v === 0 ? "0%" : v > 0 ? "D+50" : "R+50"));
      plot
        .selectAll("g.sm-yaxis")
        .data([pd])
        .join("g")
        .attr("class", "axis sm-yaxis")
        .call(yAxis);

      plot.selectAll("line.sm-slope, circle.sm-dot-l, circle.sm-dot-r, text.sm-xlabel").remove();

      const sorted22 = pd.f22
        .map((f) => ({
          ...f.properties,
          m: this.signedMargin(f.properties),
        }))
        .sort((a, b) => a.m - b.m);

      const sorted24 = pd.f24
        ? pd.f24.map((f) => ({ ...f.properties, m: this.signedMargin(f.properties) })).sort((a, b) => a.m - b.m)
        : pd.items.map((it) => ({ ...it.p24, m: it.m24 })).sort((a, b) => a.m - b.m);

      const activeSorted = step === "baseline" ? sorted22 : sorted24;
      const xBand = d3
        .scaleBand()
        .domain(activeSorted.map((_, idx) => idx))
        .range([4, iw - 4])
        .padding(0.2);

      // In Step 2 ("trails" / 2024 After Redraw), draw subtle 2022 ghost bars behind 2024 bars
      const ghostData = step === "baseline" ? [] : sorted22;
      plot
        .selectAll("rect.sm-ghost")
        .data(ghostData, (_, idx) => idx)
        .join("rect")
        .attr("class", "sm-ghost")
        .attr("x", (_, idx) => xBand(idx))
        .attr("width", xBand.bandwidth())
        .attr("y", (d) => (d.m >= 0 ? yMargin(d.m) : yMargin(0)))
        .attr("height", (d) => Math.max(2, Math.abs(yMargin(d.m) - yMargin(0))))
        .attr("fill", "none")
        .attr("stroke", "#94a3b8")
        .attr("stroke-width", 1)
        .attr("stroke-dasharray", "2,2")
        .style("pointer-events", "none");

      const barOpacity = 1;

      const byGeoid22 = new Map(sorted22.map((d) => [d.geoid, d.m]));
      const deltaFor = (d) => {
        const prevM = byGeoid22.get(d.geoid);
        return prevM === undefined ? 0 : Math.abs(d.m - prevM);
      };
      const isBigChange = (d) =>
        step === "trails" && (flippedGeoids.has(d.geoid) || deltaFor(d) > 0.15);

      const bw = xBand.bandwidth();

      plot
        .selectAll("rect.sm-mark")
        .data(activeSorted, (d) => d.geoid)
        .join(
          (enter) =>
            enter
              .append("rect")
              .attr("class", (d) =>
                step !== "baseline" && flippedGeoids.has(d.geoid)
                  ? "sm-mark flipped-bar"
                  : "sm-mark"
              )
              .attr("x", (_, idx) => xBand(idx))
              .attr("width", bw)
              .attr("y", yMargin(0))
              .attr("height", 0)
              .attr("fill", (d) => this.colorFor(d))
              .style("opacity", 0)
              .call((sel) =>
                sel
                  .transition()
                  .duration(850)
                  .delay((_, idx) => i * 260 + idx * 45)
                  .ease(d3.easeCubicOut)
                  .style("opacity", barOpacity)
                  .attr("y", (d) => (d.m >= 0 ? yMargin(d.m) : yMargin(0)))
                  .attr("height", (d) => Math.max(2, Math.abs(yMargin(d.m) - yMargin(0))))
              ),
          (update) =>
            update
              .attr("class", (d) =>
                step !== "baseline" && flippedGeoids.has(d.geoid)
                  ? "sm-mark flipped-bar"
                  : "sm-mark"
              )
              .call((sel) => {
                sel
                  .transition()
                  .duration(1100)
                  .delay((_, idx) => i * 420 + idx * 45)
                  .ease(d3.easeCubicInOut)
                  .style("opacity", barOpacity)
                  .attr("x", (d, idx) => (isBigChange(d) ? xBand(idx) - 2.5 : xBand(idx)))
                  .attr("width", (d) => (isBigChange(d) ? bw + 5 : bw))
                  .attr("y", (d) => (d.m >= 0 ? yMargin(d.m) : yMargin(0)))
                  .attr("height", (d) => Math.max(2, Math.abs(yMargin(d.m) - yMargin(0))))
                  .attr("fill", (d) => this.colorFor(d))
                  .transition()
                  .duration(500)
                  .ease(d3.easeCubicOut)
                  .attr("x", (_, idx) => xBand(idx))
                  .attr("width", bw);
              }),
          (exit) => exit.remove()
        )
        .attr("stroke", (d) =>
          step !== "baseline" && flippedGeoids.has(d.geoid) ? "#111827" : "none"
        )
        .attr("stroke-width", (d) =>
          step !== "baseline" && flippedGeoids.has(d.geoid) ? 1.5 : 0
        )
        .style("cursor", "pointer")
        .on("mouseover", (event, d) => {
          d3.select(event.currentTarget).raise();
          this.onHoverGeoid(d.geoid);
          const html =
            step === "baseline"
              ? formatTooltipHtml(d)
              : formatCompareTooltipHtml(lookup2022.get(d.geoid), d, redrawnStates);
          Tooltip.show(event, html);
        })
        .on("mousemove", Tooltip.move)
        .on("mouseout", () => {
          this.onHoverGeoid(null);
          Tooltip.hide();
        })
        .on("click", () => this.onSelectState(isSel ? "ALL" : pd.abbr));
    });
  }

  renderSeatGap(stateAbbrs, stats2022, stats2024, selectedState) {
    const m = { top: 28, right: 44, bottom: 48, left: 64 };
    const iw = this.width - m.left - m.right;
    const ih = this.height - m.top - m.bottom;

    const g = this.gapG
      .selectAll("g.gap-wrap")
      .data([1])
      .join("g")
      .attr("class", "gap-wrap")
      .attr("transform", `translate(${m.left},${m.top})`);

    const x = d3.scaleLinear().domain([0, 1]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, 1]).range([ih, 0]);

    // Shaded Pro-D (above diagonal) and Pro-R (below diagonal) bias triangles
    g.selectAll("polygon.pro-d-zone")
      .data([1])
      .join("polygon")
      .attr("class", "pro-d-zone")
      .attr("points", `${x(0)},${y(0)} ${x(0)},${y(1)} ${x(1)},${y(1)}`)
      .attr("fill", "#eff6ff");

    g.selectAll("polygon.pro-r-zone")
      .data([1])
      .join("polygon")
      .attr("class", "pro-r-zone")
      .attr("points", `${x(0)},${y(0)} ${x(1)},${y(0)} ${x(1)},${y(1)}`)
      .attr("fill", "#fef2f2");

    // 45-degree Perfect Proportionality line
    g.selectAll("line.prop-diag")
      .data([1])
      .join("line")
      .attr("class", "prop-diag")
      .attr("x1", x(0))
      .attr("y1", y(0))
      .attr("x2", x(1))
      .attr("y2", y(1))
      .attr("stroke", "#475569")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "5,4");

    g.selectAll("text.zone-lbl-d")
      .data([1])
      .join("text")
      .attr("class", "zone-lbl-d")
      .attr("x", x(0.18))
      .attr("y", y(0.86))
      .attr("font-size", "11px")
      .attr("font-weight", "600")
      .attr("fill", "#1d4ed8")
      .text("Pro-D Seat Bonus (above 45° line)");

    g.selectAll("text.zone-lbl-r")
      .data([1])
      .join("text")
      .attr("class", "zone-lbl-r")
      .attr("x", x(0.62))
      .attr("y", y(0.12))
      .attr("font-size", "11px")
      .attr("font-weight", "600")
      .attr("fill", "#b91c1c")
      .text("Pro-R Seat Bonus (below 45° line)");

    g.selectAll("g.gap-xaxis")
      .data([1])
      .join("g")
      .attr("class", "axis gap-xaxis")
      .attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${(d * 100).toFixed(0)}%`));

    g.selectAll("g.gap-yaxis")
      .data([1])
      .join("g")
      .attr("class", "axis gap-yaxis")
      .call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${(d * 100).toFixed(0)}%`));

    g.selectAll("text.gap-xlabel")
      .data([1])
      .join("text")
      .attr("class", "axis-label gap-xlabel")
      .attr("x", iw / 2)
      .attr("y", ih + 38)
      .attr("text-anchor", "middle")
      .text("2024 Democratic Popular Vote Share");

    g.selectAll("text.gap-ylabel")
      .data([1])
      .join("text")
      .attr("class", "axis-label gap-ylabel")
      .attr("transform", "rotate(-90)")
      .attr("x", -ih / 2)
      .attr("y", -46)
      .attr("text-anchor", "middle")
      .text("Democratic Seat Share");

    // All other multi-seat states colored subtly by Pro-D (above 45°) vs Pro-R (below 45°) bonus
    const redrawnSet = new Set(stateAbbrs);
    const otherStates = Array.from(stats2024.values()).filter(
      (s) => !redrawnSet.has(s.state_abbr) && s.seats >= 2
    );

    g.selectAll("circle.bg-state-dot")
      .data(otherStates, (d) => d.state_abbr)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", "bg-state-dot")
            .attr("cx", (d) => x(d.dem_vote_share))
            .attr("cy", (d) => y(d.dem_seat_share))
            .attr("r", 0)
            .attr("fill", (d) =>
              d.dem_seat_share >= d.dem_vote_share ? "#93c5fd" : "#fca5a5"
            )
            .attr("stroke", "#ffffff")
            .attr("stroke-width", 1)
            .attr("opacity", 0)
            .call((sel) =>
              sel
                .transition()
                .duration(400)
                .delay((_, idx) => idx * 14)
                .attr("r", 5)
                .attr("opacity", 0.85)
            ),
        (update) =>
          update
            .attr("cx", (d) => x(d.dem_vote_share))
            .attr("cy", (d) => y(d.dem_seat_share))
            .attr("r", 5)
            .attr("opacity", 0.85)
      )
      .style("cursor", "pointer")
      .on("mouseover", (event, d) => {
        Tooltip.show(
          event,
          `<strong>${d.state_name} (${d.state_abbr})</strong><br>` +
            `2024 Vote Share: ${(d.dem_vote_share * 100).toFixed(1)}% D<br>` +
            `2024 Seat Share: ${(d.dem_seat_share * 100).toFixed(1)}% D (${d.dem_seats}D / ${d.rep_seats}R)`
        );
      })
      .on("mousemove", Tooltip.move)
      .on("mouseout", Tooltip.hide)
      .on("click", (_, d) => {
        this.onSelectState(selectedState === d.state_abbr ? "ALL" : d.state_abbr);
      });

    // Label a few notable non-redrawn benchmark states for context
    const labelStates = new Set(["TX", "FL", "CA", "IL", "MA", "OH", "PA"]);
    g.selectAll("text.bg-state-lbl")
      .data(
        otherStates.filter((s) => labelStates.has(s.state_abbr)),
        (d) => d.state_abbr
      )
      .join("text")
      .attr("class", "bg-state-lbl")
      .attr("x", (d) => x(d.dem_vote_share) + 7)
      .attr("y", (d) => y(d.dem_seat_share) + 3.5)
      .attr("font-size", "10px")
      .attr("fill", "#475569")
      .style("pointer-events", "none")
      .text((d) => d.state_abbr);

    // Redrawn 5 states with animated 2022 -> 2024 vector trajectories
    const rowsData = stateAbbrs
      .map((abbr) => ({
        abbr,
        s22: stats2022.get(abbr),
        s24: stats2024.get(abbr),
      }))
      .sort((a, b) => a.s24.state_name.localeCompare(b.s24.state_name));

    const tGap = this.svg.transition().duration(850).ease(d3.easeCubicInOut);

    const vecs = g
      .selectAll("g.redrawn-vec")
      .data(rowsData, (d) => d.abbr)
      .join("g")
      .attr("class", "redrawn-vec")
      .style("cursor", "pointer")
      .on("click", (_, d) => {
        this.onSelectState(selectedState === d.abbr ? "ALL" : d.abbr);
      })
      .on("mouseover", (event, d) => {
        Tooltip.show(
          event,
          `<strong>${d.s24.state_name} (${d.abbr}) &mdash; Redrawn</strong><br>` +
            `2022: ${(d.s22.dem_vote_share * 100).toFixed(1)}% vote &rarr; ${(d.s22.dem_seat_share * 100).toFixed(1)}% seats (${d.s22.dem_seats}D/${d.s22.rep_seats}R)<br>` +
            `2024: ${(d.s24.dem_vote_share * 100).toFixed(1)}% vote &rarr; ${(d.s24.dem_seat_share * 100).toFixed(1)}% seats (${d.s24.dem_seats}D/${d.s24.rep_seats}R)`
        );
      })
      .on("mousemove", Tooltip.move)
      .on("mouseout", Tooltip.hide);

    vecs.each((d, i, nodes) => {
      const vg = d3.select(nodes[i]);
      const x1 = x(d.s22.dem_vote_share);
      const y1 = y(d.s22.dem_seat_share);
      const x2 = x(d.s24.dem_vote_share);
      const y2 = y(d.s24.dem_seat_share);
      const isSel = selectedState === d.abbr;
      const col = d.s24.dem_seat_share >= d.s24.dem_vote_share ? "#1d4ed8" : "#b91c1c";

      const tVec = this.svg
        .transition()
        .duration(750)
        .delay(250 + i * 160)
        .ease(d3.easeCubicInOut);

      vg.selectAll("line.vec-line")
        .data([d])
        .join(
          (enter) =>
            enter
              .append("line")
              .attr("class", "vec-line")
              .attr("x1", x1)
              .attr("y1", y1)
              .attr("x2", x1)
              .attr("y2", y1)
              .attr("stroke", col)
              .attr("stroke-width", isSel ? 3 : 2.2)
              .call((sel) => sel.transition(tVec).attr("x2", x2).attr("y2", y2)),
          (update) =>
            update
              .attr("stroke", col)
              .attr("stroke-width", isSel ? 3 : 2.2)
              .call((sel) =>
                sel.transition(tVec).attr("x1", x1).attr("y1", y1).attr("x2", x2).attr("y2", y2)
              )
        );

      vg.selectAll("circle.vec-start")
        .data([d])
        .join("circle")
        .attr("class", "vec-start")
        .attr("cx", x1)
        .attr("cy", y1)
        .attr("r", 4.5)
        .attr("fill", "#ffffff")
        .attr("stroke", "#475569")
        .attr("stroke-width", 1.8);

      vg.selectAll("circle.vec-pulse")
        .data([d])
        .join(
          (enter) =>
            enter
              .append("circle")
              .attr("class", "vec-pulse")
              .attr("cx", x1)
              .attr("cy", y1)
              .attr("r", 7)
              .attr("stroke", col)
              .call((sel) => sel.transition(tVec).attr("cx", x2).attr("cy", y2)),
          (update) =>
            update
              .attr("stroke", col)
              .call((sel) => sel.transition(tVec).attr("cx", x2).attr("cy", y2))
        );

      vg.selectAll("circle.vec-end")
        .data([d])
        .join(
          (enter) =>
            enter
              .append("circle")
              .attr("class", "vec-end")
              .attr("cx", x1)
              .attr("cy", y1)
              .attr("r", 7)
              .attr("fill", col)
              .attr("stroke", "#111827")
              .attr("stroke-width", 1.4)
              .call((sel) => sel.transition(tVec).attr("cx", x2).attr("cy", y2)),
          (update) =>
            update
              .attr("fill", col)
              .call((sel) => sel.transition(tVec).attr("cx", x2).attr("cy", y2))
        );

      vg.selectAll("text.vec-lbl")
        .data([d])
        .join("text")
        .attr("class", "vec-lbl")
        .attr("x", x2 + 10)
        .attr("y", y2 + 4)
        .attr("font-size", "11.5px")
        .attr("font-weight", isSel ? "800" : "700")
        .attr("fill", "#111827")
        .text(`${d.abbr} (${d.s22.dem_seats}→${d.s24.dem_seats}D)`);
    });
  }

  /**
   * Step 4: one dot per 2024 district. x = Polsby-Popper compactness, y = signed margin
   * (D positive, R negative). Redrawn-state districts are outlined; coastal outliers labeled.
   */
  renderCompactness(features, redrawnStates, selectedState) {
    const m = { top: 24, right: 150, bottom: 48, left: 64 };
    const iw = this.width - m.left - m.right;
    const ih = this.height - m.top - m.bottom;

    const data = features.map((f) => ({ ...f.properties, signed: this.signedMargin(f.properties) }));
    const maxPP = Math.max(0.8, d3.max(data, (d) => d.polsby_popper));

    const g = this.compactG
      .selectAll("g.compact-wrap")
      .data([1])
      .join("g")
      .attr("class", "compact-wrap")
      .attr("transform", `translate(${m.left},${m.top})`);

    const x = d3.scaleLinear().domain([0, maxPP]).range([0, iw]).nice();
    const y = d3.scaleLinear().domain([-1, 1]).range([ih, 0]);

    g.selectAll("rect.cp-bg, rect.coastal-zone, text.coastal-lbl, line.cp-reg, text.cp-reg-lbl").remove();

    // Light D / R background halves
    g.selectAll("rect.zone-d")
      .data([1])
      .join("rect")
      .attr("class", "zone-d")
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", iw)
      .attr("height", y(0))
      .attr("fill", "#eff6ff");
    g.selectAll("rect.zone-r")
      .data([1])
      .join("rect")
      .attr("class", "zone-r")
      .attr("x", 0)
      .attr("y", y(0))
      .attr("width", iw)
      .attr("height", ih - y(0))
      .attr("fill", "#fef2f2");

    g.selectAll("line.zero-line")
      .data([1])
      .join(
        (enter) =>
          enter
            .append("line")
            .attr("class", "zero-line")
            .attr("x1", 0)
            .attr("x2", 0)
            .attr("y1", y(0))
            .attr("y2", y(0))
            .attr("stroke", "#475569")
            .attr("stroke-dasharray", "5,4")
            .call((sel) => sel.transition().duration(700).ease(d3.easeCubicOut).attr("x2", iw)),
        (update) =>
          update
            .attr("x1", 0)
            .attr("x2", iw)
            .attr("y1", y(0))
            .attr("y2", y(0))
      );

    g.selectAll("g.cp-xaxis")
      .data([1])
      .join("g")
      .attr("class", "axis cp-xaxis")
      .attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).ticks(8));

    g.selectAll("g.cp-yaxis")
      .data([1])
      .join("g")
      .attr("class", "axis cp-yaxis")
      .call(
        d3
          .axisLeft(y)
          .tickValues([-1, -0.5, 0, 0.5, 1])
          .tickFormat((d) => (d === 0 ? "Even" : `${d > 0 ? "D" : "R"} +${Math.abs(d * 100)}`))
      );

    g.selectAll("text.cp-xlabel")
      .data([1])
      .join("text")
      .attr("class", "axis-label cp-xlabel")
      .attr("x", iw / 2)
      .attr("y", ih + 38)
      .attr("text-anchor", "middle")
      .text("Polsby-Popper Compactness (0 = irregular, 1 = circle)");

    g.selectAll("text.cp-ylabel")
      .data([1])
      .join("text")
      .attr("class", "axis-label cp-ylabel")
      .attr("transform", "rotate(-90)")
      .attr("x", -ih / 2)
      .attr("y", -48)
      .attr("text-anchor", "middle")
      .text("2024 Two-Party Margin (pts)");

    const isRedrawn = (d) => redrawnStates.has(d.state_abbr);
    const isSel = (d) => selectedState !== "ALL" && d.state_abbr === selectedState;
    const dimmed = (d) => selectedState !== "ALL" && d.state_abbr !== selectedState;

    // Draw redrawn/selected districts last so they sit on top
    const ordered = data
      .slice()
      .sort((a, b) => (isRedrawn(a) || isSel(a)) - (isRedrawn(b) || isSel(b)));

    const tDot = this.svg.transition().duration(800).ease(d3.easeCubicOut);

    // Pulsing halos behind redrawn-state districts (fade in after dots land)
    const redrawnDots = ordered.filter((d) => isRedrawn(d) && !dimmed(d));
    g.selectAll("circle.cp-pulse-ring")
      .data(redrawnDots, (d) => d.geoid)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", "cp-pulse-ring")
            .attr("cx", (d) => x(d.polsby_popper))
            .attr("cy", (d) => y(d.signed))
            .attr("r", 6.2)
            .attr("fill", "none")
            .attr("stroke", (d) => (d.signed >= 0 ? "#1d4ed8" : "#b91c1c"))
            .style("opacity", 0)
            .call((sel) =>
              sel
                .transition()
                .duration(350)
                .delay((_, idx) => 1180 + idx * 10)
                .style("opacity", 0.7)
                .on("end", function () {
                  d3.select(this).classed("cp-pulse", true);
                })
            ),
        (update) =>
          update
            .attr("stroke", (d) => (d.signed >= 0 ? "#1d4ed8" : "#b91c1c"))
            .classed("cp-pulse", true)
            .call((sel) =>
              sel.transition().duration(450).attr("cx", (d) => x(d.polsby_popper)).attr("cy", (d) => y(d.signed))
            ),
        (exit) => exit.remove()
      );

    g.selectAll("circle.cp-dot")
      .data(ordered, (d) => d.geoid)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", (d) =>
              isRedrawn(d) ? "cp-dot sm-mark cp-redrawn" : "cp-dot sm-mark"
            )
            .attr("cx", (d) => x(d.polsby_popper))
            .attr("cy", y(0))
            .attr("r", 0)
            .call((sel) =>
              sel
                .transition()
                .duration(800)
                .delay((d, idx) =>
                  isRedrawn(d) ? 360 + (idx % 67) * 10 : d.polsby_popper * 550
                )
                .ease(d3.easeCubicOut)
                .attr("cy", (d) => y(d.signed))
                .attr("r", (d) => (isRedrawn(d) || isSel(d) ? 6.2 : 3.5))
            ),
        (update) =>
          update
            .attr("class", (d) =>
              isRedrawn(d) ? "cp-dot sm-mark cp-redrawn" : "cp-dot sm-mark"
            )
            .call((sel) =>
              sel
                .transition(tDot)
                .attr("cx", (d) => x(d.polsby_popper))
                .attr("cy", (d) => y(d.signed))
                .attr("r", (d) => (isRedrawn(d) || isSel(d) ? 6.2 : 3.5))
            )
      )
      .attr("fill", (d) => this.colorFor(d))
      .attr("stroke", (d) => (isRedrawn(d) || isSel(d) ? "#111827" : "#ffffff"))
      .attr("stroke-width", (d) => (isRedrawn(d) || isSel(d) ? 1.8 : 0.6))
      .attr("opacity", (d) => (dimmed(d) ? 0.12 : isRedrawn(d) || isSel(d) ? 1 : 0.42))
      .style("cursor", "pointer")
      .on("mouseover", (event, d) => {
        this.onHoverGeoid(d.geoid);
        const pts = (Math.abs(d.signed) * 100).toFixed(1);
        Tooltip.show(
          event,
          `<strong>${d.state_abbr}-${d.district === "00" ? "AL" : d.district}</strong>` +
            `${isRedrawn(d) ? " &mdash; Redrawn state" : ""}<br>` +
            `${d.winner_name} (${d.winner_party})${d.unopposed ? ", unopposed" : ""}<br>` +
            `Margin: ${d.signed >= 0 ? "D" : "R"} +${pts} pts<br>` +
            `Polsby-Popper: ${d.polsby_popper.toFixed(3)}`
        );
      })
      .on("mousemove", Tooltip.move)
      .on("mouseout", () => {
        this.onHoverGeoid(null);
        Tooltip.hide();
      })
      .on("click", (_, d) => {
        this.onSelectState(selectedState === d.state_abbr ? "ALL" : d.state_abbr);
      });

    // Coastline caveat: label the least compact districts (mostly jagged coasts / islands)
    const coastal = new Set(["0200", "2201", "2206", "2509", "2601"]);
    const labels = data.filter((d) => coastal.has(d.geoid));
    g.selectAll("text.cp-lbl")
      .data(labels, (d) => d.geoid)
      .join("text")
      .attr("class", "cp-lbl")
      .attr("x", (d) => x(d.polsby_popper) + 6)
      .attr("y", (d) => y(d.signed) + (d.signed > 0 ? -6 : 12))
      .attr("font-size", "10px")
      .attr("font-weight", "600")
      .attr("fill", "#334155")
      .style("pointer-events", "none")
      .text((d) => `${d.state_abbr}-${d.district === "00" ? "AL" : d.district}`);

    // Side legend
    const lg = this.compactG
      .selectAll("g.cp-legend")
      .data([1])
      .join("g")
      .attr("class", "cp-legend")
      .attr("transform", `translate(${m.left + iw + 18},${m.top + 6})`);

    const items = [
      { fill: "#1d4ed8", stroke: "#ffffff", label: "Safe D (>15 pts)" },
      { fill: "#60a5fa", stroke: "#ffffff", label: "Lean D" },
      { fill: "#f87171", stroke: "#ffffff", label: "Lean R" },
      { fill: "#b91c1c", stroke: "#ffffff", label: "Safe R (>15 pts)" },
      { fill: "#e5e7eb", stroke: "#111827", label: "Redrawn state" },
    ];
    const rows = lg
      .selectAll("g.cp-leg-row")
      .data(items)
      .join("g")
      .attr("class", "cp-leg-row")
      .attr("transform", (_, i) => `translate(0,${i * 18})`);
    rows
      .selectAll("circle")
      .data((d) => [d])
      .join("circle")
      .attr("r", 4.6)
      .attr("cx", 5)
      .attr("cy", 0)
      .attr("fill", (d) => d.fill)
      .attr("stroke", (d) => d.stroke)
      .attr("stroke-width", 1.3);
    rows
      .selectAll("text")
      .data((d) => [d])
      .join("text")
      .attr("x", 15)
      .attr("y", 4)
      .attr("font-size", "11px")
      .attr("fill", "#334155")
      .text((d) => d.label);

    lg.selectAll("text.cp-note")
      .data([
        "Low scores on the left",
        "are mostly coastal or",
        "island districts, not",
        "only gerrymanders.",
        "",
        "Dots at +100 had no",
        "candidate from the other",
        "major party.",
      ])
      .join("text")
      .attr("class", "cp-note")
      .attr("x", 0)
      .attr("y", (_, i) => items.length * 18 + 18 + i * 14)
      .attr("font-size", "10.5px")
      .attr("fill", "#64748b")
      .text((d) => d);
  }
}
