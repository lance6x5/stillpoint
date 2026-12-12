/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Rendering for the task list, the stats card, and the session log.
import { dropIndex } from "../core/tasks.js";
import { focusTime } from "../core/format.js";
import { $, countUp, el, flipList, icon, stagger } from "./dom.js";

/** @typedef {import("../core/tasks.js").Task} Task */
/** @typedef {import("../core/stats.js").Summary} Summary */
/** @typedef {import("../core/stats.js").SessionRecord} SessionRecord */

/**
 * @typedef {object} TaskHandlers
 * @property {(id: string) => void} onSelect
 * @property {(id: string, done: boolean) => void} onDone
 * @property {(id: string, title: string) => void} onRename
 * @property {(id: string, estimate: number) => void} onEstimate
 * @property {(id: string, delta: number) => void} onMove
 * @property {(id: string, toIndex: number) => void} onDrop
 * @property {(id: string) => void} onRemove
 */

/**
 * @typedef {object} TaskView
 * @property {Task[]} tasks
 * @property {Map<string, number>} spent     completed sessions per task
 * @property {string | null} selectedId
 * @property {boolean} lockedToTask          a work session is running or paused
 * @property {string | null} justDoneId      play the completion pop on this row
 * @property {string | null} refocus         "<id>:<action>" control to focus after render
 * @property {TaskHandlers} handlers
 * @property {() => void} rerender          asks the owner to render again (after local UI state changes)
 */

/** @type {string | null} */
let editingId = null;

/**
 * @param {Task[]} list
 * @param {TaskView} view
 */
export function renderTasks(list, view) {
  const container = $("#task-list");
  const empty = $("#tasks-empty");
  flipList(container, () => {
    container.replaceChildren();
    list.forEach((task, index) => container.append(taskRow(task, index, list.length, view)));
    stagger(container.querySelectorAll("li.task"));
  });
  empty.hidden = list.length > 0;
  if (view.refocus) {
    const [id, action] = view.refocus.split(":");
    const target = container.querySelector(`[data-id="${CSS.escape(id)}"] [data-action="${action}"]`);
    if (target instanceof HTMLButtonElement && !target.disabled) target.focus();
  }
}

/**
 * @param {Task} task
 * @param {number} index
 * @param {number} total
 * @param {TaskView} view
 * @returns {HTMLElement}
 */
function taskRow(task, index, total, view) {
  const h = view.handlers;
  const selected = view.selectedId === task.id;
  const spent = view.spent.get(task.id) ?? 0;
  const li = el("li", {
    class: ["task", task.done ? "done" : "", selected ? "selected" : "", view.justDoneId === task.id ? "just-done" : ""]
      .filter(Boolean)
      .join(" "),
    "data-id": task.id,
  });

  const grip = el("button", {
    type: "button",
    class: "btn ghost grip",
    "data-action": "grip",
    "aria-label": `Drag ${task.title} to reorder, or use the arrow keys`,
    title: "Drag to reorder",
  }, [icon("grip")]);
  grip.addEventListener("pointerdown", (e) => startDrag(e, grip, li, h.onDrop));
  grip.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      h.onMove(task.id, e.key === "ArrowUp" ? -1 : 1);
    }
  });

  const check = /** @type {HTMLInputElement} */ (
    el("input", { type: "checkbox", "data-action": "done", "aria-label": `Mark ${task.title} as done` })
  );
  check.checked = task.done;
  check.addEventListener("change", () => h.onDone(task.id, check.checked));

  const main = el("div", { class: "task-main" });
  const titleRow = editingId === task.id ? renameField(task, view) : el("span", { class: "task-title", text: task.title });
  main.append(titleRow);

  const metaText = task.done
    ? "Done"
    : task.estimate > 0
      ? `${spent} of ${task.estimate} ${task.estimate === 1 ? "session" : "sessions"}`
      : `${spent} ${spent === 1 ? "session" : "sessions"}`;
  const meta = el("div", { class: "task-meta" }, [el("span", { text: metaText })]);
  if (task.estimate > 0) {
    const meter = el("div", { class: "meter", role: "presentation" });
    const fill = el("span");
    fill.style.setProperty("--p", `${Math.min(100, (spent / task.estimate) * 100).toFixed(0)}%`);
    meter.append(fill);
    meta.prepend(meter);
  }
  main.append(meta);

  const actions = el("div", { class: "task-actions" });
  const pick = el("button", {
    type: "button",
    class: "btn mini pick",
    "data-action": "pick",
    "aria-pressed": selected ? "true" : "false",
    "aria-label": selected ? `${task.title} is selected for the next session` : `Work on ${task.title}`,
    disabled: view.lockedToTask && !selected ? true : undefined,
  }, [selected ? icon("check") : null, selected ? "Selected" : "Select"]);
  pick.addEventListener("click", () => h.onSelect(task.id));

  const estimate = /** @type {HTMLInputElement} */ (
    el("input", {
      type: "number",
      class: "est",
      min: 0,
      max: 20,
      step: 1,
      inputmode: "numeric",
      "data-action": "estimate",
      "aria-label": `Planned sessions for ${task.title}, 0 for none`,
    })
  );
  estimate.value = String(task.estimate);
  estimate.addEventListener("change", () => h.onEstimate(task.id, Number(estimate.value)));

  const rename = el("button", { type: "button", class: "btn mini", "data-action": "rename", "aria-label": `Rename ${task.title}`, title: "Rename" }, [icon("rename")]);
  rename.addEventListener("click", () => {
    editingId = task.id;
    view.refocus = null;
    view.rerender();
  });

  const up = el("button", { type: "button", class: "btn mini", "data-action": "up", "aria-label": `Move ${task.title} up`, title: "Move up" }, [icon("up")]);
  up.toggleAttribute("disabled", index === 0);
  up.addEventListener("click", () => h.onMove(task.id, -1));
  const down = el("button", { type: "button", class: "btn mini", "data-action": "down", "aria-label": `Move ${task.title} down`, title: "Move down" }, [icon("down")]);
  down.toggleAttribute("disabled", index === total - 1);
  down.addEventListener("click", () => h.onMove(task.id, 1));

  const remove = el("button", { type: "button", class: "btn mini danger", "data-action": "remove", "aria-label": `Delete ${task.title}`, title: "Delete" }, [icon("delete")]);
  remove.addEventListener("click", () => h.onRemove(task.id));

  actions.append(pick, estimate, rename, up, down, remove);
  main.append(actions);

  li.append(grip, el("label", { class: "task-check" }, [check]), main);
  return li;
}

