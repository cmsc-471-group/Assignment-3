/**
 * chart.js
 * Reusable chart skeleton: sets up an SVG with margins, axis groups,
 * and an update() method that redraws with new data.
 *
 * Everything about WHAT is drawn (mark type, scales, encodings) is a
 * TODO for the group to decide.
 */
class Chart {
  /**
   * @param {string} selector  CSS selector of the container div
   * @param {object} options   { width, height, margin }
   */
  constructor(selector, options = {}) {
    this.container = d3.select(selector);
    this.width = options.width ?? 900;
    this.height = options.height ?? 500;
    this.margin = options.margin ?? { top: 20, right: 20, bottom: 50, left: 60 };

    this.innerWidth = this.width - this.margin.left - this.margin.right;
    this.innerHeight = this.height - this.margin.top - this.margin.bottom;

    // Responsive SVG via viewBox
    this.svg = this.container
      .append("svg")
      .attr("viewBox", `0 0 ${this.width} ${this.height}`)
      .attr("preserveAspectRatio", "xMidYMid meet");

    this.g = this.svg
      .append("g")
      .attr("transform", `translate(${this.margin.left},${this.margin.top})`);

    this.xAxisG = this.g
      .append("g")
      .attr("class", "axis x-axis")
      .attr("transform", `translate(0,${this.innerHeight})`);

    this.yAxisG = this.g.append("g").attr("class", "axis y-axis");

    // Axis labels (text is TODO)
    this.xLabel = this.g
      .append("text")
      .attr("class", "axis-label")
      .attr("x", this.innerWidth / 2)
      .attr("y", this.innerHeight + 40)
      .attr("text-anchor", "middle")
      .text("TODO: x-axis label");

    this.yLabel = this.g
      .append("text")
      .attr("class", "axis-label")
      .attr("transform", "rotate(-90)")
      .attr("x", -this.innerHeight / 2)
      .attr("y", -45)
      .attr("text-anchor", "middle")
      .text("TODO: y-axis label");

    this.marksG = this.g.append("g").attr("class", "marks");

    // TODO: define scales appropriate to your data and encoding
    // e.g. this.x = d3.scaleLinear().range([0, this.innerWidth]);
    //      this.y = d3.scaleLinear().range([this.innerHeight, 0]);
    //      this.color = d3.scaleOrdinal(...);
    this.x = null;
    this.y = null;
    this.color = null;
  }

  /**
   * Redraw the chart with the given data.
   * @param {Array<object>} data
   */
  update(data) {
    // TODO: set scale domains from data
    // TODO: draw/update axes, e.g. this.xAxisG.call(d3.axisBottom(this.x));
    // TODO: join data to marks with enter/update/exit + transitions
    //
    // Example pattern (replace with your marks):
    // this.marksG.selectAll(".mark")
    //   .data(data, d => d.id)
    //   .join("circle")
    //     .attr("class", "mark")
    //     .on("mouseover", (event, d) => Tooltip.show(event, `TODO`))
    //     .on("mousemove", Tooltip.move)
    //     .on("mouseout", Tooltip.hide)
    //     .transition().duration(500)
    //     .attr(...);

    console.warn("Chart.update() not implemented yet. Rows:", data.length);
  }
}
