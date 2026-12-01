# ui

HUD/scorebug, landscape mode, voting. The markup and CSS currently live in the root `play.html`; the script parts are still inside `render/game.js` and move here in follow-up PRs.

## The look (#1144; read before a UI change)
- Page: light `--bg` #f4f6f9 from `ui/guide.css` `:root` (the one base; no page brings its own palette or `color-scheme`; `tests/sitelook.check.mjs` guards it).
- Panel: white `--panel`, `--line` hairline, `--r` 10 px corners, padded (A2, #1137).
- Primary: navy `--accent` #0b2a5b = selected / main control, text `--on-accent`; chips and buttons 44 px high.
- Accent: red `--gold` #bf0d3e = the one main action or the current step (the name is old; the value is red).
- Dark surfaces, only these: the 3D stage (`play.html`, `park.html`), the navy score bug (`--sb-*`), the 9-grid field of `baseball9.html`.
