/* Stillpoint · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Sound, notifications, the completion burst, and the ring. The sound and
// notification paths never throw: a missing feature just does nothing.
import { reducedMotion } from "./dom.js";

/** @type {AudioContext | null} */
let audio = null;

/**
 * Creates the audio context. Call from a user gesture (the first Start click),
 * because browsers keep audio silent until the user has interacted with the page.
 */
export function unlockSound() {
  try {
    if (!audio) {
      const AC = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
      if (AC) audio = new AC();
    }
    audio?.resume?.();
  } catch {
    audio = null;
  }
}

/**
 * A soft three-note chime, a few hundred milliseconds of sine waves with a slow fade.
 * @param {number} [volume]
 */
export function chime(volume = 0.12) {
  if (!audio || audio.state === "closed") return;
  const ctx = audio;
  const t0 = ctx.currentTime;
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = t0 + i * 0.18;
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 1.5);
  });
}

/** @returns {"unsupported" | NotificationPermission} */
export function notificationState() {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/**
 * Asks for permission. Only call this from a click, as browsers require.
 * @returns {Promise<"unsupported" | NotificationPermission>}
 */
export async function requestNotifications() {
  if (!("Notification" in window)) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Shows a notification only when the tab is in the background and permission is granted.
 * @param {string} title
 * @param {string} body
 */
export function notifyIfHidden(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (document.visibilityState !== "hidden") return;
  try {
    new Notification(title, { body, tag: "stillpoint", silent: true });
  } catch {
    // Some browsers only allow notifications through a service worker; the page still works.
  }
}

/**
 * Sparks fly out from the ring centre. Skipped under reduced motion.
 * @param {HTMLElement} origin
 * @param {number} [count]
 */
export function burst(origin, count = 16) {
  if (reducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const spark = document.createElement("span");
    spark.className = "spark";
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const dist = 110 + Math.random() * 90;
    spark.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    spark.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
    spark.style.animationDelay = `${Math.random() * 0.12}s`;
    origin.append(spark);
    setTimeout(() => spark.remove(), 1200);
  }
}

/**
 * The completion check: shown for a moment on the ring.
 * @param {HTMLElement} check
 */
export function showCheck(check) {
  check.classList.add("show");
  setTimeout(() => check.classList.remove("show"), 1700);
}

/** Circumference of the ring (radius 90 in a 200 viewBox). */
export const RING_CIRCUMFERENCE = 2 * Math.PI * 90;

/**
 * Draws the ring for a timer. `elapsed` is 0 at the start of a phase and 1 at its end.
 * @param {SVGCircleElement} bar
 * @param {number} elapsed
 */
export function drawRing(bar, elapsed) {
  bar.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  bar.style.strokeDashoffset = String(RING_CIRCUMFERENCE * Math.min(1, Math.max(0, elapsed)));
}
