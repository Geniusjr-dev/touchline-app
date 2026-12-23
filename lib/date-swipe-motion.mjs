export const DATE_SWIPE_SETTLE_MS = 220;

export function dateSwipeAxis(dx, dy) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) < 9) return null;
  if (x >= y * 1.35) return "horizontal";
  if (y >= x) return "vertical";
  return null;
}

export function dateSwipeOffset(dx, width) {
  return Math.max(-width, Math.min(width, dx));
}

export function dateSwipeDirection(dx) {
  return dx < 0 ? 1 : -1;
}

export function dateSwipeShouldCommit(dx, dy) {
  return Math.abs(dx) >= 52 && Math.abs(dx) >= Math.abs(dy) * 1.35;
}
