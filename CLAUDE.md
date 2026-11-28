# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mobile-first, pass-the-phone party game ("Who's the Agent?"). Plain static HTML/CSS/JS: no build step, no dependencies, no test suite or linter. Serving options (local, Tailscale IP, `tailscale serve` HTTPS) are in `README.md`. `build-single.py` bundles everything into `dist/whos-the-agent.html` (generated, gitignored - never edit it). Pushing to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`; add new shipped files to its copy step and to `sw.js`.

## Scope of the app

The phone only does two jobs: the secret briefing (each player privately sees the word, or "you are the agent") and keeping score. Clues, discussion and voting happen at the table without the phone. The user explicitly asked for this - do not reintroduce in-app turn tracking, voting or guessing screens.

## Architecture (app.js)

- Three pieces of state:
  - `store` - persisted to `localStorage` under `whos-the-agent:v1` (players, selected categories, `agentHint`, `crazy`, scores, `used` words as `"<categoryId>:<word>"`). Always write through `saveStore()`, which tolerates unavailable storage.
  - `game` - the current round (word, category, `crazy` flag and agent `decoy` word, agent index, starter, reveal progress, outcome). Not persisted.
  - `ui` - current screen plus transient view flags.
- Screens are functions on `views` (`home`, `pass`, `playing`, `result`) that return HTML strings; `render()` replaces `#app` wholesale. Escape every user-provided string with `esc()`.
- Interaction is one delegated click listener: elements carry `data-action="<name>"` mapped to functions in `actions`. The add-player form and the hint checkbox use separate `submit`/`change` listeners.
- `words.js` is a classic script setting `window.CATEGORIES` (kept non-module so `index.html` also works from `file://`). Category `id`s are referenced by stored settings and `used` keys, so renaming an id drops it from saved data.

## Invariants

- The agent card and the word card must look identical at a glance (same `.card-face.back` styling); only the content differs. In crazy mode both render through `wordCard()`. Otherwise people across the table can spot the agent.
- `sw.js` is network-first with a fixed asset list; bump `CACHE` when adding or renaming shipped files.

## Verifying changes

Check UI changes in a phone-sized viewport with `chrome-devtools-axi` (`emulate --viewport "390x844x3,mobile,touch"`) and screenshot each affected screen. `game`, `ui`, `store` and `render` are top-level globals; in `eval`, wrap multi-statement code in an IIFE (`(() => { ...; render(); })()`), because plain statement sequences do not apply. The "Game over" button uses `confirm()`, so accept the dialog when scripting it.
