// Charts drawn as plain SVG. Geometry is written as SVG attributes and colour
// comes from CSS classes, so the page's strict content policy needs no exception.
// Touching a chart shows the nearest value in the line of text above it.

import { esc } from "./dom.js";

const W = 340;
const H = 176;
const PLOT = { left: 38, right: W - 44, top: 12, bottom: H - 24 };

const round = (n) => Math.round(n * 10) / 10;

/**
 * Round axis values that cover min..max in about `target` steps. `minStep` is the
 * smallest step worth labelling, so two ticks never print as the same number.
 */
export function niceScale(min, max, target = 4, minStep = 1) {
  const span = max - min || Math.abs(max) || 1;
  const rough = Math.max(span / target, minStep);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= rough);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = lo; value <= hi + step / 2; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return { lo, hi: hi === lo ? lo + step : hi, ticks };
}

function frame(scale, count, format, xTicks) {
  const x = (index) => (count <= 1 ? (PLOT.left + PLOT.right) / 2 : PLOT.left + (index / (count - 1)) * (PLOT.right - PLOT.left));
  const y = (value) => PLOT.bottom - ((value - scale.lo) / (scale.hi - scale.lo)) * (PLOT.bottom - PLOT.top);
  const grid = scale.ticks.map((tick) => `
    <line class="c-grid${tick === 0 ? " c-grid--zero" : ""}" x1="${PLOT.left}" x2="${PLOT.right}" y1="${round(y(tick))}" y2="${round(y(tick))}"/>
    <text class="c-tick" x="${PLOT.left - 6}" y="${round(y(tick) + 3.5)}" text-anchor="end">${esc(format(tick))}</text>`).join("");
  const labels = xTicks.map((tick) => `<text class="c-tick" x="${round(tick.x)}" y="${H - 6}" text-anchor="middle">${esc(tick.text)}</text>`).join("");
  // The two edges the values are read against.
  const axes = `<path class="c-axis" fill="none" d="M${PLOT.left} ${PLOT.top} V${PLOT.bottom} H${PLOT.right}"/>`;
  return { x, y, grid: `${grid}${axes}`, labels };
}

