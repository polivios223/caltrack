// The shape of the data and every change to it. Each change is a pure function:
// it takes the state and returns a new one, and throws ValidationError with a
// message fit to show next to the form when the input is wrong.
//
// Units, all whole numbers: calories in kcal, weight in hundredths of a kilo,
// waist in millimetres. A missing measurement is null, never zero.

import { isISODate, searchKey } from "./format.js";

export class ValidationError extends Error {}

export const MEALS = [
  { key: "breakfast", label: "Breakfast" },
  { key: "snack", label: "Snack" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
];
const MEAL_KEYS = MEALS.map((meal) => meal.key);

export const UNITS = ["g", "ml", "piece"];

/** The shelves a food can sit on. The user may add their own; "Other" takes whatever has none. */
export const OTHER = "Other";
export const CATEGORIES = ["Meat & fish", "Dairy & eggs", "Grains & potatoes", "Fruit & vegetables", "Nuts & spreads", "Sweets", "Sauces & extras", "Drinks", OTHER];

// Words that place a food from before categories existed. Matched without accents or capitals,
// first match wins, so "honey mustard" is a sauce and "almond milk" sits with the dairy.
// Fruit and vegetables come before dairy so that "eggplant" is not an egg.
const CATEGORY_WORDS = [
  ["Meat & fish", ["chicken", "tuna", "salmon", "turkey", "beef", "steak", "pork", "shrimp", "fish", "meat", "ham", "κοτοπουλ", "γαλοπουλ", "γαριδ", "κιμα", "ψαρ", "τονο", "σολομ", "μοσχαρ", "χοιριν"]],
  ["Fruit & vegetables", ["eggplant", "banana", "mushroom", "cucumber", "apple", "tomato", "salad", "berry", "berries", "strawberr", "blueberr", "raspberr", "orange", "pepper", "onion", "spinach", "μπανανα", "μανιταρ", "αγγουρ", "ντοματ", "μηλο", "σαλατ", "φρουτ"]],
  ["Dairy & eggs", ["cheese", "yogurt", "yoghurt", "kefir", "milk", "egg", "philadelphia", "skyr", "τυρι", "γιαουρτ", "κεφιρ", "γαλα", "αυγ", "φετα"]],
  ["Sauces & extras", ["mustard", "sauce", "ketchup", "mayo", "dressing", "vinegar", "μουσταρδ", "σαλτσ"]],
  ["Grains & potatoes", ["rice", "oat", "tortilla", "bread", "pasta", "potato", "wrap", "cereal", "cracker", "ρυζι", "ψωμι", "πατατ", "βρωμη", "μακαρον"]],
  ["Nuts & spreads", ["pb2", "peanut", "almond", "walnut", "nut", "tahini", "butter", "oil", "φυστικ", "αμυγδαλ", "καρυδ", "ταχιν", "βουτυρ", "λαδι"]],
  ["Sweets", ["honey", "chocolate", "sugar", "cookie", "candy", "jam", "ice cream", "μελι", "σοκολατ", "ζαχαρ", "μπισκοτ", "γλυκ", "παγωτ"]],
  ["Drinks", ["juice", "coffee", "cola", "beer", "wine", "drink", "tea", "καφε", "χυμο", "μπυρ", "κρασι", "τσαι"]],
];

// Short English words that would otherwise be found inside others ("tea" in "steak").
const WHOLE_WORDS = new Set(["tea", "ham", "egg", "oil", "nut", "jam", "oat", "beer", "wine", "wrap", "rice", "meat"]);

/** English words must start a word (some must be the whole word); Greek stems may sit anywhere. */
function nameHas(key, word) {
  if (!/^[a-z0-9 ]+$/.test(word)) return key.includes(word);
  return new RegExp(WHOLE_WORDS.has(word) ? `\\b${word}s?\\b` : `\\b${word}`).test(key);
}

/** A likely category for a food, from its name. */
export function guessCategory(name) {
  const key = searchKey(name);
  return CATEGORY_WORDS.find(([, words]) => words.some((word) => nameHas(key, word)))?.[0] ?? OTHER;
}

const MAX_KCAL = 20_000;
const MAX_ITEMS_PER_MEAL = 60;
const MAX_LIST = 500;
const MAX_INGREDIENTS = 60;
const MAX_DAYS = 20_000;

const FIELDS = {
  weight: { min: 2_000, max: 40_000, message: "Weight must be between 20 and 400 kg." },
  burnt: { min: 0, max: MAX_KCAL, message: "Calories burnt must be between 0 and 20.000." },
  waist: { min: 300, max: 3_000, message: "Waist must be between 30 and 300 cm." },
};

const fail = (message) => {
  throw new ValidationError(message);
};

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const newId = () => crypto.randomUUID();

const cleanId = (value) => (typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : newId());

function cleanText(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function cleanName(value, what) {
  const name = cleanText(value, 60);
  if (!name) fail(`Give ${what} a name.`);
  return name;
}

function cleanKcal(value, { allowUnknown = false } = {}) {
  if (value === null || value === undefined) {
    if (allowUnknown) return null;
    fail("Type the calories as a number.");
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_KCAL) fail("Calories must be between 0 and 20.000.");
  return value;
}

/** One line of a meal or of a meal option: what it is, how much, and its calories. */
function cleanItem(raw, options) {
  if (!isObject(raw)) fail("This entry could not be read.");
  return {
    id: cleanId(raw.id),
    name: cleanName(raw.name, "it"),
    detail: cleanText(raw.detail, 40),
    kcal: cleanKcal(raw.kcal, options),
  };
}

function cleanMeasure(field, value) {
  if (value === null || value === undefined) return null;
  const rule = FIELDS[field];
  if (!Number.isInteger(value) || value < rule.min || value > rule.max) fail(rule.message);
  return value;
}

function assertUniqueName(list, entry, what) {
  const key = entry.name.toLowerCase();
  if (list.some((other) => other.id !== entry.id && other.name.toLowerCase() === key)) {
    fail(`There is already ${what} called "${entry.name}".`);
  }
}

/** Adds the entry, or replaces the one with the same id, keeping its place in the list. */
function upsert(list, entry) {
  if (list.some((other) => other.id === entry.id)) return list.map((other) => (other.id === entry.id ? entry : other));
  if (list.length >= MAX_LIST) fail("This list is full.");
  return [...list, entry];
}

/** Gives a fresh id to any entry that repeats an earlier one's, so each can be edited on its own. */
function uniqueIds(list) {
  const seen = new Set();
  return list.map((entry) => {
    const unique = seen.has(entry.id) ? { ...entry, id: newId() } : entry;
    seen.add(unique.id);
    return unique;
  });
}

// Version 1 had recipes and no food categories; it is still read, and brought forward.
const VERSION = 2;

export function emptyState() {
  return { version: VERSION, days: {}, foods: [], options: [], programs: [] };
}

const emptyMeals = () => ({ breakfast: [], snack: [], lunch: [], dinner: [] });
const EMPTY_DAY = Object.freeze({ weight: null, burnt: null, waist: null, meals: Object.freeze(emptyMeals()) });

/** The day's record, or an empty one when nothing was logged. Never mutate the result. */
export const getDay = (state, date) => state.days[date] ?? EMPTY_DAY;

const dayIsEmpty = (day) => day.weight === null && day.burnt === null && day.waist === null
  && MEAL_KEYS.every((key) => day.meals[key].length === 0);

/** Applies `change` to one day. A day left with nothing in it is removed, so empty days cost nothing. */
function withDay(state, date, change) {
  if (!isISODate(date)) fail("That date is not valid.");
  const day = change(getDay(state, date));
  const { [date]: _removed, ...others } = state.days;
  return { ...state, days: dayIsEmpty(day) ? others : { ...others, [date]: day } };
}

function withMeal(state, date, meal, change) {
  if (!MEAL_KEYS.includes(meal)) fail("That meal does not exist.");
  return withDay(state, date, (day) => ({ ...day, meals: { ...day.meals, [meal]: change(day.meals[meal]) } }));
}

/** Sets the day's weight, calories burnt or waist. `value` null clears it. */
export function setMeasure(state, date, field, value) {
  if (!Object.hasOwn(FIELDS, field)) fail("That field does not exist.");
  const clean = cleanMeasure(field, value);
  return withDay(state, date, (day) => ({ ...day, [field]: clean }));
}

export function addMealItem(state, date, meal, item) {
  const clean = cleanItem({ ...item, id: undefined });
  return withMeal(state, date, meal, (items) => {
    if (items.length >= MAX_ITEMS_PER_MEAL) fail("This meal is full.");
    return [...items, clean];
  });
}

export function updateMealItem(state, date, meal, item) {
  const clean = cleanItem(item);
  return withMeal(state, date, meal, (items) => {
    if (!items.some((other) => other.id === clean.id)) fail("This entry is no longer there, so it could not be changed.");
    return items.map((other) => (other.id === clean.id ? clean : other));
  });
}

export function removeMealItem(state, date, meal, id) {
  return withMeal(state, date, meal, (items) => items.filter((other) => other.id !== id));
}

function cleanFood(raw) {
  if (!isObject(raw)) fail("This food could not be read.");
  const per = raw.per;
  if (typeof per !== "number" || !Number.isFinite(per) || per <= 0 || per > 100_000) fail("Type the amount the calories are for.");
  if (!UNITS.includes(raw.unit)) fail("Choose grams, millilitres or pieces.");
  const name = cleanName(raw.name, "the food");
  // No category at all means the food predates them: file it by its name. An empty one means "Other".
  const category = raw.category === undefined ? guessCategory(name) : cleanText(raw.category, 30) || OTHER;
  return { id: cleanId(raw.id), name, kcal: cleanKcal(raw.kcal), per, unit: raw.unit, category };
}

export function saveFood(state, food) {
  const clean = cleanFood(food);
  assertUniqueName(state.foods, clean, "a food");
  return { ...state, foods: upsert(state.foods, clean) };
}

export function removeFood(state, id) {
  return { ...state, foods: state.foods.filter((food) => food.id !== id) };
}

/**
 * Something eaten often at one meal, saved so it can be logged with one tap.
 * Its calories are typed, or added up from the lines it is built from.
 */
function cleanOption(raw) {
  if (!isObject(raw)) fail("This meal option could not be read.");
  if (!MEAL_KEYS.includes(raw.meal)) fail("Choose the meal this option is for.");
  const lines = Array.isArray(raw.items) ? raw.items : [];
  if (lines.length > MAX_INGREDIENTS) fail("A meal option can be built from up to 60 things.");
  const name = cleanName(raw.name, "the option");
  const items = uniqueIds(lines.map((item) => cleanItem(item)));
  const kcal = items.length ? items.reduce((total, item) => total + item.kcal, 0) : cleanKcal(raw.kcal);
  if (kcal > MAX_KCAL) fail("Calories must be between 0 and 20.000.");
  return { id: cleanId(raw.id), meal: raw.meal, name, kcal, items };
}

export function saveOption(state, option) {
  return { ...state, options: upsert(state.options, cleanOption(option)) };
}

export function removeOption(state, id) {
  return { ...state, options: state.options.filter((option) => option.id !== id) };
}

function cleanProgram(raw) {
  if (!isObject(raw)) fail("This program could not be read.");
  if (!isISODate(raw.start)) fail("Choose the day the program starts.");
  if (!Number.isInteger(raw.weeks) || raw.weeks < 1 || raw.weeks > 104) fail("A program lasts between 1 and 104 weeks.");
  return { id: cleanId(raw.id), name: cleanName(raw.name, "the program"), start: raw.start, weeks: raw.weeks };
}

/** A program only numbers the weeks. Changing or removing one never touches a logged day. */
export function saveProgram(state, program) {
  return { ...state, programs: upsert(state.programs, cleanProgram(program)) };
}

export function removeProgram(state, id) {
  return { ...state, programs: state.programs.filter((program) => program.id !== id) };
}

function cleanDay(raw) {
  if (!isObject(raw)) fail("A day in this file could not be read.");
  const meals = isObject(raw.meals) ? raw.meals : {};
  const day = { weight: cleanMeasure("weight", raw.weight), burnt: cleanMeasure("burnt", raw.burnt), waist: cleanMeasure("waist", raw.waist), meals: emptyMeals() };
  for (const key of MEAL_KEYS) {
    const items = Array.isArray(meals[key]) ? meals[key] : [];
    if (items.length > MAX_ITEMS_PER_MEAL) fail("A meal in this file is too long.");
    day.meals[key] = items.map((item) => cleanItem(item));
  }
  // Ids must be unique across the whole day, or removing one entry would remove its twin.
  const all = uniqueIds(MEAL_KEYS.flatMap((key) => day.meals[key]));
  let taken = 0;
  for (const key of MEAL_KEYS) {
    const count = day.meals[key].length;
    day.meals[key] = all.slice(taken, taken + count);
    taken += count;
  }
  return day;
}

function cleanList(raw, clean, what) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_LIST) fail(`The ${what} in this file could not be read.`);
  return uniqueIds(raw.map(clean));
}

/**
 * Rebuilds a state from data that cannot be trusted (saved storage, a backup
 * file), field by field. Anything malformed is rejected with a ValidationError.
 */
export function sanitizeState(raw) {
  if (!isObject(raw) || (raw.version !== 1 && raw.version !== VERSION)) fail("This data is not from this app, or is from a newer version of it.");
  const rawDays = isObject(raw.days) ? raw.days : {};
  const dates = Object.keys(rawDays);
  if (dates.length > MAX_DAYS) fail("This file holds too many days.");
  const days = {};
  for (const date of dates) {
    if (!isISODate(date)) fail("A date in this file could not be read.");
    const day = cleanDay(rawDays[date]);
    if (!dayIsEmpty(day)) days[date] = day;
  }
  return {
    version: VERSION,
    days,
    foods: cleanList(raw.foods, cleanFood, "foods"),
    options: cleanList(raw.options, cleanOption, "meal options"),
    programs: cleanList(raw.programs, cleanProgram, "programs"),
  };
}
