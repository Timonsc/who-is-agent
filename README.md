# Who's the Agent?

Pass-the-phone party game. Everyone sees the same secret word, except one player: the agent.

## Run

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
