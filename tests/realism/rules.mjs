/* Baseball realism rules: ONE line per rule. A rule gets the play (see tests/realism/check.mjs `playOf`) and returns
 * null when it holds or a string saying what is wrong. Add a rule = add a line here; check.mjs runs every rule on every in-play event.
 * play = { seed, i, p (engine play), plan, actions [{t,a,f,to,base}], fielders {key: [x,z] start}, bases, outs, OF, INF }
 * Owner feedback 2026-12: an outfielder's return throw went straight to the pitcher; it must go via a cutoff infielder. */
const last = (a, f) => { for (let i = a.length - 1; i >= 0; i--) if (f(a[i])) return a[i]; return null; };
export const RULES = [
  ['OF-never-throws-to-pitcher', pl => { if (pl.p.res === 'HR') return null; const a = pl.actions.find(x => x.a === 'throw' && pl.OF.includes(x.f) && (x.to === 'P' || x.to == null)); return a && `${a.f} throws straight to ${a.to ?? 'the mound (no target)'}`; }],
  ['OF-throw-without-base-goes-to-cutoff', pl => { if (pl.plan.tagPlay || pl.plan.dp || pl.plan.solo || pl.p.res === 'HR' || pl.plan.wild) return null;
      const a = pl.actions.find(x => x.a === 'throw' && pl.OF.includes(x.f)); return a && !pl.INF.includes(a.to) && `${a.f} throws to ${a.to}, expected an infielder`; }],
  ['relay-man-returns-ball-to-pitcher', pl => { if (!pl.OF.includes(pl.p.fielder)) return null; const r = pl.actions.find(x => x.a === 'receive' && pl.plan.CV && x.f === pl.plan.CV.key && pl.plan.CV.base == null && pl.plan.CV.key && pl.plan.CV.key !== 'P');
      if (!r) return null; const t = pl.actions.find(x => x.a === 'throw' && x.f === r.f && x.to === 'P' && x.t >= r.t); return !t && `${r.f} took the relay and never throws it to P`; }],
  ['ball-ends-at-pitcher-when-no-play', pl => { if (!pl.OF.includes(pl.p.fielder) || pl.plan.tagPlay || pl.plan.dp || pl.plan.solo || pl.p.res === 'HR' || pl.plan.wild || pl.outsMade || !pl.plan.CV || pl.plan.CV.base != null) return null;
      const f = last(pl.actions, x => x.a === 'receive' || x.a === 'field' || x.a === 'catch'); return !(f && f.f === 'P') && !(pl.plan.CV.key == null && pl.plan.CV.spot) && `last holder ${f && f.f}, not P`; }],
  ['base-play-throws-to-covered-base', pl => { const t = pl.actions.find(x => x.a === 'throw' && x.to && x.to !== 'P'); if (!t) return null;
      const r = pl.actions.find(x => x.a === 'receive' && x.f === t.to && x.t >= t.t); const c = pl.actions.find(x => x.a === 'cover' && x.f === t.to); return !(r && (c || t.to === 'C' || pl.plan.CV.base == null)) && `throw to ${t.to} not received / not covered`; }],
  ['nearest-fielder-fields-it', pl => { if (pl.p.res === 'HR' || pl.p.bunt) return null; const [x, z] = [pl.p.lx, pl.p.lz], d = k => Math.hypot(pl.fielders[k][0] - x, pl.fielders[k][1] - z);
      const mine = d(pl.p.fielder), best = Math.min(...Object.keys(pl.fielders).filter(k => k !== 'C').map(d)); return mine > best + NEAR_SLACK && `${pl.p.fielder} ${mine.toFixed(1)} m away, nearest is ${best.toFixed(1)} m`; }],
];
export const NEAR_SLACK = 12;   /* metres: the engine picks the fielder by zone, so only a clearly wrong one fails */
