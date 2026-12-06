/**
 * Center a thumbnail inside its strip by scrolling the strip horizontally only;
 * the page never moves (scrollIntoView would also scroll the page up to the
 * strip). Uses screen positions, so it works the same in RTL.
 */
export function centerThumb(strip, selector) {
  const thumb = strip?.querySelector(selector);
  if (!thumb) return;
  const s = strip.getBoundingClientRect();
  const t = thumb.getBoundingClientRect();
  const delta = t.left + t.width / 2 - (s.left + s.width / 2);
  if (Math.abs(delta) > 1) strip.scrollBy({ left: delta, behavior: "smooth" });
}
