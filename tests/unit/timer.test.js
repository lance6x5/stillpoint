/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Timer state machine, driven by an injected clock (plain numbers, no timers).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS,
  createTimer,
  pause,
  phaseMs,
  presetOf,
  remainingAt,
  reset,
  retarget,
  selectTask,
  skip,
  start,
  tick,
  toggle,
} from "../../src/core/timer.js";

const MIN = 60_000;
const T0 = 1_000_000;
/** @param {Partial<typeof DEFAULT_SETTINGS>} [over] */
const settings = (over = {}) => ({ ...DEFAULT_SETTINGS, ...over });

test("a new timer is an idle 25 minute work session", () => {
  const s = createTimer(settings());
  assert.equal(s.phase, "work");
  assert.equal(s.status, "idle");
  assert.equal(s.remainingMs, 25 * MIN);
  assert.equal(s.endsAt, 0);
  assert.equal(s.completed, 0);
});

test("start sets an end timestamp from now and the remaining time", () => {
  const st = settings();
  const s = start(createTimer(st), T0);
  assert.equal(s.status, "running");
  assert.equal(s.endsAt, T0 + 25 * MIN);
  assert.equal(remainingAt(s, T0 + 10_000), 25 * MIN - 10_000);
});

test("start while running changes nothing", () => {
  const s = start(createTimer(settings()), T0);
  assert.equal(start(s, T0 + 5_000), s);
});

test("pause keeps the remaining time and resume continues from it", () => {
  const st = settings();
  let s = start(createTimer(st), T0);
  s = pause(s, T0 + 60_000);
  assert.equal(s.status, "paused");
  assert.equal(s.remainingMs, 24 * MIN);
  assert.equal(s.endsAt, 0);
  // Time passing while paused does not count.
  assert.equal(remainingAt(s, T0 + 999 * MIN), 24 * MIN);
  s = start(s, T0 + 999 * MIN);
  assert.equal(s.status, "running");
  assert.equal(s.endsAt, T0 + 999 * MIN + 24 * MIN);
});

test("toggle pauses a running timer and resumes a paused one", () => {
  const st = settings();
  let s = toggle(start(createTimer(st), T0), T0 + MIN);
  assert.equal(s.status, "paused");
  s = toggle(s, T0 + 2 * MIN);
  assert.equal(s.status, "running");
});

test("pause and tick on an idle timer do nothing", () => {
  const st = settings();
  const idle = createTimer(st);
  assert.equal(pause(idle, T0), idle);
  assert.deepEqual(tick(idle, st, T0 + 999 * MIN), { state: idle, events: [] });
});

test("the remaining time comes from timestamps, so a late tick is still exact", () => {
  const st = settings({ autoAdvance: false });
  const s = start(createTimer(st), T0);
  // A background tab that wakes up 90 seconds late still sees the right time.
  assert.equal(remainingAt(s, T0 + 90_000), 25 * MIN - 90_000);
  const { state, events } = tick(s, st, T0 + 25 * MIN - 1);
  assert.equal(state.status, "running");
  assert.deepEqual(events, []);
});

test("a finished work session records an event and leaves a break ready (no auto advance)", () => {
  const st = settings({ autoAdvance: false });
  const { state, events } = tick(start(createTimer(st), T0), st, T0 + 25 * MIN);
  assert.deepEqual(events, [{ type: "work-completed", at: T0 + 25 * MIN, minutes: 25, taskId: null }]);
  assert.equal(state.phase, "break");
  assert.equal(state.long, false);
  assert.equal(state.status, "idle");
  assert.equal(state.remainingMs, 5 * MIN);
  assert.equal(state.completed, 1);
});

test("with auto advance the break starts at the moment the work ended", () => {
  const st = settings({ autoAdvance: true });
  const { state, events } = tick(start(createTimer(st), T0), st, T0 + 26 * MIN);
  assert.equal(events.length, 1);
  assert.equal(state.phase, "break");
  assert.equal(state.status, "running");
  assert.equal(state.endsAt, T0 + 25 * MIN + 5 * MIN);
});

test("a tab asleep for hours records every session that finished in the meantime", () => {
  const st = settings({ autoAdvance: true, breakMin: 5, workMin: 25, longEvery: 4 });
  // Two hours in the background: 25+5 minutes per cycle, so 4 full cycles and a bit more.
  const { state, events } = tick(start(createTimer(st), T0), st, T0 + 120 * MIN);
  const works = events.filter((e) => e.type === "work-completed");
  const breaks = events.filter((e) => e.type === "break-completed");
  assert.equal(works.length, 4);
  assert.equal(breaks.length, 3);
  assert.equal(state.phase, "break");
  assert.equal(state.long, true);
  assert.equal(state.status, "running");
});

