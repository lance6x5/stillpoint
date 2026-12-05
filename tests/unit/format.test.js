/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Display helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { focusTime, mmss, plural } from "../../src/core/format.js";

test("the countdown rounds up, so it reads 00:00 only at the very end", () => {
  assert.equal(mmss(25 * 60_000), "25:00");
  assert.equal(mmss(59_001), "01:00");
  assert.equal(mmss(400), "00:01");
  assert.equal(mmss(0), "00:00");
  assert.equal(mmss(-5), "00:00");
  assert.equal(mmss(90 * 60_000), "90:00");
});

test("plural picks the singular only for one", () => {
  assert.equal(plural(1, "session"), "1 session");
  assert.equal(plural(0, "session"), "0 sessions");
  assert.equal(plural(2, "day", "days"), "2 days");
});

test("focus time reads minutes, then hours", () => {
  assert.equal(focusTime(45), "45 min");
  assert.equal(focusTime(60), "1 h");
  assert.equal(focusTime(125), "2 h 5 min");
});
