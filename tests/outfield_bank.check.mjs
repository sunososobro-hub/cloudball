/* #479 (owner 2026-12-23): 台東 has no outfield stands and no fans in them; the other three parks keep theirs. Runs the code, no three.js:
 *   - game.js's own stand builder, fan list, PARKS table and applyOutfield (sliced out, a stub THREE) for each park: stand blocks shown, seats drawn,
 *     fans drawn (the cards through crowd_imp.js hideCards) in and out of the infield; switching parks back and forth gives the same again;
 *   - render/outfield.js: the bank faces up, starts behind the wall, stays clear of the light towers, its ends come down to the ground;
 *   - render/launch_path.js: a home run there ends on the bank or on the ground behind it, never in the air, and the path without `bank` is untouched.
 * Usage: node tests/outfield_bank.check.mjs */
import { readFileSync } from 'node:fs';
import { simGame, FENCE_R } from '../engine/index.js';
import { ballPlan, ballAt } from '../render/ball_path.js';
import { LP_GROUND_Y } from '../render/launch_path.js';
import { BANK, bankY, bankParts } from '../render/outfield.js';
import { hideCards, gameFans } from '../render/park_looks/crowd_imp.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const src = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
const cut = (a, b, from = 0) => { const i = src.indexOf(a, from), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`game.js: no '${i < 0 ? a : b}'`); return src.slice(i, j) };

/* a stub THREE: groups place their children (rotation about y only, as stand() uses), everything else swallows calls */
const soft = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'count' ? 0 : k === 'then' ? undefined : soft(), apply: () => soft(), construct: () => soft(), set: () => true });
class Vec { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z) } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this } applyMatrix4(g) { const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), { x, z } = this; this.x = x * c + z * s + g.position.x; this.z = -x * s + z * c + g.position.z; return this } }
class Group { constructor() { this.position = new Vec(); this.rotation = new Vec(); this.userData = {}; this.children = []; this.visible = true; this.name = ''; this.matrixWorld = this } add(...o) { this.children.push(...o) } updateMatrixWorld() {} }
const THREE = new Proxy({}, { get: (t, k) => k === 'Group' ? Group : k === 'Vector3' ? Vec : class { constructor() { return soft() } } });
const code = cut('const CROWD_EMPTY=', '/* #150 round 3: roof front') + cut('function stand(px', '/* #215: polished props') + cut('const SEATS=[', 'const FIELD_SPOTS_XZ')
  + 'const v3=new THREE.Vector3();const CROWD_HIP_BACK=' + src.match(/\bCROWD_HIP_BACK=([\d.]+)/)[1] + ';' + cut('for(const f of fans){v3.set', 'const seats=new THREE')
  + cut('const PARKS={', '/* slice 4: turf looks') + 'const seats={count:fans.length};let ofShut=false,impFans=people,impCrowd=API.imp;' + cut('const OF_STANDS=', 'import(new URL(\'outfield.js\'')
  + 'return{PARKS,PARK_DEFAULT,fans,people,seats,scene,SEATS,apply:applyOutfield,load:M=>{OUTF=M},shut:()=>ofShut}';
function park() {
  let s = 479; const M = Object.create(Math, { random: { value: () => (s = Math.imul(s, 48271) % 2147483647, (s < 0 ? s += 2147483647 : s) / 2147483647) } });
  const scene = new Group(), API = { imp: null }, names = ['THREE', 'scene', 'API', 'Math', 'OFF', 'standMat', 'seatMat', 'fans', 'fasciaMat', 'ribGeo', 'ribMat', 'ribO', 'RIB_GAP', 'FASCIA_H', 'RIB_H', 'NET_Z', 'tex', 'LC', 'CROWD_CHEER_SHARE'];
  const P = { hidden: null }; API.imp = { c: { setHidden: h => { P.hidden = h } } };
  Object.assign(P, new Function(...names, code)(THREE, scene, API, M, new Set(), {}, {}, [], soft(), soft(), {}, soft(), 6, .9, .55, 20, () => null, soft(), .35)); return P;
}
const far = f => f.wz < 0 && Math.hypot(f.wx, f.wz) > FENCE_R;   /* beyond the wall = an outfield seat, by position, not by the flag */
function count(P) {
  const crn = new Float32Array(P.people.length * 8).fill(1), on = hideCards(crn, P.hidden), shown = P.people.filter((f, i) => on.subarray(i * 8, i * 8 + 8).some(Boolean));
  const seats = P.fans.slice(0, P.seats.count), st = P.scene.children.filter(o => o.name === 'stand' && o.visible).map(o => o.userData.stand);
  return { blocks: st.filter(u => u.base > 0).length, infield: st.filter(u => !u.base).length, seatsOf: seats.filter(far).length, seatsIn: seats.filter(f => !far(f)).length, fansOf: shown.filter(far).length, fansIn: shown.filter(f => !far(f)).length };
}
const P = park(), base = count(P), str = JSON.stringify(base);
ok(base.blocks === 9 && base.infield === 3 && base.seatsOf === 2702 && base.seatsIn === 4954 && base.fansOf > 2300 && base.fansIn > 4300, `the stands as built: ${str}`);
ok(gameFans(P.people).hex.length === P.people.length, 'one card per fan');
P.load({ BANK, bankParts: () => ({ grass: { pos: [], uv: [], idx: [] }, path: { pos: [], uv: [], idx: [] }, rail: [] }) });
const cam = P.SEATS[2].z;
for (const id of ['pheasants', 'muntjacs', 'owls', 'muntjacs', 'macaques', 'pheasants']) {
  P.apply(P.PARKS[id]); const c = count(P);
  if (id === 'muntjacs') {
    ok(c.blocks === 0 && c.seatsOf === 0 && c.fansOf === 0, `台東 still has outfield seats: ${JSON.stringify(c)}`);
    ok(c.infield === 3 && c.seatsIn === base.seatsIn && c.fansIn === base.fansIn, `台東 infield changed: ${JSON.stringify(c)}, was ${str}`);
    ok(Math.abs(P.SEATS[2].y - bankY(-P.SEATS[2].z) - BANK.EYE_Y) < 1e-9, 'the outfield view does not stand on the walkway');
  } else { ok(JSON.stringify(c) === str, `${id} changed: ${JSON.stringify(c)}, was ${str}`); ok(P.SEATS[2].z === cam, `${id}: the outfield view moved`) }
}
P.apply(P.PARK_DEFAULT); ok(JSON.stringify(count(P)) === str, 'the default park changed');

