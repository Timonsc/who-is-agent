#!/usr/bin/env python3
"""Bundle the game into one self-contained HTML file (dist/whos-the-agent.html).

Inlines styles.css, i18n.js, words.js, words-nl.js, words-tr.js, app.js and the icon. Drops the PWA bits (manifest,
service worker), which need a real web server anyway. The Google Font is the only
external resource; without internet the page falls back to the system font.
"""
import base64
import re
from pathlib import Path

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text()


def read(name):
    return (root / name).read_text()


def inline_script(name):
    js = read(name)
    if "</script" in js.lower():
        raise SystemExit(f"{name} contains '</script', cannot inline it safely")
    return f"<script>\n{js}</script>"


icon = "data:image/svg+xml;base64," + base64.b64encode((root / "icon.svg").read_bytes()).decode()

replacements = [
    (r'\s*<link rel="manifest"[^>]*>', ""),
    (r'\s*<link rel="apple-touch-icon"[^>]*>', ""),
    (r'<link rel="icon" href="icon.svg"', f'<link rel="icon" href="{icon}"'),
    (r'<link rel="stylesheet" href="styles.css" />', f"<style>\n{read('styles.css')}</style>"),
    (r'<script src="i18n.js"></script>', inline_script("i18n.js")),
    (r'<script src="words.js"></script>', inline_script("words.js")),
    (r'<script src="words-nl.js"></script>', inline_script("words-nl.js")),
    (r'<script src="words-tr.js"></script>', inline_script("words-tr.js")),
    (r'<script src="app.js"></script>', inline_script("app.js")),
]
for pattern, value in replacements:
    html, n = re.subn(pattern, lambda _: value, html)
    if n != 1:
        raise SystemExit(f"expected exactly one match for {pattern!r}, got {n}")

out = root / "dist" / "whos-the-agent.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(f"wrote {out.relative_to(root)} ({len(html.encode()) // 1024} KB)")