function figure({ title, unit = "", summary, xs, notes, body, legend = "" }) {
  return `
    <figure class="chart" data-xs="${esc(JSON.stringify(xs.map(round)))}" data-notes="${esc(JSON.stringify(notes))}">
      <div class="chart__head">
        <figcaption class="chart__title">${esc(title)}${unit ? `<span class="chart__unit">${esc(unit)}</span>` : ""}</figcaption>
        ${legend}
      </div>
      <p class="chart__readout" aria-live="polite">${esc(summary)}</p>
      <svg class="chart__svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${title}. ${summary}`)}">
        ${body}
        <line class="c-cross" x1="0" x2="0" y1="${PLOT.top}" y2="${PLOT.bottom}"/>
      </svg>
    </figure>`;
}

/** At most `max` evenly spaced labels along the bottom. `label(index)` gives each one's text. */
function thin(count, x, label, max = 7, unit = 1) {
  const every = Math.max(1, Math.ceil(count / max / unit)) * unit;
  const ticks = [];
  for (let index = 0; index < count; index += every) ticks.push({ x: x(index), text: label(index) });
  return ticks;
}

/**
 * A line with an optional scatter of fainter dots behind it.
 * `points`: [{ value, dot, note }], where value (the line) and dot may be null.
 * `markers` draws a dot on every line point, for a series with few points.
 */
export function lineChart({ title, unit, summary, points, format, tickLabel, tickUnit = 1, minStep = 1, markers = false, legend = "" }) {
  const numbers = points.flatMap((point) => [point.value, point.dot]).filter((n) => n !== null);
  const scale = niceScale(Math.min(...numbers), Math.max(...numbers), 4, minStep);
  const plain = (index) => (points.length <= 1 ? (PLOT.left + PLOT.right) / 2 : PLOT.left + (index / (points.length - 1)) * (PLOT.right - PLOT.left));
  const { x, y, grid, labels } = frame(scale, points.length, format, thin(points.length, plain, tickLabel, 6, tickUnit));

  const dots = points.map((point, index) => (point.dot === null ? "" : `<circle class="c-dot" cx="${round(x(index))}" cy="${round(y(point.dot))}" r="2.2"/>`)).join("");
  const line = points.map((point, index) => ({ point, index })).filter((entry) => entry.point.value !== null);
  const path = line.map((entry, order) => `${order ? "L" : "M"}${round(x(entry.index))} ${round(y(entry.point.value))}`).join(" ");
  const each = markers ? line.map((entry) => `<circle class="c-marker" cx="${round(x(entry.index))}" cy="${round(y(entry.point.value))}" r="4"/>`).join("") : "";
  const last = line[line.length - 1];
  const end = last ? `
    <circle class="c-marker" cx="${round(x(last.index))}" cy="${round(y(last.point.value))}" r="4"/>
    <text class="c-label" x="${round(Math.min(x(last.index) + 8, W - 36))}" y="${round(y(last.point.value) + 4)}">${esc(format(last.point.value))}</text>` : "";

  const noted = points.map((point, index) => ({ point, index })).filter((entry) => entry.point.note);
  return figure({
    title,
    unit,
    summary,
    legend,
    xs: noted.map((entry) => x(entry.index)),
    notes: noted.map((entry) => entry.point.note),
    body: `${grid}${labels}${dots}<path class="c-line" d="${path}"/>${each}${end}`,
  });
}

/** A bar that grows from the zero line, rounded at its far end and square at the baseline. */
function barPath(cx, width, zeroY, valueY) {
  const left = round(cx - width / 2);
  const right = round(cx + width / 2);
  const r = Math.min(4, Math.abs(valueY - zeroY), width / 2);
  const dir = valueY < zeroY ? 1 : -1; // 1 grows up
  const tip = round(valueY);
  const bend = round(valueY + dir * r);
  return `M${left} ${round(zeroY)} L${left} ${bend} Q${left} ${tip} ${round(left + r)} ${tip} L${round(right - r)} ${tip} Q${right} ${tip} ${right} ${bend} L${right} ${round(zeroY)} Z`;
}

/** One bar per entry, up for a positive value and down for a negative one. `bars`: [{ value, note }]. */
export function barChart({ title, unit, summary, bars, format, tickLabel, maxTicks = 12, legend = "" }) {
  const numbers = bars.map((bar) => bar.value).filter((n) => n !== null);
  const scale = niceScale(Math.min(0, ...numbers), Math.max(0, ...numbers));
  const slot = (PLOT.right - PLOT.left) / bars.length;
  const center = (index) => PLOT.left + slot * (index + 0.5);
  const { y, grid, labels } = frame(scale, bars.length, format, thin(bars.length, center, tickLabel, maxTicks));
  const width = Math.max(4, Math.min(24, slot - 4));
  const labelled = bars.length <= 8;

  const marks = bars.map((bar, index) => {
    if (bar.value === null || bar.value === 0) return "";
    const tip = y(bar.value);
    const text = labelled ? `<text class="c-label c-label--bar" x="${round(center(index))}" y="${round(bar.value > 0 ? tip - 5 : tip + 12)}" text-anchor="middle">${esc(format(bar.value))}</text>` : "";
    return `<path class="${bar.value > 0 ? "c-bar" : "c-bar c-bar--under"}" d="${barPath(center(index), width, y(0), tip)}"/>${text}`;
  }).join("");

  const noted = bars.map((bar, index) => ({ bar, index })).filter((entry) => entry.bar.note);
  return figure({
    title,
    unit,
    summary,
    legend,
    xs: noted.map((entry) => center(entry.index)),
    notes: noted.map((entry) => entry.bar.note),
    body: `${grid}${labels}${marks}`,
  });
}

/** Lets a finger or pointer on a chart pick the nearest point and read its value above the chart. */
export function wireCharts(root) {
  for (const chart of root.querySelectorAll(".chart[data-xs]")) {
    const xs = JSON.parse(chart.dataset.xs);
    const notes = JSON.parse(chart.dataset.notes);
    if (!xs.length) continue;
    const svg = chart.querySelector(".chart__svg");
    const cross = chart.querySelector(".c-cross");
    const readout = chart.querySelector(".chart__readout");
    const pick = (event) => {
      const box = svg.getBoundingClientRect();
      const at = ((event.clientX - box.left) / box.width) * W;
      let nearest = 0;
      for (let i = 1; i < xs.length; i += 1) if (Math.abs(xs[i] - at) < Math.abs(xs[nearest] - at)) nearest = i;
      cross.setAttribute("x1", xs[nearest]);
      cross.setAttribute("x2", xs[nearest]);
      cross.classList.add("is-on");
      readout.textContent = notes[nearest];
    };
    svg.addEventListener("pointerdown", pick);
    svg.addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse" || event.buttons || event.pressure > 0) pick(event);
    });
  }
}
