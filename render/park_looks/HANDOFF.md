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
- #1056 part 2: `python render/park_looks/bake.py` (pip install bpy; ~1 min) dumps `layout.js` (`dump_layout.mjs`), rebuilds the static park in Blender,
  Cycles-bakes sun shadow + sky occlusion into `assets/park/park_b1_lightmap.webp` (1024 px, normalised, scale in `park_b1_bake.json`) and exports `park_b1.glb` (UV0 world-planar, UV1 lightmap).
## Next (part 3: use the bake)
- look_b1 loads `park_b1.glb` (GLTFLoader), sets `lightMap` (channel 1) x `lightScale`, drops the track AO stand-in and most realtime shadow cost; keep the field map / turf shader on the ground.
  Then B2 jerseys, B3 crowd (owner order).
## Traps
- Look A shows the home park of the frozen game (sky, kits) at the live clock: its time and park differ from B1 (fixed day).
- Ball kids are not in introScene's hide list, so two tiny figures show in A (production behaviour, not touched).
