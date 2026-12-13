/* Guard for the black `max` picture (#236, render/maxguard.js). Fails when
 *   - wish() turns max on for anything but an explicit ?q=max (no query, a remembered '1', another tier);
 *   - isFailure() misses one of the console lines the owner's real GPU logged on max (build 055f6c9), or flags harmless warnings;
 *   - watch() does not call drop once, later (not inside the logging call), for a failure while max is on; calls it while max is off;
 *     calls it twice for one burst of pipeline errors; does not re-arm after drop; swallows the console line; unwatch() leaves a hook.
 * Usage: node tests/maxguard.check.mjs */
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../render/maxguard.js');
const problems = [], bad = m => problems.push(m);

if (!G.wish('max')) bad('wish: ?q=max must turn max on');
for (const q of [null, '', '1', '0', 'high', 'MAX ']) if (G.wish(q)) bad(`wish: ${JSON.stringify(q)} must not turn max on`);

const seen = [ /* the owner's console on /play?q=max, 2026-12-02 00:36 TPE */
  ['THREE.TSL: TypeError: inputNode.sample is not a function'],
  ['THREE.WebGPURenderer: Async render pipeline creation failed (renderPipeline_MeshStandardNodeMaterial_337):', new Error('Color target has no corresponding fragment stage output but writeMask (ColorWriteMask::(Red|Green|Blue|Alpha)) is not zero.')],
  [new Error('GPUValidationError: Invalid RenderPipeline')],
];
seen.forEach((a, i) => { if (!G.isFailure(a)) bad(`isFailure: missed owner line ${i}: ${String(a[0]).slice(0, 60)}`); });
const harmless = [['THREE.AttributeNode: Vertex attribute "uv" not found on geometry.'], ['TRAANode failed to load; max goes on without it'], ['motion blur off'], []];
harmless.forEach((a, i) => { if (G.isFailure(a)) bad(`isFailure: flagged harmless line ${i}: ${a[0]}`); });

/* watch: fake console, manual timer queue */
const out = [], con = { error: (...a) => out.push(['e', ...a]), warn: (...a) => out.push(['w', ...a]) };
const origErr = con.error, origWarn = con.warn;
let on = true; const drops = [], q = [];
const unwatch = G.watch(con, () => on, why => { drops.push(why); on = false; }, f => q.push(f));
con.warn('THREE.AttributeNode: Vertex attribute "uv" not found on geometry.');
if (q.length) bad('watch: a harmless warning queued a drop');
con.error(...seen[1]); con.error(...seen[0]); con.error(...seen[1]);
if (out.length !== 4) bad(`watch: console lines must still be printed (want 4, got ${out.length})`);
if (drops.length) bad('watch: drop ran inside the logging call (must be later)');
if (q.length !== 1) bad(`watch: one burst must queue exactly one drop (got ${q.length})`);
q.splice(0).forEach(f => f());
if (drops.length !== 1 || !/pipeline creation failed/.test(drops[0])) bad(`watch: drop reason wrong: ${drops[0]}`);
if (drops[0] && drops[0].length > G.REASON_MAX) bad('watch: reason longer than REASON_MAX');
con.error(...seen[0]);
if (q.length) bad('watch: queued a drop while max is off');
on = true; con.error(...seen[0]); q.splice(0).forEach(f => f());
if (drops.length !== 2) bad('watch: must re-arm after a drop (max turned on again by the 畫面 button)');
unwatch();
if (con.error !== origErr || con.warn !== origWarn) bad('unwatch: console not restored');

if (problems.length) { console.error('maxguard check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('maxguard check ok');
