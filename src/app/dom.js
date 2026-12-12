/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Small DOM helpers and motion utilities shared by the views.

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

/** True when the user asked for less motion. Every looping or count-up effect checks this. */
export function reducedMotion() {
  return motionQuery.matches;
}

/**
 * @template {Element} [T=HTMLElement]
 * @param {string} selector
 * @param {ParentNode} [root]
 * @returns {T}
 */
export function $(selector, root = document) {
  const node = root.querySelector(selector);
  if (!node) throw new Error(`Missing element: ${selector}`);
  return /** @type {T} */ (node);
}

/**
 * @param {string} tag
 * @param {Record<string, string | number | boolean | null | undefined>} [attrs]
 * @param {Array<Node | string | null | undefined | false>} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = String(value);
    else if (key === "text") node.textContent = String(value);
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * An icon from the sprite in index.html (symbol id "i-<name>"). Decorative:
 * the button around it carries the name.
 * @param {string} name
 * @returns {SVGSVGElement}
 */
export function icon(name) {
  const svg = /** @type {SVGSVGElement} */ (document.createElementNS(SVG_NS, "svg"));
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

/**
 * Stagger entrance animations: each node gets --i = its position.
 * @param {Iterable<HTMLElement>} nodes
 */
export function stagger(nodes) {
  let i = 0;
  for (const node of nodes) node.style.setProperty("--i", String(i++));
}

/** @type {WeakMap<Element, number>} */
const frames = new WeakMap();

/**
 * Counts a number up (or down) to a new value. Reduced motion shows it at once.
 * @param {HTMLElement} node
 * @param {number} to
 * @param {(n: number) => string} [format]
 */
export function countUp(node, to, format = (n) => String(n)) {
  const from = Number(node.dataset.value ?? "0");
  node.dataset.value = String(to);
  const pending = frames.get(node);
  if (pending !== undefined) cancelAnimationFrame(pending);
  if (reducedMotion() || from === to || Number.isNaN(from)) {
    node.textContent = format(to);
    return;
  }
  const started = performance.now();
  const duration = 750;
  /** @param {number} now */
  const step = (now) => {
    const k = Math.min(1, (now - started) / duration);
    const eased = 1 - Math.pow(1 - k, 3);
    node.textContent = format(Math.round(from + (to - from) * eased));
    if (k < 1) frames.set(node, requestAnimationFrame(step));
    else frames.delete(node);
  };
  frames.set(node, requestAnimationFrame(step));
}

/**
 * Re-renders a list and animates rows that moved (FLIP). Rows are matched by
 * their data-id attribute.
 * @param {HTMLElement} container
 * @param {() => void} render
 */
export function flipList(container, render) {
  /** @type {Map<string, number>} */
  const before = new Map();
  for (const row of container.querySelectorAll("[data-id]")) {
    before.set(/** @type {HTMLElement} */ (row).dataset.id ?? "", row.getBoundingClientRect().top);
  }
  render();
  if (reducedMotion()) return;
  for (const row of container.querySelectorAll("[data-id]")) {
    const node = /** @type {HTMLElement} */ (row);
    const prev = before.get(node.dataset.id ?? "");
    if (prev === undefined) continue;
    const dy = prev - node.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    node.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
      duration: 320,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    });
  }
}

/**
 * Crossfades a view change with the View Transitions API where it exists.
 * @param {() => void} change
 */
export function transition(change) {
  const doc = /** @type {any} */ (document);
  if (typeof doc.startViewTransition === "function" && !reducedMotion()) {
    doc.startViewTransition(change);
  } else {
    change();
  }
}

/** @param {string} message */
export function announce(message) {
  const live = $("#live");
  live.textContent = "";
  // A new text node after a tick, so screen readers announce a repeated message too.
  setTimeout(() => {
    live.textContent = message;
  }, 30);
}

let toastTimer = 0;
/**
 * A short message that disappears by itself. Also announced to screen readers.
 * @param {string} message
 * @param {number} [ms]
 */
export function toast(message, ms = 3200) {
  const node = $("#toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    node.hidden = true;
  }, ms);
}
