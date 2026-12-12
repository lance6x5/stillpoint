/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The controller: owns the data, routes user actions through the pure
// modules, runs the one-second loop, and keeps the views in step.
import {
  phaseMs,
  presetOf,
  remainingAt,
  reset,
  retarget,
  selectTask,
  skip,
  tick,
  toggle,
  PRESETS,
} from "../core/timer.js";
import { addTask, clampEstimate, moveBy, moveTask, removeTask, renameTask, setDone, setEstimate } from "../core/tasks.js";
import { sessionsByTask, summarize } from "../core/stats.js";
import { LOG_LIMIT, createData, loadData, saveData, sanitizeSettings } from "../core/storage.js";
import { mmss } from "../core/format.js";
import { $, announce, stagger, toast, transition } from "./dom.js";
import {
  burst,
  chime,
  drawRing,
  notificationState,
  notifyIfHidden,
  requestNotifications,
  showCheck,
  unlockSound,
} from "./effects.js";
import { renderLog, renderStats, renderTasks } from "./views.js";

/** @typedef {import("../core/storage.js").AppData} AppData */
/** @typedef {import("../core/timer.js").TimerEvent} TimerEvent */
/** @typedef {import("../core/timer.js").TimerState} TimerState */
/** @typedef {import("../core/tasks.js").Task} Task */

const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100];
const debug = new URLSearchParams(location.search).has("debug");

/** Clock offset in ms. Only the debug hook (?debug=1, used by browser tests) changes it. */
let clockOffset = 0;
/** @returns {number} */
const now = () => Date.now() + clockOffset;

/** Used when localStorage is blocked: the app still works, it just can't keep anything. */
const noStore = {
  /** @returns {null} */
  getItem: () => null,
  /** @returns {void} */
  setItem: () => {
    throw new Error("storage unavailable");
  },
};
/** @type {Storage | null} */
let localStore = null;
try {
  localStore = window.localStorage;
} catch {
  localStore = null;
}
const store = localStore ?? noStore;

/** @type {AppData} */
let data = loadData(store);
let storageWarned = false;

/** UI-only state that is not saved. */
const ui = {
  /** @type {string | null} */
  justDoneId: null,
  /** @type {string | null} */
  refocus: null,
  focusOpen: false,
  /** @type {HTMLElement | null} */
  focusReturn: null,
  /** @type {number} */
  loopId: 0,
};

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

/** @returns {string} */
function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Saves, then renders everything. */
function commit() {
  try {
    saveData(store, data);
  } catch {
    if (!storageWarned) {
      storageWarned = true;
      toast("This browser isn't saving your progress. It will be lost when you close the tab.", 7000);
    }
  }
  render();
  ensureLoop();
}

/**
 * Brings the timer up to now, applies one action, and handles what finished meanwhile.
 * @param {(s: TimerState, t: number) => TimerState} action
 */
function timerAction(action) {
  const t = now();
  const caught = tick(data.timer, data.settings, t);
  data = { ...data, timer: action(caught.state, t) };
  handleEvents(caught.events, false);
  commit();
}

/**
 * Logs finished sessions and celebrates them. `quiet` is set when the page
 * loads: sessions that finished while it was closed are recorded, without a chime.
 * @param {TimerEvent[]} events
 * @param {boolean} quiet
 */
function handleEvents(events, quiet) {
  let celebrated = false;
  for (const ev of events) {
    if (ev.type === "work-completed") {
      data.log = [...data.log, { at: ev.at, minutes: ev.minutes, taskId: ev.taskId }].slice(-LOG_LIMIT);
      const task = data.tasks.find((t) => t.id === ev.taskId) ?? null;
      const stats = summarize(data.log, ev.at);
      if (quiet) continue;
      if (!celebrated) {
        celebrated = true;
        document.querySelectorAll(".ring-wrap").forEach((wrap) => {
          burst(/** @type {HTMLElement} */ (wrap.querySelector(".burst")));
          showCheck(/** @type {HTMLElement} */ (wrap.querySelector(".check")));
        });
      }
      const taskDone = task && task.estimate > 0 && (sessionsByTask(data.log).get(task.id) ?? 0) >= task.estimate;
      if (taskDone && task) {
        toast(`${task.title} is complete. Well done.`, 4500);
        announce(`${task.title} complete`);
      } else if (stats.sessionsToday === 1 && STREAK_MILESTONES.includes(stats.streakCurrent)) {
        toast(`${stats.streakCurrent} days in a row. Keep it going.`, 4500);
      }
      if (data.settings.sound) chime();
      if (data.settings.notify) notifyIfHidden("Session complete", "Time for a break. Stand up and stretch.");
      announce(`Focus session complete. ${ev.minutes} minutes logged.`);
    } else if (!quiet) {
      if (data.settings.sound) chime(0.08);
      if (data.settings.notify) notifyIfHidden("Break over", "Ready for the next focus session?");
      announce("Break over. Focus session ready.");
    }
  }
}

