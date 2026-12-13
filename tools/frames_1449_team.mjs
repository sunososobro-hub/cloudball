/* #1449 frame: the team page (guild.html) at 390 px for a member who is not the 領隊 (F5). Same method as tools/frames_1449.mjs:
 * static files from the repo root through the browser's request hook, /api answered by fixed rows (shape of SAMPLE_GUILD in ui/sample-api.js
 * with the viewer moved to a plain seat). Not part of CI. Usage: node tools/frames_1449_team.mjs <outDir> */
const { chromium } = await import(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/index.mjs' : 'playwright');
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_GUILD } from '../ui/sample-api.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || 'ui/frames', BASE = 'http://localhost';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const row = { id: 'p-1449', name: '林小風', kind: 'bat', ovr: 58, free: false, created: 1, player: { id: 'p-1449', name: '林小風', num: 7, pos: 'SS', hand: 'R', age: 21, place: 'first' }, ratings: { con: 62, pow: 48, eye: 55, spd: 66, arm: 58, def: 60, ovr: 58 } };
/* the sample guild, but the viewer (林小風) sits in the second seat and the sample leader is somebody else */
const members = SAMPLE_GUILD.members.map((m, i) => i === 0 ? { ...m, me: false } : i === 1 ? { ...m, me: true, player: { ...m.player, name: row.name, pos: 'SS', ovr: 58 } } : m);
const guild = { ...SAMPLE_GUILD, name: '台東宿醉山羌', members };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cloudball.agentKey', 'k'.repeat(32)); } catch (e) { /* none */ } });
await ctx.route(`${BASE}/**`, async route => {
  const u = new URL(route.request().url()), p = u.pathname, j = b => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  if (p.startsWith('/api/')) {
    if (p === '/api/agent') return j({ ok: true, new: false });
    if (p === '/api/player') return j({ ok: true, player: row });
    if (p === '/api/guild') return j({ ok: true, guild, market: null, invite: null, systemGuilds: [], seats: guild.seats, nameMax: 12, colors: ['#c0392b', '#2980b9'], hasPlayer: true });
    return route.fulfill({ status: 404, body: '' });
  }
  try {
    const file = path.join(ROOT, decodeURIComponent(p === '/' ? '/index.html' : p));
    if (!file.startsWith(ROOT)) throw new Error('outside');
    await route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: await readFile(file) });
  } catch (e) { await route.fulfill({ status: 404, body: '' }); }
});
await ctx.route(url => url.hostname !== 'localhost', r => r.abort());
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(`${BASE}/guild.html`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/f1449-12-team-member-390.png` });
console.log('title:', await page.title(), '| h1/h2:', await page.evaluate(() => [...document.querySelectorAll('h1,h2')].map(h => h.textContent.trim()).slice(0, 4).join(' / ')), '| member-more:', await page.evaluate(() => !!document.querySelector('details.member-more')), '| errors:', errs.length ? errs.join('; ') : 'none');
await browser.close();
