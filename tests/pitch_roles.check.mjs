/* Pitcher roles on the site lists (#1313): ui/site/shared.js keeps SP / MR / RP / CL instead of collapsing everything but SP into RP.
 * Fails when
 *   - a created MR or CL pitcher (mergeCreated) or a leaver (mergeLeavers) loses his role, or an unknown role is not 後援 (RP);
 *   - the card meta (pos) shows no 先發 / 中繼 / 後援 / 終結 tag for a pitcher, or a batter's position changes;
 *   - the 全部 list drops MR / CL pitchers from 投手, or lists a bullpen arm before a starter.
 * Usage: node tests/pitch_roles.check.mjs */
import { mergeCreated, mergeLeavers, pos, pitchPos, rosterCards } from '../ui/site/shared.js';

const problems = [], bad = m => problems.push(m);
const mk = (id, role, ovr) => ({ id, kind: 'pit', player: { name: 'p' + id, role, throws: 'R', age: 20 }, ratings: { ovr, stuff: ovr, ctrl: ovr, arm: ovr } });
const m = mergeCreated({ players: {} }, [mk(1, 'SP', 50), mk(2, 'MR', 60), mk(3, 'RP', 55), mk(4, 'CL', 70), mk(5, 'XX', 40)]).players;
const got = [1, 2, 3, 4, 5].map(i => m[i].pos).join();
if (got !== 'SP,MR,RP,CL,RP') bad(`mergeCreated pitcher pos must keep SP/MR/RP/CL (unknown = RP): got ${got}`);
const lv = mergeLeavers({ players: {} }, [{ name: 'a', kind: 'pit', pos: 'CL', ovr: 5 }, { name: 'b', kind: 'pit', pos: 'MR', ovr: 5 }, { name: 'c', kind: 'pit', ovr: 5 }]).players;
if (lv['left:a'].pos !== 'CL' || lv['left:b'].pos !== 'MR' || lv['left:c'].pos !== 'RP') bad('mergeLeavers pitcher pos must keep MR/CL (missing = RP)');
if (pitchPos('toString') !== 'RP') bad('pitchPos must not read inherited keys');
const tag = { SP: '先發', MR: '中繼', RP: '後援', CL: '終結' };
for (const k of Object.keys(tag)) if (!pos({ role: 'P', pos: k }).includes(tag[k])) bad(`pos() of ${k} must show ${tag[k]}`);
if (pos({ role: 'B', pos: 'SS' }) !== '野手・SS') bad('a batter keeps his position text');
const html = rosterCards(Object.entries(m), { base: '#fa' });
const at = s => html.indexOf(s);
for (const i of [1, 2, 3, 4]) if (at('p' + i) < 0) bad(`pitcher p${i} missing from 全部`);
if (!(at('p1') < at('p4') && at('p1') < at('p2') && at('p1') < at('p3'))) bad('a starter is listed before the bullpen');
if (/<section[^>]*aria-label="其他"/.test(html)) bad('MR / CL must sit under 投手, not 其他');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('pitch_roles ok');