/** The one-second loop. It reads the clock, never counts ticks. */
function onTick() {
  const caught = tick(data.timer, data.settings, now());
  if (caught.events.length) {
    data = { ...data, timer: caught.state };
    handleEvents(caught.events, false);
    commit();
  } else {
    renderTimer();
  }
  if (data.timer.status !== "running") stopLoop();
}

function ensureLoop() {
  if (ui.loopId || data.timer.status !== "running") return;
  ui.loopId = window.setInterval(onTick, 250);
}

function stopLoop() {
  if (!ui.loopId) return;
  clearInterval(ui.loopId);
  ui.loopId = 0;
}

/** Everything that depends on the timer. Called on every change and every tick. */
function renderTimer() {
  const t = now();
  const timer = data.timer;
  const remaining = remainingAt(timer, t);
  const total = phaseMs(data.settings, timer.phase, timer.long);
  const elapsed = total > 0 ? 1 - remaining / total : 0;
  const phase = timer.phase === "work" ? "work" : timer.long ? "long" : "break";
  document.documentElement.dataset.phase = phase;
  document.documentElement.dataset.status = timer.status;

  const phaseName = phase === "work" ? "Focus" : phase === "long" ? "Long break" : "Short break";
  const task = timer.taskId ? data.tasks.find((x) => x.id === timer.taskId) : undefined;
  let sub;
  if (phase === "work") {
    const parts = [];
    if (task) parts.push(task.title);
    parts.push(`session ${timer.completed + 1} of ${data.settings.longEvery}`);
    sub = parts.join(" · ");
  } else {
    sub = phase === "long" ? "Long break. Stand up, stretch, drink some water." : "Look away from the screen and breathe.";
  }
  if (timer.status === "idle") sub = phase === "work" ? (task ? `Next: ${sub}` : "Pick a task, or just focus") : sub;
  if (timer.status === "paused") sub = `Paused · ${sub}`;

  const primary = timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start";
  const clock = mmss(remaining);

  $("#phase-label").textContent = phaseName;
  $("#clock").textContent = clock;
  $("#ring-sub").textContent = sub;
  $("#btn-primary .lbl").textContent = primary;
  $("#focus-phase").textContent = phaseName;
  $("#focus-clock").textContent = clock;
  $("#focus-sub").textContent = sub;
  $("#focus-primary .lbl").textContent = primary;
  for (const bar of document.querySelectorAll(".ring-bar")) drawRing(/** @type {SVGGeometryElement} */ (bar), elapsed);

  document.title = timer.status === "running" ? `${clock} · Stillpoint` : "Stillpoint";
  $("#btn-primary").setAttribute("aria-pressed", String(timer.status === "running"));
}

function renderTasksView() {
  const spent = sessionsByTask(data.log);
  const locked = data.timer.phase === "work" && data.timer.status !== "idle";
  renderTasks(data.tasks, {
    tasks: data.tasks,
    spent,
    selectedId: data.timer.taskId,
    lockedToTask: locked,
    justDoneId: ui.justDoneId,
    refocus: ui.refocus,
    rerender: renderTasksView,
    handlers: taskHandlers(),
  });
  ui.justDoneId = null;
  ui.refocus = null;
}

/** @returns {import("./views.js").TaskHandlers} */
function taskHandlers() {
  return {
    onSelect(id) {
      const next = data.timer.taskId === id ? null : id;
      const before = data.timer;
      data = { ...data, timer: selectTask(data.timer, next) };
      if (before === data.timer) {
        toast("Finish or reset the current session to change its task.");
        return;
      }
      const task = data.tasks.find((t) => t.id === id);
      announce(next && task ? `Working on ${task.title} next` : "No task selected");
      commit();
    },
    onDone(id, done) {
      data = { ...data, tasks: setDone(data.tasks, id, done) };
      if (done) ui.justDoneId = id;
      commit();
    },
    onRename(id, title) {
      data = { ...data, tasks: renameTask(data.tasks, id, title) };
      commit();
    },
    onEstimate(id, estimate) {
      data = { ...data, tasks: setEstimate(data.tasks, id, estimate) };
      commit();
    },
    onMove(id, delta) {
      const next = moveBy(data.tasks, id, delta);
      if (next === data.tasks) return;
      data = { ...data, tasks: next };
      ui.refocus = `${id}:${delta < 0 ? "up" : "down"}`;
      const pos = data.tasks.findIndex((t) => t.id === id) + 1;
      announce(`Moved to position ${pos} of ${data.tasks.length}`);
      commit();
    },
    onDrop(id, toIndex) {
      data = { ...data, tasks: moveTask(data.tasks, id, toIndex) };
      commit();
    },
    onRemove(id) {
      const task = data.tasks.find((t) => t.id === id);
      data = {
        ...data,
        tasks: removeTask(data.tasks, id),
        timer: data.timer.taskId === id && data.timer.status === "idle" ? { ...data.timer, taskId: null } : data.timer,
      };
      toast(task ? `Deleted ${task.title}` : "Deleted");
      commit();
    },
  };
}

