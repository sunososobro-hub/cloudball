/* #1620 part 1: the park's one attention point (render/attention.js), plain Node over the locked game (seed 704). The module is run:
 *   - inside every frame the point never moves faster than ATTN_VMAX (no jump) at 60 Hz, and never leaves the park (r <= ATTN_PARK_R, 0 <= y <= ATTN_Y_MAX)
 *   - a pitch frame starts on the pitcher, the point is at the plate at ARRIVE, on the engine's land point at the hang time of a batted ball (a launched home run: in the seats),
 *     and back on the mound when the frame is long enough; dead frames (PRE, BRK, CHG, ...) stay on the mound
 *   - opt.ball (the renderer's drawn ball) is followed in flight, eased in and out without a jump
 *   - the consumer rule: head first then torso, inside the role limits; gazeStep never turns faster than the role's rate; an acting figure (w 0) goes back to rest
 *   - crowd cards: the view a card shows follows the gazed yaw (crowd_imp.js fanCell), and game.js / crowd_cards.js pass it on
 *   - jointed figures (part 2: gazeWeight + gazeFigure, what game.js gazeTick calls): played at 60 Hz through the whole game, a standing fielder / base umpire /
 *     base coach / rail man never turns faster than his role, stays inside his limits, wears the torso turn as twist + feet (no feet for the rail man),
 *     gives the turn back when he acts, is no watcher while the point is on him or he runs, and follows a ball that crosses straight behind him without
 *     swinging round the front; reports how often a full watcher is facing the live ball
 *   - reports the share of seated fans / fielders / umpires / base coaches whose reach covers the point (while it is not on the mound)
 * Usage: node tests/attention.check.mjs */
import { readFileSync } from 'node:fs';
import { simGame, RELEASE, ARRIVE, FIELD_HOME, FIELDER_KEYS } from '../engine/index.js';
import { attentionAt, attentionOf, attentionTrack, frameAt, gazeWant, gazeStep, gazeYaw, gazeWeight, gazeFigure, ATTN_NEAR, ATTN_MOVE, ATTN_CLIP_YAW, ATTN_TWIST, ATTN_RELEASE_K, ATTN_ROLE, ATTN_MOUND, ATTN_PARK_R, ATTN_Y_MAX, ATTN_VMAX, ATTN_TORSO_RATE_K } from '../render/attention.js';
import { ballPlan, ballAt } from '../render/ball_path.js';
import { rollEndFor } from '../render/roll.js';
import { BASES, FENCE_R } from '../engine/index.js';
import { ATTN_FOUL_TO, ATTN_FOUL_DUR, ATTN_WP, wpPlan } from '../render/attention.js';
import { foulBuntBall, FB_T } from '../render/foul_bunt.js';
import { GB_GROUND_Y } from '../render/gb_path.js';
import { penWorld, PEN_BENCH, PEN_CATCHER } from '../render/pen.js';
import { seatCrowd } from '../render/park_looks/crowd_seats.js';
import { fanCell, fanVariant, IMP_VIEWS } from '../render/park_looks/crowd_imp.js';

const bad = [], b = m => { if (bad.length < 25) bad.push(m); };
const SEED = 704, DT = 1 / 60, SPAN = 40, d3 = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
const ev = simGame(SEED, {}).ev;

/* figures at rest: every 7th seat, the nine fielders facing home, four umpires and two base coaches facing the plate */
const seats = seatCrowd(1), fans = []; for (let i = 0; i < seats.length; i += 6 * 7) fans.push(['fan', seats[i], seats[i + 2], seats[i + 3]]);
const toHome = (x, z) => Math.atan2(-x, -z), fig = (role, x, z) => [role, x, z, toHome(x, z)];
const fielders = FIELDER_KEYS.map(k => [k, fig('fielder', FIELD_HOME[k][0], FIELD_HOME[k][1])]);
const others = [fig('umpire', 0, 1.6), fig('umpire', 21.5, -23.5), fig('umpire', -2.5, -47), fig('umpire', -21.5, -23.5), fig('coach', 24, -14), fig('coach', -24, -14)];
const share = {}, tally = (role, ok) => { const s = share[role] || (share[role] = [0, 0]); s[0] += ok ? 1 : 0; s[1]++; };

