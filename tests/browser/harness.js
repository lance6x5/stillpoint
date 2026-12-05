/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Shared helpers for the browser suites. The runner (scripts/test-browser.mjs)
// starts a headless Chrome or Edge, opens the app, and calls each suite's
// default export with a Ctx: real keyboard, mouse and typing events sent over
// the DevTools protocol, plus helpers to read the page. A suite returns a list
// of results, which are printed and counted.

/**
 * @typedef {object} Ctx
 * @property {string} origin                                              e.g. http://127.0.0.1:5213
 * @property {(expr: string) => Promise<any>} evaluate                    runs JavaScript in the page
 * @property {(expr: string, ms?: number) => Promise<boolean>} waitFor    polls until the expression is true
 * @property {(key: string) => Promise<void>} press                       a real key press: " ", "r", "s", "f", "?", "Escape"
 * @property {(selector: string) => Promise<void>} click                  a real mouse click at the element's centre
 * @property {(selector: string, dy: number) => Promise<void>} drag       press on the element, move by dy pixels, release
 * @property {(text: string) => Promise<void>} type                       types text into the focused field
 * @property {(ms: number) => Promise<void>} sleep
 * @property {() => Promise<void>} reload
 */

/**
 * @typedef {{ name: string, ok: boolean, detail?: string }} Result
 */

/**
 * @param {string} name
 * @param {unknown} ok
 * @param {string} [detail]
 * @returns {Result}
 */
export function result(name, ok, detail) {
  return detail ? { name, ok: Boolean(ok), detail } : { name, ok: Boolean(ok) };
}
