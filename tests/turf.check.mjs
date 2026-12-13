/* #1420 part 1: the pure placement of the real-grass ground (render/park_looks/turf.js, plain Node). The signed grass distance
 * agrees with the field layout of tour.js (the field_tex.js shapes) away from the edges; no tuft of either layer stands on dirt,
 * chalk, the plate, a base or beyond the park; the edge thins over FRINGE; the scatter is the same every load and any prefix
 * is an even thinning; the zoom-aware distance makes the centre-field pitch camera see the mound-to-plate grass as near grass.
 * Usage: node tests/turf.check.mjs */
import { EDGE, EDGE_BAND, HERO_N, HERO_BAND, STRIP_HALF, edgeZone, placeEdge, gameTurf, GAME_TURF, edgeFor, gameGroundFade, GAME_GROUND_FADE, smooth, fieldKind, fieldDirt, fieldChalk, STRIPE_M, STRIPE_Z0, groundZoom, GROUND_ZOOM, GROUND_ZOOM_UNCAPPED, figFall, figShade, packFigs, FIG_MAX, FIG_FLOATS, FIG_BIN, FIG_HIDDEN, figCell, binFigs, figShadeBinned, tuftTint, TINT_FLOOR, gameTurfNear, GAME_TURF_TIERS, dirtTone, grassTone, h21, HASH_P, GROUND, grassDist, placeLayer, placePebbles, PEBBLE, PEBBLE_FLOATS, edgeWobble, lodDist, layerFade, bladeWiden, tuftGeometry, farFor, TUFT_COUNT, NEAR, FAR, TUFT_FLOATS, FRINGE, EDGE_WOBBLE, CHALK_HALF, BAGS, tuftGround, lumHex, FIELD_COL, GROUND_LD } from '../render/park_looks/turf.js';
import { groundAt, INF_C, HOME_R, MOUND_C, MOUND_R, BAG_R } from '../render/park_looks/tour.js';
let zonesD = ''; const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
/* 1. sign agrees with the layout wherever the point is not within 5 cm of an edge (foul lines are chalk: dirt-like here) */
let agree = 0;
for (let x = -120; x <= 120; x += .73) for (let z = -120; z <= 25; z += .61) {
  const d = grassDist(x, z), g = groundAt(x, z) === 'grass', onLine = Math.abs((-z - Math.abs(x)) * Math.SQRT1_2) < CHALK_HALF && Math.abs(x) - z > 0;
  if (Math.abs(d) < .05) continue;
  if ((d > 0) !== (g && !onLine)) b(`grassDist(${x.toFixed(2)}, ${z.toFixed(2)}) = ${d.toFixed(3)} but layout says ${groundAt(x, z)}${onLine ? ' (chalk)' : ''}`);
  else agree++;
}
for (const [x, z, s] of [[0, 0, -1], [0, -18.4, -1], [19.4, -19.4, -1], [0, -38.8, -1], [-19.4, -19.4, -1], [0, -25, 1], [0, -70, 1], [0, -108, -1], [40, -40.02, -1], [40, -42, 1], [-14, -32, -1]])
  if (Math.sign(grassDist(x, z)) !== s) b(`grassDist(${x}, ${z}) sign ${Math.sign(grassDist(x, z))}, want ${s}`);
/* distance is metric near the edges that matter for the hero shot: exact around the mound, never past the home circle (the
   infield square's tip is nearer there) */
for (const r of [MOUND_R + .3, HOME_R + .3]) { const c = r > HOME_R ? [0, 0] : MOUND_C;
  for (let a = 0; a < 6.28; a += .5) { const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r, d = grassDist(x, z);
    if (groundAt(x, z) === 'grass' && (r > HOME_R ? d > .32 : Math.abs(d - .3) > .02)) b(`edge distance off at (${x.toFixed(2)}, ${z.toFixed(2)}): ${d.toFixed(3)}`); } }