/**
 * @param {Task} task
 * @param {TaskView} view
 * @returns {HTMLElement}
 */
function renameField(task, view) {
  const input = /** @type {HTMLInputElement} */ (
    el("input", { type: "text", class: "task-rename", maxlength: 120, "aria-label": `New name for ${task.title}` })
  );
  input.value = task.title;
  let done = false;
  const commit = () => {
    if (done) return;
    done = true;
    editingId = null;
    const value = input.value.trim();
    if (value && value !== task.title) view.handlers.onRename(task.id, value);
    else view.rerender();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      done = true;
      editingId = null;
      view.rerender();
    }
  });
  input.addEventListener("blur", commit);
  queueMicrotask(() => {
    input.focus();
    input.select();
  });
  return input;
}

/**
 * Drag a row by its grip. Moves only the row; the list updates on release.
 * @param {PointerEvent} e
 * @param {HTMLElement} grip
 * @param {HTMLElement} li
 * @param {(id: string, toIndex: number) => void} onDrop
 */
function startDrag(e, grip, li, onDrop) {
  if (e.button !== 0) return;
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  const container = li.parentElement;
  if (!container) return;
  const rows = /** @type {HTMLElement[]} */ ([...container.querySelectorAll("li.task")]);
  const mids = rows.map((r) => {
    const box = r.getBoundingClientRect();
    return box.top + box.height / 2;
  });
  const from = rows.indexOf(li);
  const startY = e.clientY;
  let to = from;
  li.classList.add("dragging");

  /** @param {PointerEvent} ev */
  const move = (ev) => {
    li.style.transform = `translateY(${ev.clientY - startY}px)`;
    to = dropIndex(mids, ev.clientY);
  };
  const finish = () => {
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", finish);
    grip.removeEventListener("pointercancel", cancel);
    li.classList.remove("dragging");
    li.style.transform = "";
    if (to !== from && li.dataset.id) onDrop(li.dataset.id, to);
  };
  const cancel = () => {
    to = from;
    finish();
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", finish);
  grip.addEventListener("pointercancel", cancel);
}

/** @param {Summary} s */
export function renderStats(s) {
  countUp($("#stat-today"), s.sessionsToday);
  countUp($("#stat-week"), s.sessionsWeek);
  countUp($("#stat-focus-today"), s.minutesToday, focusTime);
  countUp($("#stat-focus-week"), s.minutesWeek, focusTime);
  countUp($("#stat-streak"), s.streakCurrent);
  countUp($("#stat-best"), s.streakBest);

  const chart = $("#chart");
  const max = Math.max(1, ...s.last14.map((d) => d.sessions));
  const total = s.last14.reduce((n, d) => n + d.sessions, 0);
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
  chart.replaceChildren();
  s.last14.forEach((d, i) => {
    const date = new Date(`${d.day}T12:00:00`);
    const label = fmt.format(date);
    const bar = el("li", { class: "bar" });
    bar.style.setProperty("--i", String(i));
    if (d.sessions > 0) bar.append(el("span", { class: "bar-count", "aria-hidden": "true", text: String(d.sessions) }));
    const fill = el("span", { class: "bar-fill", "aria-hidden": "true" });
    fill.style.setProperty("--h", `${Math.round((d.sessions / max) * 100)}%`);
    bar.append(fill);
    bar.append(el("span", { class: "bar-day", "aria-hidden": "true", text: String(date.getDate()) }));
    bar.append(el("span", { class: "visually-hidden", text: `${label}: ${d.sessions} ${d.sessions === 1 ? "session" : "sessions"}, ${d.minutes} minutes` }));
    chart.append(bar);
  });
  $("#chart-empty").hidden = total > 0;
  chart.hidden = total === 0;
}

/**
 * @param {SessionRecord[]} log
 * @param {Task[]} tasks
 */
export function renderLog(log, tasks) {
  const list = $("#log");
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const recent = log.slice(-8).reverse();
  list.replaceChildren(
    ...recent.map((r) => {
      const name = r.taskId ? titles.get(r.taskId) ?? "Deleted task" : "No task";
      return el("li", {}, [
        el("span", { class: "when", text: fmt.format(new Date(r.at)) }),
        el("span", { class: "task-name", text: name }),
        el("span", { class: "when", text: `${r.minutes} min` }),
      ]);
    }),
  );
  stagger(list.querySelectorAll("li"));
  $("#log-empty").hidden = log.length > 0;
  list.hidden = log.length === 0;
}
