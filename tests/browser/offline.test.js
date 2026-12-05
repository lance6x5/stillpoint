/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Offline use. The runner loads the app once, lets the service worker cache
// the shell, stops the local server, and reloads. The app has to come back
// from the cache with the saved data intact.
import { result } from "./harness.js";

/** @typedef {import("./harness.js").Ctx} Ctx */
/** @typedef {import("./harness.js").Result} Result */

/**
 * First visit, online: the app renders and a task can be added, so there is
 * something to find again offline.
 * @param {Ctx} c
 * @returns {Promise<Result[]>}
 */
export default async function firstVisit(c) {
  const shown = await c.waitFor(`document.getElementById("clock")?.textContent === "25:00"`);
  await c.evaluate(`document.getElementById("task-title").focus()`);
  await c.type("Offline task");
  await c.click("#task-add");
  const added = await c.waitFor(`document.querySelector(".task-title")?.textContent === "Offline task"`);
  return [result("first visit renders the timer", shown), result("first visit saves a task", added)];
}

/**
 * After the server has gone: the page must still come up, from the cache.
 * @param {Ctx} c
 * @returns {Promise<Result[]>}
 */
export async function afterOffline(c) {
  const controlled = await c.evaluate(`!!navigator.serviceWorker.controller`);
  const shown = await c.waitFor(`document.getElementById("clock")?.textContent === "25:00"`, 8000);
  const task = await c.waitFor(`document.querySelector(".task-title")?.textContent === "Offline task"`);
  const shell = await c.evaluate(`document.querySelectorAll(".card").length === 4`);
  const cached = await c.evaluate(`caches.keys().then((keys) => keys.some((k) => k.startsWith("stillpoint-")))`);
  return [
    result("the page is controlled by the service worker", controlled),
    result("the timer renders with no server", shown),
    result("the saved task is still there offline", task),
    result("all four cards render offline", shell),
    result("the app shell is in the cache", cached),
  ];
}