function renderStatsView() {
  renderStats(summarize(data.log, now()));
  renderLog(data.log, data.tasks);
}

function renderPresets() {
  const current = presetOf(data.settings);
  for (const chip of document.querySelectorAll("[data-preset]")) {
    const id = /** @type {HTMLElement} */ (chip).dataset.preset;
    chip.setAttribute("aria-pressed", String(id === current));
  }
}

/** Renders every view from the current data. */
function render() {
  renderTimer();
  renderTasksView();
  renderStatsView();
  renderPresets();
  renderNotifyState();
}

/** @param {boolean} open */
function setFocus(open) {
  if (open === ui.focusOpen) return;
  ui.focusOpen = open;
  if (open) ui.focusReturn = /** @type {HTMLElement | null} */ (document.activeElement);
  transition(() => {
    $("#focus").hidden = !open;
    $("#main").inert = open;
  });
  if (open) $("#focus-exit").focus();
  else ui.focusReturn?.focus();
}

/** @param {string} theme */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = $("#theme");
  const dark = theme === "dark";
  $(".lbl", button).textContent = dark ? "Light mode" : "Dark mode";
  button.setAttribute("aria-pressed", String(dark));
}

/** @returns {"light" | "dark"} */
function currentTheme() {
  return data.theme ?? (systemDark.matches ? "dark" : "light");
}

function renderNotifyState() {
  const state = notificationState();
  const text = {
    unsupported: "Notifications aren't supported in this browser.",
    granted: "Notifications are allowed.",
    denied: "Notifications are blocked. Allow them in the browser's site settings.",
    default: "Notifications aren't allowed yet.",
  };
  $("#notify-state").textContent = text[state];
  $("#set-notify-allow").hidden = state !== "default";
}

function openSettings() {
  const s = data.settings;
  /** @type {(id: string) => HTMLInputElement} */
  const input = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
  input("set-work").value = String(s.workMin);
  input("set-break").value = String(s.breakMin);
  input("set-long").value = String(s.longBreakMin);
  input("set-every").value = String(s.longEvery);
  input("set-auto").checked = s.autoAdvance;
  input("set-sound").checked = s.sound;
  input("set-notify").checked = s.notify;
  renderNotifyState();
  const dialog = /** @type {HTMLDialogElement} */ (document.getElementById("settings-dialog"));
  if (!dialog.open) dialog.showModal();
}

/** @param {string} id */
function openDialog(id) {
  const dialog = /** @type {HTMLDialogElement} */ (document.getElementById(id));
  if (!dialog.open) dialog.showModal();
}

function startPrimary() {
  unlockSound();
  timerAction((s, t) => toggle(s, t));
}

/** Keyboard helpers: shortcuts stay off while the user types in a field. */
/** @param {EventTarget | null} target */
function isTyping(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range"].includes(target.type);
}

/** @param {EventTarget | null} target */
function isControl(target) {
  return target instanceof HTMLElement && (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement || target instanceof HTMLInputElement);
}

/** @param {KeyboardEvent} e */
function onKey(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape") {
    if (ui.focusOpen) {
      e.preventDefault();
      setFocus(false);
    }
    return;
  }
  if (isTyping(e.target) || document.querySelector("dialog[open]")) return;
  switch (e.key) {
    case " ":
      // On a focused button or checkbox, Space already does what that control says.
      if (isControl(e.target)) return;
      e.preventDefault();
      startPrimary();
      break;
    case "r":
    case "R":
      timerAction((s) => reset(s, data.settings));
      break;
    case "s":
    case "S":
      timerAction((s, t) => skip(s, data.settings, t));
      break;
    case "f":
    case "F":
      setFocus(!ui.focusOpen);
      break;
    case "?":
      openDialog("help-dialog");
      break;
    default:
  }
}