let vmax = 0, live = 0, kinds = {}, gaps = 0, gapMax = 0, prevEnd = null;
for (const e of ev) {
  const span = Math.min(Number.isFinite(e.d) && e.d < 1e6 ? e.d : 5, SPAN), a0 = attentionAt(e, 0);
  if (d3(a0.p, ATTN_MOUND) > 1e-9) b(`frame t ${e.t} (${e.k}) does not start on the pitcher`);
  if (prevEnd) { const g = d3(prevEnd, a0.p); if (g > 1) { gaps++; gapMax = Math.max(gapMax, g); } }
  const acting = new Set(e.plan ? [e.plan.fielder, ...(e.plan.actions || []).flatMap(a => [a.f, a.to])] : []);
  let prev = a0.p, n = 0;
  for (let u = DT; u <= span + 1e-9; u += DT, n++) {
    const { p, kind } = attentionAt(e, u), v = d3(p, prev) / DT;
    if (!p.every(Number.isFinite)) { b(`frame t ${e.t} u ${u}: not a point`); break; }
    if (v > ATTN_VMAX + 1e-6) b(`frame t ${e.t} (${e.play ? e.play.type + ' ' + e.play.res : e.r || e.k}) u ${u.toFixed(3)} ${kind}: ${v.toFixed(1)} m/s > ATTN_VMAX`);
    if (Math.hypot(p[0], p[2]) > ATTN_PARK_R + 1e-6 || p[1] < -1e-9 || p[1] > ATTN_Y_MAX + 1e-9) b(`frame t ${e.t} u ${u.toFixed(3)}: point ${p.map(x => x.toFixed(1))} outside the park`);
    vmax = Math.max(vmax, v); prev = p;
    if (kind !== 'dead' && kind !== 'set') { live++; kinds[kind] = (kinds[kind] || 0) + 1; }
    if (n % 6 === 0 && kind !== 'dead' && kind !== 'set' && kind !== 'back') {
      for (const f of fans) tally('fan', gazeWant('fan', f[1], f[2], f[3], p).within);
      for (const [k, f] of fielders) if (!acting.has(k)) tally('fielder', gazeWant('fielder', f[1], f[2], f[3], p).within);
      for (const f of others) tally(f[0], gazeWant(f[0], f[1], f[2], f[3], p).within);
    }
  }
  prevEnd = Number.isFinite(e.d) && e.d < 1e6 ? attentionAt(e, e.d).p : null;
  if (e.k !== 'P') { if (attentionAt(e, span / 2).kind !== 'dead' || d3(attentionAt(e, span / 2).p, ATTN_MOUND) > 1e-9) b(`dead frame ${e.k} t ${e.t} is not on the mound`); continue; }
  if (e.r === 'ibb' || e.bk || e.po) continue;
  const at = attentionAt(e, ARRIVE).p;
  if (Math.abs(at[2] - .6) > 1e-6 || Math.abs(at[0] - e.zx) > 1e-6) b(`pitch t ${e.t}: not at the plate at ARRIVE (${at})`);
  if (attentionAt(e, (RELEASE + ARRIVE) / 2).kind !== 'pitch') b(`pitch t ${e.t}: kind at mid flight is not 'pitch'`);
  if (e.r === 'inplay' && e.play) {
    /* #1625 part 11: a home run with a launch stops in the seats on its way to the land point */
    const hr = e.play.launch && e.play.res === 'HR', q = attentionAt(e, ARRIVE + e.play.hang).p, r = Math.hypot(e.play.lx, e.play.lz), k = r > ATTN_PARK_R ? ATTN_PARK_R / r : 1;
    if (hr) { const h = Math.hypot(q[0], q[2]); if (h < FENCE_R || h > ATTN_PARK_R + 1e-6 || Math.abs(q[0] * e.play.lz - q[2] * e.play.lx) / r > .05) b(`play t ${e.t} HR: not behind the wall on the line to the engine's land point (${q} vs ${e.play.lx},${e.play.lz})`); }
    else if (Math.hypot(q[0] - e.play.lx * k, q[2] - e.play.lz * k) > .05) b(`play t ${e.t} ${e.play.type}: not on the engine's land point at the hang time (${q} vs ${e.play.lx},${e.play.lz})`);
    if (attentionAt(e, ARRIVE + e.play.hang / 2).kind !== 'ball') b(`play t ${e.t}: kind in flight is not 'ball'`);
    for (const s of attentionTrack(e)) if (!(s.b > s.a)) b(`play t ${e.t}: empty segment ${s.kind}`);
  }
}
if (!(live > 1000)) b('too few live samples: ' + live);
for (const k of ['pitch', 'mitt', 'ball', 'hold', 'throw', 'back']) if (!kinds[k]) b(`kind '${k}' never happens in seed ${SEED}`);

/* attentionOf / frameAt agree with the per-frame call */
for (const e of ev.slice(0, 60)) { if (frameAt(ev, e.t + .01) !== e) b(`frameAt misses frame t ${e.t}`); if (d3(attentionOf(ev, e.t + 1.9).p, attentionAt(e, 1.9).p) > 1e-9) b(`attentionOf differs at t ${e.t}`); }
if (frameAt(ev, -5) !== ev[0] || frameAt([], 1) !== null) b('frameAt edges');

