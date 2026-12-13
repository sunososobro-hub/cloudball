/* 預測 inside the 友誼賽 box (#1207 part 2, #1200). Pure: no DOM, no network, no clock. Turns the game link the box would start
 * into what the odds table and the pick box need. Display only (rule 10): nothing here reaches the engine or the payout.
 *
 *   matchupOf(link, base)       link = the play.html URL / query of the game (x, m, n); base = league/players.js ROSTERS.
 *                               -> { rosters: [mine, theirs], starters: [mySP, theirSP] } (league/guild_roster.js shape, the same
 *                               seating the game itself uses) or null when the link does not parse. The seed is not read.
 *   whoOf(matchup, view)        view = the guild view -> { slot, isSP, roles } for league/../ui/pick_box.js pickChoices:
 *                               slot = his batting spot 1..9 (null = not in the nine), isSP = he is the starter, roles = 領隊 / 總教練 he holds.
 *   pickBody(choice, game)      #1207 part 3: the JSON body of POST /api/player/game that locks the pick with the game: '{"pick":{"id","p"}}'
 *                               (server: cleanPick, #1206), or undefined for no pick / a choice without id and p (the game still counts, unpredicted).
 *                               game (optional, lockGame) rides along as pick.game so the nightly recompute can rebuild the matchup (#1208).
 *   lockGame(matchup, view, a)  #1208: what the nightly replay needs to rebuild and judge a locked game, a = { oppId, guildId, date, commit }
 *                               -> { opp, guild, date, hash, ovr, slot, sp, commit }: ovr = league/odds.js ratingsHash (#1654); hash = league/odds.js lineupHash of his nine (the odds seed
 *                               input), slot / sp = whoOf. Data only: the server stores it, the nightly job checks it against the export and
 *                               voids a game it cannot rebuild (a changed lineup = a different hash). Never a payout input by itself.
 *                               #1299 b1: optional 4th argument choice { band, ap } (league/friendly_choice.js): hash = the nine AFTER
 *                               applyChoice, slot / sp stay his guild seat, and band (only when it moves him) / ap (not 平衡) ride along.
 *   leadOnly(view, hasPlayer)   #1303 part 5b: true when the viewer is the 領隊 of a fan guild and has no player (one account = one role):
 *                               his 友誼賽 預測 is team picks only and locks through POST /api/guild/pred, never /api/player/game.
 *   leadBody(choice, game)      #1303 part 5b: the JSON body of POST /api/guild/pred, '{"pick":{"id","p","game"?}}', only for a team pick
 *                               (league/effort.js LEAD_PICK); undefined otherwise (nothing is sent, the game still plays).
 */
import { guildPlay } from '../league/practice_guild.js';
import { parseFriendly } from '../league/friendly.js';
import { lineupHash, ratingsHash } from '../league/odds.js';
import { LEAD_PICK } from '../league/effort.js';
import { cleanChoice, applyChoice, bandOf } from '../league/friendly_choice.js';

const query = link => { const s = String(link || ''), i = s.indexOf('?'); return new URLSearchParams(i >= 0 ? s.slice(i + 1) : s); };

export function matchupOf(link, base) {
  const q = query(link), x = q.get('x'), a = parseFriendly(x);
  if (!a) return null;
  const gp = guildPlay(x, q.get('m'), base, q.get('n'));
  if (gp.status !== 'ok') return null;
  const mine = gp.rosters[a.home], theirs = gp.rosters[a.away];
  if (!mine || !theirs) return null;
  return { rosters: [mine, theirs], starters: [a.sp[1], a.sp[0]] };
}

const isMe = (name, mine) => name === mine || String(name).startsWith(`${mine}·`);   /* guild_roster.js renames a clash `<name>·<n>` */

export function whoOf(matchup, view) {
  const me = ((view && view.members) || []).find(m => m && m.me), name = me && me.player ? me.player.name : null;
  const roles = me ? [...(me.leader ? ['領隊'] : []), ...(me.coach ? ['總教練'] : [])] : [];
  if (!matchup || !name) return { slot: null, isSP: false, roles };
  const [mine] = matchup.rosters, k = mine.bat.slice(0, 9).findIndex(b => isMe(b.name, name));
  const sp = mine.pit[matchup.starters[0]];
  return { slot: k >= 0 ? k + 1 : null, isSP: !!sp && isMe(sp.name, name), roles };
}

export function lockGame(matchup, view, { oppId, guildId, date, commit } = {}, choice = null) {
  if (!matchup) return null;
  const w = whoOf(matchup, view), c = choice ? cleanChoice(choice, w) : null, played = c ? applyChoice(matchup, w, c) : matchup;
  return { opp: String(oppId), guild: String(guildId), date: String(date), hash: lineupHash(played.rosters[0]), slot: w.slot, sp: w.isSP, commit: String(commit), ovr: ratingsHash(played.rosters[0]),
    ...(c && c.band && bandOf(w.slot) !== c.band ? { band: c.band } : {}), ...(c && c.ap !== 'balanced' ? { ap: c.ap } : {}) };
}

export const pickBody = (c, game = null) => (c && typeof c.id === 'string' && typeof c.p === 'number' && Number.isFinite(c.p)
  ? JSON.stringify({ pick: { id: c.id, p: c.p, ...(game && typeof game === 'object' ? { game } : {}) } }) : undefined);

export const leadOnly = (view, hasPlayer) => !!view && !view.system && hasPlayer === false
  && ((view.members) || []).some(m => m && m.me && m.leader);

export const leadBody = (c, game = null) => (c && typeof c.id === 'string' && LEAD_PICK.test(c.id) ? pickBody(c, game) : undefined);
