/* #1307 part 4b/4c: 我的球員 status lights (二軍 / 球團 / 領隊加成) and the 覺醒 lock icon, drawn from what the server recorded (teamDays / teamSince,
 * league/team_perks.js offTeamNow) through ui/site/shared.js mergeCreated into ui/site/me.js view. Fails when
 *   - an old row (no teamDays / teamSince) or a player whose last game was a team day is marked off a team, or one whose last game was off is not;
 *   - the lights do not follow the state (二軍 on/off, 球團 on/off) or show for a 系統 / league player;
 *   - the lock icon shows on a team, or is missing off a team. Usage: node tests/me_lights.check.mjs */
import { mergeCreated } from '../ui/site/shared.js';
import { view, LIGHTS, ROLL_LOCK } from '../ui/site/me.js';
import { offTeamNow, lastGameDay, leaderOnNow } from '../league/team_perks.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };

/* the pure flag */
if (lastGameDay({}) !== null || lastGameDay({ bonus: { 3: 0.1, 12: 0.2, 7: 0.3 } }) !== 12) bad('lastGameDay must be the newest bonus cell');
if (offTeamNow({ bonus: { 5: 0.1 } })) bad('an old row (no teamSince) is off a team');
if (offTeamNow({ teamSince: 5, teamDays: {} })) bad('no credited game yet must not read as off a team');
if (offTeamNow({ bonus: { 4: 0.1 }, teamSince: 5, teamDays: {} })) bad('a last game before teamSince is a team day');
if (offTeamNow({ bonus: { 5: 0.1, 6: 0.1 }, teamSince: 5, teamDays: { 6: 1 } })) bad('last game on a team day read as off');
if (!offTeamNow({ bonus: { 5: 0.1, 6: 0.1 }, teamSince: 5, teamDays: { 5: 1 } })) bad('last game off a team day read as on');
/* part 4c: 領隊加成 = leadDay on his last credited game day, and that day a team day */
if (leaderOnNow({ bonus: { 5: 0.1 } }) || leaderOnNow({ bonus: { 5: 0.1 }, teamSince: 5, teamDays: { 5: 1 } })) bad('no leadDay read as 領隊加成');
if (!leaderOnNow({ bonus: { 5: 0.1, 6: 0.1 }, teamSince: 5, teamDays: { 5: 1, 6: 1 }, leadDay: 6 })) bad('leadDay on the last game day not read as 領隊加成');
if (leaderOnNow({ bonus: { 5: 0.1, 6: 0.1 }, teamSince: 5, teamDays: { 5: 1, 6: 1 }, leadDay: 5 })) bad('a stale leadDay read as 領隊加成');
if (leaderOnNow({ bonus: { 6: 0.1 }, teamSince: 5, teamDays: {}, leadDay: 6 })) bad('leadDay on an off-team day read as 領隊加成');

/* through mergeCreated into the view */
const row = (id, extra, place = 'second') => ({ id, kind: 'bat', player: { id, name: 'N' + id, num: 9, age: 21, pos: 'SS', hand: 'R', place, effort: 5, train: { a: 1 }, ...extra }, ratings: { ovr: 50, con: 50, pow: 50, eye: 50, spd: 50, arm: 50 } });
const d = mergeCreated({ teams: [{ id: 'tpe', name: 'TPE' }], players: { lg: { name: 'League', role: 'B', age: 25, overall: 70, tier: 1, team: 'tpe', pos: 'C' } } }, [
  row('old', { bonus: { 3: 0.1 } }),
  row('farmOff', { bonus: { 3: 0.1, 8: 0.1 }, teamSince: 3, teamDays: { 3: 1 } }),
  row('freeOn', { bonus: { 8: 0.1 }, teamSince: 8, teamDays: { 8: 1 } }, 'free'),
  row('freeOff', { bonus: { 8: 0.1 }, teamSince: 8, teamDays: {} }, 'free'),
  row('sys', { system: true, bonus: { 8: 0.1 }, teamSince: 8, teamDays: {} }),
  row('lead', { bonus: { 8: 0.1 }, teamSince: 8, teamDays: { 8: 1 }, leadDay: 8 }, 'free'),
  row('leadStale', { bonus: { 7: 0.1, 8: 0.1 }, teamSince: 7, teamDays: { 7: 1, 8: 1 }, leadDay: 7 }),
]);
if ('offTeam' in d.players.old || 'offTeam' in d.players.freeOn) bad('offTeam written for a player on a team (old rows must keep their bytes)');
if (d.players.farmOff.offTeam !== true || d.players.freeOff.offTeam !== true) bad('offTeam missing for a player off a team at his last game');
if ('offTeam' in d.players.sys) bad('a 系統 row got offTeam');
if (d.players.lead.leaderOn !== true || ['old', 'farmOff', 'freeOn', 'leadStale', 'sys'].some(id => 'leaderOn' in d.players[id])) bad('leaderOn must be written only for a last game with a real 領隊');
const lights = id => { const h = view(d, id); return Object.fromEntries(LIGHTS.map(([, , name]) => { const m = h.match(new RegExp(`<span class="light (on|off)"[^>]*>[^<]*${name}</span>`)); return [name, m ? m[1] : null]; })); };
const want = { old: ['on', 'on', 'off'], farmOff: ['on', 'off', 'off'], freeOn: ['off', 'on', 'off'], freeOff: ['off', 'off', 'off'], lead: ['off', 'on', 'on'], leadStale: ['on', 'on', 'off'] };
for (const [id, [farm, guild, lead]] of Object.entries(want)) { const l = lights(id); if (l['二軍'] !== farm || l['球團'] !== guild || l['領隊加成'] !== lead) bad(`${id}: lights ${JSON.stringify(l)}, want 二軍 ${farm} 球團 ${guild} 領隊加成 ${lead}`); }
if (view(d, 'lg').includes('class="lights"')) bad('a league player shows team lights');
const locked = id => view(d, id).includes(`aria-label="${ROLL_LOCK[1]}"`);
if (locked('old') || locked('freeOn')) bad('lock icon on a team');
if (!locked('farmOff') || !locked('freeOff')) bad('no lock icon off a team');
if (/[^\x00-\x7f]{12,}/.test(view(d, 'freeOff').match(/<dd class="lights">.*?<\/dd>/)[0].replace(/aria-label="[^"]*"/g, ''))) bad('lights must be icons + a short name, not a sentence');
console.log('me_lights ok');
