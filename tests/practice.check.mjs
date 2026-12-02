/* 友誼賽 (#810 part 1, league/practice.js). Fails when
 *   - one practice game (fetch stubbed) makes any call, `/api/` or other,
 *   - any game count stops a practice game (no daily limit, #1171), an invalid arrangement is played,
 *   - the share link does not replay the same game byte for byte, or needs the server (the link is only a URL),
 *   - a practice game changes an official file (league/site/*.json, league/preseason/*), rule 24,
 *   - league/practice.js imports the network, or uses Math.random, Date, fetch, the ledger or localStorage by name.
 * Usage: node tests/practice.check.mjs */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { practiceLink, practiceOpening } from '../league/practice.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
const digest = () => {
  const h = createHash('sha256');
  for (const d of ['league/site', 'league/preseason']) for (const f of readdirSync(path.join(ROOT, d)).sort()) { if (/\.(json|js)$/.test(f)) h.update(f).update(readFileSync(path.join(ROOT, d, f))); }
  return h.digest('hex');
};
const before = digest();
const A = { away: 1, home: 3, sp: [2, 0], seed: 810 };

/* zero calls: fetch (and XHR / beacon) stubbed and counted around one whole practice game and its share link */
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (...x) => { calls.push(String(x[0])); return Promise.reject(new Error('no network in a practice game')); };
globalThis.XMLHttpRequest = function () { calls.push('xhr'); };
const r = practiceOpening(A, engine);
const link = practiceLink(A, 'abcdef1');
if (r.status !== 'ok' || !r.opening) fail(`practice game: ${r.status} ${r.reason}`);
if (calls.length !== 0) fail(`practice made ${calls.length} call(s): ${calls.join(', ')}; /api/ calls: ${calls.filter(c => c.includes('/api/')).length}`);
globalThis.fetch = realFetch;

/* the share link replays byte for byte */
const u = new URL(link, 'https://example.test/'), x = u.searchParams.get('x');
if (!link.startsWith('play.html?x=') || u.searchParams.get('e') !== 'abcdef1') fail(`link ${link}`);
if (JSON.stringify(parseFriendly(x)) !== JSON.stringify(A)) fail('link does not carry the arrangement');
const again = friendlyOpening(x, engine);
if (!r.opening || JSON.stringify(again.opening.game.stream) !== JSON.stringify(r.opening.game.stream)) fail('the link does not replay the same game');
if (practiceLink(A, null) !== 'play.html?x=1-3-2-0-810') fail(`link without pin ${practiceLink(A, null)}`);
try { practiceLink(A, 'zz'); fail('bad pin is accepted'); } catch (e) { /* refused */ }

/* no daily limit (#1171): far more games than the old 20 a day all play, and the same arrangement is the same game every time */
for (let i = 0; i < 60; i++) { const p = practiceOpening({ ...A, seed: i }, engine); if (p.status !== 'ok' || !p.opening) fail(`game ${i + 1}: ${p.status} ${p.reason}`); }
if (practiceOpening({ ...A, home: A.away }, engine).status !== 'invalid') fail('same team is playable');
if (/limit|left/.test(Object.keys(practiceOpening(A, engine)).join())) fail('practiceOpening still reports a limit');

if (digest() !== before) fail('a practice game changed an official file (rule 24)');
const src = readFileSync(path.join(ROOT, 'league/practice.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
if (/\bimport\s*\(/.test(src) || /^\s*import\b(?!.*from '\.\/friendly\.js')/m.test(src)) fail('league/practice.js imports something but ./friendly.js');
if (/Math\.random|Date\b|fetch\(|XMLHttpRequest|sendBeacon|ledger|farm_games|localStorage/.test(src)) fail('league/practice.js uses a clock, randomness, the network, the ledger or localStorage by name');

/* part 2: the pages carry no daily limit, nothing leaves the browser (#1171) */
{
  if (existsSync(path.join(ROOT, 'ui/practice_limit.js'))) fail('ui/practice_limit.js is back');
  const fj = readFileSync(path.join(ROOT, 'ui/friendly.js'), 'utf8'), gj = readFileSync(path.join(ROOT, 'ui/guild.js'), 'utf8');
  for (const [n, t] of [['ui/friendly.js', fj], ['ui/guild.js', gj]]) if (/takeGame|gamesLeft|PRACTICE_PER_DAY|practice_limit/.test(t)) fail(`${n} still uses the daily limit`);
  const D = await import('../ui/day_key.js');
  if (D.dayKey(new Date(2026, 10, 5)) !== '2026-11-05' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(D.dayKey())) fail(`dayKey ${D.dayKey(new Date(2026, 10, 5))}`);
  if (!/sweat\.n >= EFFORT_GAMES_FULL\) return/.test(gj)) fail('guild page still sends POST /api/player/game after the bonus is full');
  if (digest() !== before) fail('the pages changed an official file (rule 24)');
}

if (bad.length) { console.log(`practice FAIL (${bad.length})`); for (const m of bad) console.log(' - ' + m); process.exit(1); }
console.log(`practice ok: 0 calls in a game, no daily limit, link replays byte for byte`);
