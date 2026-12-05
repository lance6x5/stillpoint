/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Calendar days as "YYYY-MM-DD" strings in the user's local calendar. Day
// arithmetic works on the calendar fields in UTC, so adding or counting days
// never depends on hours, time zones or daylight saving changes.

/**
 * @param {number} y
 * @param {number} m  1-12
 * @param {number} d
 * @returns {string}
 */
export function keyFromParts(y, m, d) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * The local calendar day containing an instant.
 * @param {number} ms
 * @returns {string}
 */
export function dayKeyOf(ms) {
  const d = new Date(ms);
  return keyFromParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * @param {string} key
 * @returns {[number, number, number]}
 */
export function partsOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  return [y, m, d];
}

/**
 * @param {string} key
 * @param {number} n  whole days, negative to go back
 * @returns {string}
 */
export function addDays(key, n) {
  const [y, m, d] = partsOf(key);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return keyFromParts(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Whole calendar days from a to b (b - a).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function daysBetween(a, b) {
  const [ay, am, ad] = partsOf(a);
  const [by, bm, bd] = partsOf(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/**
 * The Monday of the week that contains the day.
 * @param {string} key
 * @returns {string}
 */
export function weekStartOf(key) {
  const [y, m, d] = partsOf(key);
  const sundayFirst = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(key, -((sundayFirst + 6) % 7));
}
