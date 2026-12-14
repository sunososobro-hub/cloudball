/* #1632 shots: the 首頁 hero and the play.html entry card it opens, at 390 and 1280, in headless Chromium with the page fonts.
 * Static files are served from the repo root by the browser's own request hook (no server process). The Google Fonts sheet
 * is answered from a local @fontsource install (same families and weights as index.html asks for), because the cloud cannot
 * reach fonts.googleapis.com; any other outside host is aborted (no 3D: the CDN is not reachable). Not part of CI.
 * Setup: npm i --prefix <dir> @fontsource/noto-sans-tc @fontsource/noto-serif-tc @fontsource/barlow-condensed
 * Usage: FONTSOURCE_DIR=<dir>/node_modules/@fontsource node tools/home_shots.mjs [outDir=ui]
 * Writes home-<w>.png (top 1800 px) and entry-hero-<w>.png (the play.html entry card the hero's 進球場 opens). A played
 * night's entry card is not shot here: its replay needs the 3D CDN, so the card only shows 載入失敗 in the cloud. */
const { chromium } = await import(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/index.mjs' : 'playwright');
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || 'ui', BASE = 'http://localhost', FONTS = process.env.FONTSOURCE_DIR;
if (!FONTS) { console.error('set FONTSOURCE_DIR (see the header)'); process.exit(2); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// family param -> fontsource package; weights come from the css2 query (`family=Noto+Sans+TC:wght@400;500`).
const PKG = { 'Noto Sans TC': 'noto-sans-tc', 'Noto Serif TC': 'noto-serif-tc', 'Barlow Condensed': 'barlow-condensed' };
const SIZES = [{ w: 390, h: 844, mobile: true }, { w: 1280, h: 800, mobile: false }];
const HOME_H = 1800;

async function fontSheet(u) {
  let css = '';
  for (const fam of u.searchParams.getAll('family')) {
    const [name, spec = ''] = fam.split(':'), pkg = PKG[name];
    if (!pkg) continue;
    for (const wt of (spec.split('@')[1] || '400').split(';')) {
      const sheet = await readFile(path.join(FONTS, pkg, `${wt}.css`), 'utf8');
      css += sheet.replace(/url\(\.\/files\//g, `url(${BASE}/__fonts/${pkg}/files/`);
    }
  }
  return css;
}

async function serve(route) {
  const u = new URL(route.request().url());
  if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: await fontSheet(u) });
  if (u.hostname !== 'localhost') return route.abort();
  try {
    const p = decodeURIComponent(u.pathname);
    const file = p.startsWith('/__fonts/') ? path.join(FONTS, p.slice(9)) : path.join(ROOT, p === '/' ? '/index.html' : p);
    if (!file.startsWith(ROOT) && !file.startsWith(path.resolve(FONTS))) throw new Error('outside');
    await route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: await readFile(file) });
  } catch (e) { await route.fulfill({ status: 404, body: '' }); }
}

const browser = await chromium.launch();
const made = [];
for (const s of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1, isMobile: s.mobile, hasTouch: s.mobile });
  await ctx.route('**/*', serve);
  const page = await ctx.newPage();
  const settle = async () => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900); };
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await settle();
  const homeFile = `${OUT}/home-${s.w}.png`;
  await page.screenshot({ path: homeFile, fullPage: true, clip: { x: 0, y: 0, width: s.w, height: HOME_H } });
  made.push(homeFile);
  // The hero's 進球場 button: the first link to play.html in the hero.
  const href = await page.evaluate(() => { const a = [...document.querySelectorAll('a[href*="play.html"]')][0]; return a ? a.getAttribute('href') : ''; });
  console.log(`${s.w}: hero 進球場 -> ${href || '(none)'}`);
  if (href) {
    await page.goto(new URL(href, `${BASE}/index.html`).href, { waitUntil: 'domcontentloaded' });
    await settle();
    await page.screenshot({ path: `${OUT}/entry-hero-${s.w}.png` });
    made.push(`${OUT}/entry-hero-${s.w}.png`);
  }
  await ctx.close();
}
await browser.close();
console.log(made.join('\n'));
