/* Production shows no development tools (owner direction, #47). Checks:
 * - ui/site.js (run in a sandbox for sample host names) says dev for localhost, a file, and every subdomain of the Pages
 *   project, and production for the bare Pages host and any other host;
 * - every development control in play.html sits inside an element with class "dev-only", and play.html has the CSS
 *   rule that hides it on data-site="production" (so none of them is reachable with the production host name);
 * - render/game.js only writes the dev status text when SITE.dev says so.
 * Usage: node tests/site.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(path.join(ROOT, f), 'utf8');
const problems = [], bad = m => problems.push(m);

/* Elements a visitor must never reach on production: speed button, new random game, action studio (button and panel),
 * seed tag, bug report, live/replay toggle. Add an id here when a new development tool appears. */
export const DEV_ONLY_IDS = ['practice', 'studioBtn', 'studio', 'spd', 'seedTag', 'report', 'mode'];
export const PRODUCTION_HOSTS = ['cloudball-3uy.pages.dev', 'example.com', 'cloudball.example', 'evilcloudball-3uy.pages.dev', 'cloudball-3uy.pages.dev.example.com'];
export const DEV_HOSTS = ['dev.cloudball-3uy.pages.dev', 'a1b2c3.cloudball-3uy.pages.dev', 'localhost', '127.0.0.1', '[::1]', ''];

const siteJs = read('ui/site.js');
const siteOf = hostname => {
  const ctx = { location: { hostname }, document: { documentElement: { dataset: {} } } };
  ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx);
  return { dev: ctx.SITE && ctx.SITE.dev, mark: ctx.document.documentElement.dataset.site };
};
/* #1141: the free GitHub Pages mirror (*.github.io) is the only host named "mirror" (sample data, dev tools visible); no Cloudflare host,
 * cloudball.org or look-alike may ever be one. ui/sample-api.js answers only for that name. */
