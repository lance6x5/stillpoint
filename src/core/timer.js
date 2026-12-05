/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The focus timer as a pure state machine. Nothing here reads the clock:
// every function takes `now` (epoch ms), so tests can drive time directly.
// While running, the state stores `endsAt`, a timestamp, so the remaining time
// is always computed from the wall clock (correct in background tabs and
// after a reload), never from counting timer ticks.

/** @typedef {"work" | "break"} Phase */
/** @typedef {"idle" | "running" | "paused"} Status */

/**
 * @typedef {object} Settings
 * @property {number} workMin
 * @property {number} breakMin
 * @property {number} longBreakMin
 * @property {number} longEvery     a long break after this many work sessions
 * @property {boolean} autoAdvance  start the next phase by itself
 * @property {boolean} sound        play a soft chime when a phase ends
 * @property {boolean} notify       notify when the tab is in the background
 */

/**
 * @typedef {object} TimerState
 * @property {Phase} phase
 * @property {boolean} long         the current break is a long break
 * @property {Status} status
 * @property {number} remainingMs   time left while idle or paused
 * @property {number} endsAt        epoch ms when the running phase ends (0 otherwise)
 * @property {number} completed     work sessions finished since the last long break
 * @property {string | null} taskId task the current or next work session is attached to
 */

/**
 * @typedef {{ type: "work-completed", at: number, minutes: number, taskId: string | null }
 *   | { type: "break-completed", at: number, long: boolean }} TimerEvent
 */

/** Presets are the work and break lengths only; the long break comes from settings. */
export const PRESETS = [
  { id: "25-5", workMin: 25, breakMin: 5 },
  { id: "50-10", workMin: 50, breakMin: 10 },
  { id: "90-20", workMin: 90, breakMin: 20 },
];

/** @type {Settings} */
export const DEFAULT_SETTINGS = {
  workMin: 25,
  breakMin: 5,
  longBreakMin: 15,
  longEvery: 4,
  autoAdvance: false,
  sound: true,
  notify: false,
};

/** Safety valve for catching up after a long sleep. */
const MAX_CATCH_UP = 100_000;

/**
 * @param {Settings} settings
 * @param {Phase} phase
 * @param {boolean} long
 * @returns {number} length in milliseconds
 */
export function phaseMs(settings, phase, long) {
  const min = phase === "work" ? settings.workMin : long ? settings.longBreakMin : settings.breakMin;
  return min * 60_000;
}

/**
 * @param {Settings} settings
 * @returns {TimerState}
 */
export function createTimer(settings) {
  return {
    phase: "work",
    long: false,
    status: "idle",
    remainingMs: phaseMs(settings, "work", false),
    endsAt: 0,
    completed: 0,
    taskId: null,
  };
}

/**
 * @param {TimerState} s
 * @param {number} now
 * @returns {number}
 */
export function remainingAt(s, now) {
  return s.status === "running" ? Math.max(0, s.endsAt - now) : s.remainingMs;
}

/**
 * Starts an idle phase or resumes a paused one.
 * @param {TimerState} s
 * @param {number} now
 * @returns {TimerState}
 */
export function start(s, now) {
  if (s.status !== "idle" && s.status !== "paused") return s;
  return { ...s, status: "running", endsAt: now + s.remainingMs };
}

/**
 * @param {TimerState} s
 * @param {number} now
 * @returns {TimerState}
 */
export function pause(s, now) {
  if (s.status !== "running") return s;
  return { ...s, status: "paused", remainingMs: Math.max(0, s.endsAt - now), endsAt: 0 };
}

/**
 * @param {TimerState} s
 * @param {number} now
 * @returns {TimerState}
 */
export function toggle(s, now) {
  return s.status === "running" ? pause(s, now) : start(s, now);
}

/**
 * Puts the timer on a phase. `startAt` is the epoch ms it starts running at,
 * or null to leave it idle until the user starts it.
 * @param {TimerState} s
 * @param {Settings} settings
 * @param {Phase} phase
 * @param {boolean} long
 * @param {number | null} startAt
 * @returns {TimerState}
 */
function begin(s, settings, phase, long, startAt) {
  const ms = phaseMs(settings, phase, long);
  if (startAt === null) return { ...s, phase, long, status: "idle", remainingMs: ms, endsAt: 0 };
  return { ...s, phase, long, status: "running", remainingMs: ms, endsAt: startAt + ms };
}

/**
 * Advances the state to `now`. Completes every phase whose end time has passed.
 * A finished work session counts toward the long-break cadence; the next break
 * is long when `longEvery` sessions have finished since the last long break.
 * With autoAdvance on, the next phase starts at the moment the previous one
 * ended, so a tab that slept through two sessions records both.
 * @param {TimerState} s
 * @param {Settings} settings
 * @param {number} now
 * @returns {{ state: TimerState, events: TimerEvent[] }}
 */
export function tick(s, settings, now) {
  /** @type {TimerEvent[]} */
  const events = [];
  let cur = s;
  let guard = 0;
  while (cur.status === "running" && now >= cur.endsAt && guard++ < MAX_CATCH_UP) {
    const endedAt = cur.endsAt;
    const next = settings.autoAdvance ? endedAt : null;
    if (cur.phase === "work") {
      events.push({ type: "work-completed", at: endedAt, minutes: settings.workMin, taskId: cur.taskId });
      const completed = cur.completed + 1;
      const longBreak = completed >= settings.longEvery;
      cur = begin({ ...cur, completed: longBreak ? 0 : completed }, settings, "break", longBreak, next);
    } else {
      events.push({ type: "break-completed", at: endedAt, long: cur.long });
      cur = begin(cur, settings, "work", false, next);
    }
  }
  return { state: cur, events };
}

/**
 * Ends the current phase early and moves to the other phase. Skipped work is
 * not counted, and the break that follows is a short one. Keeps running if it was.
 * @param {TimerState} s
 * @param {Settings} settings
 * @param {number} now
 * @returns {TimerState}
 */
export function skip(s, settings, now) {
  const phase = s.phase === "work" ? "break" : "work";
  return begin(s, settings, phase, false, s.status === "running" ? now : null);
}

/**
 * Back to an idle work session at full length. Keeps the selected task.
 * @param {TimerState} s
 * @param {Settings} settings
 * @returns {TimerState}
 */
export function reset(s, settings) {
  return { ...s, phase: "work", long: false, status: "idle", remainingMs: phaseMs(settings, "work", false), endsAt: 0 };
}

/**
 * Applies new lengths to an idle phase. A running or paused phase keeps its
 * own length and picks up the new one when the next phase starts.
 * @param {TimerState} s
 * @param {Settings} settings
 * @returns {TimerState}
 */
export function retarget(s, settings) {
  if (s.status !== "idle") return s;
  return { ...s, remainingMs: phaseMs(settings, s.phase, s.long) };
}

/**
 * Attaches the next work session to a task. Locked while a work session is
 * running or paused, so a session always counts toward the task it started on.
 * @param {TimerState} s
 * @param {string | null} taskId
 * @returns {TimerState}
 */
export function selectTask(s, taskId) {
  if (s.phase === "work" && s.status !== "idle") return s;
  return { ...s, taskId };
}

/**
 * The preset whose work and break lengths match, or "custom".
 * @param {Settings} settings
 * @returns {string}
 */
export function presetOf(settings) {
  const p = PRESETS.find((x) => x.workMin === settings.workMin && x.breakMin === settings.breakMin);
  return p ? p.id : "custom";
}
