// Dates and numbers, formatted the Greek/European way: 1.850 kcal, 82,4 kg.
// Dates are ISO strings (YYYY-MM-DD) and all date math runs in UTC, so a
// daylight-saving change can never shift a day.

const DAY_MS = 86_400_000;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function toUTC(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = toUTC(value);
  return Number.isFinite(ms) && fromUTC(ms) === value;
}

/** Today's date on this device, in local time. */
export function todayISO(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const addDays = (iso, count) => fromUTC(toUTC(iso) + count * DAY_MS);

/** Whole days from `earlier` to `later` (negative when `later` comes first). */
export const diffDays = (later, earlier) => Math.round((toUTC(later) - toUTC(earlier)) / DAY_MS);

/** Monday = 0 … Sunday = 6. */
export const weekdayIndex = (iso) => (new Date(toUTC(iso)).getUTCDay() + 6) % 7;

export const mondayOf = (iso) => addDays(iso, -weekdayIndex(iso));

const parts = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
};

/** "3/8", the way the days were dated on paper. */
export function fmtDayMonth(iso) {
  const { m, d } = parts(iso);
  return `${d}/${m}`;
}

/** "Monday 3 August". */
export function fmtLongDate(iso) {
  const { m, d } = parts(iso);
  return `${WEEKDAYS[weekdayIndex(iso)]} ${d} ${MONTHS_LONG[m - 1]}`;
}

/** "3 Aug 2026". */
export function fmtDate(iso) {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The Monday-to-Sunday span of a week: "3–9 Aug 2026" or "31 Aug – 6 Sep 2026". */
export function fmtWeekRange(monday) {
  const a = parts(monday);
  const b = parts(addDays(monday, 6));
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d}–${b.d} ${MONTHS[a.m - 1]} ${a.y}`;
}

/** A whole number with full stops for thousands: 1.850. Negative numbers use a real minus sign. */
export function fmtInt(value) {
  const n = Math.round(value);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return n < 0 ? `−${digits}` : digits;
}

/** A stored whole number shown as a decimal: fmtScaled(8240, 100, 1, 2) is "82,4". */
export function fmtScaled(value, scale, minDecimals, maxDecimals) {
  const sign = value < 0 ? "−" : "";
  let text = (Math.abs(value) / scale).toFixed(maxDecimals);
  if (maxDecimals > minDecimals) {
    const keep = text.indexOf(".") + 1 + minDecimals;
    let end = text.length;
    while (end > keep && text[end - 1] === "0") end -= 1;
    text = text.slice(0, end);
    if (text.endsWith(".")) text = text.slice(0, -1);
  }
  return sign + text.replace(".", ",");
}

/** Weight is stored in hundredths of a kilo: 8240 is "82,4". */
export const fmtKg = (hundredths) => fmtScaled(hundredths, 100, 1, 2);

/** Waist is stored in millimetres: 845 is "84,5". */
export const fmtCm = (mm) => fmtScaled(mm, 10, 0, 1);

/** A change with its sign always shown: "+0,6" or "−0,6". */
export function fmtSigned(text, value) {
  return value > 0 ? `+${text}` : text;
}

/** An amount of food: 62.5 is "62,5", 100 is "100". */
export function fmtQty(value) {
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

/** Reads a typed decimal ("82,4" or "82.4") into a whole number at the given scale, or null. */
export function parseScaled(text, scale) {
  const clean = String(text ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  return Math.round(Number(clean) * scale);
}

/** Reads typed calories. A full stop is a thousands mark here ("1.850" is 1850); a comma is a decimal. */
export function parseKcal(text) {
  const clean = String(text ?? "").trim().replace(/[.\s]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  return Math.round(Number(clean));
}

/** Reads a typed amount of food ("62,5") as a positive number, or null. */
export function parseQty(text) {
  const clean = String(text ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 ? n : null;
}

/** Lower case with accents removed, so "γιαουρτι" finds "Γιαούρτι". */
export function searchKey(text) {
  return String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ").trim();
}
