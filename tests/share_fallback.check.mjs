/* Static fallback for /g/<id> share links (#1226): when Functions are over the daily limit (fail open), the root
 * _redirects file must still send a share link to play.html?g=<id>. Fails when
 *   - _redirects is missing or has no rule that maps /g/<season>-<id> to /play.html?g=<season>-<id> with a 301/302,
 *   - the target page does not exist or the id it gets is not one league/gameplay.js gameParam accepts,
 *   - a rule would catch /api/* (Function routes must fail, not be redirected to a page),
 *   - a rule is a 200 rewrite of /g/ (play.html would lose ?g= and show the wrong game).
 * The matcher follows Cloudflare Pages _redirects: first match wins, `:name` = one path segment, `*` = the rest.
 * Usage: node tests/share_fallback.check.mjs */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { gameParam } from '../league/gameplay.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, '_redirects');
assert.ok(existsSync(file), '_redirects missing');
const rules = readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => {
  const [from, to, code = '302'] = l.split(/\s+/);
  return { from, to, code: Number(code) };
});

function resolve(p) {
  for (const r of rules) {
    const names = [];
    const re = new RegExp('^' + r.from.split('/').map(seg => {
      if (seg === '*') { names.push('splat'); return '(.*)'; }
      if (seg.startsWith(':')) { names.push(seg.slice(1)); return '([^/]+)'; }
      return seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }).join('/') + '$');
    const m = p.match(re);
    if (!m) continue;
    let to = r.to;
    names.forEach((n, i) => { to = to.split(n === 'splat' ? ':splat' : ':' + n).join(m[i + 1]); });
    return { to, code: r.code };
  }
  return null;
}

for (const id of ['1-5', '2-117']) {
  const hit = resolve(`/g/${id}`);
  assert.ok(hit, `/g/${id}: no _redirects rule`);
  assert.ok([301, 302].includes(hit.code), `/g/${id}: status ${hit.code}, must be a redirect (a 200 rewrite drops ?g=)`);
  const u = new URL(hit.to, 'https://x.test');
  assert.equal(u.pathname, '/play.html', `/g/${id} goes to ${u.pathname}`);
  assert.ok(existsSync(path.join(root, 'play.html')), 'play.html missing');
  assert.equal(u.searchParams.get('g'), id, `/g/${id}: ?g= is ${u.searchParams.get('g')}`);
  assert.ok(gameParam(u.searchParams.get('g')), `gameParam rejects ${id}`);
}
for (const p of ['/api/v', '/api/freeagents', '/api/player/x']) assert.equal(resolve(p), null, `${p} must not be redirected`);
console.log('share_fallback.check: ok');