/* the bank */
const D = bankParts(), towers = new Function('return ' + src.match(/const bdTowers=(\[\[.*?\]\]);/)[1])();
for (const k of ['grass', 'path']) { const { pos, uv, idx } = D[k]; ok(pos.length / 3 === uv.length / 2 && idx.every(i => i < pos.length / 3), `${k}: bad mesh`);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map(j => pos.slice(idx[i + j] * 3, idx[i + j] * 3 + 3)), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (!(ny > 0)) { ok(false, `${k}: triangle ${i / 3} faces down`); break } }
  for (let i = 0; i < pos.length; i += 3) ok(Math.hypot(pos[i], pos[i + 2]) > FENCE_R, `${k}: a vertex in the field`) }
for (const [x, z] of towers) ok(bankY(Math.hypot(x, z), Math.atan2(x, -z) * 180 / Math.PI) === 0, `the bank buries the light tower at ${x}, ${z}`);
ok(bankY(120.5) === BANK.Y[2] && bankY(120.5, BANK.HALF + BANK.END) === 0 && bankY(109) === 0 && bankY(130) === 0, 'bank height');
ok(D.rail.every(b => bankY(Math.hypot(b.p[0], b.p[2]), 0) === BANK.Y[2] && b.p[1] > BANK.Y[2]), 'a rail off the walkway');

/* home runs */
let n = 0, onBank = 0;
for (let seed = 1; seed <= 30; seed++) for (const e of simGame(seed, {}).ev) {
  const p = e.play; if (e.k !== 'P' || !p || p.res !== 'HR' || !p.launch) continue;
  const s = { play: p, p0: [e.zx, .45 + e.zy * .75, .3], land: [p.lx, LP_GROUND_Y, p.lz], stand: e.plan.stand, T: p.hang, catchT: e.plan.catchT, type: p.type, hit: true, hr: true, grd: false, restY: LP_GROUND_Y };
  const B = ballPlan({ ...s, bank: true }), A = ballPlan({ ...s, bank: false }), A0 = ballPlan(s), q = ballAt(B, p.hang), top = LP_GROUND_Y + bankY(Math.hypot(q[0], q[2]), Math.atan2(q[0], -q[2]) * 180 / Math.PI);
  n++; if (top > LP_GROUND_Y) onBank++;
  ok(Math.abs(q[1] - top) < .05, `seed ${seed}: a home run ends ${(q[1] - top).toFixed(2)} m over the ground at ${Math.hypot(q[0], q[2]).toFixed(1)} m`);
  for (let t = .02; t < p.hang; t += .05) { const a = ballAt(A, t), b = ballAt(A0, t), c = ballAt(B, t); if (a.some((v, i) => v !== b[i])) { ok(false, `seed ${seed}: the path with stands changed`); break }
    if (c[1] < LP_GROUND_Y + bankY(Math.hypot(c[0], c[2]), Math.atan2(c[0], -c[2]) * 180 / Math.PI) - .6 && Math.hypot(c[0], c[2]) > BANK.R[1]) { ok(false, `seed ${seed}: inside the bank at t ${t.toFixed(2)}`); break } }
}
ok(n >= 50 && onBank >= 10, `only ${n} home runs, ${onBank} on the bank`);
if (bad.length) { console.error('outfield_bank.check FAILED\n - ' + bad.join('\n - ')); process.exit(1) }
P.apply(P.PARKS.muntjacs); const T = count(P);
console.log(`outfield_bank.check ok: 台東 ${T.blocks} outfield blocks, ${T.seatsOf} seats, ${T.fansOf} fans out there (infield ${T.seatsIn} seats, ${T.fansIn} fans); the other three ${base.blocks} blocks, ${base.seatsOf} seats, ${base.fansOf} fans as before; ${n} home runs, ${onBank} come down on the bank`);
