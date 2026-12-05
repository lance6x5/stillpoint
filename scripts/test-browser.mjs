/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// Browser tests without npm: launches the installed Chrome or Edge headless,
// drives it over the DevTools Protocol with Node's built-in WebSocket, and
// runs the suites in tests/browser/. Every suite fails on any console error,
// any HTTP 4xx/5xx, any failed request, and any request to another origin.
//   node scripts/test-browser.mjs
// Set CHROME_PATH to use a specific browser.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, startServer } from "./serve.mjs";

const BASE = "/stillpoint/";
/** @type {{ name: string, path: string, drive: string, offline?: boolean }[]} */
const SUITES = [
  { name: "the app at the root", path: "", drive: "tests/browser/flow.test.js" },
  { name: "the app under /stillpoint/", path: "stillpoint/", drive: "tests/browser/flow.test.js" },
  { name: "offline after the first visit", path: "", drive: "tests/browser/offline.test.js", offline: true },
];

const TIMEOUT_MS = 90_000;

/** Key presses as the DevTools protocol wants them. */
const KEYS = {
  " ": { key: " ", code: "Space", vk: 32, text: " " },
  r: { key: "r", code: "KeyR", vk: 82, text: "r" },
  s: { key: "s", code: "KeyS", vk: 83, text: "s" },
  f: { key: "f", code: "KeyF", vk: 70, text: "f" },
  "?": { key: "?", code: "Slash", vk: 191, text: "?", modifiers: 8 },
  Escape: { key: "Escape", code: "Escape", vk: 27, text: "" },
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(/** @type {string} */ (p)));
  if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
  return /** @type {string} */ (found);
}

