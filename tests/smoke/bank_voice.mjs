/* #605 browser look: play.html (the frozen opening game) with its recorded script taken away (empty commentary/scripts/index.json) and a fixture
 * bank manifest of silent mp3s, in headless Chromium: a game without a script is voiced from the bank (replayed games ?t= ?f= ?g= ?x= stay silent, #592).
 * Checks what the plain-Node checks cannot see: the "AI 語音" label shows while bank audio can play, the page asks only for clip files of
 * lines whose clips are ALL in the manifest (never half a line), never the whole bank, and the browser voice never says a bank line.
 * Needs `playwright` (skips without it) and three.js: the CDN, or OFFLINE_THREE=<node_modules/three> for a machine without that network.
 * Not a *.check.mjs (static.mjs must not boot a browser); like tests/smoke/play.mjs, the ci.yml `full` job should run it after the play smoke (protected path, own ticket).
 * Usage: node tests/smoke/bank_voice.mjs   (PORT=8124) */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAMS } from '../../engine/index.js';
import { parseRecording } from '../../league/recording.js';
import { draftFromBank } from '../../commentary/player.js';
import { bankFile, BANK_DIR } from '../../commentary/bankplay.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.log('bank_voice: playwright not installed, skipped'); process.exit(0); }
const PORT = Number(process.env.PORT || 8124), READY_MS = 90000, PLAY_MS = 25000;
const MANIFEST_SHARE = 85;   /* percent of the draft's clip ids that get a (silent) fixture clip; the rest are missing */
const SILENT_MP3 = Buffer.from('SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAACAAAAYcAiIiIiIiIiIiIiIiImZmZmZmZmZmZmZmZqqqqqqqqqqqqqqqqqru7u7u7u7u7u7u7u8zMzMzMzMzMzMzMzMzd3d3d3d3d3d3d3d3u7u7u7u7u7u7u7u7u////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQC1AAAAAAAAAGHZX1jsAAAAAAAAAAAAAAAAAD/8xDEAAAAA0gAAAAATEFNRTMuMTAwVVVVVf/zEsQNAAADSAAAAABVVVVVVVVVVVVVVVVVVf/zEMQbAAADSAAAAABVVVVVVVVVVVVVVVVV//MQxCgAAANIAAAAAFVVVVVVVVVVVVVVVVX/8xDENQAAA0gAAAAAVVVVVVVVVVVVVVVVVf/zEMRCAAADSAAAAABVVVVVVVVVVVVVVVVV//MQxE8AAANIAAAAAFVVVVVVVVVVVVVVVVX/8xDEXAAAA0gAAAAAVVVVVVVVVVVVVVVVVQ==', 'base64');
const bank = JSON.parse(readFileSync(path.join(ROOT, 'commentary/lines.json'), 'utf8'));
const h = s => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
const op = parseRecording(readFileSync(path.join(ROOT, 'league/preseason/opening.json'), 'utf8')), g = op.game, SEED = op.seed;
const draft = draftFromBank(g.stream, bank, { seed: SEED, teams: g.teams.map(i => TEAMS[i]), describe: x => g.ev[x.f].desc });
const manifest = {};
for (const l of draft) for (const id of l.clips || []) if (h(id + 'm') % 100 < MANIFEST_SHARE) manifest[id] = { dur: 0.15 };
const playable = draft.filter(l => l.clips?.length && l.clips.every(id => manifest[id]));
const okFiles = new Set(playable.flatMap(l => l.clips.map(bankFile)));
const allManifestFiles = new Set(Object.keys(manifest).map(bankFile));
const allFiles = new Set(draft.flatMap(l => (l.clips || []).map(bankFile)));
const bad = [], bad_ = m => bad.push(m);
if (playable.length < 5 || playable.length === draft.length) { console.error(`bank_voice: fixture is not useful (${playable.length} of ${draft.length} lines playable)`); process.exit(1); }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const asked = new Set(), BASE = `commentary/${BANK_DIR}`;
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html', file = path.resolve(ROOT, rel);
  /* the fixture bank: the manifest and one silent clip per manifest id; any other clip file is a 404, so a wrong fetch is seen */
  if (rel === 'commentary/scripts/index.json') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"scripts":{}}'); return; }   /* no script for any seed */
  if (rel === BASE + 'manifest.json') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(manifest)); return; }
  if (rel.startsWith(BASE) && rel.endsWith('.mp3')) { const f = rel.slice(BASE.length); asked.add(f); if (!allManifestFiles.has(f)) { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': SILENT_MP3.length }).end(SILENT_MP3); return; }
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const browser = await chromium.launch({ channel: 'chromium', args: ARGS }).catch(() => chromium.launch({ args: ARGS }));
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const local = process.env.OFFLINE_THREE;
  await page.route(u => !u.href.startsWith(`http://127.0.0.1:${PORT}/`), async r => {
    const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.+)$/.exec(r.request().url());
    if (!local || !m) return r.abort();
    let f = path.join(local, m[1]); try { await readFile(f); } catch { f = f.replace(/\.min\.js$/, '.js'); }
    try { await r.fulfill({ body: await readFile(f), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); } catch { r.abort(); }
  });
  const spoken = [];
  await page.addInitScript(() => { window.__said = []; const ss = window.speechSynthesis; if (ss) { const sp = ss.speak.bind(ss); ss.speak = u => { window.__said.push(u.text); try { sp(u); } catch {} }; } });
  page.on('pageerror', e => bad_(`pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${PORT}/play.html`, { waitUntil: 'load', timeout: 60000 });
  try { await page.waitForFunction(() => { const b = document.getElementById('enter'); return b && !b.disabled; }, null, { timeout: READY_MS }); } catch { bad_(`the start button did not wake up within ${READY_MS / 1000} s`); }
  if (!bad.length) {
    await page.click('#enter');
    let shown = false;
    for (let k = 0; k < PLAY_MS / 250 && !shown; k++) { await page.waitForTimeout(250); shown = await page.evaluate(() => { const t = document.querySelector('.ai-voice'); return !!t && !t.hidden; }); }
    if (!shown) bad_('the "AI 語音" label never showed while bank audio could play');
    await page.waitForTimeout(3000);
    spoken.push(...await page.evaluate(() => window.__said));
  }
  if (!asked.size) bad_('the page asked for no bank clip at all');
  for (const f of asked) if (!okFiles.has(f)) bad_(`fetched ${f}: a clip that is not in any fully playable line (half line or not in the manifest)`);
  if (asked.size >= allFiles.size) bad_(`fetched ${asked.size} of ${allFiles.size} clip files: the whole game's bank`);
  const lineTexts = new Set(draft.map(l => l.text));
  for (const t of spoken) if (lineTexts.has(t)) bad_(`the browser voice said a bank line: ${t}`);
  console.log(`bank_voice: ${playable.length}/${draft.length} lines playable, ${asked.size} clip files fetched, ${spoken.length} browser-voice texts`);
} finally { await browser.close(); server.close(); }
if (bad.length) { console.error('bank_voice FAIL\n - ' + bad.join('\n - ')); process.exit(1); }
console.log('bank_voice ok');
