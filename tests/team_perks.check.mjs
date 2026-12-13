/* Team perks (#1307 part 1, league/team_perks.js). Fails when
 *   - a state unlocks a perk the owner table (#1307 Opus pass) does not give it, or misses one it gives,
 *   - 二軍 and a guild are not independent (one player can hold both, owner comment 2026-12-03 10:38),
 *   - a 系統工會 seat (guild, no real 領隊) gets 領隊加成, or a real 領隊 without a guild seat does,
 *   - 自由市場 loses 友誼賽 / growth / 汗水, or a size constant drifts from its named source (no raw boost: #1297).
 * Usage: node tests/team_perks.check.mjs */
import { perksOf, isFree, PERKS, FREE_GROWTH_SHARE, GUILD_EXP_BONUS, AWAKEN_EVERY, LEADER_SMALL_FULL } from '../league/team_perks.js';
import { EXP_BONUS } from '../league/experience.js';
import { ROLL_EVERY } from '../league/training.js';
import { TEAM_SMALL_FULL } from '../league/predict.js';

const problems = [], bad = m => problems.push(m);
const ALL = ['friendly', 'growth', 'sweat'], FARM = ['farmGames', 'report', 'callup'], GUILD = ['guildWar', 'expBonus', 'awaken'];
const want = (farm, guild, leader) => new Set([...ALL, ...(farm ? FARM : []), ...(guild ? GUILD : []), ...(guild && leader ? ['leaderBonus'] : [])]);
for (const place of ['second', 'free', undefined])
  for (const inGuild of [false, true])
    for (const realLeader of [false, true]) {
      const got = perksOf({ place, inGuild, realLeader }), w = want(place === 'second', inGuild, realLeader), tag = `place=${place} guild=${inGuild} leader=${realLeader}`;
      if (Object.keys(got).sort().join() !== [...PERKS].sort().join()) bad(`${tag}: keys ${Object.keys(got)}`);
      for (const k of PERKS) if (got[k] !== w.has(k)) bad(`${tag}: ${k} = ${got[k]}, want ${w.has(k)}`);
      if (isFree({ place, inGuild, realLeader }) !== (place !== 'second' && !inGuild)) bad(`${tag}: isFree wrong`);
    }
const both = perksOf({ place: 'second', inGuild: true, realLeader: true });
if (!both.callup || !both.awaken || !both.leaderBonus) bad('二軍 + guild: a player in both must keep the 一軍 path, 覺醒 and 領隊加成');
if (perksOf({ inGuild: true }).leaderBonus) bad('a 系統工會 seat (no real 領隊) must not pay 領隊加成');
if (perksOf().guildWar || !perksOf().friendly || !isFree()) bad('no state = 自由市場: 友誼賽 yes, 公會戰 no');
if (perksOf({ inGuild: 1 }).awaken) bad('inGuild must be a real true, not truthy');
if (FREE_GROWTH_SHARE !== 1) bad(`FREE_GROWTH_SHARE ${FREE_GROWTH_SHARE}: 友誼賽 growth has no free-agent cut`);
if (GUILD_EXP_BONUS !== EXP_BONUS || AWAKEN_EVERY !== ROLL_EVERY || LEADER_SMALL_FULL !== TEAM_SMALL_FULL) bad('a perk size drifted from its named source');

if (problems.length) { console.error(`team_perks check FAILED (${problems.length}):\n` + problems.map(x => '  - ' + x).join('\n')); process.exit(1); }
console.log('team_perks check ok: 3 states x leader, 二軍 + guild coexist, 系統工會 has no 領隊加成, sizes from their sources');
