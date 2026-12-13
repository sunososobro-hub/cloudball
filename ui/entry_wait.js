/* play.html entry card for a 熱身賽 night that is not over yet (#1632). Pure: gate in, texts and links out (the page fills the DOM).
 *   waiting(gate)   the night is not over: the card shows and play.html loads no 3D (three.js, GPU, park compile).
 *   waitCard(gate)  null unless gate.state is 'tonight' / 'later' (league/hero_game.js entryGate), else
 *     { line, links: [{ href, text, go }] }   line = whose night and when its replay opens (Taipei); links = last night's replay
 *                                             (only when a night has been played) and the demo game under its own name. */
import { trialUrl, parseTrial } from '../league/trial_games.js';
import { nightDate } from '../league/season_site.js';

export const DEMO_HREF = 'play.html', DEMO_TEXT = '看示範賽', LAST_TEXT = '看昨晚的重播';
/* the frozen demonstration game (league/preseason/opening.json) was recorded on 2026-11-21 (league/preseason/rosters-opening.js header) */
export const DEMO_DATE = '11-21', DEMO_LABEL = '示範賽';
const md = s => String(s).replace('-', '/');

/* #1632 part 8: true when the night is not over yet (the waiting card shows, nothing plays): play.html then skips the 3D boot */
export const waiting = gate => !!gate && (gate.state === 'tonight' || gate.state === 'later');

export function waitCard(gate) {
  if (!waiting(gate)) return null;
  const last = parseTrial(gate.last), links = [];
  if (last) links.push({ href: trialUrl(last.day, last.slot), text: LAST_TEXT, go: true });
  links.push({ href: DEMO_HREF, text: DEMO_TEXT, go: !last });
  return { line: `${gate.state === 'tonight' ? '今晚 ' : ''}${md(gate.date)} 的比賽還沒打完，${md(gate.opens)} 00:00 開放重播`, links };
}

/* #1632: the line that names the game on screen: the entry card and the in-game tag (any gate with a date and both teams).
 *   gameLine(gate, nameOf)  'MM/DD 客隊 VS 主隊' (nameOf = team id -> name, falls back to the id); '' for an unknown gate. */
export function gameLine(gate, nameOf = id => id) {
  if (!gate || !gate.date || !gate.away || !gate.home) return '';
  return `${md(gate.date)} ${nameOf(gate.away)} VS ${nameOf(gate.home)}`;
}

/* #1632: the demo's own label. A bare play.html, or any replay link that fell back to the frozen game (a failed 二軍 / 熱身賽 / ledger load),
 * plays the 11/21 demo: the entry card and the in-game tag say so instead of naming nothing (or the game that failed to load).
 *   demoLine(rec, nameOf)  '示範賽 11/21 客隊 VS 主隊' from the recording's own teams; '' when rec has no two teams. */
export function demoLine(rec, nameOf = id => id) {
  const t = rec && Array.isArray(rec.teams) ? rec.teams : null;
  if (!t || t.length !== 2 || !t[0] || !t[1]) return '';
  return `${DEMO_LABEL} ${gameLine({ date: DEMO_DATE, away: t[0], home: t[1] }, nameOf)}`;
}

/* #1632: a 二軍 replay (play.html?f=<id>, no t=) names its own game too: the record's season night -> date (season.json `start`), its two team indexes -> ids.
 *   farmLine(rec, start, teamIds, nameOf)  'MM/DD 客隊 VS 主隊'; '' when the record lacks a night, two known teams or the season start. */
export function farmLine(rec, start, teamIds, nameOf = id => id) {
  const t = rec && Array.isArray(rec.teams) ? rec.teams : null, ids = Array.isArray(teamIds) ? teamIds : [];
  if (!t || t.length !== 2 || !ids[t[0]] || !ids[t[1]]) return '';
  return gameLine({ date: nightDate(start, rec.day), away: ids[t[0]], home: ids[t[1]] }, nameOf);
}

/* #1632: an official ledger replay (play.html?g=<season>-<id>) names its own game: the record's two team indexes (default [0, 1], as league/replay.js) -> ids,
 * its date from the record (`date`, 'YYYY-MM-DD') or from league/site/games.json (the row whose `ledger` is `<season>-<id>`, or `season` + numeric `id`).
 *   ledgerLine(rec, rows, param, teamIds, nameOf)  'MM/DD 客隊 VS 主隊'; '' when no date is known (nothing is invented), a team is unknown or rec is missing. */
export function ledgerLine(rec, rows, param, teamIds, nameOf = id => id) {
  if (!rec || typeof rec !== 'object') return '';
  const t = Array.isArray(rec.teams) ? rec.teams : [0, 1], ids = Array.isArray(teamIds) ? teamIds : [];
  if (t.length !== 2 || !ids[t[0]] || !ids[t[1]]) return '';
  const row = (Array.isArray(rows) ? rows : []).find(r => r && (r.ledger === param || `${r.season}-${r.id}` === param)), d = String((rec.date || (row && row.date)) || '');
  const m = /^\d{4}-(\d{2}-\d{2})$/.exec(d);
  return m ? gameLine({ date: m[1], away: ids[t[0]], home: ids[t[1]] }, nameOf) : '';
}
