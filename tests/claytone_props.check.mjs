/* #1630: the max mound / bullpen clays follow the #1618 dirt paint. render/park_looks/turf.js toneDirt / toneDirtHex (used by
 * props/mound.js CLAY / DRY and props/bullpens.js CLAY / DRY / WET) must turn the old paint into the new one, keep any clay's linear
 * ratio to the paint, and leave colours as picked with `was` (`?off=claytone`). */
const T = await import('../render/park_looks/turf.js');
const bad = [], fail = m => bad.push(m);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
{ const got = T.toneDirt(hex(T.FIELD_COL_WAS.dirt)), want = hex(T.FIELD_COL.dirt);
  got.forEach((v, i) => { if (Math.abs(v - want[i]) > 1 / 255) fail(`old paint toned: channel ${i} ${(v * 255).toFixed(1)}, paint ${want[i] * 255}`); }); }
{ const was = hex(T.FIELD_COL_WAS.dirt);
  for (const c of [[.54, .355, .225], [.61, .40, .25], hex('#6a4230'), hex('#87603f'), hex('#4c3222')]) {
    const t = T.toneDirt(c);
    for (let i = 0; i < 3; i++) { const r0 = lin(c[i]) / lin(was[i]), r1 = lin(t[i]) / lin(hex(T.FIELD_COL.dirt)[i]);
      if (Math.abs(r1 / r0 - 1) > .03) fail(`clay ${c} channel ${i}: ratio to paint ${r0.toFixed(3)} -> ${r1.toFixed(3)}`); }
    if (!(t[0] < c[0] && t[1] < c[1] && t[2] < c[2])) fail(`clay ${c} not darker after the tone`);
    if (T.toneDirt(c, true).some((v, i) => v !== c[i])) fail('was=true changed a colour'); } }
{ const h = 0x6a4230, t = T.toneDirtHex(h), e = T.toneDirt(hex('#6a4230')).map(v => Math.round(v * 255));
  if (t !== (e[0] << 16 | e[1] << 8 | e[2])) fail(`toneDirtHex ${t.toString(16)}`);
  if (T.toneDirtHex(h, true) !== h) fail('toneDirtHex was=true changed the colour'); }
if (bad.length) { console.error('claytone_props.check FAIL\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('claytone_props.check OK');
