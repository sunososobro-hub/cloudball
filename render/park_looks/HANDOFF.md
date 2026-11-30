# render/park_looks/ handoff (max 20 lines)
## Done
- #1056 part 1: `park.html?look=a|b1` (`&cam=low` = B1 eye-height drift). Owner 11-30 09:02 picked the hybrid route (realistic broadcast look);
  the stylized looks (low-poly, hand-painted) were dropped. Nothing in play.html, game.js or production changes.
- A = play.html in an iframe under its entry card (figures hidden, `intro_cam.js` drift); page.js only makes the card and chrome invisible
  (`visibility`, so `#intro.hidden` stays false). B1 builds its own park in `park.js` (layout numbers copied from game.js: stands, wall,
  towers, scoreboard; field shapes as `field_tex.js`) and flies the same shot (`tour.js`, `fitFov` as game.js).
- B1 `look_b1.js` (realtime half): day sun + PCFSoft shadows, code-generated equirect sky as `scene.environment`, ground shader = field map x
  CC0 grass/dirt detail (luma / measured mean) x view-dependent mowing checkerboard x track AO stand-in, code-drawn ad boards on the pads,
  short turf blades (merged mesh, both windings, draw range = `nextBudget` from frame time), trees, two far ridges in haze.
- Check `tests/park_looks.check.mjs`; shots `render/tools/park_looks_shot.py` -> `shots/` (swiftshader: ms are CPU raster, not a phone).
## Next (part 2: the bake)
- `pip install bpy` works here (bpy 5.3.0 cp313 wheel, 427 MB, PyPI). One script `render/park_looks/bake.py`: build the static park in
  Blender from the same numbers (dump them from park.js/tour.js to JSON with a tiny node script), smart-project a lightmap UV, Cycles CPU
  bake AO + sun shadow into one 1024 px lightmap (WebP, < 300 KB), export a GLB; look_b1 loads it (GLTFLoader) and sets `lightMap` (uv1),
  then the track AO stand-in and most realtime shadow cost go. Then B2 jerseys, B3 crowd (owner order).
## Traps
- Look A shows the home park of the frozen game (sky, kits) at the live clock: its time and park differ from B1 (fixed day).
- Ball kids are not in introScene's hide list, so two tiny figures show in A (production behaviour, not touched).
