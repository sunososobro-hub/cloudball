/* #1632: the 首頁 ticket, its 進球場 button and the play.html entry resolve a day to the same game.
 * Runs the real modules: ui/site-data.js render('home'), league/hero_game.js (heroGame, heroHref, entryGate), ui/entry_wait.js (waitCard),
 * over a made-up two-season file and over every night of the published league/site/season.json. Plain Node, no DOM, no network. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { combine, render } from '../ui/site-data.js';
import { heroGame, heroHref, entryGate, HERO_SLOT } from '../league/hero_game.js';
import { waiting, waitCard, gameLine, demoLine, farmLine, ledgerLine, DEMO_DATE, DEMO_HREF, DEMO_TEXT, LAST_TEXT } from '../ui/entry_wait.js';
import { parseTrial, trialRecord } from '../league/trial_games.js';
import { TEAMS } from '../league/teams.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);
const DAY = 86400000, dateAt = (start, n) => new Date(Date.parse(start + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const ids = TEAMS.map(t => t.id), nameOf = id => TEAMS.find(t => t.id === id).name;
const teams = TEAMS.map(t => ({ id: t.id, name: t.name, record: { w: 0, l: 0 }, roster: [] }));
const game = (away, home) => ({ away, home, starters: ['甲', '乙'], score: [3, 1] });
const made = { trial: true, start: '2026-12-10', seasons: [{ n: 1 }, { n: 2 }], nights: [
  { season: 1, day: 0, phase: 'season', games: [game(ids[0], ids[1]), game(ids[2], ids[3])] },
  { season: 1, day: 1, phase: 'season', games: [game(ids[2], ids[1]), game(ids[3], ids[0])] },
  { season: 1, day: 2, phase: 'final', games: [game(ids[1], ids[3])] },
  { season: 2, day: 3, phase: 'season', games: [game(ids[3], ids[2]), game(ids[0], ids[1])] }] };
const oldGame = { id: 'g', date: '2026-11-22', home: ids[1], away: ids[0], score: [2, 1], replay: 'league/preseason/opening.json' };
const page = (file, today) => render('home', { ...combine({ teams: { season: '0', teams }, players: {}, games: [oldGame] }), trial: file, today });
const goOf = html => { const m = /<a class="btn go" href="([^"]*)">進球場</.exec(html); return m ? m[1].replace(/&amp;/g, '&') : null; };
const ticketOf = html => { const m = /<div class="ticket">([\s\S]*?)<\/div>/.exec(html); return m ? m[1] : ''; };

/* one day of one file: what the ticket shows = where 進球場 goes = what play.html reads from that link */
function sameGame(label, file, today) {
  const html = page(file, today), href = goOf(html), tk = ticketOf(html), g = heroGame(file, today);
  if (!g) {
    if (tk) bad(`${label} ${today}: a ticket with no game tonight`);
    if (href !== 'play.html') bad(`${label} ${today}: no ticket, so 進球場 keeps the newest game's page (got ${href})`);
    return null;
  }
  if (href !== `play.html?t=${g.id}` || href !== heroHref(file, today)) bad(`${label} ${today}: 進球場 goes to ${href}, the ticket shows game ${g.id}`);
  if (!tk.includes(g.date.replace('-', '/')) || !tk.includes(nameOf(g.away)) || !tk.includes(nameOf(g.home))) bad(`${label} ${today}: the ticket does not show ${g.date} ${g.away} / ${g.home}`);
  const t = new URLSearchParams(String(href).split('?')[1] || '').get('t'), gate = entryGate(file, t, today), p = parseTrial(t);
  if (!p || p.day !== g.day || p.slot !== HERO_SLOT) bad(`${label} ${today}: the link's t (${t}) is not the ticket's game`);
  if (gate.state !== 'tonight' || gate.away !== g.away || gate.home !== g.home || gate.date !== g.date) bad(`${label} ${today}: play.html reads ${JSON.stringify(gate)} from the ticket's link, the ticket shows ${g.date} ${g.away} / ${g.home}`);
  if (gate.opens !== dateAt(file.start, g.day + 1).slice(5)) bad(`${label} ${today}: the replay opens the next calendar day, got ${gate.opens}`);
  const next = entryGate(file, t, dateAt(file.start, g.day + 1));
  if (next.state !== 'played' || next.away !== g.away || next.home !== g.home) bad(`${label} ${today}: the same link one day later must play that game's replay (got ${JSON.stringify(next)})`);
  return { g, gate };
}

