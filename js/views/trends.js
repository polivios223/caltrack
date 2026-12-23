// How weight, weekly deficit and waist have moved over a program or a span of weeks.

import { firstLoggedDate, KCAL_PER_KG_FAT, latestProgram, programFirstMonday, programLastMonday, weeklySeries, weightSeries } from "../calc.js";
import { addDays, fmtCm, fmtDate, fmtDayMonth, fmtInt, fmtKg, fmtSigned, fmtWeekRange, mondayOf, todayISO, weekdayIndex, WEEKDAYS } from "../format.js";
import { getPref, getState, setPref } from "../store.js";
import { barChart, lineChart, wireCharts } from "../ui/charts.js";
import { esc } from "../ui/dom.js";
import { segmented } from "../ui/parts.js";

const MAX_WEEKS = 260;

/** The first and last Monday to show, and how to name each week. */
function chosenRange(state, today) {
  const thisMonday = mondayOf(today);
  const program = latestProgram(state, thisMonday);
  const options = [...(program ? [{ value: "program", label: program.name }] : []), { value: "12", label: "Last 12 weeks" }, { value: "all", label: "Everything" }];
  const saved = getPref("trendRange", "program");
  const range = options.some((option) => option.value === saved) ? saved : options[0].value;

  let first = addDays(thisMonday, -11 * 7);
  let last = thisMonday;
  if (range === "program") {
    first = programFirstMonday(program);
    last = programLastMonday(program) < thisMonday ? programLastMonday(program) : thisMonday;
  } else if (range === "all") {
    const earliest = firstLoggedDate(state);
    const start = earliest ? mondayOf(earliest) : thisMonday;
    const limit = addDays(thisMonday, -(MAX_WEEKS - 1) * 7);
    first = start < limit ? limit : (start > thisMonday ? thisMonday : start);
  }
  if (first > last) last = first;
  const numbered = range === "program";
  return { options, range, first, last, numbered, weekName: (index, monday) => (numbered ? `Week ${index + 1}` : `Week of ${fmtDayMonth(monday)}`), weekTick: (index, monday) => (numbered ? String(index + 1) : fmtDayMonth(monday)) };
}

const legend = (entries) => `<p class="legend">${entries.map((entry) => `<span class="legend__item"><span class="legend__key legend__key--${entry.key}"></span>${esc(entry.label)}</span>`).join("")}</p>`;

function weightChart(state, view, today) {
  const end = addDays(view.last, 6) < today ? addDays(view.last, 6) : (today < view.first ? view.first : today);
  const days = weightSeries(state, view.first, end);
  const logged = days.filter((day) => day.weight !== null);
  if (logged.length < 2) return emptyChart("Weight", "Type your weight on two or more days and the line appears here.");
  const first = logged[0];
  const last = logged[logged.length - 1];
  const change = last.weight - first.weight;
  return lineChart({
    title: "Weight",
    unit: "kg",
    summary: `${fmtKg(last.weight)} kg on ${fmtDayMonth(last.date)}, ${fmtSigned(fmtKg(change), change)} kg since ${fmtDayMonth(first.date)}`,
    legend: legend([{ key: "dot", label: "Daily weight" }, { key: "line", label: "7-day average" }]),
    format: (value) => fmtKg(Math.round(value)),
    tickLabel: (index) => fmtDayMonth(days[index].date),
    tickUnit: 7, // label Mondays only
    minStep: 10, // the axis is labelled to a tenth of a kilo
    points: days.map((day) => ({
      value: day.average,
      dot: day.weight,
      note: day.weight === null && day.average === null ? null
        : `${WEEKDAYS[weekdayIndex(day.date)].slice(0, 3)} ${fmtDayMonth(day.date)}: ${day.weight === null ? "not weighed" : `${fmtKg(day.weight)} kg`}${day.average === null ? "" : `, 7-day average ${fmtKg(day.average)}`}`,
    })),
  });
}

