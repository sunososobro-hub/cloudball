/* #1449 frames: the 390 px walk (create -> created screen -> 我的) in headless Chromium.
 * Static files are served from the repo root by the browser's own request hook (no server process), /api is answered by a few
 * fixed rows (shapes as ui/sample-api.js). No 3D (the CDN is not reachable from the cloud). Not part of CI.
 * Usage: node tools/frames_1449.mjs <outDir> */
const { chromium } = await import(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/index.mjs' : 'playwright');
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || 'ui', BASE = 'http://localhost';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const row = { id: 'p-1449', name: '林小風', kind: 'bat', ovr: 58, free: false, created: 1, player: { id: 'p-1449', name: '林小風', num: 7, pos: 'SS', hand: 'R', age: 21, place: 'second' }, ratings: { con: 62, pow: 48, eye: 55, spd: 66, arm: 58, def: 60, ovr: 58 } };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
let made = false;
await ctx.addInitScript(() => { try { localStorage.setItem('cloudball.agentKey', 'k'.repeat(32)); } catch (e) { /* none */ } });
await ctx.route(`${BASE}/**`, async route => {
  const u = new URL(route.request().url()), m = route.request().method(), p = u.pathname, j = b => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  if (p.startsWith('/api/')) {
    if (p === '/api/agent') return j({ ok: true, new: false });
    if (p === '/api/agent/draw') return j({ ok: true, n: 0, name: '林小風', taken: false });
    if (p === '/api/player' && m === 'POST') { made = true; return j({ ok: true, player: row }); }
    if (p === '/api/player') return j({ ok: true, player: made ? row : null });
    if (p === '/api/guild') return j({ ok: true, guild: null, market: null, invite: null, systemGuilds: [], seats: [], nameMax: 12, colors: [] });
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
const shot = async n => { await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/${n}-390.png` }); };
await page.goto(`${BASE}/agent.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#maker:not([hidden]), #wiz:not([hidden])', { timeout: 15000 }).catch(() => {});
await shot('f1449-1-create');
await page.evaluate(() => { for (const b of document.querySelectorAll('button')) if (b.textContent.includes('建立球員')) { b.disabled = false; b.click(); break; } });
await shot('f1449-2-created');
await page.goto(`${BASE}/index.html#me`, { waitUntil: 'domcontentloaded' });
await shot('f1449-3-me');
await browser.close();
