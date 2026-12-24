/* #1857: render/modlib.js, the shared model library. With a fake network: which files are fetched for which version file, the host fallback, and that every
 * failure ends in "use the built-in copy". Plus: every connected local file exists and the game asks the library for each connected shape by its name. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [], ok = (c, m) => { if (!c) bad.push(m) };
const { makeLib, changedFiles, cleanRef, LIB } = await import('../render/modlib.js'), { BASE } = await import('../render/modlib_base.js');
console.warn = () => { }; globalThis.localStorage = { getItem: () => null, setItem() { } };
const F = Object.keys(BASE.files), NEW = 'a'.repeat(40), GRASS = 'base/textures/ground/grass_hi_1024_c.webp', BODY = LIB.GAME + 'body/players.b64.txt', KIT = LIB.GAME + 'body/kit_uv.b64.txt';
let calls = []; const enc = x => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x));
const tree = (...edit) => ({ tree: F.map(p => ({ path: p, sha: edit.includes(p) ? 'b'.repeat(40) : BASE.files[p].sha })) });
function net({ version = { ref: NEW }, list = tree(), cdn = true, raw = true, miss = [] }) {
  calls = []; globalThis.fetch = async u => {
    calls.push(u); const r = (st, b) => ({ ok: st === 200, status: st, arrayBuffer: async () => enc(b ?? '').buffer });
    if (u.endsWith('version.json')) return version === null ? Promise.reject(new Error('offline')) : r(200, version);
    if (u.startsWith('https://api.github.com/')) return list ? r(200, list) : r(403);
    if (miss.some(m => u.endsWith(m))) return r(404); return r((u.startsWith('https://cdn.') ? cdn : raw) ? 200 : 403, 'x');
  };
}
const run = async (o, q = '') => { net(o); const L = makeLib(q); await L.ready; return L }, files = () => calls.filter(u => !u.endsWith('version.json') && !u.startsWith('https://api.'));
let L;
for (const [m, v] of [['same commit', { ref: BASE.ref }], ['offline', null], ['not json', '{oops'], ['short sha', { ref: 'abc1234' }], ['a branch name', { ref: 'main' }], ['no ref', {}]]) {
  L = await run({ version: v }); ok(!L.changed.size && calls.length === 1, `${m}: must stay built-in after one request, made ${calls.length}`);
}
L = await run({}, '?lib=0'); ok(calls.length === 0 && !L.changed.size, '?lib=0 must not touch the network');
L = await run({}); ok(!L.changed.size && !files().length, 'a commit that changes nothing here must fetch no file');
L = await run({ list: tree(GRASS) }); ok(L.changed.size === 1 && L.over(BASE.files[GRASS].local) === `https://cdn.jsdelivr.net/gh/${LIB.REPO}@${NEW}/${GRASS}`, 'one changed texture: its library URL');
ok(L.over('assets/tex/dirt_c.jpg') === null && L.over('assets/nope') === null, 'an unchanged or unknown file stays local'); ok(await L.bodies() === null, 'no changed body file: no body set');
L = await run({ list: tree(GRASS), cdn: false }); ok((L.over(BASE.files[GRASS].local) || '').startsWith('https://raw.githubusercontent.com/'), 'jsDelivr refuses: raw.githubusercontent.com');
L = await run({ list: tree(GRASS), cdn: false, raw: false }); ok(!L.changed.size && L.over(BASE.files[GRASS].local) === null, 'both hosts down: built-in');
L = await run({ list: null }); ok(L.changed.size === F.length, 'no file list: every connected file counts as changed');
L = await run({ list: tree(BODY, KIT) }); const B = await L.bodies(); ok(B && Object.keys(B).sort().join() === 'assets/kit_uv.b64.txt,assets/players.b64.txt', 'changed body files come as one set');
L = await run({ list: tree(BODY, KIT), miss: ['kit_uv.b64.txt'] }); ok(await L.bodies() === null, 'one missing body file: the whole set stays built-in');
L = await run({ list: tree(GRASS) }, '?lib=main'); ok((L.over(BASE.files[GRASS].local) || '').startsWith(`https://raw.githubusercontent.com/${LIB.REPO}/main/`) && !calls.some(u => u.endsWith('version.json')), '?lib=main follows the branch');
ok(changedFiles([]).size === 0, 'a file the commit does not have stays built-in'); ok(cleanRef({ ref: BASE.ref }) === BASE.ref, 'BASE.ref is a full commit');
const src = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8') + readFileSync(path.join(ROOT, 'render/players.js'), 'utf8'), props = readFileSync(path.join(ROOT, 'render/props/index.js'), 'utf8');
for (const p of F) {
  const l = BASE.files[p].local, s = /shapes\/(.+)\.glb$/.exec(p); if (l) ok(existsSync(path.join(ROOT, l)), `${l} is connected but missing`);
  if (s && !s[1].startsWith('props/')) ok(src.includes(`'${s[1]}'`) || src.includes(`'${s[1].replace(/(home|road)$/, '')}'`), `nothing asks the library for ${s[1]}`);
}
ok(props.includes('dressProp('), 'props/index.js no longer dresses props');
ok(readFileSync(path.join(ROOT, 'play.html'), 'utf8').includes(/three@[\d.]+/.exec(LIB.LOADER)[0] + '/'), 'the glb loader is of another three.js version than the page');
if (bad.length) { console.error('FAIL modlib:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log(`ok modlib: ${F.length} connected files at ${BASE.ref.slice(0, 7)}`);