/* the made-up file, night by night */
for (let n = 0; n < 4; n++) {
  const r = sameGame('made', made, dateAt(made.start, n));
  if (!r) { bad(`made day ${n}: no ticket`); continue; }
  const card = waitCard(r.gate), first = made.nights[n].games[0];
  if (r.g.away !== first.away || r.g.home !== first.home) bad(`made day ${n}: the ticket is not the night's first pairing`);
  if (!card || !card.line.includes(r.g.date.replace('-', '/')) || !card.line.includes(r.gate.opens.replace('-', '/')) || !card.line.includes('今晚')) bad(`made day ${n}: the waiting line must name tonight's date and the day the replay opens (got ${card && card.line})`);
  const links = card ? card.links : [];
  if (n === 0 && (links.length !== 1 || links[0].href !== DEMO_HREF || links[0].text !== DEMO_TEXT || !links[0].go)) bad('made day 0: before any night is played the card offers only the demo game');
  if (n > 0 && (links.length !== 2 || links[0].href !== `play.html?t=${n - 1}-0` || links[0].text !== LAST_TEXT || !links[0].go || links[1].href !== DEMO_HREF || links[1].go)) bad(`made day ${n}: the card offers last night's replay first, then the demo game (got ${JSON.stringify(links)})`);
}
/* before the run and after it: no ticket, the button keeps its old target; a played or unknown link gets no waiting card */
sameGame('made', made, dateAt(made.start, -1));
sameGame('made', made, dateAt(made.start, 4));
sameGame('no file', null, '2026-12-13');
if (entryGate(made, '5-0', made.start).state !== 'unknown' || entryGate(made, 'x', made.start).state !== 'unknown' || entryGate(null, '0-0', made.start).state !== 'unknown' || entryGate(made, '0-0', 'soon').state !== 'unknown' || entryGate(made, '0-7', made.start).state !== 'unknown') bad('entryGate: no file, a bad t or date, or a game the file does not hold is `unknown`');
const later = entryGate(made, '3-1', dateAt(made.start, 1));
if (later.state !== 'later' || later.last !== '0-0' || later.away !== ids[0] || !waitCard(later) || waitCard(later).line.includes('今晚')) bad(`entryGate: a night after tonight is 'later' and its card does not say 今晚 (got ${JSON.stringify(later)})`);
if (waitCard(entryGate(made, '0-0', dateAt(made.start, 2))) || waitCard({ state: 'unknown' }) || waitCard(null)) bad('waitCard: only a night that is not over gets the waiting card');

/* #1632: the line naming the game on the entry card and in the in-game tag */
const pg = entryGate(made, '0-0', dateAt(made.start, 2)), gl = gameLine(pg, nameOf);
if (gl !== `12/10 ${nameOf(ids[0])} VS ${nameOf(ids[1])}` || gameLine({ state: 'unknown' }, nameOf) !== '' || gameLine(null) !== '') bad(`gameLine: date + teams for a known game, '' otherwise (got ${JSON.stringify(gl)})`);

