/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// App-level checks that read the project files: versions agree, the offline
// shell lists every module, first-party files carry the copyright header, and
// the palette meets WCAG AA contrast in both themes.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (/** @type {string} */ rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).split(path.sep).join("/")],
  );

const pkg = JSON.parse(read("package.json"));
const swVersion = /const VERSION = "([^"]+)"/.exec(read("sw.js"))?.[1];

test("package.json and the service worker report the same version", () => {
  assert.ok(swVersion, "sw.js has a VERSION constant");
  assert.equal(swVersion, pkg.version);
});

test("the changelog starts with the current version", () => {
  const first = read("CHANGELOG.md").split("\n").find((l) => l.startsWith("## "));
  assert.ok(first?.startsWith(`## ${pkg.version} `), `top entry is ${first}`);
});

test("the offline shell lists every first-party module and stylesheet", () => {
  const sw = read("sw.js");
  const files = [...walk("src"), ...walk("styles")].filter((f) => /\.(js|css)$/.test(f));
  for (const f of files) assert.ok(sw.includes(`"./${f}"`), `sw.js is missing ./${f}`);
});

test("the offline shell lists every vendored font, and the stylesheet uses each one", () => {
  const sw = read("sw.js");
  const css = read("styles/app.css");
  const fonts = walk("fonts").filter((f) => f.endsWith(".woff2"));
  assert.ok(fonts.length > 0, "fonts/ has woff2 files");
  for (const f of fonts) {
    assert.ok(sw.includes(`"./${f}"`), `sw.js is missing ./${f}`);
    assert.ok(css.includes(`url("../${f}")`), `app.css has no @font-face for ${f}`);
    assert.ok(read("THIRD-PARTY-NOTICES.md").includes(f.split("/").pop() ?? f), `THIRD-PARTY-NOTICES.md doesn't list ${f}`);
  }
});

test("the offline shell lists the page and manifest", () => {
  const sw = read("sw.js");
  for (const f of ["./index.html", "./manifest.webmanifest", "./icon.svg"]) assert.ok(sw.includes(`"${f}"`), f);
});

test("first-party source files start with the copyright header", () => {
  const files = [...walk("src"), ...walk("tests/unit"), ...walk("tests/browser"), ...walk("scripts"), "sw.js", "index.html", "icon.svg"]
    .filter((f) => /\.(js|mjs|css|html|svg|ps1|cmd|command)$/.test(f) && !f.endsWith("ps1.txt"));
  const header = "Stillpoint · © 2026 Silverlight DevTech. All rights reserved.";
  for (const f of files) {
    // HTML keeps its doctype on line 1, so its header comes on line 2.
    const top = read(f).split(/\r?\n/).filter((l) => l.trim() !== "").slice(0, f.endsWith(".html") ? 2 : 1);
    assert.ok(top.some((l) => l.includes(header)), `${f} has no header at the top`);
  }
});

test("relative URLs only: no absolute paths in the page, manifest or service worker", () => {
  for (const f of ["index.html", "manifest.webmanifest", "sw.js", "styles/app.css"]) {
    const text = read(f);
    assert.equal(/(href|src|url\()\s*=?\s*["'(]\/[^/]/.test(text), false, `${f} has a root-relative URL`);
  }
  assert.equal(JSON.parse(read("manifest.webmanifest")).start_url, "./");
  assert.equal(JSON.parse(read("manifest.webmanifest")).scope, "./");
});

/** @param {string} hex */
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
/** @param {string} a @param {string} b */
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * The custom properties declared in one theme block of the stylesheet.
 * @param {string} selector
 * @returns {Record<string, string>}
 */
function themeVars(selector) {
  const css = read("styles/app.css");
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `no block for ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  /** @type {Record<string, string>} */
  const vars = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2];
  return vars;
}

test("text and phase colours meet WCAG AA (4.5:1) in the light theme", () => {
  const v = themeVars(':root[data-theme="light"]');
  for (const [text, bg] of [
    [v.ink, v.surface],
    [v.muted, v.surface],
    [v.muted, v["surface-2"]],
    [v["on-brand"], v.brand],
    [v.work, v.surface],
    [v.break, v.surface],
    [v.long, v.surface],
    [v.work, v.bg],
  ]) {
    assert.ok(contrast(text, bg) >= 4.5, `${text} on ${bg} is ${contrast(text, bg).toFixed(2)}`);
  }
});

test("text and phase colours meet WCAG AA (4.5:1) in the dark theme", () => {
  const v = themeVars(':root[data-theme="dark"]');
  for (const [text, bg] of [
    [v.ink, v.surface],
    [v.muted, v.surface],
    [v.muted, v["surface-2"]],
    [v["on-brand"], v.brand],
    [v.work, v.surface],
    [v.break, v.surface],
    [v.long, v.surface],
  ]) {
    assert.ok(contrast(text, bg) >= 4.5, `${text} on ${bg} is ${contrast(text, bg).toFixed(2)}`);
  }
});

test("the focus overlay (always dark) keeps its text readable", () => {
  const v = themeVars(".focus");
  for (const [text, bg] of [
    [v.ink, v.bg],
    [v.muted, v.bg],
    [v.ink, v["surface-2"]],
    [v.muted, v["surface-2"]],
    [v["on-brand"], v.brand],
    [v.work, v.bg],
    [v.break, v.bg],
    [v.long, v.bg],
  ]) {
    assert.ok(contrast(text, bg) >= 4.5, `${text} on ${bg} is ${contrast(text, bg).toFixed(2)}`);
  }
});

test("the phase rings are clearly visible against the page (3:1 for graphics)", () => {
  const light = themeVars(':root[data-theme="light"]');
  const dark = themeVars(':root[data-theme="dark"]');
  for (const k of ["work", "break", "long"]) {
    assert.ok(contrast(light[k], light.surface) >= 3, `light ${k}`);
    assert.ok(contrast(dark[k], dark.surface) >= 3, `dark ${k}`);
  }
});
