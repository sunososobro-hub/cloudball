# tests/realism handoff (max 20 lines)
## Done
- `rules.mjs` + `check.mjs` (#1597, shim `tests/realism.check.mjs`): baseball logic of the engine plan, one line per rule, blocking.
- `measured.mjs` (#1622 part 1, shim `tests/realism_measured.check.mjs`): measured rules of the picture over the locked game (seed 704) and
  studio seeds 1-40, report-only. Ten rules (cap reached): ball_above_ground, ball_no_jump, glove_to_ball, fielder_speed, runner_speed, fans_face_ball,
  walk_on_off (`drawnWalks`: half-inning jogs (`brkJog`, part 7), opening jog (PRE, `brkJog`, part 8), manager, old pitcher, reliever, pinch runner, defensive replacement (`defSubPos`), catcher visit; `walkFault`),
  studio seeds 1-40, report-only. Seven rules: ball_above_ground, ball_no_jump, glove_to_ball, fielder_speed, runner_speed, fans_face_ball,
  walk_on_off (`drawnWalks`: manager, old pitcher, reliever, pinch runner, defensive replacement (`defSubPos`), catcher visit; `walkFault`),
  foot_slide (`stepSlide`: render/gait.js `legSwing` + `phasePerM`, the ones game.js animate calls; blocking since #1681: 0 skate, stride = leg swing).
  studio seeds 1-40, report-only. Ten rules (cap reached; part 10: the seven with a clean baseline are blocking, walk_on_off / ball_in_body / foot_slide still report): ball_above_ground, ball_no_jump, glove_to_ball, fielder_speed, runner_speed, fans_face_ball,
  walk_on_off (`drawnWalks`: half-inning jogs (`brkJog`, part 7), manager, old pitcher, reliever, pinch runner, defensive replacement (`defSubPos`), catcher visit; `walkFault`),
  ball_in_body (part 5: ball vs the fielder's torso cylinder `BODY_R` / `BODY_H` at every catch / pickup; part 12: grounder outs clean, glove `GB_GLOVE_IN` .1 -> ball 0.3 m out front; part 13: hit rolls rest `ROLL_PICK_OUT` .3 m out front (`rollEndFor`, glove side if it lands on him; `?off=pickout`): 100%, blocking), watchers_in_reach (part 6: non-acting fielders + 4 umpires at rest, `gazeWant(...).within` of the live ball; 100% on dev, fielder reach is head 1.2 + torso pi so it only fails on a bug), foot_slide (`stepSlide`: game.js animate's leg swing vs ground per step, unit gait; 82% on dev: runs under ~6 m/s skate, swing shrinks, phase does not).
## Add a measured rule (hard cap REALISM_MAX_RULES = 10, owner #1622)
- One entry in `MEASURED` (`name`, `unit`, `min` share, `blocking: false`), its limit as a named `export const` with the real-world source in
  the comment, and one `mark('<name>', ok, () => 'where')` per sample inside `measure()`. Put the new table in the PR body.
- Set `blocking: true` only when the rule's baseline on dev is clean (fail 0, or share >= min); never loosen a limit to get there.
## Next
- #1621 (d2) one ball path module: sample fly-ball frames too (today only grounders, rolls, ground-rule and dropped-fly balls are pure).
- walk_on_off: half-inning and opening jogs are in (parts 7-8, `render/brkjog.js brkJog`; 18 walks per BRK, 9 per PRE, all pass). Not measured: walks / jogs without a pure module.
- walk_on_off: inning-break / opening jogs need `game.js brkSwap` (path, `JOG_SPEED`, `BRK_ON_AT`) moved into `render/brkjog.js` first.
- Unmeasured from #1622: ball inside a body (bat boy: blocking in `tests/batboy.check.mjs`); 2 slots left. foot_slide uses gait.js (no literals to keep in step); walks not sampled.
- #1620 (d1) attention point: add the non-acting fielder / umpire share against their limits (`gazeWant(...).within`).
- walk_on_off: half-inning jogs are in (part 7, `render/brkjog.js brkJog`, 18 walks per BRK); the opening jog (game.js PRE branch) still draws inline: move it to `brkJog` too, then add it.
- Unmeasured from #1622: bat boy / loose bat vs a body (blocking in `tests/batboy.check.mjs`); 0 slots left: a new rule replaces one; ball_in_body samples the catch moment only, not the frames before. foot_slide copies game.js animate's literals (2.4, .9, 6, 9): change both; walks not sampled.
## Traps
- fans_face_ball reads the facing the crowd cards show (`render/attention.js` gazeYaw, #1620 part 1): 67.1% -> 99.8%. It measures the card's yaw against the drawn ball, not a GPU frame; `?off=attn` is the old row-front crowd.
- walk_on_off is blocking (part 9): the locked game's 8 CHG frames are 14 s (old engine, shorter than `CHG_WALK_S` = CW_SIGNAL + CW_JOG), so they are skipped and counted, not judged. Outfield replacements would fail too (CF 93 m in `DS_DUR` 8 s).
- Only pure modules are measured; anything composed inside `render/game.js` (fly arc, fielder facing) is invisible here until it moves out.
