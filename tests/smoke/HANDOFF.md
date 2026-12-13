# tests/smoke handoff
Done: `play.mjs` (boot + non-black centre, in CI), `webgpu.mjs` (shader smoke), `frames.mjs` (#1588: fake clock, 32x18 grid diff vs `frames/<tier>.json`, blank-view guard).
Next (#1588):
- Part 4 fixed the blank view: the WebGPU launch flags made the canvas flat navy; frames.mjs now launches WebGL only (like play.mjs). Baselines rewritten; two compare runs match 0.0%.
- Shots look at home plate: no crowd in view. Add a frame whose camera shows the stands, then prove a hidden crowd FAILs (revert 44c6f232 render/game.js locally).
- Then the dev->main contact sheet (ci.yml, protected).
Traps: cdn.jsdelivr.net is blocked in cloud sessions -> `npm i three@0.186.1` and `OFFLINE_THREE=<node_modules/three>`; `NODE_PATH=$(npm root -g)` for playwright; ~2 min boot per tier, run tiers in parallel with `FRAMES_TIER` + distinct `PORT`.

Part 5 (done, fix/1588-r7): t2 is real tier 2 now. A stored `zu_tier` is only a start the frame guard climbs back from (after the minutes-long boot it was 0 again); frames.mjs clicks 畫面 once (setTier(2) = guard floor) and FAILs unless the HUD says `畫質 <n>/3`. t2.json rewritten; compare runs t0/t2 0.0%; t0 vs t2 34% of cells differ > 4 (none > 28).