class Cdp {
  /** @param {string} wsUrl */
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new Cdp(ws);
  }
  /** @param {WebSocket} ws */
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>} */
    this.pending = new Map();
    /** @type {((msg: any) => void)[]} */
    this.listeners = [];
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(String(e.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = /** @type {any} */ (this.pending.get(msg.id));
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  /** @param {string} expression */
  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = await startServer({ port: 0, base: BASE });
  const port = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
  const origin = `http://127.0.0.1:${port}`;

  // A throwaway browser profile outside the project, removed afterwards.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "stillpoint-test-"));
  const browserPath = findBrowser();
  const browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-sync",
      "--disable-background-networking",
      "--disable-component-update",
      "--window-size=1280,900",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Browser didn't start")), TIMEOUT_MS);
    browser.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    browser.once("exit", (code) => reject(new Error(`Browser exited (${code})`)));
  });
  const debugPort = new URL(wsUrl).port;

  let failed = 0;
  let passed = 0;
  try {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const page = targets.find((/** @type {any} */ t) => t.type === "page");
    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");

    /** Problems seen since the current suite started. */
    /** @type {string[]} */
    const problems = [];
    /** @type {Map<string, string>} */
    const urls = new Map();
    /** @param {string} url */
    const allowed = (url) => url.startsWith(origin) || /^(data|blob|about):/.test(url);
    cdp.listeners.push((msg) => {
      const p = msg.params;
      switch (msg.method) {
        case "Runtime.exceptionThrown":
          problems.push(`console error: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`);
          break;
        case "Runtime.consoleAPICalled":
          if (p.type === "error") problems.push(`console error: ${p.args.map((/** @type {any} */ a) => a.value ?? a.description).join(" ")}`);
          break;
        case "Log.entryAdded":
          if (p.entry.level === "error") problems.push(`console error: ${p.entry.text} ${p.entry.url ?? ""}`.trim());
          break;
        case "Network.requestWillBeSent":
          urls.set(p.requestId, p.request.url);
          if (!allowed(p.request.url)) problems.push(`request outside the app: ${p.request.url}`);
          break;
        case "Network.responseReceived":
          if (p.response.status >= 400) problems.push(`HTTP ${p.response.status}: ${p.response.url}`);
          break;
        case "Network.loadingFailed":
          if (!p.canceled) problems.push(`request failed: ${urls.get(p.requestId) ?? p.requestId} (${p.errorText})`);
          break;
        default:
      }
    });

    console.log(`Browser: ${browserPath}`);
    for (const suite of SUITES) {
      problems.length = 0;
      urls.clear();
      const url = origin + "/" + suite.path + "?debug=1";
      const loaded = `document.readyState === "complete" && location.href === ${JSON.stringify(url)}`;
      /** @type {{ name: string, ok: boolean, detail?: string }[]} */
      let results = [];
      try {
        // Each suite starts from an empty origin: no saved data, no service worker, no cache.
        await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" }).catch(() => {});
        await cdp.send("Page.navigate", { url });
        const deadline = Date.now() + TIMEOUT_MS;
        const waitLoaded = async () => {
          while (!(await cdp.evaluate(loaded).catch(() => false))) {
            if (Date.now() > deadline) throw new Error("page didn't load");
            await sleep(100);
          }
        };
        await waitLoaded();

        const ctx = {
          origin,
          evaluate: (/** @type {string} */ expr) => cdp.evaluate(expr),
          /** @param {string} expr @param {number} [ms] */
          waitFor: async (expr, ms = 6000) => {
            const end = Date.now() + ms;
            for (;;) {
              if (await cdp.evaluate(expr).catch(() => false)) return true;
              if (Date.now() > end) return false;
              await sleep(100);
            }
          },
          /** @param {string} key */
          press: async (key) => {
            const k = /** @type {any} */ (KEYS)[key];
            if (!k) throw new Error(`unknown key ${key}`);
            const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers: k.modifiers ?? 0 };
            await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base, text: k.text || undefined });
            if (k.text) await cdp.send("Input.dispatchKeyEvent", { type: "char", ...base, text: k.text });
            await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
          },
          /** @param {string} selector */
          click: async (selector) => {
            const at = await centre(cdp, selector);
            await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
            await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", clickCount: 1 });
            await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "left", clickCount: 1 });
          },
          /** @param {string} selector @param {number} dy */
          drag: async (selector, dy) => {
            const at = await centre(cdp, selector);
            await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
            await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "left", buttons: 1, clickCount: 1 });
            for (let i = 1; i <= 10; i++) {
              const y = at.y + (dy * i) / 10;
              await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y, button: "left", buttons: 1 });
              await sleep(16);
            }
            await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y + dy, button: "left", clickCount: 1 });
          },
          /** @param {string} text */
          type: (text) => cdp.send("Input.insertText", { text }),
          sleep,
          reload: async () => {
            await cdp.send("Page.reload");
            await sleep(150);
            await waitLoaded();
          },
        };

        const mod = await import(pathToFileURL(path.join(ROOT, suite.drive)).href);
        results = await mod.default(ctx, suite);
        if (suite.offline) {
          // Prime: the page has to be controlled by the service worker before the server goes away.
          await cdp.send("Page.reload");
          await sleep(150);
          await waitLoaded();
          await ctx.waitFor(`!!navigator.serviceWorker.controller`, 10000);
          server.closeAllConnections();
          await new Promise((r) => server.close(r));
          const down = await fetch(origin + "/" + suite.path).then(() => false, () => true);
          results.push({ name: "the local server is stopped", ok: down });
          await cdp.send("Page.reload");
          await sleep(300);
          await waitLoaded();
          const offline = await import(pathToFileURL(path.join(ROOT, suite.drive)).href);
          results.push(...(await offline.afterOffline(ctx)));
        }
      } catch (err) {
        results = [{ name: "suite ran to the end", ok: false, detail: err instanceof Error ? err.message : String(err) }];
      }
      console.log(`\n${suite.name}`);
      for (const r of results) {
        console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
        r.ok ? passed++ : failed++;
      }
      for (const p of problems) {
        console.log(`  FAIL ${p}`);
        failed++;
      }
    }
    cdp.close();
  } finally {
    const exited = new Promise((r) => browser.once("exit", r));
    browser.kill();
    if (server.listening) server.close();
    await Promise.race([exited, sleep(5000)]);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

/**
 * The centre of an element on screen, in CSS pixels.
 * @param {Cdp} cdp
 * @param {string} selector
 * @returns {Promise<{ x: number, y: number }>}
 */
async function centre(cdp, selector) {
  const at = await cdp.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!at) throw new Error(`no element for ${selector}`);
  return at;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
