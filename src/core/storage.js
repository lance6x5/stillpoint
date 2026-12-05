/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Saved data in one localStorage entry. Everything read back is checked and
// repaired here, so a damaged or older entry never breaks the app.
import { DEFAULT_SETTINGS, createTimer, phaseMs } from "./timer.js";

/** @typedef {import("./timer.js").Settings} Settings */
/** @typedef {import("./timer.js").TimerState} TimerState */
/** @typedef {import("./tasks.js").Task} Task */
/** @typedef {import("./stats.js").SessionRecord} SessionRecord */

/**
 * @typedef {object} AppData
 * @property {1} version
 * @property {Settings} settings
 * @property {Task[]} tasks
 * @property {SessionRecord[]} log
 * @property {TimerState} timer
 * @property {"light" | "dark" | null} theme   null follows the system setting
 */

/**
 * @typedef {object} KeyValueStore
 * @property {(key: string) => string | null} getItem
 * @property {(key: string, value: string) => void} setItem
 */

export const STORAGE_KEY = "stillpoint.v1";
export const LOG_LIMIT = 2000;
export const TASK_LIMIT = 300;

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isObj(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 */
export function clampInt(v, min, max, fallback) {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * @param {unknown} raw
 * @returns {Settings}
 */
export function sanitizeSettings(raw) {
  const r = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  return {
    workMin: clampInt(r.workMin, 1, 240, d.workMin),
    breakMin: clampInt(r.breakMin, 1, 120, d.breakMin),
    longBreakMin: clampInt(r.longBreakMin, 1, 120, d.longBreakMin),
    longEvery: clampInt(r.longEvery, 1, 12, d.longEvery),
    autoAdvance: typeof r.autoAdvance === "boolean" ? r.autoAdvance : d.autoAdvance,
    sound: typeof r.sound === "boolean" ? r.sound : d.sound,
    notify: typeof r.notify === "boolean" ? r.notify : d.notify,
  };
}

/**
 * @param {unknown} raw
 * @returns {Task[]}
 */
export function sanitizeTasks(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {Task[]} */
  const out = [];
  for (const item of raw) {
    if (!isObj(item) || typeof item.id !== "string" || item.id === "" || item.id.length > 64) continue;
    if (seen.has(item.id) || typeof item.title !== "string") continue;
    const title = item.title.trim().slice(0, 120);
    if (!title) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      title,
      estimate: clampInt(item.estimate, 0, 20, 0),
      done: item.done === true,
    });
    if (out.length >= TASK_LIMIT) break;
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {SessionRecord[]}
 */
export function sanitizeLog(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {SessionRecord[]} */
  const out = [];
  for (const item of raw) {
    if (!isObj(item) || typeof item.at !== "number" || !Number.isFinite(item.at) || item.at <= 0) continue;
    out.push({
      at: item.at,
      minutes: clampInt(item.minutes, 1, 600, 25),
      taskId: typeof item.taskId === "string" ? item.taskId : null,
    });
  }
  return out.slice(-LOG_LIMIT);
}

/**
 * A running timer whose end time is in the past is completed by the app's
 * first tick, not here. Here we only keep the shape valid.
 * @param {unknown} raw
 * @param {Settings} settings
 * @param {Set<string>} taskIds
 * @returns {TimerState}
 */
export function sanitizeTimer(raw, settings, taskIds) {
  const base = createTimer(settings);
  if (!isObj(raw)) return base;
  const phase = raw.phase === "break" ? "break" : "work";
  const long = phase === "break" && raw.long === true;
  const max = phaseMs(settings, phase, long);
  const remainingMs =
    typeof raw.remainingMs === "number" && Number.isFinite(raw.remainingMs)
      ? Math.min(max, Math.max(0, raw.remainingMs))
      : max;
  /** @type {import("./timer.js").Status} */
  let status = raw.status === "running" || raw.status === "paused" ? raw.status : "idle";
  const endsAt = typeof raw.endsAt === "number" && Number.isFinite(raw.endsAt) ? raw.endsAt : 0;
  if (status === "running" && endsAt <= 0) status = "idle";
  return {
    phase,
    long,
    status,
    remainingMs,
    endsAt: status === "running" ? endsAt : 0,
    completed: clampInt(raw.completed, 0, 1000, 0),
    taskId: typeof raw.taskId === "string" && taskIds.has(raw.taskId) ? raw.taskId : null,
  };
}

/** @returns {AppData} */
export function createData() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    tasks: [],
    log: [],
    timer: createTimer(DEFAULT_SETTINGS),
    theme: null,
  };
}

/**
 * Turns any parsed value into valid app data. Unknown keys are dropped.
 * @param {unknown} raw
 * @returns {AppData}
 */
export function migrate(raw) {
  const r = isObj(raw) ? raw : {};
  const settings = sanitizeSettings(r.settings);
  const tasks = sanitizeTasks(r.tasks);
  const taskIds = new Set(tasks.map((t) => t.id));
  const theme = r.theme === "light" || r.theme === "dark" ? r.theme : null;
  return {
    version: 1,
    settings,
    tasks,
    log: sanitizeLog(r.log),
    timer: sanitizeTimer(r.timer, settings, taskIds),
    theme,
  };
}

/**
 * @param {string} text
 * @returns {AppData}
 */
export function parseData(text) {
  try {
    return migrate(JSON.parse(text));
  } catch {
    return createData();
  }
}

/**
 * @param {KeyValueStore} store
 * @returns {AppData}
 */
export function loadData(store) {
  try {
    const text = store.getItem(STORAGE_KEY);
    return text === null ? createData() : parseData(text);
  } catch {
    return createData();
  }
}

/**
 * Throws if the browser refuses to store (quota, private mode). Callers catch.
 * @param {KeyValueStore} store
 * @param {AppData} data
 */
export function saveData(store, data) {
  store.setItem(STORAGE_KEY, JSON.stringify(data));
}