/* #1632: a 二軍 replay names its own game: record night -> date, team indexes -> names; '' when anything is missing */
const fl = farmLine({ day: 2, teams: [1, 0] }, made.start, ids, nameOf);
if (fl !== `12/12 ${nameOf(ids[1])} VS ${nameOf(ids[0])}` || farmLine({ day: 2, teams: [1, 9] }, made.start, ids, nameOf) !== '' || farmLine({ day: 2, teams: [1, 0] }, undefined, ids, nameOf) !== '' || farmLine(null, made.start, ids) !== '') bad(`farmLine: date + teams of the record, '' when incomplete (got ${JSON.stringify(fl)})`);
/* #1632: a ledger replay names its own game: date from the record or the games.json row of `<season>-<id>`, team indexes -> names; '' without a date (nothing invented) or with an unknown team */
{
  const rows = [{ id: 7, season: '1', date: '2026-12-12' }], ll = ledgerLine({ teams: [1, 0] }, rows, '1-7', ids, nameOf), want = `12/12 ${nameOf(ids[1])} VS ${nameOf(ids[0])}`;
  if (ll !== want || ledgerLine({ teams: [1, 0], date: '2026-12-12' }, [], '1-7', ids, nameOf) !== want || ledgerLine({}, [{ ledger: '1-7', date: '2026-12-11' }], '1-7', ids, nameOf) !== `12/11 ${nameOf(ids[0])} VS ${nameOf(ids[1])}`) bad(`ledgerLine: date from the record or its games.json row, teams from the record (got ${JSON.stringify(ll)})`);
  if (ledgerLine({ teams: [1, 0] }, rows, '1-8', ids, nameOf) !== '' || ledgerLine({ teams: [1, 9] }, rows, '1-7', ids, nameOf) !== '' || ledgerLine(null, rows, '1-7', ids) !== '' || ledgerLine({ teams: [1, 0] }, null, '1-7', ids) !== '') bad('ledgerLine: no date, an unknown team or no record must give an empty line');
}
/* #1632: the frozen demo under its own label: the recording's own teams and date, never a ticket game; '' without two teams */
const opening = JSON.parse(readFileSync(path.join(ROOT, 'league/preseason/opening.json'), 'utf8'));
const dl = demoLine(opening, nameOf), [oa, oh] = opening.teams;
if (dl !== `示範賽 11/21 ${nameOf(oa)} VS ${nameOf(oh)}` || DEMO_DATE !== '11-21' || demoLine(null) !== '' || demoLine({ teams: ['x'] }) !== '') bad(`demoLine: '示範賽 11/21 <away> VS <home>' from opening.json (got ${JSON.stringify(dl)})`);
if (!dl.includes('台北房貸帝雉') || !dl.includes('新竹爆肝貓頭鷹')) bad(`demoLine: the 11/21 demo is 台北房貸帝雉 VS 新竹爆肝貓頭鷹 (got ${JSON.stringify(dl)})`);
/* the page's label block, run on a fake DOM: a bare play.html labels the entry card and the in-game tag; a waiting t= night keeps its card line;
   a replay that loaded (OPENING replaced) or a 友誼賽 gets no demo label */
{
  const pageHtml = readFileSync(path.join(ROOT, 'play.html'), 'utf8');
  const m = /\nif\(FROZEN&&window\.OPENING===FROZEN&&!window\.FRIENDLY\)\{[\s\S]*?\}catch\(e\)\{console\.warn\('demo label off',e\)\}\}\n/.exec(pageHtml);
  if (!m || !pageHtml.includes('const FROZEN=window.OPENING;')) bad('play.html lost the #1632 demo label block');
  else {
    const W = await import('../ui/entry_wait.js'), T = await import('../league/teams.js');
    const body = m[0].replace("await import('./ui/entry_wait.js')", 'W0').replace("await import('./league/teams.js')", 'T0');
    const runBlock = async (opening, frozen, gate, friendly) => {
      const els = {}; for (const id of ['introGame', 'gameTag', 'gameTagBr']) els[id] = { textContent: 'before', hidden: true };
      const window = { OPENING: opening, FRIENDLY: friendly || null, ENTRY_GATE: Promise.resolve(gate), POSTER: (A, H) => { els.poster = [A.id, H.id] } }, document = { getElementById: id => els[id] };
      await new Function('window', 'document', 'FROZEN', 'W0', 'T0', 'console', `return (async()=>{${body}})()`)(window, document, frozen, W, T, console);
      return els;
    };
    const fz = { teams: opening.teams }, bare = await runBlock(fz, fz, null);
    if (bare.introGame.textContent !== dl || bare.introGame.hidden || bare.gameTag.textContent !== dl || bare.gameTag.hidden || bare.gameTagBr.hidden) bad('play.html: a bare play.html does not show the demo label on the entry card and the in-game tag');
    const waiting = await runBlock(fz, fz, { state: 'tonight' });
    if (waiting.introGame.textContent !== 'before' || waiting.gameTag.textContent !== dl) bad('play.html: a waiting night lost its card line or its in-game tag is not the demo');
    const failed = await runBlock(fz, fz, { state: 'played' });
    if (failed.introGame.textContent !== dl) bad('play.html: a t= replay that fell back to the demo still names the ticket game');
    /* the poster (logos + names) names the demo after a fallback, a bare play.html too; a waiting night keeps tonight's poster with its card */
    const pz = JSON.stringify(opening.teams);
    if (JSON.stringify(failed.poster) !== pz || JSON.stringify(bare.poster) !== pz) bad(`play.html: a replay that fell back to the demo keeps the failed game's poster (got ${JSON.stringify(failed.poster)})`);
    if (waiting.poster) bad('play.html: a waiting night lost its own poster to the demo');
    const loaded = await runBlock({ teams: opening.teams }, fz, { state: 'played' }), fr = await runBlock(fz, fz, null, {});
    if (loaded.poster || fr.poster) bad('play.html: a loaded replay or a 友誼賽 got the demo poster');
    if (loaded.gameTag.textContent !== 'before' || fr.gameTag.textContent !== 'before') bad('play.html: a loaded replay or a 友誼賽 got the demo label');
  }
}

