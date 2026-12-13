# tests/smoke handoff
Done: `play.mjs` (boot + non-black centre, in CI), `webgpu.mjs` (shader smoke), `frames.mjs` (#1588: fake clock, 32x18 grid diff vs `frames/<tier>.json`, blank-view guard).
Next (#1588):
- frames.mjs shots are blank under swiftshader: the 3D view is one flat navy colour (~7,11,22) and the game clock stays 0:00 after 2 fake seconds, so the part 1 baselines are blank and the guard now FAILs them. With #1587 reverted the old check still passed (t0 0.0%, t2 1.4%).
  Find why the park does not draw while `page.clock` is paused (async pipeline compiles / promises waiting on real time?), then rewrite the baselines with `FRAMES_UPDATE=1` (the guard refuses blank ones).
- Both tiers report `畫質 0/3`: `zu_gfx=low` does not reach tier 2 before boot; check the tier label before trusting t2.
- Then prove a hidden crowd FAILs (revert 44c6f232 render/game.js locally), and the dev->main contact sheet (ci.yml, protected).
Traps: cdn.jsdelivr.net is blocked in cloud sessions -> `npm i three@0.186.1` and `OFFLINE_THREE=<node_modules/three>`; `NODE_PATH=$(npm root -g)` for playwright; ~2 min boot per tier, run tiers in parallel with `FRAMES_TIER` + distinct `PORT`.
