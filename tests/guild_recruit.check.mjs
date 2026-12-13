/* Guild recruiting view (#800 part 8, #918, league/guild_recruit.js + ui/guild.js). Fixed fixtures, no network. Fails when
 *   - a player already in the guild, a bad row or a row without a number overall is listed; the list is not best-first or longer than RECRUIT_SHOW;
 *   - the kind filter ('bat' / 'pit') lets the other kind through, or '' hides one;
 *   - a missing / non-array list gives anything but no rows;
 *   - (#1001 item 5) the position filter lets another position through, the pages repeat or skip a row, recruitPages / positionsOf are off, or ui/guild.js offers
 *     簽下 to anyone but a 系統 filler or a 自由市場 player;
 *   - the invite text lacks the player, the guild name or the link;
 *   - (#1040) a 系統 filler row is not marked `sys`, a fan's row is, or a filler already in a guild (`seated`) is listed;
 *   - ui/guild.js shows the view to anyone but the 領隊, does not read it through this module, or writes to the server for it other than
 *     /sign and /autofill (#1040; a fan's invite stays text only), or lacks 簽下 / 複製邀請 / 自動補滿;
 *   - the module imports anything, or uses Math.random, Date or the network.
 * Usage: node tests/guild_recruit.check.mjs */
import { readFileSync } from 'node:fs';
import { recruitRows, recruitPages, positionsOf, inviteText, RECRUIT_SHOW } from '../league/guild_recruit.js';

const bad = [], eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const g = { id: 'abc', name: '雲端團', members: [{ player: { name: '在團內' } }, { player: null }] };
const mk = (i, kind, ovr, extra = {}) => ({ id: `p${i}`, name: `球員${i}`, kind, ovr, player: { pos: kind === 'bat' ? 'SS' : 'SP' }, free: false, ...extra });
const list = [mk(1, 'bat', 50), mk(2, 'pit', 70), mk(3, 'bat', 60, { free: true }), { ...mk(4, 'bat', 99), name: '在團內' }, null, { name: '' }, mk(5, 'bat', NaN), mk(6, 'xx', 80), 'x'];
eq(recruitRows(list, g, '').map(r => r.name), ['球員2', '球員3', '球員1'], 'best first, members and bad rows out');
eq(recruitRows(list, g, 'bat').map(r => r.name), ['球員3', '球員1'], 'bat only');
eq(recruitRows(list, g, 'pit').map(r => r.name), ['球員2'], 'pit only');
eq(recruitRows(list, g, 'bat')[0].free, true, 'free flag kept'); eq(recruitRows(list, g, 'pit')[0].pos, 'SP', 'position');
eq(recruitRows(Array.from({ length: 50 }, (_, i) => mk(100 + i, 'bat', i)), g, '').length, RECRUIT_SHOW, 'capped');
eq(recruitRows(Array.from({ length: 50 }, (_, i) => mk(100 + i, 'bat', i)), g, '')[0].ovr, 49, 'cap keeps the best');
for (const v of [null, undefined, {}, 'x']) eq(recruitRows(v, g, ''), [], `bad list ${v}`);
const many = Array.from({ length: 45 }, (_, i) => mk(200 + i, i % 3 ? 'bat' : 'pit', i + 1, { player: { pos: i % 3 ? (i % 2 ? 'SS' : 'CF') : 'SP' }, free: i % 2 === 0 }));
const p0 = recruitRows(many, g, '', { page: 0 }), p1 = recruitRows(many, g, '', { page: 1 }), p2 = recruitRows(many, g, '', { page: 2 }), p3 = recruitRows(many, g, '', { page: 3 });
eq([p0.length, p1.length, p2.length, p3.length], [RECRUIT_SHOW, RECRUIT_SHOW, 5, 0], 'pages of the list');
eq(new Set([...p0, ...p1, ...p2].map(r => r.id)).size, 45, 'no row twice or skipped');
eq([...p0, ...p1, ...p2].every((r, i, a) => !i || a[i - 1].ovr >= r.ovr), true, 'best first across pages');
eq(recruitPages(many, g, '', ''), 3, 'recruitPages'); eq(recruitPages([], g, '', ''), 0, 'no rows, no pages'); eq(recruitPages(many, g, 'pit', 'SP'), 1, 'recruitPages with a filter');
eq(recruitRows(many, g, '', { pos: 'SS' }).every(r => r.pos === 'SS') && recruitRows(many, g, '', { pos: 'SS' }).length > 0, true, 'position filter');
eq(recruitRows(many, g, 'bat', { pos: 'SP' }), [], 'a kind and a position that never meet give no rows');
eq(positionsOf(many), ['CF', 'SP', 'SS'], 'positionsOf'); eq(positionsOf(null), [], 'positionsOf of a bad list');
eq(recruitRows(many, g, '', { page: -1 }).length, RECRUIT_SHOW, 'a bad page reads page 0'); eq(recruitRows(many, g, '', { page: 'x' }).length, RECRUIT_SHOW, 'a bad page reads page 0 (text)');
const fill = [mk(7, 'bat', 40, { player: { pos: 'C', system: true } }), mk(8, 'bat', 45, { player: { pos: '1B', system: true }, seated: true }), mk(9, 'bat', 30)];
eq(recruitRows(fill, g, '').map(r => [r.name, r.sys]), [['球員7', true], ['球員9', false]], 'sys flag, seated filler out');
const t = inviteText(g, recruitRows(list, g, '')[0], 'https://x/guild.html?join=abc');
for (const part of ['球員2', '雲端團', 'https://x/guild.html?join=abc']) eq(t.includes(part), true, `invite has ${part}`);

const ui = readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8'), mod = readFileSync(new URL('../league/guild_recruit.js', import.meta.url), 'utf8');
if (!ui.includes("from '../league/guild_recruit.js'") || !ui.includes('recruitRows(') || !ui.includes('inviteText(')) bad.push('ui/guild.js does not use league/guild_recruit.js');
if (!/if \(iAmLeader\) recruitBox\(/.test(ui)) bad.push('the recruiting view is not 領隊-only');
const fn = ui.slice(ui.indexOf('function recruitBox'), ui.indexOf('function styleBox'));
const posts = [...fn.matchAll(/api\('POST'[^)]*?'(\/[a-z]+)'\)/g)].map(m => m[1]).sort();
if (JSON.stringify(posts) !== JSON.stringify(['/autofill', '/sign']) || (fn.match(/api\('POST'/g) || []).length !== 2 || /method: 'POST'/.test(fn)) bad.push(`the recruiting view may only POST /sign and /autofill, got ${JSON.stringify(posts)}`);
for (const label of ['簽下', '複製邀請', '自動補滿']) if (!fn.includes(`'${label}'`)) bad.push(`the recruiting view lacks the ${label} button`);
if (!/if \(r\.sys \|\| r\.free\)/.test(fn)) bad('簽下 must be offered to a 系統 filler and a 自由市場 player (#1001 item 5), 複製邀請 to the rest');
if (/^\s*import\s/m.test(mod) || /Math\.random|Date\.|fetch\(|document\./.test(mod.replace(/\/\*[\s\S]*?\*\//g, ''))) bad.push('league/guild_recruit.js must be pure');

if (bad.length) { console.error(`guild_recruit: ${bad.length} problem(s)\n  ` + bad.join('\n  ')); process.exit(1); }
console.log('guild_recruit: ok');
