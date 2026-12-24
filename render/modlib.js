/* render/modlib.js: the shared model library (#1857), https://github.com/sunososobro-hub/meshmoor (docs/connect-a-game.md there).
 * The game is deployed once; games/cloudball/version.json on the library's main names the commit ({"ref": 40 hex}) whose files are drawn.
 * This build carries its own copy of every connected file and shape, taken from BASE.ref (modlib_base.js). So:
 *   version file unreachable, broken, or naming BASE.ref -> nothing is downloaded, the park is the built-in one;
 *   another commit -> its file list (GitHub tree, kept in localStorage: a commit never changes) is compared with BASE.files by git blob sha and
 *   only the files that differ are fetched, jsDelivr first, raw.githubusercontent.com when jsDelivr refuses (it refuses a repo over 50 MB).
 * Any file that fails keeps its built-in copy. Switches: ?lib=0 off, ?lib=main or ?lib=<commit> to look at a model before it is released. */
import { BASE } from './modlib_base.js';

export const LIB = { REPO: 'sunososobro-hub/meshmoor', GAME: 'games/cloudball/', VERSION_MS: 2500, TREE_MS: 4000, FILE_MS: 20000,
  LOADER: 'https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/loaders/GLTFLoader.js' };
const RAW = 'https://raw.githubusercontent.com/' + LIB.REPO + '/', CDN = 'https://cdn.jsdelivr.net/gh/' + LIB.REPO + '@';
const HEX = /^[0-9a-f]{40}$/;
export const cleanRef = v => v && typeof v.ref === 'string' && HEX.test(v.ref) ? v.ref : null;

/* which connected files of the tree differ from this build's copies; no tree (rate limit, offline) = every one of them */
export function changedFiles(tree, files = BASE.files) {
  const all = Object.keys(files); if (!tree) return new Set(all);
  const sha = new Map(tree.map(t => [t[0], t[1]])); return new Set(all.filter(p => sha.has(p) && sha.get(p) !== files[p].sha));
}

async function timed(url, ms, opt) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw new Error(r.status + ' ' + url); return await r.arrayBuffer() } finally { clearTimeout(t) }
}
const json = b => JSON.parse(new TextDecoder().decode(b));
async function treeOf(ref) {
  const key = 'cb_lib_tree', keep = HEX.test(ref);
  if (keep) try { const c = JSON.parse(localStorage.getItem(key)); if (c && c.ref === ref) return c.tree } catch (e) { }
  try {
    const t = json(await timed(`https://api.github.com/repos/${LIB.REPO}/git/trees/${ref}?recursive=1`, LIB.TREE_MS));
    if (t.truncated || !Array.isArray(t.tree)) return null;
    const tree = t.tree.filter(x => BASE.files[x.path]).map(x => [x.path, x.sha]);
    if (keep) try { localStorage.setItem(key, JSON.stringify({ ref, tree })) } catch (e) { }
    return tree;
  } catch (e) { console.warn('model library: no file list, fetching every file', e.message); return null }
}

export function makeLib(query = '') {
  const q = new URLSearchParams(query).get('lib'); let ref = null, changed = new Set(), root = null; const shapes = new Map(), byLocal = new Map();
  for (const p in BASE.files) if (BASE.files[p].local) byLocal.set(BASE.files[p].local, p);
  const roots = () => ref === 'main' ? [RAW + 'main/'] : [CDN + ref + '/', RAW + ref + '/'];
  async function get(path) {   /* bytes of a library file; a host that fails once is not asked again */
    let err; for (const r of root ? [root] : roots()) try { const b = await timed(r + path, LIB.FILE_MS); root = root || r; return b } catch (e) { err = e } throw err;
  }
  const L = {
    get ref() { return ref }, get changed() { return changed }, get,
    ready: (async () => {
      if (q === '0') return;
      try { ref = q === 'main' || HEX.test(q || '') ? q : cleanRef(json(await timed(RAW + 'main/' + LIB.GAME + 'version.json', LIB.VERSION_MS, { cache: 'no-cache' }))) }
      catch (e) { console.warn('model library: version file not read, built-in models', e.message) }
      if (!ref || ref === BASE.ref) return;
      changed = changedFiles(await treeOf(ref)); const first = [...changed][0];
      if (first) try { await get(first) } catch (e) { console.warn('model library: unreachable, built-in models', e.message); changed = new Set() }
    })(),
    /* library URL of a local file ('assets/tex/x.webp'), or null = use the local one */
    over(local) { const p = byLocal.get(local); return p && root && changed.has(p) ? root + p : null },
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
export const modlib = () => one || (one = makeLib(typeof location === 'undefined' ? '' : location.search));
