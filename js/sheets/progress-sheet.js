// The progress sheet, opened from the round button in the middle of the tab bar:
// how far into the program, the average daily deficit, and what it has added up to.

import { KCAL_PER_KG_FAT, progress } from "../calc.js";
import { fmtCm, fmtDate, fmtDayMonth, fmtInt, fmtKg, fmtSigned, todayISO } from "../format.js";
import { getPref, getState, setPref } from "../store.js";
import { esc } from "../ui/dom.js";
import { segmented } from "../ui/parts.js";
import { openSheet, refreshSheet } from "../ui/sheet.js";

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

/** A ring filled to `share` (0 to 1). Its geometry is in SVG attributes, as the page's rules ask. */
function ring(share, top, bottom) {
  const filled = Math.max(0, Math.min(1, share)) * 100;
  return `
    <div class="ring">
      <svg class="ring__svg" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="ring__track" cx="60" cy="60" r="52" fill="none"/>
        ${filled > 0 ? `<circle class="ring__fill" cx="60" cy="60" r="52" fill="none" pathLength="100" stroke-dasharray="${filled.toFixed(2)} 200" transform="rotate(-90 60 60)"/>` : ""}
      </svg>
      <div class="ring__text"><span class="ring__top num">${top}</span><span class="ring__bottom">${bottom}</span></div>
    </div>`;
}

/** A whole number that counts up when the sheet opens. */
const counted = (value) => `<span class="num" data-count="${value}">${fmtInt(value)}</span>`;

const tile = (label, value, note = "") => `
  <div class="tile">
    <span class="tile__label">${label}</span>
    <span class="tile__value">${value}</span>
    ${note ? `<span class="tile__note">${note}</span>` : ""}
  </div>`;

const blank = '<span class="tile__blank">–</span>';

function body(p, choices, scope) {
  const hero = p.avgDeficit === null
    ? '<div class="hero__mark mark mark--deficit is-empty"><span class="mark__label">Average daily deficit</span></div><p class="hero__note">A day counts once it has both food and calories burnt.</p>'
    : `<div class="hero__mark mark ${p.avgDeficit < 0 ? "mark--surplus" : "mark--deficit"}">
        <span class="mark__label">Average daily ${p.avgDeficit < 0 ? "surplus" : "deficit"}</span>
        <span class="mark__value">${counted(Math.abs(p.avgDeficit))}</span>
      </div>
      <p class="hero__note">Over ${plural(p.daysCounted, "counted day", "counted days")}. ${fmtInt(p.avgIntake)} eaten and ${fmtInt(p.avgBurnt)} burnt on an average day.</p>`;

  const dayRing = p.totalDays
    ? ring(p.dayNumber / p.totalDays, `Day ${fmtInt(p.dayNumber)}`, `of ${fmtInt(p.totalDays)}`)
    : ring(1, `Day ${fmtInt(p.dayNumber)}`, `since ${fmtDayMonth(p.from)}`);

  const since = (first) => `since ${fmtDayMonth(first.date)}`;
  const tiles = [
    tile("Total deficit", p.totalDeficit === null ? blank : `${counted(p.totalDeficit)} <small>kcal</small>`,
      p.fat === null ? "" : `About ${fmtKg(Math.abs(p.fat))} kg of fat ${p.fat < 0 ? "gained" : "lost"}`),
    tile("Days in deficit", p.daysCounted ? `<span class="num">${p.daysInDeficit}</span> <small>of ${p.daysCounted}</small>` : blank,
      p.daysCounted ? `${Math.round((p.daysInDeficit / p.daysCounted) * 100)}% of counted days` : ""),
    tile("Weight", p.weightLast ? `<span class="num">${fmtKg(p.weightLast.weight)}</span> <small>kg</small>` : blank,
      p.weightChange === null ? (p.weightLast ? `One weigh-in, on ${fmtDayMonth(p.weightLast.date)}` : "") : `${fmtSigned(fmtKg(p.weightChange), p.weightChange)} kg ${since(p.weightFirst)}`),
    tile("Weight per week", p.weightPerWeek === null ? blank : `<span class="num">${fmtSigned(fmtKg(p.weightPerWeek), p.weightPerWeek)}</span> <small>kg</small>`,
      p.weightPerWeek === null ? "Needs weigh-ins a week apart" : "Between first and last weigh-in"),
    tile("Waist", p.waistLast ? `<span class="num">${fmtCm(p.waistLast.waist)}</span> <small>cm</small>` : blank,
      p.waistChange === null ? (p.waistLast ? `One measure, on ${fmtDayMonth(p.waistLast.date)}` : "") : `${fmtSigned(fmtCm(p.waistChange), p.waistChange)} cm ${since(p.waistFirst)}`),
    tile("Logging streak", `${counted(p.streak)} <small>${p.streak === 1 ? "day" : "days"}</small>`, "Days in a row with food logged"),
  ];
  if (p.totalDays) {
    tiles.push(tile("Days left", p.daysLeft ? `${counted(p.daysLeft)}` : '<span class="num">0</span>', p.daysLeft ? `Ends ${fmtDate(p.end)}` : (p.end === todayISO() ? "Ends today" : `Ended ${fmtDate(p.end)}`)));
    tiles.push(tile("At this pace", p.projectedFat === null ? blank : `<span class="num">${fmtKg(Math.abs(p.projectedFat))}</span> <small>kg</small>`,
      p.projectedFat === null ? "" : `Of fat ${p.projectedFat < 0 ? "gained" : "lost"} by the end`));
  }

  return `
    ${choices.length > 1 ? segmented("scope", choices, scope, "Period") : ""}
    <div class="hero">
      ${dayRing}
      <div class="hero__side">
        <p class="hero__title">${p.program ? `${esc(p.program.name)}, week ${p.week} of ${p.program.weeks}` : "Everything you logged"}</p>
        ${hero}
      </div>
    </div>
    <div class="tiles">${tiles.join("")}</div>
    <p class="hint">The fat figures are estimates: a kilo of body fat is taken as ${fmtInt(KCAL_PER_KG_FAT)} kcal.</p>`;
}

/** Runs each `data-count` figure up from zero. Skipped when the phone asks for less motion. */
function countUp(sheetEl) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const figures = [...sheetEl.querySelectorAll("[data-count]")].map((el) => ({ el, to: Number(el.dataset.count) }));
  const start = performance.now();
  const length = 700;
  const step = (now) => {
    const t = Math.min(1, (now - start) / length);
    const eased = 1 - (1 - t) ** 3;
    for (const { el, to } of figures) el.textContent = fmtInt(Math.round(to * eased));
    if (t < 1 && sheetEl.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function openProgress() {
  let first = true;
  openSheet({
    title: "Progress",
    tall: true,
    render: () => {
      const state = getState();
      const today = todayISO();
      const inProgram = progress(state, today, "program");
      const choices = inProgram.program ? [{ value: "program", label: inProgram.program.name }, { value: "all", label: "Everything" }] : [];
      const scope = inProgram.program && getPref("progressScope", "program") === "all" ? "all" : "program";
      return `<div class="progress${first ? " is-opening" : ""}">${body(scope === "all" ? progress(state, today, "all") : inProgram, choices, scope)}</div>`;
    },
    onMount: (sheetEl) => {
      if (first) countUp(sheetEl);
      first = false;
    },
    actions: {
      scope: (el) => {
        setPref("progressScope", el.dataset.id);
        refreshSheet();
      },
    },
  });
}