test("the long break comes after every longEvery work sessions", () => {
  const st = settings({ autoAdvance: true, workMin: 1, breakMin: 1, longBreakMin: 7, longEvery: 3 });
  /** @type {{ phase: string, long: boolean }[]} */
  const seen = [];
  let s = start(createTimer(st), T0);
  let now = T0;
  for (let i = 0; i < 12; i++) {
    now = s.endsAt;
    const r = tick(s, st, now);
    s = r.state;
    seen.push({ phase: s.phase, long: s.long });
  }
  // work,break,work,break,work,LONG,work,break,work,break,work,LONG (phases after each completion)
  const breaks = seen.filter((x) => x.phase === "break");
  assert.deepEqual(
    breaks.map((x) => x.long),
    [false, false, true, false, false, true],
  );
});

test("the long-break counter restarts after a long break", () => {
  const st = settings({ autoAdvance: true, workMin: 1, breakMin: 1, longBreakMin: 1, longEvery: 2 });
  let s = start(createTimer(st), T0);
  s = tick(s, st, s.endsAt).state; // work 1 done -> short break
  assert.equal(s.long, false);
  assert.equal(s.completed, 1);
  s = tick(s, st, s.endsAt).state; // short break done -> work 2
  s = tick(s, st, s.endsAt).state; // work 2 done -> long break, counter resets
  assert.equal(s.long, true);
  assert.equal(s.completed, 0);
});

test("skip on work moves to a short break and does not count the session", () => {
  const st = settings();
  const running = start(createTimer(st), T0);
  const s = skip(running, st, T0 + MIN);
  assert.equal(s.phase, "break");
  assert.equal(s.long, false);
  assert.equal(s.status, "running");
  assert.equal(s.endsAt, T0 + MIN + 5 * MIN);
  assert.equal(s.completed, 0);
});

test("skip keeps an idle timer idle and skip on a break returns to work", () => {
  const st = settings();
  const idle = skip(createTimer(st), st, T0);
  assert.equal(idle.phase, "break");
  assert.equal(idle.status, "idle");
  assert.equal(idle.remainingMs, 5 * MIN);
  const back = skip(idle, st, T0);
  assert.equal(back.phase, "work");
  assert.equal(back.remainingMs, 25 * MIN);
});

test("reset returns to an idle work session and keeps the selected task", () => {
  const st = settings();
  let s = selectTask(createTimer(st), "t1");
  s = start(s, T0);
  s = { ...s, phase: "break", long: true };
  const r = reset(s, st);
  assert.equal(r.phase, "work");
  assert.equal(r.long, false);
  assert.equal(r.status, "idle");
  assert.equal(r.remainingMs, 25 * MIN);
  assert.equal(r.taskId, "t1");
});

test("retarget changes an idle phase but never a running one", () => {
  const st = settings();
  const idle = createTimer(st);
  const longer = retarget(idle, settings({ workMin: 50 }));
  assert.equal(longer.remainingMs, 50 * MIN);
  const running = start(idle, T0);
  assert.equal(retarget(running, settings({ workMin: 50 })), running);
});

test("a work session is locked to its task while it runs", () => {
  const st = settings();
  const idle = selectTask(createTimer(st), "a");
  assert.equal(idle.taskId, "a");
  const running = start(idle, T0);
  assert.equal(selectTask(running, "b").taskId, "a");
  assert.equal(selectTask(pause(running, T0 + MIN), "b").taskId, "a");
  const afterReset = reset(running, st);
  assert.equal(selectTask(afterReset, "b").taskId, "b");
});

test("selecting a task during a break is allowed", () => {
  const st = settings();
  const onBreak = { ...start(createTimer(st), T0), phase: /** @type {const} */ ("break"), remainingMs: MIN };
  assert.equal(selectTask(onBreak, "c").taskId, "c");
});

test("a completed work session carries the task it was attached to", () => {
  const st = settings({ autoAdvance: false });
  const s = start(selectTask(createTimer(st), "task-9"), T0);
  const { events } = tick(s, st, T0 + 25 * MIN);
  assert.equal(events[0].type, "work-completed");
  assert.equal(events[0].type === "work-completed" && events[0].taskId, "task-9");
});

test("phase lengths follow the settings", () => {
  const st = settings({ workMin: 90, breakMin: 20, longBreakMin: 30 });
  assert.equal(phaseMs(st, "work", false), 90 * MIN);
  assert.equal(phaseMs(st, "break", false), 20 * MIN);
  assert.equal(phaseMs(st, "break", true), 30 * MIN);
});

test("presets are recognised from the work and break lengths", () => {
  assert.equal(presetOf(settings({ workMin: 25, breakMin: 5 })), "25-5");
  assert.equal(presetOf(settings({ workMin: 50, breakMin: 10 })), "50-10");
  assert.equal(presetOf(settings({ workMin: 90, breakMin: 20 })), "90-20");
  assert.equal(presetOf(settings({ workMin: 30, breakMin: 5 })), "custom");
});
