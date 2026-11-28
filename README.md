# Who's the Agent?

Pass-the-phone party game. Everyone sees the same secret word, except one player: the agent.

## Play

Hosted on GitHub Pages: https://timonsc.github.io/who-is-agent/
(single-file download: https://timonsc.github.io/who-is-agent/whos-the-agent.html).
Every push to `main` redeploys via `.github/workflows/pages.yml`, which also runs `build-single.py`.

## Run locally

Static files only, no build step.

- Over Tailscale with HTTPS (persists across reboots, enables offline/"Add to Home Screen"):
  `tailscale serve --bg --https=8443 "$PWD"` then open `https://<machine>.<tailnet>.ts.net:8443/`
  (Serve must be enabled once for the tailnet in the Tailscale admin console.)
- Quick HTTP on the Tailscale IP only:
  `python3 -m http.server 8765 --bind "$(tailscale ip -4)"`
- Local: `python3 -m http.server 8765` or just open `index.html`.

## Files

- `app.js` - game flow, screens and scoring
- `words.js` - categories and word lists (edit to add your own)
- `styles.css` - look and feel
- `sw.js` - network-first service worker for offline play (HTTPS only)
- `build-single.py` - bundles everything into `dist/whos-the-agent.html` (see below)

## Single-file version

The game can be shared as one HTML file that anyone opens directly in a browser, no server needed
(send it by chat, AirDrop, email, USB stick...).

### Build

```sh
python3 build-single.py
```

Requires only Python 3 (standard library). It writes `dist/whos-the-agent.html` by taking
`index.html` and inlining:

- `styles.css` into a `<style>` tag
- `words.js` and `app.js` into `<script>` tags (in that order)
- `icon.svg` as a base64 data URI favicon

It also drops the web-app manifest and Apple touch icon links, which only make sense on a server.
The script stops with an error if any of those tags in `index.html` changed shape, so update
`build-single.py` when you rename or add shipped files.

`dist/` is generated output: edit the sources, then rebuild. Never edit the bundled file by hand.

### Limitations of the single file

- The Google Font loads from the internet; offline the game falls back to the system font.
- No "Add to Home Screen" or offline caching (the service worker needs HTTPS hosting).
- Players and scores are stored per browser, like the hosted version.
- iPhones are a poor fit: iOS opens a received HTML file in a Quick Look preview that does not run
  JavaScript. Send iPhone players the hosted link instead.
