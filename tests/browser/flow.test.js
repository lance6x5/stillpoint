/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The main flow, end to end, with real key, mouse and typing events: add a
// task, start and pause a session, finish one (the clock is moved forward
// through the ?debug=1 hook), check the stats, settings, focus mode, drag and
// drop, theme, and that everything survives a reload. Runs at the root and
// under /stillpoint/.
import { result } from "./harness.js";

/** @typedef {import("./harness.js").Ctx} Ctx */
/** @typedef {import("./harness.js").Result} Result */

const CLOCK = `document.getElementById("clock").textContent`;
const PHASE = `document.getElementById("phase-label").textContent`;
const PRIMARY = `document.getElementById("btn-primary").textContent`;
const DATA = `window.__stillpoint.data()`;

/**
 * @param {Ctx} c
 * @returns {Promise<Result[]>}
 */
export default async function run(c) {
  /** @type {Result[]} */
  const out = [];
  /** @param {string} name @param {unknown} ok @param {string} [detail] */
  const check = (name, ok, detail) => out.push(result(name, ok, detail));

  check("first load shows a 25 minute focus session ready to start", await c.waitFor(`${CLOCK} === "25:00"`), "");
  check("the start button says Start", await c.waitFor(`${PRIMARY} === "Start"`));
  check("the empty task list explains what to do", await c.waitFor(`!document.getElementById("tasks-empty").hidden`));

  // Add a task with real typing and a real click.
  await c.evaluate(`document.getElementById("task-title").focus()`);
  await c.type("Write the report");
  await c.click("#task-add");
  check("adding a task shows it in the list", await c.waitFor(`document.querySelector(".task-title")?.textContent === "Write the report"`));
  check("the task has a session estimate of 1", await c.waitFor(`document.querySelector('[data-action="estimate"]')?.value === "1"`));

  // Plan two sessions for it, then select it.
  await c.click('.task [data-action="estimate"]');
  await c.evaluate(`document.activeElement.select()`);
  await c.type("2");
  await c.evaluate(`document.activeElement.dispatchEvent(new Event("change", { bubbles: true }))`);
  check("changing the estimate updates the progress text", await c.waitFor(`document.querySelector(".task-meta")?.textContent.includes("0 of 2 sessions")`));
  await c.click('.task [data-action="pick"]');
  check("selecting the task marks it as the next session", await c.waitFor(`document.querySelector('.task [data-action="pick"]').getAttribute("aria-pressed") === "true"`));
  await c.evaluate(`document.activeElement?.blur()`);

  // Space starts the session; the clock counts down from real time.
  await c.press(" ");
  check("Space starts the session", await c.waitFor(`${PRIMARY} === "Pause"`));
  await c.sleep(1300);
  const counting = await c.evaluate(CLOCK);
  check("the clock counts down", counting === "24:59" || counting === "24:58", `shows ${counting}`);

  // Space pauses; the time stops.
  await c.press(" ");
  check("Space pauses the session", await c.waitFor(`${PRIMARY} === "Resume"`));
  const paused1 = await c.evaluate(CLOCK);
  await c.sleep(1200);
  check("a paused clock holds its time", (await c.evaluate(CLOCK)) === paused1);

  // R resets to a full, idle focus session.
  await c.press("r");
  check("R resets to 25:00 and the start button returns", await c.waitFor(`${CLOCK} === "25:00" && ${PRIMARY} === "Start"`));

  // Finish a session: move the clock forward 25 minutes (debug hook only).
  await c.press(" ");
  await c.evaluate(`window.__stillpoint.shiftClock(25 * 60 * 1000)`);
  check("a finished focus session is logged", await c.waitFor(`${DATA}.log.length === 1`));
  check("the session counts toward the selected task", await c.evaluate(`${DATA}.log[0].taskId === ${DATA}.tasks[0].id`));
  check("the break is ready to start", await c.waitFor(`${PHASE} === "Short break"`));
  check("the completion check appears on the ring", await c.waitFor(`document.getElementById("check").classList.contains("show")`, 1000));
  check("task progress updates to 1 of 2", await c.waitFor(`document.querySelector(".task-meta")?.textContent.includes("1 of 2 sessions")`));
  check("today's counter counts up to 1", await c.waitFor(`document.getElementById("stat-today").textContent === "1"`, 4000));
  check("the chart has a bar for today", await c.waitFor(`document.querySelectorAll("#chart .bar").length === 14 && document.querySelector("#chart .bar:last-child").textContent.includes("1")`));
  check("the session appears in the recent list", await c.waitFor(`document.querySelectorAll("#log li").length === 1`));

  // Focus mode: F opens it, Escape leaves it.
  await c.press("f");
  check("F opens focus mode", await c.waitFor(`!document.getElementById("focus").hidden`));
  await c.press("Escape");
  check("Escape leaves focus mode", await c.waitFor(`document.getElementById("focus").hidden`));

  // Shortcut help.
  await c.press("?");
  check("? opens the keyboard shortcut help", await c.waitFor(`document.getElementById("help-dialog").open`));
  await c.press("Escape");
  check("Escape closes the help", await c.waitFor(`!document.getElementById("help-dialog").open`));

  // Settings: a 3 minute short break, saved.
  await c.click("#btn-settings");
  check("settings opens", await c.waitFor(`document.getElementById("settings-dialog").open`));
  await c.click("#set-break");
  await c.evaluate(`document.getElementById("set-break").select()`);
  await c.type("3");
  await c.click("#set-save");
  check("saving settings applies the new break length", await c.waitFor(`${DATA}.settings.breakMin === 3 && ${CLOCK} === "03:00"`));

  // Second task, dragged to the top with the pointer.
  await c.evaluate(`document.getElementById("task-title").focus()`);
  await c.type("Read notes");
  await c.click("#task-add");
  check("a second task is added below the first", await c.waitFor(`${DATA}.tasks.length === 2 && ${DATA}.tasks[1].title === "Read notes"`));
  await c.drag('.task:nth-child(2) .grip', -220);
  check("dragging a task's grip moves it up the list", await c.waitFor(`${DATA}.tasks[0].title === "Read notes"`));

  // The same reorder from the keyboard: the move-down button.
  await c.click('.task:nth-child(1) [data-action="down"]');
  check("the move buttons reorder tasks too", await c.waitFor(`${DATA}.tasks[0].title === "Write the report"`));

  // Light and dark theme, remembered.
  await c.click("#theme");
  check("the theme button switches to dark", await c.waitFor(`document.documentElement.dataset.theme === "dark"`));

  // Reload: everything saved is still there.
  await c.reload();
  check("after reload, the session is still counted", await c.waitFor(`document.getElementById("stat-today").textContent === "1"`));
  check("after reload, the tasks are still in order", await c.waitFor(`${DATA}.tasks[0].title === "Write the report" && ${DATA}.tasks.length === 2`));
  check("after reload, the dark theme is remembered", await c.waitFor(`document.documentElement.dataset.theme === "dark"`));
  check("after reload, the 3 minute break is ready", await c.waitFor(`${PHASE} === "Short break" && ${CLOCK} === "03:00"`));

  // A running break survives a reload, and its time comes from the saved end time.
  await c.press(" ");
  check("the break starts", await c.waitFor(`${PRIMARY} === "Pause"`));
  await c.sleep(1100);
  await c.reload();
  check("a running break resumes after reload", await c.waitFor(`${PRIMARY} === "Pause" && ${PHASE} === "Short break"`));
  const after = await c.evaluate(CLOCK);
  check("the time left after reload is counted from the saved end time", after === "02:59" || after === "02:58", `shows ${after}`);

  // Presets: 50 / 10 changes the idle length.
  await c.press("r");
  await c.click('[data-preset="50-10"]');
  check("the 50 / 10 preset sets a 50 minute session", await c.waitFor(`${CLOCK} === "50:00"`));

  return out;
}