/* the published file: every night's ticket and link agree, and the link's game is in trial_games.json with the same teams */
const read = f => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'));
const pub = read('league/site/season.json'), pubGames = read('league/site/trial_games.json');
let nights = 0;
for (const n of pub.nights) {
  const r = sameGame('season.json', pub, dateAt(pub.start, n.day));
  if (!r) { bad(`season.json night ${n.day}: no ticket`); continue; }
  nights++;
  const rec = trialRecord(pubGames, r.g.id);
  if (!rec || ids[rec.teams[0]] !== r.g.away || ids[rec.teams[1]] !== r.g.home) bad(`season.json night ${n.day}: trial_games.json has no replay ${r.g.id} with the ticket's teams`);
}
if (!nights) bad('season.json: no night checked');

/* the page holds the waiting card and asks the gate before loading a t= replay */
const html = readFileSync(path.join(ROOT, 'play.html'), 'utf8');
if (!/<div id="introWait" hidden>/.test(html) || !html.includes('window.ENTRY_GATE') || !html.includes('entryGate(file,tq,') || !html.includes('id="introGame"') || !html.includes('id="gameTag"') || !html.includes('W.gameLine(') || !html.includes('W.farmLine(') || !html.includes('W.ledgerLine(')) bad('play.html lost the #introWait card or the ENTRY_GATE wiring (#1632)');

/* #1632 part 8: no 3D boot behind the waiting card. Runs play.html's boot module itself (imports and fetches stubbed, recorded) with the gate
   of a night not over, a played night and no t=: three.js is asked for only when something will play. */
if (!(waiting(later) && waiting({ state: 'tonight' }) && !waiting(pg) && !waiting({ state: 'unknown' }) && !waiting(null))) bad('waiting: true only for a night that is not over');
{
  const boot = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(m => m[1]).find(t => t.includes("import('three/webgpu')"));
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor, never = () => new Promise(() => {});
  const run = async (search, gate) => {
    const asked = [], marks = {};
    const win = { BOOT: { mark: k => { marks[k] = 1; }, step() {}, fail() {} }, ENTRY_GATE: Promise.resolve(gate) };
    const imp = u => { asked.push(u); return u === './ui/entry_wait.js' ? import('../ui/entry_wait.js') : never(); };
    const fn = new AsyncFn('window', 'location', '__imp', 'fetch', 'document', boot.replace(/\bimport\(/g, '__imp('));
    fn(win, { search }, imp, () => never(), {}).catch(e => bad(`boot module threw: ${e.message}`));
    for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0));
    return { three: asked.includes('three/webgpu'), wait: !!marks.wait };
  };
  if (!boot) bad('play.html: boot module not found');
  else {
    const w = await run('?t=3-1', later), p = await run('?t=0-0', pg), d = await run('', null), u = await run('?t=x', { state: 'unknown' });
    if (w.three || !w.wait) bad(`boot: a night not over still loads three.js behind the waiting card (${JSON.stringify(w)})`);
    if (!p.three || p.wait) bad(`boot: a played night does not load three.js (${JSON.stringify(p)})`);
    if (!d.three || !u.three) bad('boot: a bare play.html or an unknown t= does not load three.js');
  }
}

if (problems.length) { console.error('hero_game.check FAILED\n - ' + problems.join('\n - ')); process.exit(1); }
console.log(`hero_game.check OK: ticket, 進球場 and the play.html entry name the same game on 4 made-up nights and ${nights} published nights`);