/* 2. tufts: on grass only, inside their reach, deterministic, heights bounded */
for (const L of [NEAR, FAR]) {
  const n = L === NEAR ? 40000 : 20000, T = placeLayer(L, n), T2 = placeLayer(L, n), k = T.length / TUFT_FLOATS;
  if (k !== n) b(`${L.name}: placed ${k} of ${n}`);
  if (T.some((v, i) => v !== T2[i])) b(`${L.name}: scatter not the same every load`);
  let fr = 0, inner = 0, nearHalf = 0;
  for (let i = 0; i < k; i++) {
    const [x, z, , h, tint, dry] = T.subarray(i * TUFT_FLOATS, (i + 1) * TUFT_FLOATS), d = grassDist(x, z);
    if (!(d > 0) || groundAt(x, z) !== 'grass') b(`${L.name} tuft ${i} off the grass at (${x.toFixed(2)}, ${z.toFixed(2)}), d ${d.toFixed(3)}`);
    if (Math.hypot(x, z) < HOME_R || Math.hypot(x - MOUND_C[0], z - MOUND_C[1]) < MOUND_R || BAGS.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < BAG_R)) b(`${L.name} tuft ${i} on plate / mound / base dirt`);
    if (Math.hypot(x - L.centre[0], z - L.centre[1]) > L.reach + 1e-3) b(`${L.name} tuft ${i} outside its reach`);
    if (!(h > 0 && h <= L.h[1] + 1e-6) || !(tint >= .72 && tint <= 1.22) || !(dry >= 0 && dry <= 1)) b(`${L.name} tuft ${i} attrs h ${h} tint ${tint} dry ${dry}`);
    if (d < FRINGE) fr++; else if (d < 4 * FRINGE) inner++;
    if (i < k / 2) nearHalf += Math.hypot(x - L.centre[0], z - L.centre[1]) < L.reach / 2;
  }
  /* the fringe band (0..FRINGE) holds clearly fewer tufts than the next three bands together / 3 */
  if (!(fr < inner / 3 * .75)) b(`${L.name}: edge does not thin (fringe ${fr}, inner/3 ${(inner / 3).toFixed(0)})`);
  /* any prefix is an even thinning: the first half has the same inner-disk share as the whole */
  let all = 0; for (let i = 0; i < k; i++) all += Math.hypot(T[i * TUFT_FLOATS] - L.centre[0], T[i * TUFT_FLOATS + 1] - L.centre[1]) < L.reach / 2;
  if (Math.abs(nearHalf / (k / 2) - all / k) > .03) b(`${L.name}: first half is not an even thinning`);
}
/* 3. edge wobble stays within EDGE_WOBBLE and inward only */
for (let i = 0; i < 2000; i++) { const w = edgeWobble(i * .37 - 300, i * .91 - 500); if (!(w >= 0 && w <= EDGE_WOBBLE)) b(`wobble ${w}`); }
/* 4. lod distance and fades: the centre-field pitch camera (render/game.js seat: (1.6, 16, -112), fov 5.5) sees the plate grass as
   near grass; the high home shot (0, 20, 20, fov 55) sees the far layer at the wall; the near layer is gone at 60 lod m */
const cf = lodDist(Math.hypot(1.6, 16, 112), 5.5), cfMound = lodDist(Math.hypot(1.6, 16, 112 - 18.4), 5.5);
if (!(layerFade(NEAR, cf) > .99 && layerFade(NEAR, cfMound) > .99)) b(`CF camera: plate lod ${cf.toFixed(1)} m, mound ${cfMound.toFixed(1)} m are not near grass`);
if (!(layerFade(FAR, lodDist(Math.hypot(20, 130), 55)) > .99)) b('high home shot: far layer not on at the wall');
if (layerFade(NEAR, 60) !== 0 || layerFade(FAR, 10) !== 0) b('layers do not fade out where they should');
for (let d = 0; d < 120; d += 1) if (!(bladeWiden(d + 1) > bladeWiden(d))) b('blade width does not grow with distance');
/* 5. (part 2) the tuft mesh: near = 3 tapered blades (5 vertices, 3 triangles each), far = 3 triangles; roots at y 0, tips at t 1,
   every index in range; the instanced draw count: far follows near between the layer bounds, and every max is placeable */