function deficitChart(weeks, view) {
  const counted = weeks.filter((week) => week.totalDeficit !== null);
  if (!counted.length) return emptyChart("Deficit per week", "A day counts once it has both food and calories burnt.");
  const total = counted.reduce((sum, week) => sum + week.totalDeficit, 0);
  const days = counted.reduce((sum, week) => sum + week.daysCounted, 0);
  const fat = Math.round((Math.abs(total) / KCAL_PER_KG_FAT) * 100);
  return barChart({
    title: "Deficit per week",
    unit: "kcal",
    maxTicks: view.numbered ? 12 : 6, // a date takes more room than a week number
    summary: `${total < 0 ? "Surplus" : "Deficit"} of ${fmtInt(Math.abs(total))} kcal over ${days} ${days === 1 ? "day" : "days"}, roughly ${fmtKg(fat)} kg of fat`,
    legend: legend([{ key: "bar", label: "Deficit" }, { key: "under", label: "Surplus" }]),
    format: (value) => fmtInt(value),
    tickLabel: (index) => view.weekTick(index, weeks[index].monday),
    bars: weeks.map((week, index) => ({
      value: week.totalDeficit,
      note: `${view.weekName(index, week.monday)} (${fmtWeekRange(week.monday)}): ${week.totalDeficit === null ? "no day counted" : `${week.totalDeficit < 0 ? "surplus" : "deficit"} ${fmtInt(Math.abs(week.totalDeficit))} kcal over ${week.daysCounted} ${week.daysCounted === 1 ? "day" : "days"}`}`,
    })),
  });
}

function waistChart(weeks, view) {
  const measured = weeks.filter((week) => week.waist !== null);
  if (measured.length < 2) return emptyChart("Waist", "Measure your waist on two Mondays and the line appears here.");
  const change = measured[measured.length - 1].waist - measured[0].waist;
  return lineChart({
    title: "Waist",
    unit: "cm",
    summary: `${fmtCm(measured[measured.length - 1].waist)} cm, ${fmtSigned(fmtCm(change), change)} cm since ${fmtDayMonth(measured[0].monday)}`,
    markers: true,
    format: (value) => fmtCm(Math.round(value)),
    tickLabel: (index) => view.weekTick(index, weeks[index].monday),
    points: weeks.map((week, index) => ({
      value: week.waist,
      dot: null,
      note: week.waist === null ? null : `${view.weekName(index, week.monday)} (${fmtDayMonth(week.monday)}): ${fmtCm(week.waist)} cm`,
    })),
  });
}

const emptyChart = (title, text) => `<figure class="chart chart--empty"><figcaption class="chart__title">${esc(title)}</figcaption><p class="empty">${esc(text)}</p></figure>`;

function table(weeks, view) {
  const cell = (value, format) => (value === null ? "" : format(value));
  return `
    <details class="table-view">
      <summary class="glass-row"><span class="glass-row__main">View data table</span></summary>
      <table>
        <thead><tr><th scope="col">Week</th><th scope="col">Average kg</th><th scope="col">Waist cm</th><th scope="col">Deficit kcal</th></tr></thead>
        <tbody>${weeks.map((week, index) => `
          <tr><th scope="row">${esc(view.weekName(index, week.monday))}</th><td class="num">${cell(week.avgWeight, fmtKg)}</td><td class="num">${cell(week.waist, fmtCm)}</td><td class="num">${cell(week.totalDeficit, fmtInt)}</td></tr>`).join("")}
        </tbody>
      </table>
    </details>`;
}

export function render() {
  const state = getState();
  const today = todayISO();
  const view = chosenRange(state, today);
  const weeks = weeklySeries(state, view.first, view.last);
  return `
    <header class="page-head">
      <div class="page-head__text">
        <h1 class="page-title">Trends</h1>
        <p class="page-sub">${fmtDate(view.first)} – ${fmtDate(addDays(view.last, 6))}, ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}</p>
      </div>
    </header>
    ${segmented("range", view.options, view.range, "Period")}
    ${weightChart(state, view, today)}
    ${deficitChart(weeks, view)}
    ${waistChart(weeks, view)}
    <p class="hint">The fat figure is an estimate: a kilo of body fat is taken as ${fmtInt(KCAL_PER_KG_FAT)} kcal. Touch a chart to read a single point.</p>
    ${table(weeks, view)}`;
}

export const actions = {
  range: (el, { rerender }) => {
    setPref("trendRange", el.dataset.id);
    rerender();
  },
};

export const mount = (viewEl) => wireCharts(viewEl);