export const MIRROR_HOSTS = ['sunososobro-hub.github.io', 'someone.github.io'];
export const NEVER_MIRROR_HOSTS = [...PRODUCTION_HOSTS, ...DEV_HOSTS, 'cloudball.org', 'www.cloudball.org', 'github.io', 'github.io.example.com', 'evilgithub.io', 'cloudball.org.github.io.example.com'];
for (const h of MIRROR_HOSTS) { const r = siteOf(h); if (r.mark !== 'mirror' || r.dev !== true) bad(`host "${h}" must be the mirror (dev tools, sample data), got ${JSON.stringify(r)}`); }
for (const h of NEVER_MIRROR_HOSTS) { const r = siteOf(h); if (r.mark === 'mirror') bad(`host "${h}" must never be the mirror: sample data would replace its backend`); }
{
  const { sampleOr, sampleApi, PREVIEW_WHY } = await import('../ui/sample-api.js');
  for (const h of NEVER_MIRROR_HOSTS) { const ctx = { location: { hostname: h }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx); if (sampleOr(ctx.SITE, '/api/freeagents', {}) !== null) bad(`sample data answered on host "${h}"`); }
  for (const h of MIRROR_HOSTS) { const ctx = { location: { hostname: h }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx); if (!sampleOr(ctx.SITE, '/api/freeagents', {})) bad(`no sample data on mirror host "${h}"`); }
  if (sampleOr(undefined, '/api/freeagents', {}) !== null) bad('sample data answered with no SITE');
  const list = sampleApi('/api/freeagents?sort=ovr&page=0');
  if (!list.body.ok || !list.body.players.length || list.body.more) bad('sample free-agent list must hold a few rows and no next page');
  const w = sampleApi('/api/player', { method: 'POST' });
  if (w.status !== 403 || w.body.ok || w.body.why !== PREVIEW_WHY) bad('a write on the mirror must be refused with why "preview"');
}
/* #1141 part 5: the view beacons (ui/stats.js, play.html) post nothing on the mirror (it has no /api); baseball9.html loads ui/site.js (bar + SITE) */
{
  const statsJs = read('ui/stats.js');
  const run = h => { const ctx = { location: { hostname: h, protocol: 'https:', search: '' }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx);
    let touched = 0; ctx.navigator = { sendBeacon: () => { touched++; return true; } }; ctx.fetch = () => { touched++; return Promise.resolve(); };
    ctx.crypto = { getRandomValues: a => { touched++; return a; } }; ctx.performance = { now: () => 0 }; ctx.addEventListener = () => { touched++; };
    try { vm.runInNewContext(statsJs, ctx); } catch (e) { /* half a DOM: whatever runs past the guard counts */ } return touched; };
  for (const h of MIRROR_HOSTS) if (run(h) !== 0) bad(`ui/stats.js starts counting on mirror host "${h}"`);
  if (run('cloudball.org') === 0) bad('ui/stats.js must still count on cloudball.org (the guard is too wide)');
  if (!/<script src="ui\/site\.js"><\/script>/.test(read('baseball9.html'))) bad('baseball9.html must load ui/site.js (mirror bar, SITE for ui/baseball9/me.js)');
}
/* #1141 part 2: 我的球員 (index.html#me) on the mirror draws the sample player from the sample list; no other host gets him, and its writes are refused */
{
  const { sampleApi, mirrorMyId, SAMPLE_ME_ID, SAMPLE_PLAYERS } = await import('../ui/sample-api.js');
  const { combine, mergeCreated, render } = await import('../ui/site-data.js');
  const siteFor = h => { const ctx = { location: { hostname: h }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx); return ctx.SITE; };
  const mirror = siteFor(MIRROR_HOSTS[0]);
  if (mirrorMyId(mirror, '') !== SAMPLE_ME_ID) bad('the mirror must show the sample player on 我的球員 when none is remembered');
  if (mirrorMyId(mirror, 'abc') !== 'abc') bad('the mirror must keep a remembered player id');
  for (const h of NEVER_MIRROR_HOSTS) if (mirrorMyId(siteFor(h), '') !== '') bad(`host "${h}" must never get the sample player on 我的球員`);
  const d = mergeCreated(combine({}), sampleApi('/api/freeagents?sort=new').body.players);
  const html = render('me', d, mirrorMyId(mirror, ''));
  if (!html.includes(SAMPLE_PLAYERS[0].name)) bad('我的球員 on the mirror must draw the sample player');
  for (const w of ['/api/player/release', '/api/player/place']) if (sampleApi(w, { method: 'POST' }).status !== 403) bad(`${w} must be refused on the mirror`);
}
/* #1307: guild.html?sample=free on the mirror draws a guildless player (自由市場): no guild, a player, and a `free` entry that the 友誼賽 box
 * reads (league/friendly_free.js freeMine marks the sample player as member 0); no other host gets it, and plain /api/guild keeps the sample guild */
{
  const { sampleApi, sampleOr, SAMPLE_FREE_Q, SAMPLE_PLAYERS } = await import('../ui/sample-api.js');
  const { freeMine, freeGuildId } = await import('../league/friendly_free.js');
  const r = sampleApi(`/api/guild?sample=${SAMPLE_FREE_Q}`), b = r.body;
  if (r.status !== 200 || !b.ok || b.guild !== null || b.invite !== null || b.hasPlayer !== true) bad('GET /api/guild?sample=free on the mirror must answer a guildless player (no guild, no invite, hasPlayer)');
  const fg = freeMine(b.free);
  if (!fg || fg.id !== freeGuildId(SAMPLE_PLAYERS[0].id) || !fg.members[0].me || fg.members[0].player.name !== SAMPLE_PLAYERS[0].name) bad('the guildless sample must carry the sample player\'s free-<pid> 友誼賽 entry');
  if (!sampleApi('/api/guild').body.guild) bad('plain GET /api/guild on the mirror must keep the sample guild');
  if (sampleOr(undefined, `/api/guild?sample=${SAMPLE_FREE_Q}`, {}) !== null) bad('the guildless sample must not answer with no SITE');
}
/* #1141 part 3: guild.html on the mirror draws a sample guild (the sample player leads it, open seats left so the 領隊 tools show); its writes are refused,
 * and no other host gets it */
{
  const { sampleApi, sampleOr, SAMPLE_GUILD, SAMPLE_ME_ID, SAMPLE_PLAYERS, PREVIEW_WHY } = await import('../ui/sample-api.js');
  const { guildRoles } = await import('../league/system_guild.js');
  const { GUILD_SEATS } = await import('../league/guild_seats.js');
  const siteFor = h => { const ctx = { location: { hostname: h }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx); return ctx.SITE; };
  const r = sampleOr(siteFor(MIRROR_HOSTS[0]), '/api/guild', {});
  const g = r && r.body && r.body.guild;
  if (!g || !r.body.ok || r.body.seats !== GUILD_SEATS) bad('GET /api/guild on the mirror must answer the sample guild with the seat count');
  else {
    const me = g.members.find(m => m.me);
    if (!me || !me.leader || !me.coach || me.player.name !== SAMPLE_PLAYERS[0].name) bad(`the sample guild must be led and coached by the sample player ${SAMPLE_ME_ID}`);
    if (g.members.length >= GUILD_SEATS || g.ready) bad('the sample guild must keep open seats (recruiting view draws)');
    if (!g.members.some(m => m.npc)) bad('the sample guild must hold a 系統 filler');
    const rl = guildRoles(g, m => (m && m.player ? m.player.name : '你'));
    if (!rl.leader || !rl.coach) bad('guildRoles must read the sample guild');
  }
  for (const w of ['', '/sign', '/autofill', '/style', '/rest', '/lineup', '/leave', '/join', '/remove', '/leader', '/coach']) {
    const x = sampleApi('/api/guild' + w, { method: 'POST' });
    if (x.status !== 403 || x.body.why !== PREVIEW_WHY) bad(`POST /api/guild${w} must be refused on the mirror`);
  }
  for (const h of NEVER_MIRROR_HOSTS) if (sampleOr(siteFor(h), '/api/guild', {}) !== null) bad(`host "${h}" must never get the sample guild`);
  if (SAMPLE_GUILD !== g) bad('the mirror guild must be SAMPLE_GUILD');
}
/* #1141 part 4: the claim box and the 經紀人 box answer on the mirror only, with their writes refused */
{
  const { sampleApi, sampleOr, SAMPLE_CLAIMABLE, PREVIEW_WHY } = await import('../ui/sample-api.js');
  const siteFor = h => { const ctx = { location: { hostname: h }, document: { documentElement: { dataset: {} } } }; ctx.globalThis = ctx; vm.runInNewContext(siteJs, ctx); return ctx.SITE; };
  const c = sampleOr(siteFor(MIRROR_HOSTS[0]), '/api/player/claimable', {});
  if (!c || !c.body.ok || c.body.players !== SAMPLE_CLAIMABLE || !c.body.players.length || c.body.players.some(r => !r.player || !r.id)) bad('GET /api/player/claimable on the mirror must answer a few sample rows');
  const a = sampleOr(siteFor(MIRROR_HOSTS[0]), '/api/player/agentset', {});
  if (!a || !a.body.ok || !a.body.set || a.body.set.kind !== a.body.kind || a.body.used > a.body.pool) bad('GET /api/player/agentset on the mirror must answer a valid default set');
  for (const w of ['/api/player/claim', '/api/player/agentset']) { const x = sampleApi(w, { method: 'POST' }); if (x.status !== 403 || x.body.why !== PREVIEW_WHY) bad(`POST ${w} must be refused on the mirror`); }
  for (const h of NEVER_MIRROR_HOSTS) for (const w of ['/api/player/claimable', '/api/player/agentset']) if (sampleOr(siteFor(h), w, {}) !== null) bad(`host "${h}" must never get sample ${w}`);
}
const guildJs = read('ui/guild.js');
if (!/sampleOr\(globalThis\.SITE,\s*'\/api\/guild'\s*\+\s*path/.test(guildJs) || !/\[PREVIEW_WHY\]:\s*PREVIEW_NOTE/.test(guildJs)) bad('ui/guild.js api() must ask sampleOr first (mirror only) and say PREVIEW_NOTE for a refused write');
const pageJs = read('ui/site-page.js');
if (!/mirrorMyId\(globalThis\.SITE/.test(pageJs) || (pageJs.match(/mirrorRefused\('/g) || []).length < 2) bad('ui/site-page.js must use the mirror player id and refuse both writes on the mirror');
const agentJs = read('ui/agent.js');
if (!/sampleOr\(globalThis\.SITE,\s*path/.test(agentJs)) bad('ui/agent.js api() must ask sampleOr first (mirror only)');
for (const h of PRODUCTION_HOSTS) { const r = siteOf(h); if (r.dev !== false || r.mark !== 'production') bad(`host "${h}" must be production, got ${JSON.stringify(r)}`); }
for (const h of DEV_HOSTS) { const r = siteOf(h); if (r.dev !== true || r.mark !== 'dev') bad(`host "${h}" must be dev, got ${JSON.stringify(r)}`); }

/* A tiny tag scanner (no dependencies): for each id, is the element or an ancestor marked dev-only? */
const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr', 'source']);
const scan = file => {
  const stack = [], found = {};
  for (const m of read(file).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const [, close, tag0, attrs] = m, tag = tag0.toLowerCase();
    if (close) { while (stack.length && stack.pop().tag !== tag); continue; }
    const id = (/\bid\s*=\s*"([^"]*)"/.exec(attrs) || [])[1], cls = ((/\bclass\s*=\s*"([^"]*)"/.exec(attrs) || [])[1] || '').split(/\s+/);
    const node = { tag, dev: cls.includes('dev-only') };
    if (id) found[id] = node.dev || stack.some(n => n.dev);
    if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) stack.push(node);
  }
  return found;
};
/* The fan-agent pages (#179): the entry link on the guide page and the whole content of agent.html. Each page loads ui/site.js
 * in <head> and carries the CSS rule (inline in play.html, in a stylesheet for the others). The API answers closed on a production
 * host by itself (functions/lib/agents.js, checked by tests/agent.check.mjs). */
export const DEV_ONLY_PAGES = { 'play.html': DEV_ONLY_IDS, 'guide.html': ['agentLink'], 'agent.html': ['agentMain'] };
const HIDE_RULE = /html\[data-site="production"\]\s+\.dev-only\s*\{[^}]*display\s*:\s*none\s*!important/;
for (const [file, ids] of Object.entries(DEV_ONLY_PAGES)) {
  const found = scan(file), html = read(file);
  for (const id of ids) {
    if (!(id in found)) bad(`${file} has no element #${id} (update DEV_ONLY_PAGES if it was removed on purpose)`);
    else if (!found[id]) bad(`${file}: #${id} is a development tool but is not inside class "dev-only": it would show on production`);
  }
  const css = html + [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="(ui\/[^"]+)"/g)].map(m => read(m[1])).join('\n');
  if (!HIDE_RULE.test(css)) bad(`${file} lost the CSS rule that hides .dev-only on data-site="production"`);
  if (!/<script\s+src="ui\/site\.js"><\/script>/.test(html.split('</head>')[0])) bad(`ui/site.js must be loaded in <head> of ${file}`);
}

const game = read('render/game.js').split('\n');
game.forEach((l, i) => { if (l.includes('開發模式') && !/SITE/.test(l)) bad(`render/game.js:${i + 1} writes the dev status text without checking SITE.dev`); });

if (problems.length) { console.error(`FAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log(`OK: ${PRODUCTION_HOSTS.length} production, ${DEV_HOSTS.length} dev and ${MIRROR_HOSTS.length} mirror host names, ${Object.values(DEV_ONLY_PAGES).flat().length} development controls on ${Object.keys(DEV_ONLY_PAGES).length} pages hidden on production.`);