for (const [L, nv, ni] of [[NEAR, 15, 27], [FAR, 9, 9]]) {
  const g = tuftGeometry(L), nV = g.pos.length / 3;
  if (nV !== nv || g.idx.length !== ni || g.t.length !== nV) b(`${L.name} tuft mesh ${nV} vertices / ${g.idx.length} indices`);
  if (g.idx.some(i => i >= nV)) b(`${L.name} tuft index out of range`);
  for (let i = 0; i < nV; i++) { const y = g.pos[i * 3 + 1], t = g.t[i]; if (!(t >= 0 && t <= 1) || !(y >= 0 && y <= t + 1e-6) || (t === 0) !== (y === 0)) b(`${L.name} vertex ${i}: y ${y} t ${t}`); }
  if (Math.max(...g.t) !== 1) b(`${L.name}: no blade tip`);
}
for (const C of Object.values(TUFT_COUNT)) {
  if (farFor(C.near[0], C) !== C.far[0] || farFor(C.near[2], C) !== C.far[2]) b('far count does not follow the near bounds');
  if (!(C.near[0] < C.near[1] && C.near[1] < C.near[2])) b('near count bounds out of order');
}
if (placeLayer(NEAR, TUFT_COUNT.desktop.near[2]).length !== TUFT_COUNT.desktop.near[2] * TUFT_FLOATS || placeLayer(FAR, TUFT_COUNT.desktop.far[2]).length !== TUFT_COUNT.desktop.far[2] * TUFT_FLOATS) b('desktop max tuft counts are not all placeable');
/* 6. (part 3) pebbles: only on dirt of the field map, inside the infield; never on grass, chalk, the plate / boxes, the rubber
   or a base; sizes bounded; same every load; the phone count is a prefix of the desktop one; spread over skin, home and mound */
{ const n = PEBBLE.count.desktop, P = placePebbles(n), P2 = placePebbles(n), k = P.length / PEBBLE_FLOATS, zones = { home: 0, mound: 0, skin: 0 };
  if (k !== n) b(`pebbles: placed ${k} of ${n}`);
  if (P.some((v, i) => v !== P2[i])) b('pebbles: not the same every load');
  const ph = placePebbles(PEBBLE.count.phone); if (ph.some((v, i) => v !== P[i])) b('pebbles: phone set is not a prefix of the desktop set');
  for (let i = 0; i < k; i++) {
    const [x, z, , s, st, v] = P.subarray(i * PEBBLE_FLOATS, (i + 1) * PEBBLE_FLOATS), r = s * Math.max(st, 3 - st);
    if (groundAt(x, z) !== 'dirt' || grassDist(x, z) > -.05) b(`pebble ${i} off the dirt at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    if (Math.abs((-z - Math.abs(x)) * Math.SQRT1_2) < CHALK_HALF + r && Math.abs(x) - z > 0) b(`pebble ${i} on a foul line`);
    if ((Math.abs(x) < 1.5 && Math.abs(z) < 1.5) || Math.hypot(x - INF_C[0], z - INF_C[1]) < .5 || BAGS.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < .4)) b(`pebble ${i} on the plate, rubber or a base`);
    if (!(s >= PEBBLE.size[0] && s <= PEBBLE.size[1] && st >= 1 && st <= 2 && v >= PEBBLE.shade[0] && v <= PEBBLE.shade[1])) b(`pebble ${i} attrs s ${s} st ${st} v ${v}`);
    if (Math.hypot(x, z) < HOME_R) zones.home++; else if (Math.hypot(x - MOUND_C[0], z - MOUND_C[1]) < MOUND_R) zones.mound++; else zones.skin++;
  }
  if (!(zones.home > 20 && zones.mound > 5 && zones.skin > n / 2)) b(`pebbles not spread: ${JSON.stringify(zones)}`);
}
/* 7. (part 4) ground variation: each tone averages 1 over the infield dirt / outfield grass far away (the CC0 luma stays
   measured), stays inside its swing, really varies in patches (not a flat 1), the fine grain is there near the camera and gone
   far away (no shimmer from the broadcast shot), the hash is periodic as the shader's mod() and the tone is the same every load */
{ const st = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return { m, sd: Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length), lo: Math.min(...a), hi: Math.max(...a) }; };
  const D = GROUND.dirt, maxD = (1 + D.patch.amp) * (1 + D.streak.amp) * (1 + D.grain.amp), minD = (1 - D.patch.amp) * (1 - D.damp.amp) * (1 - D.streak.amp) * (1 - D.grain.amp);
  const dirtPts = [], grassPts = [];
  for (let x = -30; x <= 30; x += .29) for (let z = -45; z <= 5; z += .31) if (groundAt(x, z) === 'dirt') dirtPts.push([x, z]);
  for (let x = -90; x <= 90; x += .83) for (let z = -110; z <= -45; z += .79) if (groundAt(x, z) === 'grass') grassPts.push([x, z]);
  const dFar = st(dirtPts.map(([x, z]) => dirtTone(x, z, 99))), gFar = st(grassPts.map(([x, z]) => grassTone(x, z, 99)));
  if (Math.abs(dFar.m - 1) > .04 || Math.abs(gFar.m - 1) > .04) b(`ground tone means ${dFar.m.toFixed(3)} dirt, ${gFar.m.toFixed(3)} grass (want 1 +- .04)`);
  if (dFar.sd < .04 || gFar.sd < .02) b(`ground tone too flat: sd ${dFar.sd.toFixed(3)} dirt, ${gFar.sd.toFixed(3)} grass`);
  if (dFar.lo * .99 < minD || dFar.hi > maxD * 1.02) b(`dirt tone out of its swing: ${dFar.lo.toFixed(3)}..${dFar.hi.toFixed(3)}`);
  /* grain: tone at a 1 cm step differs a lot near (lod 5 m), not at all far (lod 80 m) */
  const step = ld => st(dirtPts.slice(0, 3000).map(([x, z]) => Math.abs(dirtTone(x + .01, z, ld) - dirtTone(x, z, ld)))).m;
  if (!(step(5) > 4 * step(80) && step(5) > .01)) b(`dirt grain near ${step(5).toFixed(4)} vs far ${step(80).toFixed(4)}`);
  if (h21(3, 5) !== h21(3 + HASH_P, 5 - HASH_P) || h21(-7, 2) !== h21(-7 + HASH_P, 2)) b('hash is not periodic in HASH_P');
  if (dirtTone(1.3, -18, 10) !== dirtTone(1.3, -18, 10)) b('dirt tone not the same every call');
  zonesD = `${dFar.m.toFixed(3)}/${gFar.m.toFixed(3)} sd ${dFar.sd.toFixed(3)}/${gFar.sd.toFixed(3)}`;
}
/* 7. part 6: the game ground draws tufts by tier: tier 0 >= tier 1 > 0, none below GAME_TURF_TIERS; phones fewer; within the table */
for (const ph of [false, true]) {
  const c = (ph ? TUFT_COUNT.phone : TUFT_COUNT.desktop).near, t = [0, 1, 2, 3].map(k => gameTurfNear(k, ph));
  if (!(t[0] >= t[1] && t[1] > 0)) b(`game tufts ${ph ? 'phone' : 'desktop'} tier 0/1 = ${t[0]}/${t[1]}`);
  if (t.slice(GAME_TURF_TIERS + 1).some(n => n !== 0)) b(`game tufts drawn below tier ${GAME_TURF_TIERS}: ${t}`);
  if (t.some(n => n > c[2])) b(`game tufts over the placed maximum: ${t}`);
}
if (gameTurfNear(0, true) >= gameTurfNear(0, false)) b('phone game tufts not fewer than desktop');
/* 8. part 7: per-park `even` on the tuft tint: 0 = as placed, 1 = flat, artificial (.85) narrows the spread, sunbaked (-.6) widens it, never below the floor */
{ const T = placeLayer(NEAR, 4000), tints = []; for (let o = 0; o < T.length; o += TUFT_FLOATS) tints.push(T[o + 4]);
  const spread = e => { const v = tints.map(t => tuftTint(t, e)); return Math.max(...v) - Math.min(...v); }, s0 = spread(0);
  if (tints.some(t => tuftTint(t, 0) !== Math.max(TINT_FLOOR, t))) b('tuft tint changed at even 0');
  if (tints.some(t => Math.abs(tuftTint(t, 1) - 1) > 1e-9)) b('tuft tint not flat at even 1');
  if (!(spread(.85) < s0 * .2)) b(`artificial tuft tint spread ${spread(.85).toFixed(3)} vs ${s0.toFixed(3)}`);
  if (!(spread(-.6) > s0 * 1.3)) b(`sunbaked tuft tint spread ${spread(-.6).toFixed(3)} vs ${s0.toFixed(3)}`);
  if (tints.some(t => tuftTint(t, -3) < TINT_FLOOR)) b('tuft tint under the floor'); }
/* 9. part 8: figure shadows on the tufts: figFall is the contact patch's radial gradient (game.js csPatch stops 0 -> 1, .45 -> .7,
   1 -> 0, linear between), falls monotonically; a tuft at the feet is darkened by the patch alpha, at and past the rim not at all;
   two figures multiply; hidden figures and padding change nothing; more than FIG_MAX figures are dropped, not wrapped */
{ const near = (a, b2) => Math.abs(a - b2) < 1e-6;   /* packFigs is Float32 */
  if (!near(figFall(0), 1) || !near(figFall(.45), .7) || figFall(1) !== 0 || figFall(1.5) !== 0) b(`figFall stops ${figFall(0)}, ${figFall(.45)}, ${figFall(1)}`);
  if (!near(figFall(.225), .85) || !near(figFall(.725), .35)) b('figFall not linear between the stops');
  for (let u = 0; u < 1.2; u += .01) if (figFall(u + .01) > figFall(u)) b(`figFall rises at ${u.toFixed(2)}`);
  const one = packFigs([[3, -20, .3, .45]]);
  if (one.length !== FIG_MAX * FIG_FLOATS) b('packFigs length');
  if (!near(figShade(3, -20, one), .55) || figShade(3.31, -20, one) !== 1 || figShade(0, 0, one) !== 1) b('one figure does not shade its patch only');
  if (!(figShade(3.1, -20, one) > .55 && figShade(3.1, -20, one) < 1)) b('patch inside not between feet and rim');
  const two = packFigs([[3, -20, .3, .45], [3.2, -20, .3, .45]]), mid = figShade(3.1, -20, two), s1 = figShade(3.1, -20, one);
  if (!near(mid, s1 * s1)) b('two figures do not multiply');
  if (figShade(3, -20, packFigs([[3, -20, .3, 0], [3, -20, 0, .45], null])) !== 1) b('hidden figures shade');
  const many = packFigs(Array.from({ length: FIG_MAX + 5 }, (_, i) => [i, 0, .3, .45]));
  if (figShade(FIG_MAX + 2, 0, many) !== 1 || !near(figShade(FIG_MAX - 1, 0, many), .55)) b('packFigs does not drop figures past FIG_MAX');
  const reuse = packFigs([[1, 1, .3, .45]], packFigs([[9, 9, .3, .45], [5, 5, .3, .45]]));
  if (figShade(5, 5, reuse) !== 1 || figShade(9, 9, reuse) !== 1) b('packFigs leaves stale figures in a reused buffer');
  /* #1465 B item 1: binned shade (what the tuft shader now does) equals the full loop for a game's 23 figures, including a crowd at
     the plate (batter, catcher, ump, runner) straddling a cell corner; a 5th patch on one cell drops the weakest; outside the grid only
     misses shade, never adds it */
  const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(1465);
  const plate = [[0, 0, .42, .45], [.3, .9, .42, .45], [-.4, 1.4, .3, .45], [1.1, .2, .3, .45]];
  const game = packFigs([...plate, ...Array.from({ length: 19 }, () => [(rnd() - .5) * 120, -rnd() * 110, .3 + rnd() * .2, .3 + rnd() * .2])]);
  const bins = binFigs(game);
  if (bins.length !== FIG_BIN.n * FIG_BIN.n * FIG_BIN.slots) b('binFigs length');
  let worst = 0, pts = 0;
  for (let f = 0; f < 23; f++) for (let k = 0; k < 40; k++) { const o = f * FIG_FLOATS, a = rnd() * 6.283, d = rnd() * .7;
    const x = game[o] + Math.cos(a) * d, z = game[o + 1] + Math.sin(a) * d; worst = Math.max(worst, Math.abs(figShadeBinned(x, z, game, bins) - figShade(x, z, game))); pts++; }
  if (worst > 1e-6) b(`binned figure shade differs from the full loop by ${worst} over ${pts} points`);
  const corner = packFigs(Array.from({ length: 5 }, (_, i) => [FIG_BIN.x0 + FIG_BIN.cell * 40 + .1 * i, FIG_BIN.z0 + FIG_BIN.cell * 40, .3, .2 + .05 * i]));
  const cb = binFigs(corner), cell = figCell(FIG_BIN.x0 + FIG_BIN.cell * 40 + .2, FIG_BIN.z0 + FIG_BIN.cell * 40 + .2);
  if ([...cb.subarray(cell * FIG_BIN.slots, cell * FIG_BIN.slots + FIG_BIN.slots)].sort().join() !== '1,2,3,4') b('a full cell does not keep its strongest patches');
  const far = packFigs([[FIG_BIN.x0 - 50, 0, .3, .45]]), fb = binFigs(far);
  if (fb.some(v => v !== FIG_HIDDEN) || figShadeBinned(FIG_BIN.x0 - 50, 0, far, fb) !== 1) b('a figure outside the bin grid is binned');
  if (figShadeBinned(0, 0, packFigs([]), binFigs(packFigs([]))) !== 1) b('empty bins shade'); }
/* 10. part 9: game ground detail fade is zoom-aware: the centre-field pitch camera (112 m, 5.5 deg) keeps the mound and plate detail
   (raw distance flattened them to the max), the wide high-home shot (55 deg) fades exactly as before, never more */
{ const raw = d => GAME_GROUND_FADE.max * smooth(GAME_GROUND_FADE.near, GAME_GROUND_FADE.far, d);
  const plate = Math.hypot(1.6, 16, 112), mound = Math.hypot(1.6, 16, 112 - 18.4);
  if (!(raw(plate) > .8 && gameGroundFade(plate, 5.5) < .05 && gameGroundFade(mound, 5.5) < .05)) b(`CF camera ground fade plate/mound ${gameGroundFade(plate, 5.5).toFixed(3)}/${gameGroundFade(mound, 5.5).toFixed(3)} (raw ${raw(plate).toFixed(3)})`);
  for (const d of [10, 30, 50, 80, 140]) for (const f of [42, 55, 62]) if (Math.abs(gameGroundFade(d, f) - raw(d)) > 1e-12) b(`wide shot ground fade changed at ${d} m, ${f} deg`);
  for (const d of [10, 30, 50, 80, 140]) for (const f of [5.5, 16, 30]) if (gameGroundFade(d, f) > raw(d) + 1e-12) b(`telephoto fades more than raw at ${d} m, ${f} deg`); }
/* 11. part 10: the crisp layout the game ground draws (fieldKind, mirrored in ground_vary.js fieldCrisp) is the field map's: dirt / grass
   agree with tour.js groundAt everywhere inside the park off the chalk, the track ring is 106-110 m in fair ground only, the foul lines
   are CHALK_HALF wide out to the wall, mowing bands follow field_tex.js's 6 m parity, and the sign flips within 1 cm of each edge */
{ let n = 0;
  for (let x = -109; x <= 109; x += .53) for (let z = -109; z <= 18; z += .47) {
    const g = groundAt(x, z), k = fieldKind(x, z); if (g === 'out' || k === 'chalk') continue; n++;
    if ((g === 'dirt') !== (k === 'dirt' || k === 'track')) { b(`crisp layout ${k} vs groundAt ${g} at ${x.toFixed(2)},${z.toFixed(2)}`); break; } }
  if (n < 50000) b(`crisp layout sampled only ${n} points`);
  if (fieldKind(0, -108) !== 'track' || fieldKind(80, 5) === 'track' || fieldKind(0, -18.4) !== 'dirt' || fieldKind(0, -10) !== 'diamond') b('crisp layout landmarks');
  if (fieldKind(30, -30.05) !== 'chalk' || fieldKind(30, -30.2) === 'chalk' || fieldKind(80, -80) === 'chalk' || fieldKind(1, 0) !== 'dirt') b('crisp chalk lines');
  for (let i = 0; i < 20; i++) { const z = STRIPE_Z0 + (i + .5) * STRIPE_M; if (z > -10) break; if (-z >= 106) continue; if (fieldKind(0, z) !== 'stripe' + (i % 2) && fieldKind(0, z) !== 'diamond' && fieldKind(0, z) !== 'dirt' && fieldKind(0, z) !== 'track') b(`mowing band ${i} at z ${z}`); }
  for (const [x, z] of [[0, MOUND_C[1] + MOUND_R], [0, -106]]) if (!(fieldDirt(x, z - .005) * fieldDirt(x, z + .005) < 0)) b(`dirt edge not sharp at ${x},${z}`); }
// 12. #1420 part 12 (a): zoom-aware ground tile. For every pixel footprint from 0.5 mm to 40 cm (close-up to phone broadcast) the texel
// covers GROUND_ZOOM.texel..2x screen pixels (never minified to mush, never more than 2x magnified) while the level is unclamped, the
// finer level's tile repeat is never narrower than texel x tilePx / 2 pixels (the coarser one is 2x that, offset), and the scale is continuous across level changes.
// Since #1615 this is the `?off=zoomcap` ground (GROUND_ZOOM_UNCAPPED); the default is capped, checked in 12b.
{ const Z = GROUND_ZOOM_UNCAPPED, lo = Z.texel * Z.tilePx / 2;
  for (const tileM of [2.6, 3.2]) for (let e = Math.log2(5e-4); e <= Math.log2(.4); e += .01) {
    const fp = 2 ** e, g = groundZoom(fp, tileM, Z), tex = g.texelPx[0] * (1 - g.t) + g.texelPx[1] * g.t;
    if (g.L > 0 && g.L < Z.lmax && !(tex >= Z.texel - 1e-6 && tex <= 2 * Z.texel + 1e-6)) b(`zoom texel ${tex.toFixed(2)} px at fp ${fp.toFixed(4)} m`);
    if (g.L === 0 && !(g.texelPx[0] >= Z.texel - 1e-6)) b(`zoom close-up minified at fp ${fp}`);
    if (g.L < Z.lmax && g.periodPx < lo - 1e-6) b(`zoom tile repeats every ${g.periodPx.toFixed(0)} px at fp ${fp.toFixed(4)} m`);
    const a = groundZoom(fp * (1 - 1e-9), tileM, Z), c = groundZoom(fp * (1 + 1e-9), tileM, Z);
    const sc = h => 2 ** h.lf * (1 - h.t) + 2 ** (h.lf + 1) * h.t; if (Math.abs(sc(a) - sc(c)) > 1e-5 * sc(a)) b(`zoom scale jumps at fp ${fp}`); }
  const cfFp = .05, g = groundZoom(cfFp, 3.2, Z); if (!(g.lf >= 4)) b(`phone broadcast footprint 5 cm should sample the dirt tile at >= 16x, got level ${g.L.toFixed(2)}`); }
// 12b. #1615: the default ground caps that magnification. At every footprint nothing on the tile is drawn more than MAG_MAX (2) times its
// real size (a 5 cm clod never reads wider than 10 cm; uncapped it was 30 cm - 1 m at 1-4 cm per pixel); below the cap it is the part 12
// ground unchanged (close-ups keep their grain); past the cap the grain shrinks with distance (texel px halves when the footprint doubles)
// and is under a pixel at the broadcast footprints, where the mips average it to the flat far colour; the scale stays continuous.
{ const Z = GROUND_ZOOM, U = GROUND_ZOOM_UNCAPPED, MAG_MAX = 2;
  if (!(Z.lmax < U.lmax && 2 ** Z.lmax <= MAG_MAX && Z.texel === U.texel && Z.tilePx === U.tilePx)) b(`zoom cap ${JSON.stringify(Z)} vs uncapped ${JSON.stringify(U)}`);
  for (const tileM of [2.6, 3.2]) { let prev = Infinity, past = 0;
    for (let e = Math.log2(5e-4); e <= Math.log2(.4); e += .01) {
      const fp = 2 ** e, g = groundZoom(fp, tileM), u = groundZoom(fp, tileM, U);
      if (!(g.mag >= 1 && g.mag <= MAG_MAX + 1e-9)) b(`capped tile drawn ${g.mag.toFixed(2)}x at fp ${fp.toFixed(4)} m`);
      if (u.L < Z.lmax && (Math.abs(g.L - u.L) > 1e-12 || Math.abs(g.mag - u.mag) > 1e-12)) b(`below the cap the ground changed at fp ${fp.toFixed(4)} m`);
      if (g.L === Z.lmax) { past++; if (!(g.texelPx[0] < prev)) b(`grain does not shrink with distance at fp ${fp.toFixed(4)} m`); prev = g.texelPx[0];
        if (Math.abs(g.texelPx[0] * fp - 2 ** Z.lmax * tileM / Z.tilePx) > 1e-12) b(`capped texel is not a fixed ground size at fp ${fp.toFixed(4)} m`); }
      const a = groundZoom(fp * (1 - 1e-9), tileM), c = groundZoom(fp * (1 + 1e-9), tileM); if (Math.abs(a.mag - c.mag) > 1e-5 * a.mag) b(`capped zoom scale jumps at fp ${fp}`); }
    if (past < 100) b(`cap reached on only ${past} footprints for the ${tileM} m tile`);
    for (const fp of [.01, .025, .04, .05]) { const g = groundZoom(fp, tileM), u = groundZoom(fp, tileM, U);
      if (!(g.texelPx[0] < 1)) b(`broadcast footprint ${fp} m: capped texel still ${g.texelPx[0].toFixed(2)} px (mips should average the grain)`);
      if (!(u.mag >= 2.5 * g.mag)) b(`broadcast footprint ${fp} m: cap changes nothing (uncapped ${u.mag.toFixed(1)}x vs ${g.mag.toFixed(1)}x)`); } } }
/* 12. part 11: the edge layer. Every tuft on grass inside its zone; the first HERO_N fill the hero zone (mound ring, home ring, mound-to-plate
   strip) at >= 100 per m2, the rest lie in the EDGE_BAND along a dirt edge at >= 80 per m2 for the desktop tier 0 count; same every load.
   Game counts: each tier's near + far + edge stays inside part 6's budget (old near + far of that tier), phone tier 1 draws the whole
   hero zone, tiers 2-3 none. Look B1's edgeFor follows the near budget and never passes the placed maximum. */
let edgeD = '';
{ const n = GAME_TURF.desktop[0].edge, T = placeEdge(n), T2 = placeEdge(n), k = T.length / TUFT_FLOATS;
  if (k !== n) b(`edge: placed ${k} of ${n}`);
  if (T.some((v, i) => v !== T2[i])) b('edge: scatter not the same every load');
  for (let i = 0; i < k; i++) { const x = T[i * TUFT_FLOATS], z = T[i * TUFT_FLOATS + 1], h = T[i * TUFT_FLOATS + 3], zn = edgeZone(x, z);
    if (!(grassDist(x, z) > 0) || groundAt(x, z) !== 'grass') { b(`edge tuft ${i} off the grass at ${x.toFixed(2)},${z.toFixed(2)}`); break; }
    if (zn !== (i < HERO_N ? 2 : 1)) { b(`edge tuft ${i} in zone ${zn}`); break; }
    if (!(h > 0 && h <= EDGE.h[1] + 1e-6)) { b(`edge tuft ${i} height ${h}`); break; } }
  let hero = 0, band = 0; const s = .1;
  for (let x = -40; x < 40; x += s) for (let z = -52; z < 12; z += s) { const zn = edgeZone(x, z); hero += zn === 2; band += zn === 1; }
  const dH = HERO_N / (hero * s * s), dB = (n - HERO_N) / (band * s * s); edgeD = `hero ${dH.toFixed(0)}/m2, band ${dB.toFixed(0)}/m2`;
  if (!(dH >= 100)) b(`hero zone density ${dH.toFixed(0)} per m2`);
  if (!(dB >= 80)) b(`edge band density ${dB.toFixed(0)} per m2`);
  if (edgeZone(0, -10) !== 2 || edgeZone(0, MOUND_C[1] + MOUND_R + .5) !== 2 || edgeZone(0, -4.5) !== 2 || edgeZone(0, -18.4) !== 0 || edgeZone(0, -60) !== 0) b('edge zone landmarks');
  if (edgeZone(10, -60) !== 0 || edgeZone(0, -47.8) !== 1 || edgeZone(0, -35.2) !== 1) b('edge band landmarks');
  for (const ph of [false, true]) { const old = TUFT_COUNT[ph ? 'phone' : 'desktop'];
    for (const [tier, nOld] of [[0, 1], [1, 0]]) { const c = gameTurf(tier, ph), budget = old.near[nOld] + farFor(old.near[nOld], old);
      if (c.near + c.far + c.edge > budget) b(`game turf ${ph ? 'phone' : 'desktop'} tier ${tier} over budget: ${JSON.stringify(c)} > ${budget}`);
      if (c.edge < HERO_N) b(`game turf tier ${tier} does not draw the whole hero zone`); }
    for (const tier of [2, 3]) { const c = gameTurf(tier, ph); if (c.near + c.far + c.edge) b(`game turf tier ${tier} draws`); }
    if (edgeFor(old.near[2], old, ph) > (ph ? GAME_TURF.phone : GAME_TURF.desktop)[0].edge) b('look B1 edge count past the placed maximum'); } }
/* 13. (#1420 part 13) each tuft carries the ground colour under it: the dense hero zone and band sit on the brighter infield square,
   so their mean ground factor matches that square (not the darker stripe the shader colour is built on); outfield tufts follow
   their mowing stripe; ground under a tuft x stripe-0 luminance = field colour x grass tone there */
let groundD = '';
{ const want = lumHex(FIELD_COL.diamond) / lumHex(FIELD_COL.stripe[0]);
  const mean = T => { let s = 0, k = T.length / TUFT_FLOATS; for (let o = 0; o < T.length; o += TUFT_FLOATS) s += T[o + 6]; return s / k; };
  const H = placeEdge(HERO_N), mH = mean(H);
  if (!(Math.abs(mH / want - 1) < .08)) b(`hero-zone tufts ground ${mH.toFixed(3)}, infield square wants ${want.toFixed(3)}`);
  for (const L of [NEAR, FAR, EDGE]) { const T = L === EDGE ? placeEdge(20000) : placeLayer(L, 20000);
    for (let o = 0; o < T.length; o += TUFT_FLOATS) { const x = T[o], z = T[o + 1], k = fieldKind(x, z), g = T[o + 6];
      if (!['diamond', 'foul', 'stripe0', 'stripe1'].includes(k)) { b(`${L.name} tuft on ${k} at (${x.toFixed(2)}, ${z.toFixed(2)})`); continue; }
      const hex = k.startsWith('stripe') ? FIELD_COL.stripe[+k[6]] : FIELD_COL[k], lum = g * lumHex(FIELD_COL.stripe[0]), ref = lumHex(hex) * grassTone(x, z, GROUND_LD);
      if (Math.abs(lum / ref - 1) > 1e-3) { b(`${L.name} tuft ground ${g} at (${x.toFixed(2)}, ${z.toFixed(2)}) is not the ${k} colour`); break; } } }
  const s1 = tuftGround(10, -60), s0 = tuftGround(10, -66);
  if (!(s1 < 1 && s0 > s1 && tuftGround(0, -25) > s0)) b(`ground factor order stripe1 ${s1.toFixed(3)} < stripe0 ${s0.toFixed(3)} < diamond ${tuftGround(0, -25).toFixed(3)}`);
  groundD = `, hero ground ${mH.toFixed(3)} (square ${want.toFixed(3)})`; }
if (bad.length) { console.error('turf check FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`turf check OK: ${agree} layout points agree, near/far tufts on grass, edge thins, lod for the CF camera ${cf.toFixed(1)} m, ground tone mean dirt/grass ${zonesD}, edge ${edgeD}${groundD}`);
