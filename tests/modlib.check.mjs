/* #1857: render/modlib.js, the shared model library. With a fake network: which files are fetched for which version file, from R2 only, and that every
 * failure ends in "use the built-in copy". Plus: every connected local file exists and the game asks the library for each connected shape by its name. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [], ok = (c, m) => { if (!c) bad.push(m) };
const { makeLib, changedFiles, cleanRef, LIB } = await import('../render/modlib.js'), { BASE } = await import('../render/modlib_base.js');
console.warn = () => { };
const F = Object.keys(BASE.files), NEW = 'a'.repeat(40), GRASS = 'base/textures/ground/grass_hi_1024_c.webp', BODY = LIB.GAME + 'body/players.b64.txt', KIT = LIB.GAME + 'body/kit_uv.b64.txt';
let calls = []; const enc = x => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x));
const DEV = 'dev.cloudball-3uy.pages.dev', stored = (p, sha) => sha + /\.[a-z0-9]+$/.exec(p)[0], EDIT = 'b'.repeat(40), at = p => LIB.HOST + 'o/' + stored(p, EDIT);
const list = (...edit) => ({ ref: NEW, files: Object.fromEntries(F.map(p => [p, stored(p, edit.includes(p) ? EDIT : BASE.files[p].sha)])) });
/* files = the list served for every commit and as the newest one (null = 404); miss = object names that answer 404 */
function net({ version = { ref: NEW }, files = list(), miss = [] }) {
  calls = []; globalThis.fetch = async u => {
    calls.push(u); const r = (st, b) => ({ ok: st === 200, status: st, arrayBuffer: async () => enc(b ?? '').buffer });
    if (version === null) throw new Error('offline');
    if (u === LIB.HOST + 'v/cloudball/version.json') return r(200, version);
    if (u === LIB.HOST + 'v/main.json' || u.startsWith(LIB.HOST + 'r/')) return files ? r(200, files) : r(404);
    return r(u.startsWith(LIB.HOST + 'o/') && !miss.some(m => u.endsWith(m)) ? 200 : 404, 'x');
  };
}
const run = async (o, q = '', host = 'cloudball.org') => { net(o); const L = makeLib(q, host); await L.ready; return L }, asked = p => calls.includes(LIB.HOST + p), objects = () => calls.filter(u => u.includes('/o/'));
let L;
for (const [m, v] of [['same commit', { ref: BASE.ref }], ['offline', null], ['not json', '{oops'], ['short sha', { ref: 'abc1234' }], ['a branch name', { ref: 'main' }], ['no ref', {}]]) {
  L = await run({ version: v, files: list(GRASS) }); ok(!L.changed.size && calls.length === 1, `${m}: must stay built-in after one request, made ${calls.length}`);
}
for (const [m, f] of [['no list', null], ['a list of another commit', { ...list(GRASS), ref: 'c'.repeat(40) }], ['a list without files', { ref: NEW }], ['a broken list', '{oops']]) {
  L = await run({ files: f }); ok(!L.changed.size && L.over(BASE.files[GRASS].local) === null && !objects().length, `${m}: must stay built-in`);
}
L = await run({}, '?lib=0'); ok(calls.length === 0 && !L.changed.size, '?lib=0 must not touch the network');
L = await run({}); ok(!L.changed.size && asked(`r/${NEW}.json`) && !objects().length, 'a commit that changes nothing here must fetch no file');
L = await run({ files: list(GRASS) }); ok(L.changed.size === 1 && L.over(BASE.files[GRASS].local) === at(GRASS), 'one changed texture: its R2 URL');
ok(L.over('assets/tex/dirt_c.jpg') === null && L.over('assets/nope') === null, 'an unchanged or unknown file stays local'); ok(await L.bodies() === null, 'no changed body file: no body set');
L = await run({ files: list(BODY, KIT) }); const B = await L.bodies(); ok(B && Object.keys(B).sort().join() === 'assets/kit_uv.b64.txt,assets/players.b64.txt', 'changed body files come as one set');
ok(objects().sort().join() === [at(BODY), at(KIT)].sort().join(), 'the body set comes from o/, nothing else is fetched'); ok(calls.every(u => u.startsWith(LIB.HOST)), 'only R2 is asked');
L = await run({ files: list(BODY, KIT), miss: [stored(KIT, EDIT)] }); ok(await L.bodies() === null, 'one missing body file: the whole set stays built-in');
for (const [m, q, host, newest] of [['?lib=main', '?lib=main', 'cloudball.org', true], ['a test site', '', DEV, true], ['the live site', '', 'cloudball.org', false], ['?lib=live on a test site', '?lib=live', DEV, false]]) {
  L = await run({ files: list(GRASS) }, q, host); ok(asked('v/main.json') === newest && asked('v/cloudball/version.json') === !newest && L.ref === NEW && L.over(BASE.files[GRASS].local) === at(GRASS), `${m}: ${newest ? 'the newest commit' : 'the version file'}`);
}
L = await run({ files: list(GRASS) }, '?lib=' + NEW); ok(calls.join() === LIB.HOST + `r/${NEW}.json` && L.changed.size === 1, '?lib=<commit> reads only that list');
ok(changedFiles({}).size === 0 && changedFiles({ [GRASS]: '../x.webp' }).size === 0, 'a file the commit does not have, or an odd name, stays built-in'); ok(cleanRef({ ref: BASE.ref }) === BASE.ref, 'BASE.ref is a full commit');
const src = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8') + readFileSync(path.join(ROOT, 'render/players.js'), 'utf8'), props = readFileSync(path.join(ROOT, 'render/props/index.js'), 'utf8');
for (const p of F) {
  const l = BASE.files[p].local, s = /shapes\/(.+)\.glb$/.exec(p); if (l) ok(existsSync(path.join(ROOT, l)), `${l} is connected but missing`);
  if (s && !s[1].startsWith('props/')) ok(src.includes(`'${s[1]}'`) || src.includes(`'${s[1].replace(/(home|road)$/, '')}'`), `nothing asks the library for ${s[1]}`);
}
ok(props.includes('dressProp('), 'props/index.js no longer dresses props');
ok(readFileSync(path.join(ROOT, 'play.html'), 'utf8').includes(/three@[\d.]+/.exec(LIB.LOADER)[0] + '/'), 'the glb loader is of another three.js version than the page');
if (bad.length) { console.error('FAIL modlib:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log(`ok modlib: ${F.length} connected files at ${BASE.ref.slice(0, 7)}`);
