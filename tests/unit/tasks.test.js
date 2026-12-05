/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Task list operations and drag-and-drop index maths.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_TITLE,
  addTask,
  clampEstimate,
  dropIndex,
  moveBy,
  moveTask,
  removeTask,
  renameTask,
  setDone,
  setEstimate,
} from "../../src/core/tasks.js";

/** @returns {import("../../src/core/tasks.js").Task[]} */
const three = () => [
  { id: "a", title: "Alpha", estimate: 1, done: false },
  { id: "b", title: "Beta", estimate: 2, done: false },
  { id: "c", title: "Gamma", estimate: 0, done: true },
];
const ids = (/** @type {{id: string}[]} */ list) => list.map((t) => t.id).join("");

test("adding appends, trims the title and clamps the estimate", () => {
  const list = addTask([], "  Write report  ", 3, "x");
  assert.deepEqual(list, [{ id: "x", title: "Write report", estimate: 3, done: false }]);
  assert.equal(addTask(list, "Long", 99, "y")[1].estimate, 20);
  assert.equal(addTask(list, "Neg", -4, "z")[1].estimate, 0);
  assert.equal(addTask(list, "Frac", 2.6, "w")[1].estimate, 3);
});

test("a blank title is refused and the list is returned unchanged", () => {
  const list = three();
  assert.equal(addTask(list, "   ", 1, "q"), list);
});

test("long titles are cut to the limit", () => {
  const list = addTask([], "x".repeat(500), 1, "L");
  assert.equal(list[0].title.length, MAX_TITLE);
});

test("rename changes only the chosen task and refuses blank names", () => {
  const list = three();
  const out = renameTask(list, "b", "  Beta two ");
  assert.equal(out[1].title, "Beta two");
  assert.equal(out[0], list[0]);
  assert.equal(renameTask(list, "b", " "), list);
});

test("estimates are whole numbers from 0 to 20", () => {
  assert.equal(clampEstimate("7"), 7);
  assert.equal(clampEstimate(NaN), 0);
  assert.equal(clampEstimate(Infinity), 0);
  assert.equal(setEstimate(three(), "a", 50)[0].estimate, 20);
});

test("done toggles and removal keeps the order of the rest", () => {
  const list = setDone(three(), "a", true);
  assert.equal(list[0].done, true);
  assert.equal(setDone(list, "a", false)[0].done, false);
  assert.equal(ids(removeTask(three(), "b")), "ac");
});

test("moveBy moves one place up or down and stops at the edges", () => {
  assert.equal(ids(moveBy(three(), "b", -1)), "bac");
  assert.equal(ids(moveBy(three(), "b", 1)), "acb");
  assert.equal(ids(moveBy(three(), "a", -1)), "abc");
  assert.equal(ids(moveBy(three(), "c", 1)), "abc");
  assert.equal(ids(moveBy(three(), "missing", 1)), "abc");
});

test("moveTask places a task at an index and clamps out-of-range targets", () => {
  assert.equal(ids(moveTask(three(), "a", 2)), "bca");
  assert.equal(ids(moveTask(three(), "c", 0)), "cab");
  assert.equal(ids(moveTask(three(), "a", 99)), "bca");
  assert.equal(ids(moveTask(three(), "c", -5)), "cab");
});

test("moves never change which tasks are in the list", () => {
  const moved = moveTask(moveBy(three(), "a", 2), "c", 0);
  assert.deepEqual([...ids(moved)].sort(), ["a", "b", "c"]);
  assert.equal(moved.length, 3);
});

test("dropIndex counts the row midpoints above the pointer", () => {
  const mids = [20, 60, 100, 140];
  assert.equal(dropIndex(mids, 5), 0);
  assert.equal(dropIndex(mids, 61), 2);
  assert.equal(dropIndex(mids, 500), 3);
  assert.equal(dropIndex([50], 999), 0);
});
