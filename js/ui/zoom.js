// The picture that moves when the app zooms between a screen and a wider or closer one.
// The screen being left is copied, pinned to the glass, and shrunk or grown around one
// point while the new screen fades in beneath it. The new screen itself is never scaled
// while it finds its scroll position, so it always lands where it should.

const GHOST_MS = 380;
let ghost = null;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where an element's centre is on the screen. */
export function centreOf(el) {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function clear() {
  ghost?.remove();
  ghost = null;
}

/**
 * Copies the screen as it looks now, before it is redrawn. The copy cannot be touched,
 * focused or read aloud. Returns nothing when the user asked for less motion.
 */
export function snapshot(viewEl) {
  clear();
  if (still()) return null;
  // The copy keeps any squeeze a pinch has given the screen, so the motion carries on from it.
  const copy = viewEl.cloneNode(true);
  viewEl.style.transform = "";
  const box = viewEl.getBoundingClientRect();
  copy.removeAttribute("id");
  for (const el of copy.querySelectorAll("[id]")) el.removeAttribute("id");
  copy.className = "view";
  // Set through the style object, which the content policy allows.
  copy.style.left = `${box.left}px`;
  copy.style.top = `${box.top}px`;
  copy.style.width = `${box.width}px`;
  const frame = document.createElement("div");
  frame.className = "view-ghost";
  frame.inert = true;
  frame.setAttribute("aria-hidden", "true");
  frame.append(copy);
  return frame;
}

/** Plays the copy away: "zoom-out" shrinks it into `point`, "zoom-in" grows it out of it. */
export function play(frame, direction, point, viewEl) {
  if (!frame) return;
  frame.style.transformOrigin = `${Math.round(point.x)}px ${Math.round(point.y)}px`;
  frame.classList.add(`view-ghost--${direction}`);
  viewEl.after(frame);
  ghost = frame;
  setTimeout(() => {
    if (ghost === frame) clear();
  }, GHOST_MS);
}
