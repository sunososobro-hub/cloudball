/* render/modlib.js: the shared model library (#1857), https://github.com/sunososobro-hub/meshmoor (docs/connect-a-game.md, docs/r2-plan.md there).
 * The game is deployed once; v/cloudball/version.json on the library's download site (Cloudflare R2) names the commit ({"ref": 40 hex}) whose files are drawn.
 * This build carries its own copy of every connected file and shape, taken from BASE.ref (modlib_base.js). So:
 *   version file unreachable, broken, or naming BASE.ref -> nothing more is downloaded, the park is the built-in one;
 *   another commit -> its list r/<commit>.json {ref, files: {path: "<git blob sha>.<ext>"}} is compared with BASE.files by that sha and only the files
 *   that differ are fetched, from o/<git blob sha>.<ext> (named by content: an unchanged file keeps its URL and stays in the browser's cache).
 * Two layers only: R2, then built-in. No list = all built-in; a single file that fails keeps its built-in copy.
 * Test sites (*.cloudball-3uy.pages.dev) follow the library's newest commit (v/main.json). Switches: ?lib=0 off, ?lib=live the version file on a test site too,
 * ?lib=main the newest commit anywhere, ?lib=<commit of the library's main> to look at a model before it is released. */
import { BASE } from './modlib_base.js';

export const LIB = { HOST: 'https://models.jovenven.com/', NAME: 'cloudball', GAME: 'games/cloudball/', PREVIEW: '.cloudball-3uy.pages.dev', VERSION_MS: 2500, LIST_MS: 4000, FILE_MS: 20000,
  LOADER: 'https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/loaders/GLTFLoader.js' };
const HEX = /^[0-9a-f]{40}$/, STORED = /^[0-9a-f]{40}(\.[a-z0-9]+)?$/;
export const cleanRef = v => v && typeof v.ref === 'string' && HEX.test(v.ref) ? v.ref : null;

/* which connected files of a commit's list differ from this build's copies; one the list does not name, or names oddly, stays built-in */
export function changedFiles(list, files = BASE.files) {
  return new Set(Object.keys(files).filter(p => typeof list[p] === 'string' && STORED.test(list[p]) && list[p].split('.')[0] !== files[p].sha));
}

async function timed(url, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status + ' ' + url); return await r.arrayBuffer() } finally { clearTimeout(t) }
}
const json = async (path, ms) => JSON.parse(new TextDecoder().decode(await timed(LIB.HOST + path, ms)));
async function listOf(path, ref) {   /* ref = the commit it must be of, null = whichever it names */
  const l = await json(path, LIB.LIST_MS), got = cleanRef(l); if (!got || ref && got !== ref || !l.files || typeof l.files !== 'object') throw new Error('bad file list ' + path); return l;
}

