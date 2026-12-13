# tests/smoke handoff
Done: `play.mjs` (boot + non-black centre, in CI), `webgpu.mjs` (shader smoke), `frames.mjs` (#1588: fake clock, 32x18 grid diff vs `frames/<tier>.json`, blank-view guard).
Next (#1588):
- Part 4 fixed the blank view: the WebGPU launch flags made the canvas flat navy; frames.mjs now launches WebGL only (like play.mjs). Baselines rewritten; two compare runs match 0.0%.
- Then the dev->main contact sheet (ci.yml, protected).
Traps: cdn.jsdelivr.net is blocked in cloud sessions -> `npm i three@0.186.1` and `OFFLINE_THREE=<node_modules/three>`; `NODE_PATH=$(npm root -g)` for playwright; ~2 min boot per tier, run tiers in parallel with `FRAMES_TIER` + distinct `PORT`.

Part 5 (done, fix/1588-r7): t2 is real tier 2 now. A stored `zu_tier` is only a start the frame guard climbs back from (after the minutes-long boot it was 0 again); frames.mjs clicks 畫面 once (setTier(2) = guard floor) and FAILs unless the HUD says `畫質 <n>/3`. t2.json rewritten; compare runs t0/t2 0.0%; t0 vs t2 34% of cells differ > 4 (none > 28).

Part 6 (done, fix/1588-r8): scenario `t0f` = tier 0 with the opening flyover (#1601) on (it is off under navigator.webdriver, so frames.mjs hides the flag); shots at 0.5 s / 1 s show both foul-line stands and the crowd. Baseline `frames/t0f.json`; a second compare run matched 0.0%.
Hidden-crowd proof: with `c.mesh.visible=false` on the crowd cards `t0f` FAILs (12.5% / 12.0% of cells differ, limit 6%). Reverting 44c6f232 itself does NOT fail it: that bug is a WebGPU pipeline error (empty WGSL OutputType) and frames.mjs runs WebGL (WebGPU flags blank the canvas under swiftshader, part 4); `webgpu.mjs` is the check for it.
Part 7 (fix/1588-r9): ci.yml job `frames` (PRs into main only, not required): runs frames.mjs with FRAMES_OUT, uploads `frames-contact-sheet`, lists shots in the step summary. Untested in Actions until the first dev->main PR; ci.yml is protected (Opus PASS).
