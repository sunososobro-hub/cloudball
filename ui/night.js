/* Guild night replay page (night.html, #979 part 3): fetch the newest public lock, ask 2-3 drand relays for the kickoff beacon, then play the night's
 * games in this browser with the engine (rule 10) and list the scores. No beacon = 延播, nothing is played or guessed. Display only, never official (rule 24). */
import { replayFromLock } from '../league/night_replay.js';
import { makeNightPlay } from '../league/night_play.js';
import { newestRoundLock, nightView } from '../league/night_view.js';
import { nightGameUrl } from '../league/night_game.js';

const $ = id => document.getElementById(id);
const say = text => { const s = $('status'); s.textContent = text; s.hidden = !text; };
const getText = async url => { try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.text() : null; } catch (e) { return null; } };

async function run() {
  $('again').hidden = true; $('delayed').hidden = true; $('games').replaceChildren(); say('載入中…');
  const found = await newestRoundLock(new Date().toISOString().slice(0, 10), getText);
  if (!found) { say(nightView(null, null).note); return; }
  const date = /lock-(\d{4}-\d{2}-\d{2})\.json$/.exec(found.path)[1];
  const [engine, playersText, nightText] = await Promise.all([import('../engine/index.js'), getText('league/site/players.json'), getText(`league/site/guilds/night-${date}.json`)]);
  if (!playersText) { say('球員資料載入失敗，等一下再試。'); return; }
  const { play, rosterOf } = makeNightPlay(engine, JSON.parse(playersText));
  let night; try { night = nightText ? JSON.parse(nightText) : undefined; } catch (e) { night = undefined; }
  /* the pairings ride in the lock when the run had a plan (#979 part 4), else they go public with the night file: with neither the beacon is still asked, nothing is played */
  const pairs = night || Array.isArray(found.lock.pairs) ? undefined : [];
  let res;
  try { res = await replayFromLock({ lockText: found.text, night, pairs, fetch: (...a) => fetch(...a), nowSec: Math.floor(Date.now() / 1000), play, rosterOf }); }
  catch (e) { say('重播沒成功：' + ((e && e.message) || e)); return; }
  const v = nightView(res, found.lock);
  say(v.state === 'delayed' ? '' : `${date} 的球團賽${v.state === 'mismatch' ? '（和公布的結果不一致）' : ''}`);
  if (v.state === 'delayed') { const d = $('delayed'); d.textContent = `${v.label}：還拿不到開賽亂數（${v.note}）。`; d.hidden = false; $('again').hidden = false; }
  else if (v.note) { const d = $('delayed'); d.textContent = v.note; d.hidden = false; }
  if (v.state === 'ok' && !v.rows.length) say(`${date} 的對戰還沒排出來。`);
  /* #1636: each line opens that game in play.html (?ng=<date>-<k>, league/night_game.js), plus its highlights (&hl=1) */
  v.rows.forEach((r, k) => {
    const li = document.createElement('li'), a = document.createElement('a'), hl = document.createElement('a'), url = nightGameUrl(date, k);
    a.href = url; a.textContent = r.text; hl.href = `${url}&hl=1`; hl.textContent = '看精華';
    li.append(a, ' ', hl); $('games').appendChild(li);
  });
}
$('again').addEventListener('click', run);
run();
