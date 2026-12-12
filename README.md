# Stillpoint

A calm focus timer. Work sessions and breaks, a task list where each session counts toward a task, and gentle progress tracking: sessions today and this week, focus minutes, your streak, and a 14-day chart.

Use it online: https://lance6x5.github.io/stillpoint/

## Use it

- Open `start.cmd` (Windows) or `start.command` (Mac, Linux), or run `node scripts/serve.mjs --open`. The app opens at http://localhost:5213/.
- No Node.js? On Windows, `start.cmd` falls back to a built-in PowerShell server.
- After the first visit it works with no network at all.

Everything stays on this device: tasks, sessions and settings live in the browser's local storage. Nothing is sent anywhere.

### Keyboard

| Key | Action |
| --- | --- |
| Space | Start, pause or resume |
| R | Reset the current session |
| S | Skip to the next phase |
| F | Focus mode on or off |
| Esc | Leave focus mode or close a dialog |
| ? | Show the shortcut list |

Tasks can be reordered by dragging the grip, with the arrow keys on a focused grip, or with the up and down buttons.

## Develop

No npm packages and no build step. Plain ES modules with JSDoc types.

```
npm test                          unit tests (node --test)
npm run typecheck                 type check with the TypeScript copy bundled with VS Code
node scripts/test-browser.mjs     browser tests (needs Chrome or Edge; set CHROME_PATH to pick one)
```

The browser tests serve the app at the root and under `/stillpoint/`, drive it with real key, mouse and typing events, and fail on any console error, HTTP error, failed request, or request to another origin. The app exposes a clock hook only with `?debug=1`, which the tests use to finish a session without waiting 25 minutes.

Layout: `src/core/` holds the pure logic (timer state machine, tasks, stats, storage migrations) and `src/app/` the DOM code. `fonts/` holds the Lora and Raleway WOFF2 files (SIL Open Font License, listed with their SHA-256 in THIRD-PARTY-NOTICES.md). `sw.js` caches the app shell and the fonts; bump its `VERSION` together with `package.json` when the app changes.