/* the renderer's ball wins in flight and is eased in and out (no jump): a ball 3 m off the module's own path */
{ const e = ev.find(x => x.play && x.play.type === 'FB'), T = e.play.hang, ball = (f, u) => { const p = attentionAt(f, u).p; return [p[0] + 3, p[1], p[2]]; };
  const mid = attentionAt(e, ARRIVE + T / 2, { ball }).p, own = attentionAt(e, ARRIVE + T / 2).p;
  if (Math.abs(mid[0] - own[0] - 3) > 1e-6) b('opt.ball is not followed in flight');
  let prev = attentionAt(e, 0, { ball }).p;
  for (let u = DT; u < ARRIVE + T + 3; u += DT) { const p = attentionAt(e, u, { ball }).p; if (d3(p, prev) / DT > ATTN_VMAX) b(`opt.ball jump at u ${u.toFixed(3)}`); prev = p; }
  if (d3(attentionAt(e, 1, { ball: () => [NaN, 0, 0] }).p, attentionAt(e, 1).p) > 1e-9) b('a broken opt.ball is not ignored'); }

/* consumer rule */
for (const role of Object.keys(ATTN_ROLE)) {
  const L = ATTN_ROLE[role];
  if (!(L.delay > 0 && L.rate > 0 && L.head > 0 && L.torso > 0)) b(`role ${role}: bad limits`);
  for (let a = -3.1; a <= 3.1; a += .1) {
    const p = [Math.sin(a) * 10, 1, Math.cos(a) * 10], g = gazeWant(role, 0, 0, 0, p);
    if (Math.abs(g.head) > L.head + 1e-9 || Math.abs(g.torso) > L.torso + 1e-9) b(`${role}: over the limit at ${a}`);
    if (Math.abs(a) <= L.head && Math.abs(g.torso) > 1e-9) b(`${role}: torso turns before the head is used up at ${a}`);
    if (g.within && Math.abs(g.head + g.torso - a) > 1e-6) b(`${role}: inside the reach but not facing the point at ${a}`);
    if (g.within !== (Math.abs(a) <= L.head + L.torso + 1e-9)) b(`${role}: within flag wrong at ${a}`);
    if (Math.abs(gazeYaw(role, 0, 0, 0, p) - (g.head + g.torso)) > 1e-12 || gazeYaw(role, 0, 0, .3, p, 0) !== .3) b(`${role}: gazeYaw`);
  }
  let cur = { head: 0, torso: 0 }; const want = gazeWant(role, 0, 0, 0, [10, 1, -2]);
  for (let i = 0; i < 600; i++) { const nx = gazeStep(cur, want, role, DT);
    if (Math.abs(nx.head - cur.head) > L.rate * DT + 1e-9 || Math.abs(nx.torso - cur.torso) > L.rate * ATTN_TORSO_RATE_K * DT + 1e-9) b(`${role}: turns faster than its rate`); cur = nx; }
  if (Math.abs(cur.head - want.head) > 1e-6 || Math.abs(cur.torso - want.torso) > 1e-6) b(`${role}: never reaches the wanted turn`);
  for (let i = 0; i < 600; i++) cur = gazeStep(cur, want, role, DT, 0);
  if (Math.abs(cur.head) > 1e-6 || Math.abs(cur.torso) > 1e-6) b(`${role}: an acting figure does not go back to rest`);
}
/* a fan behind home, facing the field, watching a ball in the right-field corner turns right (toward +x), not left */
{ const yaw0 = Math.PI, y = gazeYaw('fan', 0, 30, yaw0, [60, 1, -70]); const fx = Math.sin(y); if (!(fx > .3)) b('fan turns the wrong way: facing x ' + fx); }

