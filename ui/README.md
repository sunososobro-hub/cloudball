# ui

HUD/scorebug, landscape mode, voting. The markup and CSS currently live in the root `play.html`; the script parts are still inside `render/game.js` and move here in follow-up PRs.

## The look (#1144; read before a UI change)
- Page: light `--bg` #f4f6f9 from `ui/guide.css` `:root` (the one base; no page brings its own palette or `color-scheme`; `tests/sitelook.check.mjs` guards it).
- Panel: white `--panel`, `--line` hairline, `--r` 10 px corners, padded (A2, #1137).
- Primary: navy `--accent` #0b2a5b = selected / main control, text `--on-accent`; chips and buttons 44 px high.
- Accent: red `--gold` #bf0d3e = the one main action or the current step (the name is old; the value is red).
- Dark surfaces, only these: the 3D stage (`play.html`, `park.html`), the navy score bug (`--sb-*`), the 9-grid field of `baseball9.html`.

## Words (#1173; the owner's rules for every visible line, guarded by `tests/playerwords.check.mjs`)
1. Say what the player can do and what happens to his player or team, never how it is computed or stored; one short sentence per block.
2. Banned in player-visible text (dev facts go inside `.dev-only`): 開發版, 伺服器, 雜湊, 鑰匙, 引擎, 種子, drand, jsDelivr, three.js, CC0, 倉庫, 中位數, localStorage; 「瀏覽器」 only in the one line about where the player is saved.
3. One name per thing: 球團 (not 公會 / 工會), 臂力 (batters too, not 「傳球」), 熱身賽季 (not 試跑), 綜合 for the overall number.
4. A new page or message follows these rules; the check scans root `*.html` outside comments, scripts and `.dev-only`.