export function makeLib(query = '', hostname = '') {
  const q = new URLSearchParams(query).get('lib'); let ref = null, changed = new Set(), names = {}; const shapes = new Map(), byLocal = new Map();
  for (const p in BASE.files) if (BASE.files[p].local) byLocal.set(BASE.files[p].local, p);
  const url = p => LIB.HOST + 'o/' + names[p], newest = q === 'main' || !q && hostname.endsWith(LIB.PREVIEW);
  const get = p => timed(url(p), LIB.FILE_MS);   /* bytes of a changed library file */
  const L = {
    get ref() { return ref }, get changed() { return changed }, get,
    ready: (async () => {
      if (q === '0') return;
      let list = null;
      try {
        if (newest) { list = await listOf('v/main.json', null); ref = list.ref }
        else ref = HEX.test(q || '') ? q : cleanRef(await json(`v/${LIB.NAME}/version.json`, LIB.VERSION_MS));
        if (!ref) throw new Error('no commit in the version file'); if (ref === BASE.ref) return;
        names = (list || await listOf(`r/${ref}.json`, ref)).files; changed = changedFiles(names);
      } catch (e) { console.warn('model library: not read, built-in models', e.message) }
    })(),
    /* library URL of a local file ('assets/tex/x.webp'), or null = use the local one */
    over(local) { const p = byLocal.get(local); return p && changed.has(p) ? url(p) : null },
    /* the body files belong together: all changed ones arrive, or none is used. -> {local path: blob URL} or null */
    async bodies() {
      await L.ready; const P = [...changed].filter(p => p.startsWith(LIB.GAME + 'body/')); if (!P.length) return null;
      try { const B = await Promise.all(P.map(get)), out = {}; P.forEach((p, i) => { out[BASE.files[p].local] = URL.createObjectURL(new Blob([B[i]])) }); return out }
      catch (e) { console.warn('model library: body files incomplete, built-in bodies', e.message); return null }
    },
    /* load changed shapes (names under shapes/, no .glb); afterwards shape(name) answers at once */
    async loadShapes(pick) {
      await L.ready; const pre = LIB.GAME + 'shapes/', P = [...changed].filter(p => p.startsWith(pre) && pick(p.slice(pre.length, -4))); if (!P.length) return;
      let G; try { G = new (await import(LIB.LOADER)).GLTFLoader() } catch (e) { console.warn('model library: no glb loader, built-in shapes', e.message); return }
      await Promise.all(P.map(async p => { const name = p.slice(pre.length, -4); try { shapes.set(name, partsOf(await G.parseAsync(await get(p), ''))) } catch (e) { console.warn('model library: ' + name + ' kept built-in', e.message) } }));
    },
    shape: name => shapes.get(name) || null,
    /* put the library's part on a mesh that was just built from code; own = also take the model's colour and roughness */
    dress(mesh, name, part, own) {
      const S = shapes.get(name), s = S && S.parts[part]; if (!s) return false;
      mesh.geometry = fit(s.geometry, mesh.geometry); if (own && mesh.material.color) { mesh.material = mesh.material.clone(); mesh.material.color.copy(s.color); if ('roughness' in mesh.material) mesh.material.roughness = s.roughness } return true;
    },
    /* a polished prop: its geometries, in the order the tree meets them, are the parts g0, g1, ... of shapes/props/<name>.glb */
    dressProp(group, name) {
      const S = shapes.get('props/' + name); if (!S) return false; const list = propGeos(group);
      if (S.count !== list.length) { console.warn(`model library: prop ${name} has ${list.length} parts here, ${S.count} in the library, kept built-in`); return false }
      const to = new Map(); list.forEach((g, i) => { const s = S.parts['g' + i]; if (s) to.set(g, fit(s.geometry, g)) });
      group.traverse(o => { if (o.isMesh && to.has(o.geometry)) o.geometry = to.get(o.geometry) }); return true;
    },
  };
  return L;
}

export function propGeos(group) { const s = new Set(); group.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !Object.values(o.geometry.attributes).some(a => a.isInstancedBufferAttribute)) s.add(o.geometry) }); return [...s] }

/* glb -> {count, parts: {node name: {geometry, color, roughness}}}, node transforms baked in */
export function partsOf(gltf) {
  const parts = {}; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (!o.isMesh) return; const m = o.material; parts[o.name] = { geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), color: m.color, roughness: m.roughness } });
  if (!Object.keys(parts).length) throw new Error('no meshes'); return { count: gltf.scene.userData.geos ?? null, parts };
}
/* give a library geometry the vertex layout the game's material was built for: plain float attributes, the same names, nothing missing */
export function fit(src, old) {
  const g = new old.constructor(), n = src.attributes.position.count, BA = old.attributes.position.constructor, F = Object.keys(old.attributes); if (src.index) g.setIndex(src.index.clone());
  if (F.includes('normal') && !src.attributes.normal) src.computeVertexNormals();
  for (const k of F) {
    const size = old.attributes[k].itemSize, a = src.attributes[k] || src.attributes['_' + k.toLowerCase()], out = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) out[i * size + c] = c < a.itemSize ? a.getComponent(i, c) : k === 'color' ? 1 : 0;
    else if (k === 'color') out.fill(1);
    g.setAttribute(k, new BA(out, size));
  }
  g.parameters = old.parameters; g.type = old.type; return g;
}

let one = null;
export const modlib = () => one || (one = typeof location === 'undefined' ? makeLib() : makeLib(location.search, location.hostname));
