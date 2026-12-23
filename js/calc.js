// All the math, as pure functions. Nothing derived is ever stored: every
// total is worked out from the logged days each time the screen is drawn.
//
// Deficit = calories burnt − calories eaten. It exists only for a day that has
// both: a day with no food logged is "not logged", not a day of eating nothing.

import { addDays, diffDays, mondayOf, searchKey } from "./format.js";
import { getDay, MEALS } from "./model.js";

/** Rule of thumb used for the fat estimate: about 7.700 kcal in a kilo of body fat. */
export const KCAL_PER_KG_FAT = 7_700;

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

export const mealTotal = (items) => sum(items.map((item) => item.kcal));

/** Calories for `qty` of a food whose calories are given per `food.per` units. */
export const foodKcal = (food, qty) => Math.round((qty * food.kcal) / food.per);

/** A recipe's calories. `incomplete` is true when an ingredient has no calories yet. */
export function recipeTotal(recipe) {
  return {
    kcal: sum(recipe.ingredients.map((item) => item.kcal ?? 0)),
    incomplete: recipe.ingredients.length === 0 || recipe.ingredients.some((item) => item.kcal === null),
  };
}

export function daySummary(state, date) {
  const day = getDay(state, date);
  const count = sum(MEALS.map((meal) => day.meals[meal.key].length));
  const intake = count > 0 ? sum(MEALS.map((meal) => mealTotal(day.meals[meal.key]))) : null;
  const deficit = intake !== null && day.burnt !== null ? day.burnt - intake : null;
  return { date, weight: day.weight, burnt: day.burnt, waist: day.waist, intake, deficit, logged: count > 0 || day.weight !== null || day.burnt !== null };
}

const average = (numbers) => (numbers.length ? Math.round(sum(numbers) / numbers.length) : null);

function weekAverageWeight(state, monday) {
  const weights = [];
  for (let i = 0; i < 7; i += 1) {
    const { weight } = getDay(state, addDays(monday, i));
    if (weight !== null) weights.push(weight);
  }
  return average(weights);
}

/** The week's waist: Monday's measurement, or the first one taken later that week. */
function weekWaist(state, monday) {
  for (let i = 0; i < 7; i += 1) {
    const { waist } = getDay(state, addDays(monday, i));
    if (waist !== null) return waist;
  }
  return null;
}

export function weekSummary(state, monday) {
  const days = Array.from({ length: 7 }, (_, i) => daySummary(state, addDays(monday, i)));
  const counted = days.filter((day) => day.deficit !== null);
  const avgWeight = weekAverageWeight(state, monday);
  const lastAvg = weekAverageWeight(state, addDays(monday, -7));
  return {
    monday,
    days,
    totalDeficit: counted.length ? sum(counted.map((day) => day.deficit)) : null,
    daysCounted: counted.length,
    avgWeight,
    weightChange: avgWeight !== null && lastAvg !== null ? avgWeight - lastAvg : null,
    waist: weekWaist(state, monday),
  };
}

/** Weeks run Monday to Sunday, so week 1 is the week that holds the start date. */
export const programFirstMonday = (program) => mondayOf(program.start);

export const programLastMonday = (program) => addDays(programFirstMonday(program), (program.weeks - 1) * 7);

/**
 * Which program a week belongs to and its number in it, or null. When programs
 * overlap, the one that started last wins.
 */
export function programWeek(state, monday) {
  let best = null;
  for (const program of state.programs) {
    const week = diffDays(monday, programFirstMonday(program)) / 7 + 1;
    if (week < 1 || week > program.weeks) continue;
    if (!best || program.start > best.program.start) best = { program, week };
  }
  return best;
}

/** The program running in the given week, or else the one that started most recently before it. */
export function latestProgram(state, monday) {
  const running = programWeek(state, monday);
  if (running) return running.program;
  const started = state.programs.filter((program) => programFirstMonday(program) <= monday);
  return started.sort((a, b) => (a.start < b.start ? 1 : -1))[0] ?? null;
}

export function firstLoggedDate(state) {
  const dates = Object.keys(state.days).sort();
  return dates[0] ?? null;
}

/**
 * The twelve months of a year with the Mondays of their weeks, as a wall calendar
 * lays them out: a week that runs across two months is listed in both.
 */
export function yearMonths(year) {
  const iso = (y, m) => `${y}-${String(m).padStart(2, "0")}-01`;
  return Array.from({ length: 12 }, (_, month) => {
    const first = iso(year, month + 1);
    const last = addDays(month === 11 ? iso(year + 1, 1) : iso(year, month + 2), -1);
    const mondays = [];
    for (let monday = mondayOf(first); monday <= last; monday = addDays(monday, 7)) mondays.push(monday);
    return { month, first, last, mondays };
  });
}

/** One summary per week from `firstMonday` to `lastMonday`, oldest first. */
export function weeklySeries(state, firstMonday, lastMonday) {
  const weeks = [];
  for (let monday = firstMonday; monday <= lastMonday; monday = addDays(monday, 7)) weeks.push(weekSummary(state, monday));
  return weeks;
}

/**
 * One point per day from `from` to `to`: the weight logged that day and the
 * average of the weights logged in the seven days ending on it (null until two exist).
 */
export function weightSeries(state, from, to) {
  const points = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const window = [];
    for (let back = 0; back < 7; back += 1) {
      const { weight } = getDay(state, addDays(date, -back));
      if (weight !== null) window.push(weight);
    }
    const { weight } = getDay(state, date);
    points.push({ date, weight, average: window.length >= 2 ? average(window) : null });
  }
  return points;
}

/** What was eaten lately, newest first. The same thing in the same amount appears once, with its latest calories. */
export function recentItems(state, limit = 8) {
  const seen = new Set();
  const recent = [];
  for (const date of Object.keys(state.days).sort().reverse()) {
    for (const meal of [...MEALS].reverse()) {
      for (const item of [...state.days[date].meals[meal.key]].reverse()) {
        const key = `${item.name.toLowerCase()}|${item.detail}`;
        if (seen.has(key)) continue;
        seen.add(key);
        recent.push({ name: item.name, detail: item.detail, kcal: item.kcal });
        if (recent.length >= limit) return recent;
      }
    }
  }
  return recent;
}

/** Entries whose name contains every word of the query, accents and case ignored. */
export function searchByName(list, query) {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, "el"));
  if (!words.length) return sorted;
  return sorted.filter((entry) => {
    const name = searchKey(entry.name);
    return words.every((word) => name.includes(word));
  });
}
