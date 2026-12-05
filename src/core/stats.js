/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Stats from the session log. Pure: pass `now` and, for tests, a day function.
import { addDays, dayKeyOf, daysBetween, weekStartOf } from "./dates.js";

/**
 * @typedef {object} SessionRecord
 * @property {number} at          epoch ms the work session completed
 * @property {number} minutes
 * @property {string | null} taskId
 */

/**
 * @typedef {object} DayCount
 * @property {string} day   "YYYY-MM-DD"
 * @property {number} sessions
 * @property {number} minutes
 */

/**
 * @typedef {object} Summary
 * @property {number} sessionsToday
 * @property {number} sessionsWeek     Monday to today
 * @property {number} minutesToday
 * @property {number} minutesWeek
 * @property {number} streakCurrent    days in a row with a session, ending today or yesterday
 * @property {number} streakBest
 * @property {number} totalSessions
 * @property {DayCount[]} last14       oldest first, ending today
 */

/**
 * @param {SessionRecord[]} log
 * @param {number} now
 * @param {(ms: number) => string} [dayOf]
 * @returns {Summary}
 */
export function summarize(log, now, dayOf = dayKeyOf) {
  /** @type {Map<string, { sessions: number, minutes: number }>} */
  const perDay = new Map();
  for (const r of log) {
    const day = dayOf(r.at);
    const cur = perDay.get(day) ?? { sessions: 0, minutes: 0 };
    cur.sessions += 1;
    cur.minutes += r.minutes;
    perDay.set(day, cur);
  }
  const today = dayOf(now);
  const weekStart = weekStartOf(today);
  const todays = perDay.get(today) ?? { sessions: 0, minutes: 0 };

  let sessionsWeek = 0;
  let minutesWeek = 0;
  for (const [day, v] of perDay) {
    if (day >= weekStart && day <= today) {
      sessionsWeek += v.sessions;
      minutesWeek += v.minutes;
    }
  }

  // The streak is still alive today even before a session is finished, so it
  // counts back from yesterday in that case.
  let cursor = perDay.has(today) ? today : addDays(today, -1);
  let streakCurrent = 0;
  while (perDay.has(cursor)) {
    streakCurrent++;
    cursor = addDays(cursor, -1);
  }

  const days = [...perDay.keys()].sort();
  let streakBest = 0;
  let run = 0;
  let prev = "";
  for (const day of days) {
    run = prev && daysBetween(prev, day) === 1 ? run + 1 : 1;
    streakBest = Math.max(streakBest, run);
    prev = day;
  }

  /** @type {DayCount[]} */
  const last14 = [];
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    const v = perDay.get(day);
    last14.push({ day, sessions: v?.sessions ?? 0, minutes: v?.minutes ?? 0 });
  }

  return {
    sessionsToday: todays.sessions,
    sessionsWeek,
    minutesToday: todays.minutes,
    minutesWeek,
    streakCurrent,
    streakBest,
    totalSessions: log.length,
    last14,
  };
}

/**
 * Completed sessions per task id.
 * @param {SessionRecord[]} log
 * @returns {Map<string, number>}
 */
export function sessionsByTask(log) {
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const r of log) if (r.taskId) out.set(r.taskId, (out.get(r.taskId) ?? 0) + 1);
  return out;
}
