/* Post-processing switch (#1569, render/postpref.js). The module is run, not read:
 *   - a stored '1' / '0' wins on any device; nothing stored (or junk) -> off on phones, on on desktops
 *   - save() round-trips through want() on both devices
 *   - build(): a post pass only with the switch on, not 順暢, no ?off=post and tier 0 / 1; tiers 2 and 3 never, as before
 * static.mjs runs this file. Usage: node tests/postpref.check.mjs */
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../render/postpref.js');
const problems = [], bad = m => problems.push(m);

if (P.want(null, true) !== false) bad('phone default must be off');
if (P.want(null, false) !== true) bad('desktop default must be on');
for (const junk of [undefined, '', 'yes', 'true', 'high']) { if (P.want(junk, true) !== false || P.want(junk, false) !== true) bad(`junk ${JSON.stringify(junk)} must fall back to the default`); }
for (const mobile of [true, false]) {
  if (P.want('1', mobile) !== true) bad(`stored on must win (mobile=${mobile})`);
  if (P.want('0', mobile) !== false) bad(`stored off must win (mobile=${mobile})`);
  for (const on of [true, false]) if (P.want(P.save(on), mobile) !== on) bad(`save(${on}) does not survive a reload (mobile=${mobile})`);
}
if (typeof P.KEY !== 'string' || !P.KEY) bad('KEY must be a localStorage key');

const base = { on: true, low: false, off: false, tier: 0 };
if (!P.build(base)) bad('tier 0 with the switch on must build the pass');
if (!P.build({ ...base, tier: 1 })) bad('tier 1 with the switch on must build the pass');
for (const tier of [0, 1, 2, 3]) if (P.build({ ...base, on: false, tier })) bad(`switch off must build no pass (tier ${tier})`);
for (const tier of [2, 3]) if (P.build({ ...base, tier })) bad(`tier ${tier} never builds a pass`);
if (P.build({ ...base, low: true })) bad('順暢 builds no pass');
if (P.build({ ...base, off: true })) bad('?off=post builds no pass');
if (P.build(null) || P.build(undefined)) bad('no state builds no pass');

if (problems.length) { console.error('postpref check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('postpref check OK');
