/* 公會夜賽 page (night.html, #979 part 3): fetch the newest published lock (its bytes: the seed hashes them), ask the drand relays for the kickoff
 * beacon, show 延播 or play the published night in the browser (league/night_replay.js, engine of the lock's commit) and check it against the night file.
 * Display only (rule 10), never official (rule 24), zero server calls. */
import { lockPaths, GUILD_DIR } from '../league/practice_lock.js';
import { replayFromLock } from '../league/night_replay.js';
import { fetchBeacon } from '../league/beacon.js';
import { enginePlay } from '../league/night_play.js';
import { engineUrl } from '../league/replay.js';
import { nightView } from '../league/night_view.js';
const $ = id => document.getElementById(id);
const get = async url => { try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.text() : null; } catch (e) { return null; } };
const show = v => { $('status').textContent = v.text; $('status').classList.toggle('err', !!v.err); $('games').replaceChildren(...v.rows.map(t => { const li = document.createElement('li'); li.textContent = t; return li; })); };
const nowSec = () => Math.floor(Date.now() / 1000);

async function newest() {
  for (const p of lockPaths(new Date().toISOString().slice(0, 10))) {
    const text = await get(p); if (text == null) continue;
    try { const lock = JSON.parse(text); if (lock && Array.isArray(lock.guilds)) return { text, lock, date: /lock-(\d{4}-\d{2}-\d{2})/.exec(p)[1] }; } catch (e) { /* a broken file: the night before */ }
  }
  return null;
}

async function start() {
  const found = await newest();
  if (!found) { show(nightView({ none: true })); return; }
  show(nightView({ wait: true }));
  try {
    const nightText = await get(`${GUILD_DIR}/night-${found.date}.json`);
    if (!nightText) { show(nightView({ beacon: await fetchBeacon({ round: found.lock.round, fetch: (u, o) => fetch(u, o), nowSec: nowSec() }) })); return; }
    const [eng, playersText] = await Promise.all([import(engineUrl(found.lock.commit)), get('league/site/players.json')]);
    if (!playersText) throw new Error('players.json');
    const { play, rosterOf } = enginePlay(eng, JSON.parse(playersText));
    const res = await replayFromLock({ lockText: found.text, night: JSON.parse(nightText), fetch: (u, o) => fetch(u, o), nowSec: nowSec(), play, rosterOf });
    show(nightView({ res, lock: found.lock }));
  } catch (e) { show(nightView({ error: (e && e.message) || String(e) })); }
}
start();