/* crowd cards (crowd_imp.js fanCell is what crowd_cards.js update() calls with the gazed yaw): a camera in centre field sees the fans behind home
 * from the front at rest; with the ball in a corner they show a turned view, mirrored for the other corner; the far bleachers turn too */
{ const cam = [0, -100], v = fanVariant(3), rest = fanCell(v, 0, 30, Math.PI, cam[0], cam[1], 0)[2];
  const vw = p => fanCell(v, 0, 30, gazeYaw('fan', 0, 30, Math.PI, p), cam[0], cam[1], 0)[2], r = vw([75, 1, -75]), l = vw([-75, 1, -75]);
  if (rest !== 0) b('fan behind home is not seen from the front at rest: view ' + rest);
  if (r === 0 || l === 0 || (r + l) % IMP_VIEWS !== 0) b(`fan behind home does not turn with the ball: views right ${r}, left ${l}`);
  if (vw(ATTN_MOUND) !== 0) b('fan behind home facing the mound is not seen from the front');
  let turned = 0, n = 0; for (let i = 0; i < seats.length; i += 6 * 11) { const x = seats[i], z = seats[i + 2], y = seats[i + 3]; n++;
    if (fanCell(v, x, z, gazeYaw('fan', x, z, y, [70, 1, -60]), 0, -20, 0)[2] !== fanCell(v, x, z, y, 0, -20, 0)[2]) turned++; }
  if (!(turned / n > .15)) b(`only ${turned} of ${n} cards change view for a ball in the right-field corner`);
  const game = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8'), cards = readFileSync(new URL('../render/park_looks/crowd_cards.js', import.meta.url), 'utf8');
  if (!/attnM\.attentionAt\(e,u-attnM\.ATTN_ROLE\.fan\.delay\)/.test(game) || !/OFF\.has\('attn'\)/.test(game)) b('game.js does not feed the crowd cards the attention point (or lost ?off=attn)');
  if (!/gazeOne\(ump,'umpire'/.test(game) || !/gazeOne\(odDeck,'ondeck'/.test(game) || !/for\(const k of\['P','C'\]\)/.test(game)) b('game.js gazeTick lost the battery / plate umpire / on-deck batter (part 3)');
  if (!/face \? face\(/.test(cards)) b('crowd_cards.js update() ignores the face function'); }

/* ---- jointed figures (part 2) ---- */
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), FACING = .35;   /* rad: "facing the ball" for the report */
const facing = {}, face = (role, ok) => { const s = facing[role] || (facing[role] = [0, 0]); s[0] += ok ? 1 : 0; s[1]++; };
{ /* the weight: the man the point is on, a man on the move and a man his clip turns are not watchers */
  const far = [0, 1, 30];
  if (gazeWeight(0, 0, far) !== 1 || gazeWeight(0, 0, [0, 1, ATTN_NEAR[0]]) !== 0 || gazeWeight(0, 0, [0, 1.2, 0]) !== 0) b('gazeWeight: far is not 1 or the man with the ball is not 0');
  if (gazeWeight(0, 0, far, ATTN_MOVE[1]) !== 0 || gazeWeight(0, 0, far, ATTN_MOVE[0]) !== 1 || gazeWeight(0, 0, far, 0, ATTN_CLIP_YAW) !== 0 || gazeWeight(0, 0, far, 0, -ATTN_CLIP_YAW) !== 0) b('gazeWeight: a runner or a man his clip turns still watches');
  let last = 0; for (let d = 0; d <= 6; d += .1) { const w = gazeWeight(0, 0, [d, 1, 0]); if (w < last - 1e-12 || w < 0 || w > 1) b('gazeWeight is not a 0..1 ramp over distance'); last = w; }
  /* the figures game.js gazeTick turns, at their posts: seven fielders (not the battery), three base umpires, two base coaches, one man at each dugout rail (no feet);
     part 6: the two relievers in each pen and the crouched pen catcher (no feet) */
  const men = [...FIELDER_KEYS.filter(k => k !== 'P' && k !== 'C').map(k => fig('fielder', FIELD_HOME[k][0], FIELD_HOME[k][1])), ...others.slice(1),
    ['fielder', FIELD_HOME.P[0], FIELD_HOME.P[1], Math.PI, true], ['fielder', FIELD_HOME.C[0], FIELD_HOME.C[1], 0, true], ['umpire', .3, 2.6, Math.PI, true], ['ondeck', 11.3, 1.2, Math.atan2(-11.3, -1.2), true],
    ['dugout', 16, 9, Math.atan2(-16, -29), false], ['dugout', -16, 9, Math.atan2(16, -29), false],
    ...[1, -1].flatMap(sd => [...PEN_BENCH.map(q => penWorld(sd, q[0], q[1])).map(([x, z]) => fig('pen', x, z)), (([x, z]) => [...fig('pen', x, z), false])(penWorld(sd, PEN_CATCHER[0], PEN_CATCHER[1]))])].map(m => ({ role: m[0], x: m[1], z: m[2], yaw: m[3], feet: m[4] !== false, G: null }));
  let steps = 0;
  for (const e of ev) {
    const span = Math.min(Number.isFinite(e.d) && e.d < 1e6 ? e.d : 5, SPAN), pts = {}, kinds = {};
    for (let u = 0; u < span; u += DT) {
      for (const r in ATTN_ROLE) { const a = attentionAt(e, u - ATTN_ROLE[r].delay); pts[r] = a.p; kinds[r] = a.kind; }
      for (const m of men) { const L = ATTN_ROLE[m.role], p = pts[m.role], w = gazeWeight(m.x, m.z, p), c = m.G || { head: 0, torso: 0 }, g = gazeFigure(m.G, m.role, m.x, m.z, m.yaw, p, DT, w, m.feet), k = w > 0 ? 1 : ATTN_RELEASE_K;
        steps++;
        if (Math.abs(g.head - c.head) > L.rate * DT * k + 1e-9 || Math.abs(g.torso - c.torso) > L.rate * ATTN_TORSO_RATE_K * DT * k + 1e-9) b(`${m.role} at ${m.x},${m.z}: turns faster than his rate at t ${(e.t + u).toFixed(2)}`);
        if (Math.abs(g.head) > L.head + 1e-9 || Math.abs(g.torso) > (m.feet ? L.torso : Math.min(L.torso, ATTN_TWIST)) + 1e-9) b(`${m.role}: outside his limits at t ${(e.t + u).toFixed(2)}`);
        if (Math.abs(g.twist) > ATTN_TWIST + 1e-9 || Math.abs(g.twist + g.feet - g.torso) > 1e-9 || (!m.feet && g.feet !== 0)) b(`${m.role}: twist + feet is not his torso turn`);
        if (!(e.k === 'P') && e.k !== undefined && kinds[m.role] !== 'dead') b(`frame ${e.k} has a live point`);
        m.G = g;
        if (w === 1 && m.feet && (kinds[m.role] === 'ball' || kinds[m.role] === 'throw')) face(m.role, Math.abs(wrapA(Math.atan2(p[0] - m.x, p[2] - m.z) - (m.yaw + g.head + g.torso))) < FACING); }
    }
  }
  if (steps < 1e5) b('the jointed figures were not played through the game: ' + steps + ' steps');
  for (const r of ['fielder', 'umpire', 'coach', 'pen']) if (!facing[r] || !(facing[r][0] / facing[r][1] > .5)) b(`${r}: a full watcher faces the live ball only ${facing[r] ? (100 * facing[r][0] / facing[r][1]).toFixed(1) : 0}% of the time`);
  /* acting (w 0): the turn is given back, ATTN_RELEASE_K times faster than it was taken */
  { let G = null; const p = [40, 1, -90]; for (let i = 0; i < 240; i++) G = gazeFigure(G, 'fielder', 0, -40, 0, p, DT, 1); const full = Math.abs(G.head) + Math.abs(G.torso); let n = 0;
    while (Math.abs(G.head) + Math.abs(G.torso) > 1e-6 && n < 600) { G = gazeFigure(G, 'fielder', 0, -40, 0, p, DT, 0); n++; }
    const slow = Math.abs(gazeWant('fielder', 0, -40, 0, p).torso) / (ATTN_ROLE.fielder.rate * ATTN_TORSO_RATE_K);
    if (!(full > 2) || !(n * DT < slow / ATTN_RELEASE_K + .1) || G.feet !== 0 || G.twist !== 0) b(`an acting fielder keeps his turn: ${full.toFixed(2)} rad, back in ${(n * DT).toFixed(2)} s`); }
  /* a fly that crosses straight behind the second baseman (he faces home): he follows it round the same way, never back through the front */
  { let G = null, min = Infinity; const at = k => [30 - 60 * k, 20, -80];
    for (let i = 0; i < 120; i++) G = gazeFigure(G, 'fielder', 0, -40, 0, at(0), DT, 1);
    for (let i = 0; i <= 180; i++) { const c = G, k = i / 180; G = gazeFigure(G, 'fielder', 0, -40, 0, at(k), DT, 1); min = Math.min(min, G.head + G.torso);
      if (Math.abs(G.torso - c.torso) > ATTN_ROLE.fielder.rate * ATTN_TORSO_RATE_K * DT + 1e-9) b('behind: turns faster than his rate'); }
    for (let i = 0; i < 120; i++) G = gazeFigure(G, 'fielder', 0, -40, 0, at(1), DT, 1);
    const err = Math.abs(wrapA(Math.atan2(at(1)[0], at(1)[2] + 40) - (G.head + G.torso)));
    if (!(min > 2) || !(err < 1e-6)) b(`behind: swings round the front (least turn ${min.toFixed(2)} rad) or ends off the ball (${err.toFixed(3)} rad)`); }
  /* game.js wears it: after the poses of the frame, mirrored rigs the other way, ?off=gaze */
  const game = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
  if (!/gazeTick\(e,u,dt,gzJump\)/.test(game) || !/OFF\.has\('gaze'\)/.test(game) || !/f\.mirrored\?-1:1/.test(game)) b('game.js does not run gazeTick after the poses (or lost ?off=gaze / the mirror sign)'); }

/* #1621 part 4: the roll of a base hit is the ball path's own ballAt (hops + friction), not a straight line from the land point to the pickup */
{ let n = 0, off = 0, worst = 0;
  for (const e of ev) { const p = e.play, PL = e.plan; if (!(e.r === 'inplay' && p && PL && PL.hit && PL.target && p.res !== 'HR' && !p.groundRule && p.hang > 0 && PL.catchT > p.hang)) continue;
    const T = p.hang, gb = p.type === 'GB', land = [p.lx, GB_GROUND_Y, p.lz], spot = [Number.isFinite(e.zx) ? e.zx : 0, .45 + (Number.isFinite(e.zy) ? e.zy : .5) * .75, .6], pick = [PL.target[0], GB_GROUND_Y, PL.target[1]];
    const fly = t => { const k = Math.max(0, Math.min(1, t / T)), q = [0, 1, 2].map(i => spot[i] + (land[i] - spot[i]) * k); q[1] += (Number.isFinite(p.peak) ? p.peak : 0) * 4 * k * (1 - k); return q; };
    const F = ballPlan({ play: p, p0: spot, land, rollEnd: rollEndFor(land, PL.target, GB_GROUND_Y), stand: PL.stand || PL.target, T, catchT: PL.catchT, type: p.type, hit: true, hr: false, restY: GB_GROUND_Y });   /* #1625 part 11: flies its launch */
    const B = F.launch ? F : ballPlan({ p0: spot, land, rollEnd: pick, stand: PL.stand || PL.target, T, catchT: PL.catchT, type: p.type, hit: true, hr: false, pre: gb ? null : fly, restY: GB_GROUND_Y });
    for (let k = 1; k <= 9; k++) { const t = T + (PL.catchT - T) * k / 10, got = attentionAt(e, ARRIVE + t).p, want = ballAt(B, t); if (!want) continue;
      n++; const d = d3(got, want); worst = Math.max(worst, d); if (d > 1e-6) b(`frame t ${e.t}: roll point ${got.map(x => x.toFixed(2))} is not ballAt ${want.map(x => x.toFixed(2))}`);
      const f = (t - T) / (PL.catchT - T), line = [0, 1, 2].map(i => land[i] + (pick[i] - land[i]) * f); if (d3(got, line) > .05) off++; } }
  if (!(n > 20)) b('too few base-hit roll samples: ' + n);
  if (!(off > n / 4)) b(`the roll is still a straight line: only ${off} of ${n} samples are off it`);
  console.log(`attention roll: ${n} base-hit roll samples read ballAt (worst ${worst.toExponential(1)} m), ${off} off the old straight line (> 5 cm)`); }

/* #1620 part 4: fouls, pickoffs and steals are watched (before, the point sat on the mitt or the mound) */
{ let fouls = 0, pos = 0, sbs = 0;
  for (const e of ev) {
    if (e.k !== 'P') continue;
    if (e.r === 'foul' && (e.foulDir === 1 || e.foulDir === -1) && !e.bunt) { fouls++;
      const mid = attentionAt(e, ARRIVE + ATTN_FOUL_DUR / 2), end = attentionAt(e, ARRIVE + ATTN_FOUL_DUR).p, to = [e.foulDir * ATTN_FOUL_TO[0], ATTN_FOUL_TO[1], ATTN_FOUL_TO[2]];
      if (mid.kind !== 'ball' || !(Math.sign(mid.p[0]) === e.foulDir) || !(mid.p[1] > 5)) b(`foul t ${e.t}: mid flight is ${mid.kind} at ${mid.p.map(x => x.toFixed(1))}, not the ball up on the ${e.foulDir > 0 ? 'right' : 'left'}`);
      if (d3(end, to) > 1e-6) b(`foul t ${e.t}: not in the stands at ${ATTN_FOUL_DUR} s (${end.map(x => x.toFixed(1))})`); }
    const PL = e.plan, acts = PL && PL.actions || [];
    if ((e.po && PL && PL.po) || (e.sbGo && PL)) {
      const th = acts.find(a => a.a === 'throw'), rc = th && acts.find(a => a.a === 'receive' && a.f === th.to && a.t >= th.t);
      if (!th || !rc || rc.base == null) { b(`${e.po ? 'pickoff' : 'steal'} t ${e.t}: no throw to a bag in the plan`); continue; }
      if (e.po) pos++; else sbs++;
      const mid = attentionAt(e, (th.t + rc.t) / 2), got = attentionAt(e, rc.t + .01).p, bag = BASES[rc.base];
      if (mid.kind !== 'throw') b(`${e.po ? 'pickoff' : 'steal'} t ${e.t}: mid throw is '${mid.kind}'`);
      if (Math.hypot(got[0] - bag[0], got[2] - bag[1]) > .3) b(`${e.po ? 'pickoff' : 'steal'} t ${e.t}: point not on bag ${rc.base} when ${th.to} takes it (${got.map(x => x.toFixed(1))})`);
      if (e.po && attentionAt(e, th.t / 2).kind === 'dead') b(`pickoff t ${e.t}: the pitcher holding the ball is a dead point`); } }
  if (!(fouls > 10) || !(pos > 0) || !(sbs > 0)) b(`part 4 cases missing in seed ${SEED}: fouls ${fouls}, pickoffs ${pos}, steals ${sbs}`);
  /* a bunt that goes foul is the foul_bunt.js ball (no bunt foul in seed 704: the frame of a foul, as a bunt) */
  const f = ev.find(e => e.r === 'foul'), fb = { ...f, bunt: true }, spot = [f.zx, .45 + f.zy * .75, .6];
  if (d3(attentionAt(fb, ARRIVE + FB_T).p, foulBuntBall(spot, f.foulDir, FB_T, GB_GROUND_Y)) > 1e-6 || attentionAt(fb, ARRIVE + FB_T / 2).kind !== 'ball') b('a foul bunt is not the foul_bunt.js ball');
  console.log(`attention part 4: ${fouls} fouls into the stands, ${pos} pickoffs and ${sbs} steals follow the throw to the bag`); }

/* #1620 part 5: a wild pitch / passed ball is watched to the backstop and into the catcher's hand; a dropped third strike to the pickup, then the
 * throw to first (or the tag run). Seed 704 has wild pitches only, so a few more seeds supply the rest (seed 26: the one dropped-third tag). */
{ let wps = 0, pbs = 0, k3s = 0, k3t = 0;
  for (const s of [704, 3, 4, 5, 8, 26]) for (const e of (s === SEED ? ev : simGame(s, {}).ev)) {
    const PL = e.plan;
    if (e.k === 'P' && e.wp) { e.pb ? pbs++ : wps++;
      const P = wpPlan(e), rolled = attentionAt(e, ARRIVE + ATTN_WP.skip + ATTN_WP.roll), held = attentionAt(e, (P.reach + P.back) / 2);
      if (rolled.kind !== 'ball' || d3(rolled.p, P.rest) > 1e-6 || !(rolled.p[2] > 10)) b(`seed ${s} ${e.pb ? 'passed ball' : 'wild pitch'} t ${e.t}: not on the ball at the backstop after the roll (${rolled.kind} ${rolled.p.map(x => x.toFixed(1))})`);
      if (held.kind !== 'hold' || Math.hypot(held.p[0] - P.rest[0], held.p[2] - P.rest[2]) > 1e-6) b(`seed ${s} wild pitch t ${e.t}: not on the catcher picking it up (${held.kind})`);
      if (attentionAt(e, ARRIVE + ATTN_WP.skip / 2).kind !== 'ball') b(`seed ${s} wild pitch t ${e.t}: the skip is not watched as the ball`);
      for (let u = ARRIVE; u < P.back; u += DT) { const a = attentionAt(e, u).p, c = attentionAt(e, u + DT).p; if (d3(a, c) / DT > ATTN_VMAX + 1e-6) { b(`seed ${s} wild pitch t ${e.t}: point jumps at ${u.toFixed(2)}`); break; } }
    } else if (e.k === 'P' && e.k3 && PL && PL.k3) {
      const pick = attentionAt(e, PL.t0 - .05);
      if (pick.kind !== 'ball' || !(pick.p[2] > 1.5)) b(`seed ${s} dropped third t ${e.t}: not on the loose ball behind the plate before the pickup (${pick.kind} ${pick.p.map(x => x.toFixed(1))})`);
      if (PL.k3tag) { k3t++; const tg = attentionAt(e, PL.tagAt).p, h = BASES[0], f = BASES[1], n = Math.hypot(f[0] - h[0], f[1] - h[1]);
        const off = Math.abs((f[0] - h[0]) * (tg[2] - h[1]) - (f[1] - h[1]) * (tg[0] - h[0])) / n;
        if (!(off < 1e-6) || !(Math.hypot(tg[0] - h[0], tg[2] - h[1]) > 1)) b(`seed ${s} dropped third tag t ${e.t}: the tag is not watched up the first-base line (${tg.map(x => x.toFixed(1))})`); }
      else { k3s++; const at = attentionAt(e, PL.arrive), bag = BASES[1];
        if (Math.hypot(at.p[0] - bag[0], at.p[2] - bag[1]) > 1e-6) b(`seed ${s} dropped third t ${e.t}: the throw does not end on first at plan.arrive (${at.p.map(x => x.toFixed(1))})`);
        if (attentionAt(e, (PL.t0 + PL.arrive) / 2).kind !== 'throw') b(`seed ${s} dropped third t ${e.t}: the throw to first is not watched`); }
    }
  }
  if (!(wps > 0) || !(pbs > 0) || !(k3s > 0) || !(k3t > 0)) b(`part 5 cases missing: wild pitches ${wps}, passed balls ${pbs}, dropped thirds ${k3s}, dropped-third tags ${k3t}`);
  console.log(`attention part 5: ${wps} wild pitches and ${pbs} passed balls watched to the backstop, ${k3s} dropped thirds to the throw at first, ${k3t} tag run`); }

/* #1620 part 6: the dugout manager (rail role, feet kept) turns his head toward a ball in play, inside the dugout head limit, and his feet never turn */
{ const game6 = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
  if (!/for\(const f of dugMgr\)gazeOne\(f,'dugout'/.test(game6)) b('game.js gazeTick does not run the dugout manager (part 6)');
  const x = -24, z = -3, yaw0 = 1.2, p = [10, 1, 40]; let G = null, g = null;
  for (let i = 0; i < 120; i++) g = G = gazeFigure(G, 'dugout', x, z, yaw0, p, DT, 1, false);
  if (!(Math.abs(g.head) > .3) || Math.abs(g.head) > ATTN_ROLE.dugout.head + 1e-9) b(`manager head ${g.head}: not turned toward the ball within the dugout limit`);
  if (g.feet !== 0) b(`manager feet turned ${g.feet} (a rail man keeps his feet)`);
  if (Math.abs(g.twist) > ATTN_TWIST + 1e-9) b(`manager twist ${g.twist} over ATTN_TWIST`);
  console.log(`attention part 6: dugout manager head ${g.head.toFixed(2)} rad, twist ${g.twist.toFixed(2)}, feet ${g.feet}`); }

const src = readFileSync(new URL('../render/attention.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
if (/Math\.random|Date\b|document|window|three/.test(src)) b('attention.js is not pure (Math.random / Date / DOM / three)');
/* part 8: park.html (look B1) has no play, the ball is dead: every seated fan, face = gazeYaw toward the mound, turns toward it, inside the seat limit */
{ const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), lim = ATTN_ROLE.fan.head + ATTN_ROLE.fan.torso; let n = 0, closer = 0, over = 0;
  for (let i = 0; i < seats.length; i += 6) { const x = seats[i], z = seats[i + 2], y0 = seats[i + 3], y1 = gazeYaw('fan', x, z, y0, ATTN_MOUND), to = Math.atan2(ATTN_MOUND[0] - x, ATTN_MOUND[2] - z);
    n++; if (Math.abs(wrap(y1 - y0)) > lim + 1e-9) over++; if (Math.abs(wrap(to - y1)) <= Math.abs(wrap(to - y0)) + 1e-9) closer++; }
  if (over) b(`${over} of ${n} park fans turn past the seat limit ${lim.toFixed(2)} rad toward the mound`);
  if (closer < n) b(`${n - closer} of ${n} park fans face farther from the mound after the gaze than in their seat`);
  const lb = readFileSync(new URL('../render/park_looks/look_b1.js', import.meta.url), 'utf8');
  if (!/gazeYaw\('fan'[^)]*ATTN_MOUND\)/.test(lb) || !/imp\.update\(.*park_gaze\)/.test(lb) || !/get\('gaze'\) === '0'/.test(lb)) b('look_b1.js does not feed the crowd cards the mound gaze (or lost &gaze=0)');
  console.log(`part 8 park fans: ${n} seats toward the mound, all inside ${lim.toFixed(2)} rad`); }
if (bad.length) { console.error('FAIL attention:\n' + bad.join('\n')); process.exit(1); }
const pct = r => share[r] ? (100 * share[r][0] / share[r][1]).toFixed(1) + '%' : 'n/a';
console.log(`ok attention: seed ${SEED}, ${ev.length} frames, ${live} live samples, max ${vmax.toFixed(1)} m/s (cap ${ATTN_VMAX}), frame-boundary gaps > 1 m: ${gaps} (max ${gapMax.toFixed(1)} m); ` +
  `point within reach: fans ${pct('fan')} (${fans.length} seats), fielders ${pct('fielder')}, umpires ${pct('umpire')}, coaches ${pct('coach')}; ` +
  `full watchers facing the live ball (within ${FACING} rad): ${['fielder', 'umpire', 'coach', 'pen'].map(r => (r === 'coach' ? 'coaches' : r === 'pen' ? 'pen men' : r + 's') + ' ' + (100 * facing[r][0] / facing[r][1]).toFixed(1) + '%').join(', ')}`);
