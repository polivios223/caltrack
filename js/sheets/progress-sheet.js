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
      <div class="ring__text"><span class="ring__top">${top}</span><span class="ring__bottom">${bottom}</span></div>
    </div>`;
}

const tile = (label, value, note = "") => `
  <div class="tile">
    <span class="tile__label">${label}</span>
    <span class="tile__value">${value}</span>
    ${note ? `<span class="tile__note">${note}</span>` : ""}
  </div>`;

// Nothing to show yet: a dash, never a zero.
const blank = '<span class="tile__blank">–</span>';
const figure = (text, unit = "") => `<span class="num">${text}</span>${unit ? ` ${unit}` : ""}`;

function body(p, choices, scope) {
  const surplus = p.avgDeficit !== null && p.avgDeficit < 0;
  const hero = p.avgDeficit === null
    ? `<div class="strip hero__strip is-empty"><span class="strip__label">Average daily deficit</span><span class="hero__figure">–</span></div>
       <p class="hero__note">A day counts once it has both food and calories burnt.</p>`
    : `<div class="strip hero__strip">
        <span class="strip__label">Average daily ${surplus ? "surplus" : "deficit"}</span>
        <span class="hero__figure num">${fmtInt(Math.abs(p.avgDeficit))} kcal</span>
      </div>
      <p class="hero__note">${plural(p.daysCounted, "day", "days")} counted</p>
      <p class="hero__row"><span>Average intake</span><span class="num">${fmtInt(p.avgIntake)} kcal</span></p>
      <p class="hero__row"><span>Average burnt</span><span class="num">${fmtInt(p.avgBurnt)} kcal</span></p>`;

  const dayRing = p.totalDays
    ? ring(p.dayNumber / p.totalDays, `Day ${fmtInt(p.dayNumber)}`, `of ${fmtInt(p.totalDays)}`)
    : ring(1, `Day ${fmtInt(p.dayNumber)}`, `Since ${fmtDayMonth(p.from)}`);

  const since = (first) => `since ${fmtDayMonth(first.date)}`;
  const totalSurplus = p.totalDeficit !== null && p.totalDeficit < 0;
  const tiles = [
    tile(totalSurplus ? "Total surplus" : "Total deficit", p.totalDeficit === null ? blank : figure(fmtInt(Math.abs(p.totalDeficit)), "kcal"),
      p.fat === null ? "" : `Estimate: about ${fmtKg(Math.abs(p.fat))} kg of fat ${p.fat < 0 ? "gained" : "lost"}`),
    tile("Days in deficit", p.daysCounted ? figure(`${p.daysInDeficit} of ${p.daysCounted}`) : blank,
      p.daysCounted ? `${Math.round((p.daysInDeficit / p.daysCounted) * 100)}% of counted days` : ""),
    tile("Weight", p.weightLast ? figure(fmtKg(p.weightLast.weight), "kg") : blank,
      p.weightChange === null ? (p.weightLast ? `One weigh-in, on ${fmtDayMonth(p.weightLast.date)}` : "") : `${fmtSigned(fmtKg(p.weightChange), p.weightChange)} kg ${since(p.weightFirst)}`),
    tile("Weight per week", p.weightPerWeek === null ? blank : figure(fmtSigned(fmtKg(p.weightPerWeek), p.weightPerWeek), "kg"),
      p.weightPerWeek === null ? "Needs weigh-ins a week apart" : "Between first and last weigh-in"),
    tile("Waist", p.waistLast ? figure(fmtCm(p.waistLast.waist), "cm") : blank,
      p.waistChange === null ? (p.waistLast ? `One measure, on ${fmtDayMonth(p.waistLast.date)}` : "") : `${fmtSigned(fmtCm(p.waistChange), p.waistChange)} cm ${since(p.waistFirst)}`),
    tile("Logging streak", figure(fmtInt(p.streak), p.streak === 1 ? "day" : "days"), "Days in a row with food logged"),
  ];
  if (p.totalDays) {
    tiles.push(tile("Days left", figure(fmtInt(p.daysLeft ?? 0)), p.daysLeft ? `Ends ${fmtDate(p.end)}` : (p.end === todayISO() ? "Ends today" : `Ended ${fmtDate(p.end)}`)));
    tiles.push(tile("At this pace", p.projectedFat === null ? blank : figure(fmtKg(Math.abs(p.projectedFat)), "kg"),
      p.projectedFat === null ? "" : `Estimate: fat ${p.projectedFat < 0 ? "gained" : "lost"} by the end`));
  }

  return `
    ${choices.length > 1 ? segmented("scope", choices, scope, "Period") : ""}
    <div class="hero">
      ${dayRing}
      <div class="hero__side">
        <p class="hero__title">${p.program ? `${esc(p.program.name)}, week ${p.week} of ${p.program.weeks}` : "Everything logged"}</p>
        ${hero}
      </div>
    </div>
    <div class="tiles">${tiles.join("")}</div>
    <p class="hint progress__foot">Based on what you recorded. The fat figures are estimates: a kilo of body fat is taken as ${fmtInt(KCAL_PER_KG_FAT)} kcal.</p>`;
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
    onMount: () => {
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
