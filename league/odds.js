/* 預測 odds, computed on the spot (#1205, part of #1200). Pure: no DOM, network, clock or Math.random; the caller hands in the engine
 * and the two rosters. One function for the browser (Web Worker) and for the nightly recompute (#1208): the same matchup always gives
 * the same table, so a browser that shows other odds only fools itself (payout always uses the nightly job's own table).
 * Display only (rule 10): nothing here alters a game; it plays ODDS_SIMS seeded engine games (rule 11) and counts.
 *
 *   ODDS_SIMS                 games per matchup (named constant, same value in the browser and the nightly job)
 *   lineupHash(roster)        8 hex chars (FNV-1a) of the nine batters in order + the starter slots' names: the lineup a pick is locked on
 *   ratingsHash(roster)       8 hex chars of every ability of the nine, the pitchers and the bench with their names (#1654): a lock carries it, so a roster
 *                             whose overalls moved after the game (a checkpoint, a growing read) is voided at night, never judged as another game
 *   oddsSeed(date, guildId, oppId, hash)   public uint32 base seed of a matchup; game i of the table uses gameSeed(base, i)
 *   gameSeed(base, i)         uint32 seed of simulation i (FNV-1a of "base:i")
 *   computeOdds(m, onProgress)  m = { engine, rosters: [mine, opp] (league/guild_roster.js shape), starters: [mySP, oppSP], date, guildId, oppId, sims?,
 *                               agents? } (agents = engine opts.agents, his 友誼賽 打法 preset, league/friendly_choice.js; absent = today's tables)
 *                             -> { sims, seed, hash, team: { win, runsOver }, bat: [9 x { hit, tb2, hr }], sp: { kOver, raMax } }
 *                             the shape league/predict.js menu() reads; my side plays away (index 0), as practiceGame does.
 *                             onProgress(done, total) is called every PROGRESS_EVERY games (the 「算賠率中…」 line).
 *   oddsKey(m)                cache key of a matchup in the browser: date|guild|opp|hash (a second game vs the same opponent is instant);
 *                             #1299: + `|<ap>` for a preset, + `|pen` when his starter seat went to 後援 (m.pen; the nine and its hash stay);
 *                             m.ap (his 打法 / 投法 preset, #1299) other than 'balanced' adds '|<ap>', so each preset has its own table */
export const ODDS_SIMS = 1000;
export const PROGRESS_EVERY = 50;
export const RUNS_LINES = [7.5, 8.5, 9.5];
export const K_LINES = [4.5, 5.5];
export const RA_MAX = [2, 3];
const MINE = 0;
const HIT_BASES = { single: 1, infield_single: 1, bunt_single: 1, double: 2, triple: 3, home_run: 4 };

const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const nameOf = x => (x && (x.name || x.id)) || '';

export function lineupHash(roster) {
  const bat = (roster && roster.bat || []).slice(0, 9).map(nameOf).join(',');
  return fnv(bat).toString(16).padStart(8, '0');
}
const ABILITY_KEYS = ['con', 'pow', 'eye', 'spd', 'arm', 'stuff', 'ctrl'];
const abilitiesOf = x => `${nameOf(x)}:${ABILITY_KEYS.map(k => (x && typeof x[k] === 'number' ? x[k] : '')).join('/')}`;
export function ratingsHash(roster) {
  const r = roster || {}, all = [...(r.bat || []).slice(0, 9), ...(r.pit || []), ...(r.bench || [])];
  return fnv(all.map(abilitiesOf).join(',')).toString(16).padStart(8, '0');
}
export const oddsSeed = (date, guildId, oppId, hash) => fnv(`${date}|${guildId}|${oppId}|${hash}`);
export const gameSeed = (base, i) => fnv(`${base >>> 0}:${i}`);
export const oddsKey = m => `${m.date}|${m.guildId}|${m.oppId}|${lineupHash(m.rosters[MINE])}${m.ap && m.ap !== 'balanced' ? `|${m.ap}` : ''}${m.pen ? '|pen' : ''}`;

export function computeOdds(m, onProgress) {
  const sims = m.sims || ODDS_SIMS;
  if (!m.engine || typeof m.engine.simGame !== 'function') throw new Error('computeOdds: no engine');
  if (!m.rosters || m.rosters.length !== 2) throw new Error('computeOdds: two rosters');
  const hash = lineupHash(m.rosters[MINE]), seed = oddsSeed(m.date, m.guildId, m.oppId, hash);
  const sp = m.starters || [0, 0];
  const win = { n: 0 }, runs = RUNS_LINES.map(() => 0), bat = Array.from({ length: 9 }, () => ({ hit: 0, tb2: 0, hr: 0 }));
  const k = K_LINES.map(() => 0), ra = RA_MAX.map(() => 0);
  for (let i = 0; i < sims; i++) {
    const g = m.engine.simGame(gameSeed(seed, i), {}, { teams: [0, 1], starters: sp, rosters: m.rosters, ...(m.agents ? { agents: m.agents } : {}) });
    const score = g.final.sc;
    if (score[MINE] > score[1 - MINE]) win.n++;
    const total = score[0] + score[1];
    RUNS_LINES.forEach((l, j) => { if (total > l) runs[j]++; });
    const seen = bat.map(() => ({ h: 0, tb: 0, hr: 0 }));
    for (const x of g.stream) {
      if (x.type !== 'pa_end' || x.team !== MINE || !(x.lineup >= 0 && x.lineup < 9)) continue;
      const b = HIT_BASES[x.result];
      if (b) { seen[x.lineup].h = 1; seen[x.lineup].tb += b; if (x.result === 'home_run') seen[x.lineup].hr = 1; }
    }
    seen.forEach((s, j) => { bat[j].hit += s.h; if (s.tb >= 2) bat[j].tb2++; bat[j].hr += s.hr; });
    const me = g.pst && g.pst[MINE] && g.pst[MINE][0];   /* index 0 = the starter */
    if (me) { K_LINES.forEach((l, j) => { if (me.k > l) k[j]++; }); RA_MAX.forEach((r, j) => { if (me.r <= r) ra[j]++; }); }
    if (onProgress && ((i + 1) % PROGRESS_EVERY === 0 || i + 1 === sims)) onProgress(i + 1, sims);
  }
  const pr = n => n / sims;
  const keyed = (lines, counts) => Object.fromEntries(lines.map((l, j) => [String(l), pr(counts[j])]));
  return {
    sims, seed, hash,
    team: { win: pr(win.n), runsOver: keyed(RUNS_LINES, runs) },
    bat: bat.map(b => ({ hit: pr(b.hit), tb2: pr(b.tb2), hr: pr(b.hr) })),
    sp: { kOver: keyed(K_LINES, k), raMax: keyed(RA_MAX, ra) },
  };
}
