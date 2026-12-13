/* #1621 parts 7-10 (part 10: the outfielder's throw to the relay man at second is backed up by the centre fielder) (part 9: the pitcher backs up a throw home, 7 m behind the plate; part 8: hits too, e.g. an outfielder throwing at a stretched single): the outfielder backing up a throw (render/fielder_react.js backupAt), on the locked game (seed 704) and the studio seeds (1-40).
 * Every play with a throw to first, second, third or home whose backup man (BACKUP) is not in the play:
 *   - he is on his own spot at contact and again before the frame ends (e.d - ARRIVE), so the next pitch starts where it did;
 *   - he never goes more than BACKUP_AMP from his spot, never faster than BACKUP_V, and never away from the backup point;
 *   - when the throw gets to the base he is nearer the backup point than his own spot is (he is on his way there).
 * Prints how many throws are backed up and how far the backup man is from the backup point at the throw's arrival, before (standing) and after. */
import { simGame, fielderStart } from '../engine/index.js';
import * as K from '../engine/constants.js';
import { backupKey, backupAt, backupPlan, backupPoint, BACKUP_AMP, BACKUP_V, BACKUP_BEHIND } from '../render/fielder_react.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const DT = 1 / 60, S = { throws: 0, backed: 0, home: 0, relay: 0, before: 0, after: 0, maxV: 0 };
for (const seed of [704, ...Array.from({ length: 40 }, (_, i) => i + 1)]) for (const e of simGame(seed, {}).ev) {
  if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan || e.play.res === 'HR' || e.play.groundRule || e.play.foul) continue;
  const p = e.play, PL = e.plan, k = PL.CV && PL.CV.key && !PL.solo ? backupKey(PL.CV.base) : null;
  if (!k) continue;
  S.throws++;
  if ([p.fielder, PL.CV.key, PL.PV].includes(k)) continue;
  const spot = fielderStart(k, e.s0.b, e.s0.outs), from = PL.stand, to = PL.CV.spot, rt = PL.rt, R = K.FIELD_REACT, tag = `seed ${seed} t ${e.t} ${k} -> base ${PL.CV.base}`;
  const ta = PL.t0 + PL.TT, tEnd = e.d - K.ARRIVE, bh = BACKUP_BEHIND[PL.CV.base], P = backupPlan(spot, from, to, R, ta, tEnd, bh), B = backupPoint(from, to, bh), d0 = Math.hypot(B[0] - spot[0], B[1] - spot[1]);
  ok(backupAt(P, 0) === null, `${tag}: moves at contact`);
  ok(backupAt(P, tEnd) === null, `${tag}: still off his spot when the frame ends`);
  if (!P) continue;
  S.backed++; if (PL.CV.base === 4) S.home++; if (PL.CV.base == null) S.relay++;
  let prev = [0, 0];
  for (let t = 0; t < tEnd; t += DT) {
    const o = backupAt(P, t) || { dx: 0, dz: 0 }, off = Math.hypot(o.dx, o.dz), v = Math.hypot(o.dx - prev[0], o.dz - prev[1]) / DT;
    ok(off <= BACKUP_AMP + 1e-9, `${tag}: ${off.toFixed(2)} m off his spot`);
    ok(Math.hypot(B[0] - spot[0] - o.dx, B[1] - spot[1] - o.dz) <= d0 + 1e-9, `${tag}: moves away from the backup point`);
    ok(v <= BACKUP_V * 1.02, `${tag}: ${v.toFixed(1)} m/s (limit ${BACKUP_V})`);
    S.maxV = Math.max(S.maxV, v); prev = [o.dx, o.dz];
  }
  const o = backupAt(P, ta), d1 = o ? Math.hypot(B[0] - spot[0] - o.dx, B[1] - spot[1] - o.dz) : d0;
  ok(d1 < d0, `${tag}: not on his way at the throw's arrival`);
  S.before += d0; S.after += d1;
}
const n = Math.max(1, S.backed);
console.log(`fielder_backup: ${S.throws} throws to a base, ${S.backed} backed up (${S.home} at home by the pitcher, ${S.relay} to the relay man by the centre fielder); backup point at the throw's arrival ${(S.before / n).toFixed(1)} m away standing -> ${(S.after / n).toFixed(1)} m; fastest ${S.maxV.toFixed(1)} m/s`);
if (bad.length || !S.backed || !S.home || !S.relay) { console.error(bad.join('\n') || 'nobody backed up (or no pitcher at home, or no relay)'); process.exit(1) }
console.log('fielder_backup.check ok');
