/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Stats aggregation, streaks across midnight, and day arithmetic across month,
// year and daylight-saving boundaries (day keys never use 24-hour arithmetic).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dayKeyOf, daysBetween, keyFromParts, weekStartOf } from "../../src/core/dates.js";
import { sessionsByTask, summarize } from "../../src/core/stats.js";

/** Local time, so the test reads the way a person would think about it. */
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
/** @param {number} ms @param {number} [minutes] @param {string | null} [taskId] */
const rec = (ms, minutes = 25, taskId = null) => ({ at: ms, minutes, taskId });

test("day keys are local calendar days and pad their fields", () => {
  assert.equal(dayKeyOf(at(2026, 1, 9, 8)), "2026-01-09");
  assert.equal(keyFromParts(2026, 12, 4), "2026-12-04");
});

test("adding days crosses month, year and leap-day boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2025-02-28", 1), "2025-03-01");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09"); // a US daylight-saving Sunday
  assert.equal(addDays("2026-11-01", 0), "2026-11-01");
});

test("counting days is exact over daylight-saving weeks", () => {
  assert.equal(daysBetween("2026-03-01", "2026-03-31"), 30);
  assert.equal(daysBetween("2026-10-25", "2026-11-01"), 7);
  assert.equal(daysBetween("2026-12-31", "2026-01-01"), -364);
});

test("the week starts on Monday", () => {
  assert.equal(weekStartOf("2026-12-04"), "2026-11-30"); // a Friday
  assert.equal(weekStartOf("2026-11-30"), "2026-11-30"); // Monday itself
  assert.equal(weekStartOf("2026-12-06"), "2026-11-30"); // Sunday ends the week
  assert.equal(weekStartOf("2027-01-03"), "2026-12-28"); // across the new year
});

test("sessions are counted for today and this week, and minutes with them", () => {
  const now = at(2026, 12, 4, 15); // Friday
  const log = [
    rec(at(2026, 12, 4, 9), 25),
    rec(at(2026, 12, 4, 11), 50),
    rec(at(2026, 11, 30, 10), 25), // Monday, this week
    rec(at(2026, 11, 29, 10), 25), // Sunday, last week
  ];
  const s = summarize(log, now);
  assert.equal(s.sessionsToday, 2);
  assert.equal(s.minutesToday, 75);
  assert.equal(s.sessionsWeek, 3);
  assert.equal(s.minutesWeek, 100);
  assert.equal(s.totalSessions, 4);
});

test("a streak counts consecutive days with at least one session", () => {
  const now = at(2026, 12, 4, 20);
  const log = [rec(at(2026, 12, 4, 9)), rec(at(2026, 12, 3, 9)), rec(at(2026, 12, 2, 9)), rec(at(2026, 12, 1, 9)), rec(at(2026, 11, 30, 9))];
  const s = summarize(log, now);
  assert.equal(s.streakCurrent, 5);
  assert.equal(s.streakBest, 5);
});

test("the streak across midnight: a session just before and just after 00:00 are two days", () => {
  const log = [rec(at(2026, 12, 3, 23, 59)), rec(at(2026, 12, 4, 0, 1))];
  assert.equal(summarize(log, at(2026, 12, 4, 0, 5)).streakCurrent, 2);
  // Read at 23:58 the day before, the log holds one day so far.
  assert.equal(summarize([rec(at(2026, 12, 3, 23, 59))], at(2026, 12, 3, 23, 58)).streakCurrent, 1);
});

test("the streak is not broken before today's first session, but a missed day ends it", () => {
  const log = [rec(at(2026, 12, 3, 9)), rec(at(2026, 12, 2, 9))];
  // Today has nothing yet: the run ending yesterday still counts.
  assert.equal(summarize(log, at(2026, 12, 4, 8)).streakCurrent, 2);
  // A whole day without a session: the streak is gone.
  assert.equal(summarize(log, at(2026, 12, 5, 8)).streakCurrent, 0);
});

test("the best streak keeps the longest run even if it is no longer current", () => {
  const log = [
    rec(at(2026, 11, 1, 9)),
    rec(at(2026, 11, 2, 9)),
    rec(at(2026, 11, 3, 9)),
    rec(at(2026, 11, 20, 9)),
    rec(at(2026, 11, 21, 9)),
  ];
  const s = summarize(log, at(2026, 12, 4, 9));
  assert.equal(s.streakBest, 3);
  assert.equal(s.streakCurrent, 0);
});

test("streaks cross the year end, and several sessions on one day count once", () => {
  const log = [
    rec(at(2026, 12, 31, 9)),
    rec(at(2026, 12, 31, 10)),
    rec(at(2026, 12, 31, 11)),
    rec(at(2027, 1, 1, 9)),
  ];
  const s = summarize(log, at(2027, 1, 1, 12));
  assert.equal(s.streakCurrent, 2);
  assert.equal(s.streakBest, 2);
});

test("an empty log gives zeros and fourteen empty days", () => {
  const s = summarize([], at(2026, 12, 4, 12));
  assert.equal(s.streakCurrent, 0);
  assert.equal(s.streakBest, 0);
  assert.equal(s.last14.length, 14);
  assert.ok(s.last14.every((d) => d.sessions === 0));
});

test("the 14-day chart runs oldest first and ends today", () => {
  const now = at(2026, 12, 4, 12);
  const s = summarize([rec(at(2026, 11, 21, 9)), rec(at(2026, 12, 4, 9), 50)], now);
  assert.equal(s.last14[0].day, "2026-11-21");
  assert.equal(s.last14[13].day, "2026-12-04");
  assert.equal(s.last14[0].sessions, 1);
  assert.equal(s.last14[13].minutes, 50);
  assert.equal(s.last14[1].sessions, 0);
});

test("a custom day function is used for every grouping", () => {
  const s = summarize([{ at: 1000, minutes: 10, taskId: null }], 1000, () => "2026-01-01");
  assert.equal(s.sessionsToday, 1);
  assert.equal(s.streakCurrent, 1);
});

test("sessions are grouped per task, and sessions without a task are left out", () => {
  const log = [rec(1, 25, "a"), rec(2, 25, "a"), rec(3, 25, "b"), rec(4, 25, null)];
  const m = sessionsByTask(log);
  assert.equal(m.get("a"), 2);
  assert.equal(m.get("b"), 1);
  assert.equal(m.size, 2);
});
