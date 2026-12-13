# tests/realism handoff (max 20 lines)
## Done
- `rules.mjs` + `check.mjs` (#1597, shim `tests/realism.check.mjs`): baseball logic of the engine plan, one line per rule, blocking.
- `measured.mjs` (#1622 part 1, shim `tests/realism_measured.check.mjs`): measured rules of the picture over the locked game (seed 704) and
  studio seeds 1-40, report-only. Seven rules: ball_above_ground, ball_no_jump, glove_to_ball, fielder_speed, runner_speed, fans_face_ball,
  walk_on_off (`drawnWalks`: manager, old pitcher, reliever, pinch runner, defensive replacement (`defSubPos`), catcher visit; `walkFault`).
## Add a measured rule (hard cap REALISM_MAX_RULES = 10, owner #1622)
- One entry in `MEASURED` (`name`, `unit`, `min` share, `blocking: false`), its limit as a named `export const` with the real-world source in
  the comment, and one `mark('<name>', ok, () => 'where')` per sample inside `measure()`. Put the new table in the PR body.
- Set `blocking: true` only when the rule's baseline on dev is clean (fail 0, or share >= min); never loosen a limit to get there.
## Next
- #1621 (d2) one ball path module: sample fly-ball frames too (today only grounders, rolls, ground-rule and dropped-fly balls are pure).
- #1620 (d1) attention point: fans_face_ball reads the blended facing; add the non-acting fielder / umpire share against their limits.
- walk_on_off: inning-break / opening jogs need `game.js brkSwap` (path, `JOG_SPEED`, `BRK_ON_AT`) moved into `render/brkjog.js` first.
- Still unmeasured from #1622: feet sliding per step, ball inside a body (bat boy trip: blocking in `tests/batboy.check.mjs`). Three rule slots left.
- #1620 (d1) attention point: add the non-acting fielder / umpire share against their limits (`gazeWant(...).within`).
- walk_on_off: add the defensive replacement (`dsJog`, needs the lineup's position), bat boy, catcher visit, inning-break jogs (`brkjog`).
- Still unmeasured from #1622: feet sliding per step, ball inside a body. Three rule slots are left under the cap.
## Traps
- fans_face_ball reads the facing the crowd cards show (`render/attention.js` gazeYaw, #1620 part 1): 67.1% -> 99.8%. It measures the card's yaw against the drawn ball, not a GPU frame; `?off=attn` is the old row-front crowd.
- walk_on_off fails 8 on dev: the locked game's CHG frames are 14 s (old engine), `newAt` starts at 14 s, so the reliever pops onto the rubber (#611).
- An outfield defensive replacement would fail walk_on_off (CF 93 m in `DS_DUR` 8 s = 13 m/s); the 41 games only have C and SS ones.
- Only pure modules are measured; anything composed inside `render/game.js` (fly arc, fielder facing) is invisible here until it moves out.
