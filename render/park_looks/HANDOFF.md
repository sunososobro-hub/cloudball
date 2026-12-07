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
## Done (part 3: load it)
- look_b1 `bakedPark()`: GLTFLoader loads `bake/park_b1.glb`, each role's material becomes an unlit `MeshBasicNodeMaterial` = albedo x (lightmap uv1 x `ref`, floored at `LM_FLOOR`);
  ground keeps the field map + CC0 detail + mowing, stands triplanar concrete, wall ad boards (wall u rewritten per vertex, `wallU` in tour.js). `&bake=0` or a failed load = part 1 realtime park.
  Shadow map stays only for blades / trees (1024). Net + far surround plane are not in the GLB (added in look_b1).
- Part 6 B3 crowd: `crowd_seats.js` (pure: every seat of every stand, ~10% empty, shirt/scale/yaw jitter, same list each load; `tests/park_crowd.check.mjs`) -> `look_b1.js crowd()`: two instanced meshes (bodies per shirt, heads in 5 skin tones), step 2 on phones; `&crowd=0` = empty stands. #1421 D part 7: default is now impostor cards (`crowd_cards.js`: figures from `crowd_imp.js figureParts` baked at load into a colour + shirt-mask atlas, one ortho pass each; one camera-facing card per fan, cells re-picked every .25 s); `&imp=0` = capsules. Next: bake the real player body (players.js) instead of boxes; same cards in play.html. Trap: atlas v flip only seen on WebGL (swiftshader).
- #1420 `turf.js` (pure, `tests/turf.check.mjs`): part 1 placement (`grassDist`, `placeLayer` NEAR/FAR, `lodDist`, fades); part 2 `tuftGeometry`, `TUFT_COUNT`, `WIND` -> look_b1 `realTurf()`: two instanced TSL tuft layers (zoom-aware fade, widening, wind, ground-coloured), near count = `nextBudget`, far follows; `&turf=0` = old blades. Part 3 `placePebbles` (infield dirt only, clear of plate/boxes, rubber, bases, chalk) -> look_b1 `pebbles()` instanced, with the real turf. Part 4 ground variation (`dirtTone` / `grassTone`, TSL mirror `groundVary` in look_b1, off with `&turf=0`): dirt patches, damp areas, raked streaks, fine grain near the camera (zoom-aware); grass patches. Part 5: `&cam=cf` = the game's centre-field pitch camera (hero, slow 0.3 m drift; tour.js `CF_*`), shot tool `CAM=cf TURF=0` for before/after. Part 6: tuft meshes moved to `turf_mesh.js` (shared); play.html draws them on the game ground by tier (`gameTurfNear`: tier 0 start, 1 min, lower none; close-up blades hidden while on; `?off=grass`). Part 7: tufts take the park's turf uniforms (gain + `even` on the tint, `tuftTint`), warmUp waits for them and compiles them. Part 8: figure contact patches shade the tufts (turf.js `figFall`/`packFigs`, turf_mesh `figs()`, fed from game.js updateContactShadows); fixed `max` shadowed by a loop const in turf_mesh (part 7 made realTurf throw). Next: real-GPU frame time + shots in play.html.
## Next
- Bake quality part 4 done: solids were unwelded, `recalc_face_normals` left ~half the faces wound inward (baked 0; coverage .69 -> .83); `LM_FLOOR` .3 -> .12. More spp changes little. Next: B2 jerseys (needs figures in the preview; only after the owner looks at B1 + crowd); scoreboard back colour lifted 0x1c1f24 -> 0x4a5058 (part 5; no longer a black slab, look at it from behind in a shot).
## Traps
- Look A shows the home park of the frozen game (sky, kits) at the live clock: its time and park differ from B1 (fixed day). Ball kids show in A (not in introScene's hide list).