function wire() {
  $("#btn-primary").addEventListener("click", startPrimary);
  $("#focus-primary").addEventListener("click", startPrimary);
  $("#btn-skip").addEventListener("click", () => timerAction((s, t) => skip(s, data.settings, t)));
  $("#focus-skip").addEventListener("click", () => timerAction((s, t) => skip(s, data.settings, t)));
  $("#btn-reset").addEventListener("click", () => timerAction((s) => reset(s, data.settings)));
  $("#btn-focus").addEventListener("click", () => setFocus(true));
  $("#focus-exit").addEventListener("click", () => setFocus(false));
  $("#btn-help").addEventListener("click", () => openDialog("help-dialog"));
  $("#btn-settings").addEventListener("click", openSettings);
  $("#set-cancel").addEventListener("click", () => /** @type {HTMLDialogElement} */ (document.getElementById("settings-dialog")).close());

  $("#theme").addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    data = { ...data, theme: next };
    transition(() => applyTheme(next));
    commit();
  });
  systemDark.addEventListener("change", () => {
    if (!data.theme) applyTheme(currentTheme());
  });

  for (const chip of document.querySelectorAll("[data-preset]")) {
    chip.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (chip).dataset.preset ?? "custom";
      if (id === "custom") {
        openSettings();
        return;
      }
      const preset = PRESETS.find((p) => p.id === id);
      if (!preset) return;
      const settings = { ...data.settings, workMin: preset.workMin, breakMin: preset.breakMin };
      data = { ...data, settings, timer: retarget(data.timer, settings) };
      if (data.timer.status !== "idle") toast("The new lengths start with the next session.");
      commit();
    });
  }

  $("#task-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = /** @type {HTMLInputElement} */ (document.getElementById("task-title")).value.trim();
    const estimate = clampEstimate(/** @type {HTMLInputElement} */ (document.getElementById("task-estimate")).value);
    if (!title) return;
    if (data.tasks.length >= 300) {
      toast("That's a long list. Finish or delete a few tasks first.");
      return;
    }
    data = { ...data, tasks: addTask(data.tasks, title, estimate, newId()) };
    /** @type {HTMLInputElement} */ (document.getElementById("task-title")).value = "";
    announce(`Added ${title}`);
    commit();
    document.getElementById("task-title")?.focus();
  });

  $("#settings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = /** @type {HTMLFormElement} */ (document.getElementById("settings-form"));
    if (!form.reportValidity()) return;
    /** @type {(id: string) => HTMLInputElement} */
    const input = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
    const settings = sanitizeSettings({
      workMin: input("set-work").value,
      breakMin: input("set-break").value,
      longBreakMin: input("set-long").value,
      longEvery: input("set-every").value,
      autoAdvance: input("set-auto").checked,
      sound: input("set-sound").checked,
      notify: input("set-notify").checked,
    });
    if (settings.sound) unlockSound();
    data = { ...data, settings, timer: retarget(data.timer, settings) };
    /** @type {HTMLDialogElement} */ (document.getElementById("settings-dialog")).close();
    toast("Settings saved");
    commit();
  });

  $("#set-notify").addEventListener("change", async () => {
    const box = /** @type {HTMLInputElement} */ (document.getElementById("set-notify"));
    if (box.checked && notificationState() === "default") {
      const answer = await requestNotifications();
      box.checked = answer === "granted";
      renderNotifyState();
    }
  });
  $("#set-notify-allow").addEventListener("click", async () => {
    const answer = await requestNotifications();
    /** @type {HTMLInputElement} */ (document.getElementById("set-notify")).checked = answer === "granted";
    renderNotifyState();
  });

  $("#set-erase").addEventListener("click", () => {
    if (!confirm("Erase all tasks, sessions and settings saved on this device? This can't be undone.")) return;
    stopLoop();
    data = createData();
    /** @type {HTMLDialogElement} */ (document.getElementById("settings-dialog")).close();
    applyTheme(currentTheme());
    commit();
    toast("All data erased");
  });

  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => {
    onTick();
    if (document.visibilityState === "visible") renderStatsView();
  });
}

function boot() {
  applyTheme(currentTheme());
  stagger(document.querySelectorAll(".card"));
  // Sessions that finished while the page was closed are logged, without fanfare.
  const caught = tick(data.timer, data.settings, now());
  data = { ...data, timer: caught.state };
  handleEvents(caught.events, true);
  wire();
  render();
  ensureLoop();
  if (!localStore) toast("Storage is blocked here, so nothing will be saved after this tab closes.", 6000);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // Offline support is a bonus; the app works without it.
    });
  }

  if (debug) {
    /** @type {any} */ (window).__stillpoint = {
      /** @param {number} ms */
      shiftClock(ms) {
        clockOffset += ms;
        onTick();
      },
      data: () => data,
    };
  }
}

boot();
