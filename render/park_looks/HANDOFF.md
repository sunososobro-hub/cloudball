# render/park_looks/ handoff (max 20 lines)
## Done
- #1056 part 1: `park.html?look=a|b1` (`&cam=low` = B1 eye-height drift). Owner 11-30 09:02 picked the hybrid route (realistic broadcast look);
  the stylized looks (low-poly, hand-painted) were dropped. Nothing in play.html, game.js or production changes.
- A = play.html in an iframe under its entry card (figures hidden, `intro_cam.js` drift); page.js only makes the card and chrome invisible
  (`visibility`, so `#intro.hidden` stays false). B1 builds its own park in `park.js` (layout numbers copied from game.js: stands, wall,
  towers, scoreboard; field shapes as `field_tex.js`) and flies the same shot (`tour.js`, `fitFov` as game.js).
- B1 `look_b1.js` (realtime half; part 2 bake in the next section): day sun + PCFSoft shadows, code-generated equirect sky as `scene.environment`, ground shader = field map x
  CC0 grass/dirt detail (luma / measured mean) x view-dependent mowing checkerboard x track AO stand-in, code-drawn ad boards on the pads,
  short turf blades (merged mesh, both windings, draw range = `nextBudget` from frame time), trees, two far ridges in haze.
- Check `tests/park_looks.check.mjs`; shots `render/tools/park_looks_shot.py` -> `shots/` (swiftshader: ms are CPU raster, not a phone).
## Done (part 2: the bake)
- `python3 render/park_looks/bake.py` (pip install bpy pillow numpy; ~25 s at 24 spp): layout from `dump_layout.mjs` (pure `layout.js`, park.js imports it)
  -> Blender -> Cycles CPU lighting-only bake (sun shadow + sky AO) -> `bake/park_b1.glb` (TEXCOORD_0 = field-map frame, TEXCOORD_1 = lightmap UV,
  one material per role), `bake/park_b1_lm.webp` (1024 px, sRGB grey, `ref` in `park_b1.json` = the value that maps to 1), check `tests/park_bake.check.mjs`.
## Next (part 3: load it)
- look_b1: GLTFLoader the GLB, swap each role's material for the look's own, `lightMap` = the webp (`colorSpace` sRGB, `channel` 1, `lightMapIntensity` ~ ref),
  drop the track AO stand-in + most of the shadow map. Net, trees, blades, ground detail stay realtime. Then B2 jerseys, B3 crowd.
## Traps
- Look A shows the home park of the frozen game (sky, kits) at the live clock: its time and park differ from B1 (fixed day).
- Ball kids are not in introScene's hide list, so two tiny figures show in A (production behaviour, not touched).
