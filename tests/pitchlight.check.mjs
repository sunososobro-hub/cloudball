/* Pitch-shot light balance (#1457 part 6, plain Node). render/pitchlight.js:
 *   - on every park sky (values as game.js SKIES, towers as game.js) the pitch shot raises the lit : shaded ratio on a body at the plate,
 *     reaches PITCH_RATIO where the floor allows and at least 3 : 1 everywhere, and keeps >= 90 % of the lit side's light
 *   - factors stay in [MIN_SCALE, 1]; a sky already at the ratio is unchanged; the key shadow gets PITCH_SHADOW_I
 *   - the far towers are the ones on the side away from the key; deterministic.
 *   - part 7: on tower-lit skies (night, dusk) the key comes from the key-side tower lamp (same distance as the park key), day skies and target null keep it. static.mjs runs this file. Usage: node tests/pitchlight.check.mjs */
import { pitchLight, sideRatio, litKept, farTowers, nightKey, PITCH_RATIO, PITCH_SHADOW_I, MIN_SCALE, NIGHT_TOWER_MIN, KEY_LEN } from '../render/pitchlight.js';
import { KEY_PITCH_TARGET, KEY_OFFSET } from '../render/keyfit.js';
const problems = [], bad = m => problems.push(m);
const TOWERS = [[-62, 10], [62, 10], [-100, -70], [100, -70], [-55, -135], [55, -135]].map(([x, z]) => ({ pos: [x, 46, z], aim: [x * .1, 0, -24 + (z + 24) * .1] }));
const SKIES = {
  night: { key: 1.1, keyC: 0xfff1dc, fill: .25, fillC: 0xd6e2ff, hemi: .12, hemiC: 0x9fb4e6, ground: 0x141a12, tower: .16 },
  dusk: { key: 1.5, keyC: 0xffc08a, fill: .3, fillC: 0xa89ad8, hemi: .22, hemiC: 0xc79a9a, ground: 0x1c1a12, tower: .12 },
  afternoon: { key: 2.7, keyC: 0xfff6e6, fill: .55, fillC: 0xcfe0ff, hemi: .5, hemiC: 0xb8d4ff, ground: 0x2a3420, tower: .03 },
  morning: { key: 2.1, keyC: 0xffe6c8, fill: .45, fillC: 0xc8dcff, hemi: .45, hemiC: 0xa8c8ff, ground: 0x26301e, tower: .03 },
};
for (const [name, S] of Object.entries(SKIES)) {
  const m = pitchLight(S, TOWERS, KEY_PITCH_TARGET), before = sideRatio(S, TOWERS, undefined, m.keyOff), after = sideRatio(S, TOWERS, m, m.keyOff), kept = litKept(S, TOWERS, m, m.keyOff);
  if (!!m.keyOff !== (S.tower >= NIGHT_TOWER_MIN)) bad(`${name}: key on a tower ${!!m.keyOff}, sky tower ${S.tower}`);
  for (const k of ['fill', 'hemi', 'far']) if (!(m[k] >= MIN_SCALE && m[k] <= 1)) bad(`${name}: ${k} factor ${m[k]} outside [${MIN_SCALE}, 1]`);
  if (m.shadow !== PITCH_SHADOW_I) bad(`${name}: key shadow ${m.shadow}`);
  if (!(after > before)) bad(`${name}: ratio did not rise (${before.toFixed(2)} -> ${after.toFixed(2)})`);
  if (!(after >= 3)) bad(`${name}: ratio ${after.toFixed(2)} below 3 : 1`);
  if (m.fill > MIN_SCALE && Math.abs(after - PITCH_RATIO) > .02) bad(`${name}: above the floor but ratio ${after.toFixed(2)} is not ${PITCH_RATIO}`);
  if (!(kept >= .9)) bad(`${name}: lit side keeps only ${(kept * 100).toFixed(0)} %`);
  console.log(`pitchlight: ${name} lit:shaded ${before.toFixed(2)} -> ${after.toFixed(2)} (fill/hemi/far x${m.fill}, lit side ${(kept * 100).toFixed(0)} %)`);
}
{ const S = { key: 3, keyC: 0xffffff, fill: .05, fillC: 0xffffff, hemi: .02, hemiC: 0xffffff, ground: 0x101010, tower: 0 }, m = pitchLight(S, TOWERS);
  if (m.fill !== 1 || m.hemi !== 1 || m.far !== 1) bad('a sky already past the ratio must stay unchanged'); }
{ const m = pitchLight(null, TOWERS); if (m.fill !== 1) bad('no sky must give factor 1'); }
{ /* part 7: the night key points from the pitch target at the lamp of tower 0 (-62, 46, 10), the key-side tower nearest the park key */
  const o = nightKey(SKIES.night, TOWERS, KEY_PITCH_TARGET), T0 = TOWERS[0].pos, d = T0.map((v, i) => v - KEY_PITCH_TARGET[i]), L = Math.hypot(...d);
  if (!o) bad('night: no tower key');
  else {
    if (Math.abs(Math.hypot(...o) - KEY_LEN) > .01) bad(`night key length ${Math.hypot(...o).toFixed(2)} != ${KEY_LEN.toFixed(2)}`);
    const cos = o.reduce((a, v, i) => a + v * d[i], 0) / (KEY_LEN * L); if (cos < .9999) bad(`night key not aimed at tower 0 (cos ${cos})`);
    if (Math.abs(KEY_LEN - Math.hypot(...KEY_OFFSET)) > 1e-9) bad('KEY_LEN must match keyfit KEY_OFFSET (shadow camera depth)');
    const elev = Math.atan2(o[1], Math.hypot(o[0], o[2])) * 180 / Math.PI; if (!(elev > 25 && elev < 60)) bad(`night key elevation ${elev.toFixed(1)} deg`);
    console.log(`pitchlight: night key from tower 0, elevation ${elev.toFixed(1)} deg (park key ${(Math.atan2(KEY_OFFSET[1], Math.hypot(KEY_OFFSET[0], KEY_OFFSET[2])) * 180 / Math.PI).toFixed(1)})`);
  }
  if (nightKey(SKIES.afternoon, TOWERS, KEY_PITCH_TARGET) !== null) bad('afternoon must keep the park key');
  if (pitchLight(SKIES.night, TOWERS, null).keyOff !== null) bad('target null (?off=nightkey) must keep the park key');
  if (JSON.stringify(pitchLight(SKIES.night, TOWERS, KEY_PITCH_TARGET).farTowers) !== JSON.stringify(farTowers(TOWERS, o))) bad('far towers must follow the night key'); }
const far = farTowers(TOWERS);
if (JSON.stringify(far) !== JSON.stringify([false, true, false, true, true, true])) bad(`far towers ${JSON.stringify(far)}: the key comes from third base and home, so -x / home-side towers are near`);
if (JSON.stringify(pitchLight(SKIES.night, TOWERS)) !== JSON.stringify(pitchLight(SKIES.night, TOWERS))) bad('not deterministic');
if (problems.length) { console.error('pitchlight.check FAILED:\n' + problems.join('\n')); process.exit(1); }
console.log('pitchlight.check OK');
