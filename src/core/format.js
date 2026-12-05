/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Display helpers. Pure.

/**
 * Minutes and seconds for the countdown. Rounds up, so a timer that has 0.4s
 * left shows 00:01 and only reads 00:00 once the phase has ended.
 * @param {number} ms
 * @returns {string}
 */
export function mmss(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * @param {number} n
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Focus time as "45 min" or "2 h 5 min".
 * @param {number} minutes
 * @returns {string}
 */
export function focusTime(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}
