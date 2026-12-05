/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Saved data: round trips, damaged or older entries, and restoring a timer.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOG_LIMIT,
  STORAGE_KEY,
  clampInt,
  createData,
  loadData,
  migrate,
  parseData,
  saveData,
  sanitizeLog,
  sanitizeSettings,
  sanitizeTasks,
} from "../../src/core/storage.js";
import { DEFAULT_SETTINGS, createTimer, pause, remainingAt, start, tick } from "../../src/core/timer.js";

/** An in-memory stand-in for localStorage. */
function memoryStore() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    m,
    /** @param {string} k */
    getItem: (k) => m.get(k) ?? null,
    /** @param {string} k @param {string} v */
    setItem: (k, v) => void m.set(k, v),
  };
}

test("saving and loading gives back the same data", () => {
  const store = memoryStore();
  const data = createData();
  data.tasks = [{ id: "t1", title: "Write", estimate: 2, done: false }];
  data.log = [{ at: 1_700_000_000_000, minutes: 25, taskId: "t1" }];
  data.theme = "dark";
  saveData(store, data);
  assert.ok(store.m.has(STORAGE_KEY));
  assert.deepEqual(loadData(store), data);
});

test("an empty store starts fresh", () => {
  assert.deepEqual(loadData(memoryStore()), createData());
});

test("damaged JSON starts fresh instead of throwing", () => {
  const store = memoryStore();
  store.setItem(STORAGE_KEY, "{not json");
  assert.deepEqual(loadData(store), createData());
  assert.deepEqual(parseData("null"), createData());
  assert.deepEqual(parseData("[1,2,3]"), createData());
});

test("a store that throws (blocked storage) still gives a working app", () => {
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.deepEqual(loadData(broken), createData());
  assert.throws(() => saveData(broken, createData()));
});

test("bad fields are repaired and good ones are kept", () => {
  const out = migrate({
    settings: { workMin: 9999, breakMin: "7", longEvery: 0, autoAdvance: "yes", sound: false },
    tasks: [
      { id: "ok", title: "  Keep me  ", estimate: 3.4, done: true },
      { id: "ok", title: "Duplicate id" },
      { id: "", title: "No id" },
      { id: "blank", title: "   " },
      "junk",
    ],
    log: [{ at: 5, minutes: 9999, taskId: 7 }, { at: -1 }, null],
    theme: "neon",
    extra: "dropped",
  });
  assert.equal(out.settings.workMin, 240);
  assert.equal(out.settings.breakMin, 7);
  assert.equal(out.settings.longEvery, 1);
  assert.equal(out.settings.autoAdvance, DEFAULT_SETTINGS.autoAdvance);
  assert.equal(out.settings.sound, false);
  assert.deepEqual(out.tasks, [{ id: "ok", title: "Keep me", estimate: 3, done: true }]);
  assert.deepEqual(out.log, [{ at: 5, minutes: 600, taskId: null }]);
  assert.equal(out.theme, null);
  assert.equal("extra" in out, false);
});

test("a timer that points at a deleted task is detached from it", () => {
  const out = migrate({
    tasks: [{ id: "keep", title: "Still here", estimate: 0, done: false }],
    timer: { phase: "work", status: "idle", taskId: "gone" },
  });
  assert.equal(out.timer.taskId, null);
});

test("a running timer without an end time is restored as idle", () => {
  const out = migrate({ timer: { phase: "work", status: "running", endsAt: 0, remainingMs: 1000 } });
  assert.equal(out.timer.status, "idle");
  assert.equal(out.timer.endsAt, 0);
});

test("remaining time is clamped to the length of its phase", () => {
  const out = migrate({ timer: { phase: "break", long: false, status: "paused", remainingMs: 10 ** 12 } });
  assert.equal(out.timer.remainingMs, DEFAULT_SETTINGS.breakMin * 60_000);
});

test("a restored running session keeps its stored end time across a long close", () => {
  const store = memoryStore();
  const data = createData();
  data.settings.autoAdvance = false;
  const t0 = 1_000_000_000_000;
  data.timer = start(createTimer(data.settings), t0);
  saveData(store, data);

  const restored = loadData(store);
  assert.equal(restored.timer.status, "running");
  assert.equal(remainingAt(restored.timer, t0 + 60_000), 24 * 60_000);

  const later = tick(restored.timer, restored.settings, t0 + 24 * 60 * 60_000);
  assert.equal(later.events.filter((e) => e.type === "work-completed").length, 1);
  assert.equal(later.state.status, "idle");
});

test("a paused session restores with the same remaining time", () => {
  const store = memoryStore();
  const data = createData();
  const t0 = 2_000_000_000_000;
  data.timer = pause(start(createTimer(data.settings), t0), t0 + 5 * 60_000);
  saveData(store, data);
  const restored = loadData(store);
  assert.equal(restored.timer.status, "paused");
  assert.equal(restored.timer.remainingMs, 20 * 60_000);
});

test("the session log keeps only the newest entries", () => {
  const log = Array.from({ length: LOG_LIMIT + 5 }, (_, i) => ({ at: i + 1, minutes: 25, taskId: null }));
  const out = sanitizeLog(log);
  assert.equal(out.length, LOG_LIMIT);
  assert.equal(out[0].at, 6);
});

test("integer clamping handles strings, blanks, NaN and rounding", () => {
  assert.equal(clampInt("12", 1, 20, 5), 12);
  assert.equal(clampInt("", 1, 20, 5), 5);
  assert.equal(clampInt(undefined, 1, 20, 5), 5);
  assert.equal(clampInt(3.6, 1, 20, 5), 4);
  assert.equal(clampInt(-3, 1, 20, 5), 1);
});

test("settings and tasks from a non-array or non-object are ignored", () => {
  assert.deepEqual(sanitizeSettings("nope"), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeTasks({ not: "array" }), []);
});
