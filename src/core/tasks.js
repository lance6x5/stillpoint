/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The task list as pure functions. Each returns a new array; the array order
// is the order the user sees and the order drag-and-drop or the move buttons set.

/**
 * @typedef {object} Task
 * @property {string} id
 * @property {string} title
 * @property {number} estimate   planned work sessions; 0 means no estimate
 * @property {boolean} done
 */

export const MAX_TITLE = 120;
export const MAX_ESTIMATE = 20;

/** @param {unknown} n @returns {number} an integer from 0 to MAX_ESTIMATE */
export function clampEstimate(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 0;
  return Math.min(MAX_ESTIMATE, Math.max(0, v));
}

/**
 * @param {Task[]} tasks
 * @param {string} title
 * @param {number} estimate
 * @param {string} id   supplied by the caller, so this stays pure
 * @returns {Task[]} the list with the task appended; unchanged if the title is blank
 */
export function addTask(tasks, title, estimate, id) {
  const clean = title.trim().slice(0, MAX_TITLE);
  if (!clean) return tasks;
  return [...tasks, { id, title: clean, estimate: clampEstimate(estimate), done: false }];
}

/**
 * @param {Task[]} tasks
 * @param {string} id
 * @param {string} title
 * @returns {Task[]}
 */
export function renameTask(tasks, id, title) {
  const clean = title.trim().slice(0, MAX_TITLE);
  if (!clean) return tasks;
  return tasks.map((t) => (t.id === id ? { ...t, title: clean } : t));
}

/**
 * @param {Task[]} tasks
 * @param {string} id
 * @param {number} estimate
 * @returns {Task[]}
 */
export function setEstimate(tasks, id, estimate) {
  return tasks.map((t) => (t.id === id ? { ...t, estimate: clampEstimate(estimate) } : t));
}

/**
 * @param {Task[]} tasks
 * @param {string} id
 * @param {boolean} done
 * @returns {Task[]}
 */
export function setDone(tasks, id, done) {
  return tasks.map((t) => (t.id === id ? { ...t, done } : t));
}

/**
 * @param {Task[]} tasks
 * @param {string} id
 * @returns {Task[]}
 */
export function removeTask(tasks, id) {
  return tasks.filter((t) => t.id !== id);
}

/**
 * Moves a task to a position in the list (0 is the top). Out-of-range positions clamp.
 * @param {Task[]} tasks
 * @param {string} id
 * @param {number} toIndex
 * @returns {Task[]}
 */
export function moveTask(tasks, id, toIndex) {
  const from = tasks.findIndex((t) => t.id === id);
  if (from < 0) return tasks;
  const to = Math.min(tasks.length - 1, Math.max(0, Math.trunc(toIndex)));
  if (to === from) return tasks;
  const next = tasks.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Moves a task one place up (delta -1) or down (delta +1). At the edges, nothing changes.
 * @param {Task[]} tasks
 * @param {string} id
 * @param {number} delta
 * @returns {Task[]}
 */
export function moveBy(tasks, id, delta) {
  const from = tasks.findIndex((t) => t.id === id);
  return from < 0 ? tasks : moveTask(tasks, id, from + delta);
}

/**
 * Where a dragged row lands, given the vertical midpoints of every row in the
 * list (top to bottom) and the pointer's Y position: the number of rows whose
 * midpoint is above the pointer.
 * @param {number[]} midpoints
 * @param {number} y
 * @returns {number}
 */
export function dropIndex(midpoints, y) {
  let n = 0;
  for (const m of midpoints) if (m < y) n++;
  return Math.min(midpoints.length - 1, Math.max(0, n));
}
