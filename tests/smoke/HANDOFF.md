# tests/smoke handoff
Done: `play.mjs` (boot + non-black centre, in CI), `webgpu.mjs` (shader smoke), `frames.mjs` (#1588: fake clock, 32x18 grid diff vs `frames/<tier>.json`, blank-view guard).
Next (#1588):
- Part 4 fixed the blank view: the WebGPU launch flags made the canvas flat navy; frames.mjs now launches WebGL only (like play.mjs). Baselines rewritten; two compare runs match 0.0%.
- t2 is the same picture as t0 (0.0% apart) and the HUD still says `畫質 0/3`: `zu_gfx=low` does not reach tier 2 (or the tier label is not tier-aware). Fix before trusting t2.
- Shots look at home plate: no crowd in view. Add a frame whose camera shows the stands, then prove a hidden crowd FAILs (revert 44c6f232 render/game.js locally).
- Then the dev->main contact sheet (ci.yml, protected).
Traps: cdn.jsdelivr.net is blocked in cloud sessions -> `npm i three@0.186.1` and `OFFLINE_THREE=<node_modules/three>`; `NODE_PATH=$(npm root -g)` for playwright; ~2 min boot per tier, run tiers in parallel with `FRAMES_TIER` + distinct `PORT`.

Part 5 (unfinished, no PR): found why t2 == t0: `zu_gfx=low` only sets gfxLow (no post pass); the tier is read from `zu_tier` ('<n>@<ms>@<build>', 6 h keep, render/game.js ~2712). frames.mjs t2 now also sets `zu_tier=2` stamped in-page, plus `FRAMES_READY_MS` to lengthen the boot wait. UNVERIFIED: on a 2-core cloud box the t2 boot never woke #enter in 180 s nor in 420 s (t0 not retried), so no baseline rewrite. Next: run t2 and t0 each alone on a faster machine/longer wait, rewrite t2.json, check t2 HUD says 畫質 2/3.
Part 5 resume (fix/1588-r6, C): the stall is not the tier: on current dev the boot throws `Cannot read properties of undefined (reading 'getMaxAnisotropy')` (#1600, revert PR #1606), BOOT.t ends `game@775,stall@button`, so #enter never wakes. Re-run t2 after #1606 merges.
