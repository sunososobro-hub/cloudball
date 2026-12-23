"""#1678 part 11: the uniform's folds as a baked map. Kit UVs (assets/kit_uv.b64.txt) + one texture (assets/tex/kit_folds.webp), made offline
with Blender's Python module from the shipped pack (no MakeHuman clone, no third-party input):
  1. charts: jersey front, jersey back, one unrolled tube per sleeve (cut under the arm) and per pant leg (cut at the inseam), unwrapped and packed;
  2. cloth: the kit, subdivided to ~11 mm, is posed by the pack's own weights in KB_POSES (stand, stride, arm up). In each pose Blender's cloth sim
     settles it over its own sunk surface, with the rest pose's lengths plus KB_EASE of spare cloth, pinned at the collar, cuffs, belt line and hem;
  3. each pose's fold height (the sim's move along the normal, high-passed: the silhouette stays the pack's) is added up with the pose's
     weight on the rest pose, and Cycles bakes that surface onto the pack's mesh: tangent-space normal (R, G; +y up) and occlusion (B, 1 = open).
The normal build is baked; the other builds share its vertices, so they share the map. render/players.js (loadKitBake) and render/folds_tsl.js (applyKitBake) read them.
Usage: python3 assets/tools/kit_bake.py <assets folder> [proof folder]   (needs `pip install bpy`, pillow, scipy; 2-6 min on 2 cores, byte for byte repeatable)
Rerun it after any rebuild of players.b64.txt (after garment_pass.py). The uv file has skin_uv.py's format (YDUV)."""
import sys, json, struct, base64, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from kit_ao import load_pack

KB_SIZE = 1024          # Texture side (px): 1.7 mm per texel, the shortest fold is ~25 mm
KB_SUB = 1              # Subdivision levels of the simulated cloth (pack edges 22-30 mm -> ~11 mm; 2 = ~6 mm and 10x the sim time)
KB_MARGIN = 8           # Texels painted past each chart's edge (mip levels down to 1/8 stay clean; 2x between charts)
KB_EASE = .05           # The cloth is cut this share longer than the surface it lies on: the spare length is what folds
KB_BODY_IN = .007       # The body under the cloth = the kit's own surface sunk this far (m)
KB_FRAMES = 14          # Sim frames (24 fps): the folds have formed, the cloth has not yet stretched down onto its pins
KB_BEND = .05           # Bending stiffness: jersey knit, folds of 2-4 cm
KB_TENSION = 10.        # Stretch / shear stiffness
KB_MASS = .15           # Vertex mass (kg, Blender's unit)
KB_COLL = .002          # Collision distance (m)
KB_HP_ITERS = 20        # Neighbour-averaging passes of the high-pass (keeps folds, drops the sag of the whole garment)
KB_LP_ITERS = 2         # Passes that take the mesh-scale grain off the height
KB_CAP = .009           # Soft cap on the summed fold height (m)
KB_AO_DIST = .06        # Occlusion ray length (m), as kit_ao.py KAO_RANGE: only what stays true in every pose
KB_SAMPLES = {'NORMAL': 16, 'AO': 192}
KB_WEBP_Q = 92
KB_STEEP = (.45, .75)   # Normals whose z falls from the second to the first value fade to flat: deep in the armpit / crotch crease the bake's rays meet the far wall
Q = 65535               # u16 UV quantisation (skin_uv.py)
KIT = ('jersey', 'pants')
# Poses: name -> (weight of its folds, {bone: (axis, degrees)}), body space (x = his left < 0, y up, z front), turned about the bone's joint
KB_POSES = {
    'stand': (.7, {}),
    'stride': (.6, {'thL': ('x', -45), 'knL': ('x', 60), 'thR': ('x', 20), 'knR': ('x', 45), 'chest': ('y', 22)}),
    'armup': (.6, {'shL': ('z', -55), 'shR': ('z', 55), 'chest': ('y', -18), 'thR': ('x', -40), 'knR': ('x', 50), 'knL': ('x', 25)}),
}

def weights(a, H):
    raw = base64.b64decode(open(a + '/players.b64.txt').read().strip()); n = H['n']
    o = 8 + struct.unpack_from('<I', raw, 4)[0] + n * 6 * len(H['kinds']); W = np.zeros((n, len(H['bones'])))
    for k in range(4): np.add.at(W, (np.arange(n), np.frombuffer(raw, np.uint8, n * 4, o).reshape(n, 4)[:, k]), np.frombuffer(raw, np.uint8, n * 4, o + n * 4).reshape(n, 4)[:, k] / 255)
    return W

def rot(axis, deg):
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg)); i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[axis]
    R = np.eye(3); R[i, i] = R[j, j] = c; R[i, j], R[j, i] = -s, s; return R

def pose(P, W, H, turns):
    """Linear blend skinning, as the renderer: each bone turns about its joint in its parent's frame."""
    J = {b: np.array(H['joints'].get(b, H['joints']['root'])) for b in H['bones']}; M = {}
    def world(k):
        if k not in M:
            b = H['bones'][k]; ax, dg = turns.get(b, ('x', 0)); L = np.eye(4); L[:3, :3] = rot(ax, dg); L[:3, 3] = J[b] - L[:3, :3] @ J[b]
            M[k] = L if H['parent'][k] < 0 else world(H['parent'][k]) @ L
        return M[k]
    Mt = np.stack([world(k) for k in range(len(H['bones']))]); Ph = np.c_[P, np.ones(len(P))]
    return np.einsum('vb,bij,vj->vi', W, Mt[:, :3], Ph)

def charts(P, F, W, H, pants):
    """Chart label per kit face, and the front / back half of the tubes (their cut runs on the inner side only)."""
    J, bi, C, S = H['joints'], H['bones'].index, P[F].mean(1), W[F].sum(1); lab = np.zeros(len(F), int); back = np.zeros(len(F), bool)
    for f, c in enumerate(C):
        s = 'L' if c[0] < 0 else 'R'; k = s == 'R'
        if pants[f]: y = [J[b + s][1] for b in ('ft', 'kn', 'th')]; lab[f] = 4 + k; back[f] = c[2] < np.interp(c[1], y, [J[b + s][2] for b in ('ft', 'kn', 'th')])
        elif S[f, [bi('sh' + s), bi('el' + s)]].sum() > S[f].sum() / 2: lab[f] = 2 + k; back[f] = c[2] < J['sh' + s][2]
        else: lab[f] = int(c[2] < J['shL'][2])
    adj = {}
    for f, t in enumerate(F):
        for a in range(3): adj.setdefault(tuple(sorted((t[a], t[(a + 1) % 3]))), []).append(f)
    nb = [[] for _ in F]
    for e in adj.values():
        if len(e) == 2: nb[e[0]].append(e[1]); nb[e[1]].append(e[0])
    def tidy(v):   # a face whose neighbours mostly carry another label joins them: straight chart borders, no islands
        for _ in range(4):
            for f, q in enumerate(nb):   # in place: two neighbours that both want to change must not swap for ever
                if len(q) > 1:
                    u, c = np.unique(v[q], return_counts=True)
                    if c.max() >= 2: v[f] = u[c.argmax()]
        return v
    lab = tidy(lab); back = tidy(back.astype(int)); seam = set()
    for e, fs in adj.items():
        if len(fs) != 2: continue
        i, j = fs; m = (P[e[0]] + P[e[1]]) / 2; s = 'L' if m[0] < 0 else 'R'
        if lab[i] != lab[j]: seam.add(e)
        elif lab[i] >= 2 and back[i] != back[j]:
            if lab[i] >= 4: inner = abs(m[0]) < abs(np.interp(m[1], [J[b + s][1] for b in ('ft', 'kn', 'th')], [J[b + s][0] for b in ('ft', 'kn', 'th')]))
            else: a, b = np.array(J['sh' + s]), np.array(J['el' + s]); u = (b - a) / np.linalg.norm(b - a); inner = (m - a - u * ((m - a) @ u))[1] < 0
            if inner: seam.add(e)
    return lab, seam

def bl():
    import bpy; return bpy

def mesh(name, P, F, uv=None):
    b = bl(); me = b.data.meshes.new(name); me.from_pydata(np.asarray(P, float).tolist(), [], np.asarray(F).tolist()); me.update()
    assert len(me.polygons) == len(F); me.polygons.foreach_set('use_smooth', [True] * len(F))
    if uv is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', uv.ravel())
    ob = b.data.objects.new(name, me); b.context.scene.collection.objects.link(ob); return ob

def pick(ob, *more):
    b = bl(); [o.select_set(False) for o in b.context.scene.objects]
    for o in (ob, *more): o.select_set(True)
    b.context.view_layer.objects.active = ob

def unwrap(P, F, seam):
    b = bl(); ob = mesh('uv', P, F, np.zeros((len(F), 3, 2)))
    for e in ob.data.edges: e.use_seam = tuple(sorted(e.vertices)) in seam
    pick(ob); b.ops.object.mode_set(mode='EDIT'); b.ops.mesh.select_all(action='SELECT')
    b.ops.uv.unwrap(method='ANGLE_BASED', margin=0); b.ops.uv.select_all(action='SELECT'); b.ops.uv.average_islands_scale()
    b.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=2 * KB_MARGIN / KB_SIZE, shape_method='CONCAVE'); b.ops.object.mode_set(mode='OBJECT')
    uv = np.zeros(len(F) * 6); ob.data.uv_layers[0].data.foreach_get('uv', uv); b.data.objects.remove(ob); return uv.reshape(-1, 3, 2)

def subdivide(P, F):
    b = bl(); ob = mesh('s', P, F); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = KB_SUB; m.subdivision_type = 'CATMULL_CLARK'
    V, Fs = grab(ob); b.data.objects.remove(ob); return V, Fs

def grab(ob):
    b = bl(); ev = ob.evaluated_get(b.context.evaluated_depsgraph_get()); me = ev.to_mesh(); V = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', V)
    F = [tuple(p.vertices) for p in me.polygons]; ev.to_mesh_clear(); return V.reshape(-1, 3), F

def vnorm(V, F):
    """Area-weighted vertex normals of a quad / triangle mesh (quads by their diagonals)."""
    F = np.array(F); f4 = F if F.shape[1] == 4 else np.c_[F, F[:, 2]]; fn = np.cross(V[f4[:, 2]] - V[f4[:, 0]], V[f4[:, 3]] - V[f4[:, 1]]) if F.shape[1] == 4 else np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V); [np.add.at(N, F[:, k], fn) for k in range(F.shape[1])]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def averager(n, F):
    import scipy.sparse as sp
    F = np.array(F); i = np.concatenate([F[:, k] for k in range(F.shape[1])]); j = np.concatenate([F[:, (k + 1) % F.shape[1]] for k in range(F.shape[1])])
    A = sp.coo_matrix((np.ones(2 * len(i)), (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr(); A.data[:] = 1; A = A + sp.identity(n) * 2
    return sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A

def settle(rest, start, F, pin):
    """One sim: the cloth starts at `start` (the posed surface) with `rest`'s lengths (+ KB_EASE); returns the settled positions."""
    b = bl(); sc = b.context.scene; sc.frame_start, sc.frame_end = 1, KB_FRAMES; sc.gravity = (0, -9.81, 0)
    body = mesh('body', start - vnorm(start, F) * KB_BODY_IN, F); body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = KB_COLL
    cl = mesh('cloth', start, F); cl.shape_key_add(name='Basis'); rk = cl.shape_key_add(name='rest'); rk.data.foreach_set('co', rest.ravel()); rk.value = 0
    cl.vertex_groups.new(name='pin').add([int(i) for i in pin], 1., 'REPLACE')
    md = cl.modifiers.new('cloth', 'CLOTH'); s = md.settings; s.quality = 6; s.mass = KB_MASS; s.rest_shape_key = rk
    s.tension_stiffness = s.compression_stiffness = s.shear_stiffness = KB_TENSION; s.bending_stiffness = KB_BEND; s.shrink_min = -KB_EASE; s.vertex_group_mass = 'pin'
    md.collision_settings.distance_min = KB_COLL; md.collision_settings.use_self_collision = False
    md.point_cache.frame_start, md.point_cache.frame_end = 1, KB_FRAMES
    for f in range(1, KB_FRAMES + 1): sc.frame_set(f)
    R, _ = grab(cl); b.data.objects.remove(cl); b.data.objects.remove(body); return R

def bake(low, high, others, kind):
    b = bl(); sc = b.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = KB_SAMPLES[kind]; sc.cycles.use_denoising = False
    if not sc.world: sc.world = b.data.worlds.new('w')
    sc.world.light_settings.distance = KB_AO_DIST
    im = b.data.images.new(kind, KB_SIZE, KB_SIZE, float_buffer=True, is_data=True); im.generated_color = (.5, .5, 1, 1) if kind == 'NORMAL' else (1, 1, 1, 1)
    mt = b.data.materials.new(kind); mt.use_nodes = True; nd = mt.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = im; mt.node_tree.nodes.active = nd
    low.data.materials.clear(); low.data.materials.append(mt); pick(low, high)
    b.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.02, max_ray_distance=.04, margin=KB_MARGIN, use_clear=False, **({'normal_space': 'TANGENT'} if kind == 'NORMAL' else {}))
    a = np.zeros(KB_SIZE * KB_SIZE * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(KB_SIZE, KB_SIZE, 4)[::-1, :, :3]   # Blender's rows run bottom up

def write_uv(a, H, IX, cuv, corners, shared):
    """YDUV file (skin_uv.py): the UV most corners of a vertex use sits on the vertex, the others on copies. A vertex another part also uses keeps
    uv 0 (that part stays off the map): all its kit corners go to copies."""
    qz = np.floor(np.clip(cuv, 0, 1) * Q + .5).astype(int).reshape(-1, 2); per = {}; UV = np.zeros((H['n'], 2), np.uint16); extra, fix = [], []
    for c, u in zip(corners, qz): per.setdefault(int(IX[c]), {}).setdefault(tuple(u.tolist()), []).append(int(c))
    for v, d in sorted(per.items()):
        order = sorted(d, key=lambda u: -len(d[u]))
        if v not in shared: UV[v] = order.pop(0)
        for u in order: fix += [(c, len(extra)) for c in d[u]]; extra.append((v, *u))
    E, X = np.array(extra, np.uint16).reshape(-1, 3), np.array(sorted(fix), np.uint32).reshape(-1, 2)
    hd = {'v': 1, 'pack': 'players.b64.txt', 'n': H['n'], 'ni': H['ni'], 'groups': {nm: [st, c] for st, c, nm in H['groups'] if nm in KIT}, 'q': Q, 'nExtra': len(E), 'nFix': len(X),
          'layout': 'as skin_uv.b64.txt', 'flipY': True, 'src': 'CC0, code-generated by assets/tools/kit_bake.py'}
    hj = json.dumps(hd, separators=(',', ':')).encode(); hj += b' ' * (-(8 + len(hj)) % 4); out = b'YDUV' + struct.pack('<I', len(hj)) + hj + UV.tobytes() + E.tobytes()
    out += b'\0' * (-len(out) % 4) + X.tobytes(); open(a + '/kit_uv.b64.txt', 'w').write(base64.b64encode(out).decode()); print('kit_uv.b64.txt', len(out), 'bytes raw; copies', len(E), 'fixed corners', len(X))

def main(a, proof=None):
    from PIL import Image
    H, P, IX = load_pack(a); W = weights(a, H); corners = np.concatenate([np.arange(st, st + c) for st, c, nm in H['groups'] if nm in KIT]); rest_ = np.setdiff1d(np.arange(H['ni']), corners)
    vs = np.unique(IX[corners]); loc = np.zeros(H['n'], int); loc[vs] = np.arange(len(vs)); F = loc[IX[corners]].reshape(-1, 3); Pk, Wk = P[vs], W[vs]
    pants = np.concatenate([np.full(c // 3, nm == 'pants') for st, c, nm in H['groups'] if nm in KIT])
    b = bl(); b.ops.wm.read_factory_settings(use_empty=True)
    lab, seam = charts(Pk, F, Wk, H, pants); uv = unwrap(Pk, F, seam); print('charts', np.bincount(lab).tolist(), 'faces; seam edges', len(seam))
    write_uv(a, H, IX, uv, corners, set(IX[rest_].tolist()))
    S, Fs = subdivide(Pk, F); A = averager(len(S), Fs); cnt = {}
    for f in Fs:
        for k in range(len(f)): e = tuple(sorted((f[k], f[(k + 1) % len(f)]))); cnt[e] = cnt.get(e, 0) + 1
    pin = sorted({i for e, c in cnt.items() if c == 1 for i in e}); h = np.zeros(len(S))
    for name, (w, turns) in KB_POSES.items():
        St, _ = subdivide(pose(Pk, Wk, H, turns), F); d = settle(S, St, Fs, pin) - St; lo = d.copy()
        for _ in range(KB_HP_ITERS): lo = A @ lo
        hp = ((d - lo) * vnorm(St, Fs)).sum(1); h += w * hp; print(name, 'fold height mm: p5 %.1f p95 %.1f max %.1f; sim move p95 %.1f' % (*np.percentile(hp * 1e3, [5, 95]), np.abs(hp).max() * 1e3, np.percentile(np.linalg.norm(d, axis=1), 95) * 1e3))
    for _ in range(KB_LP_ITERS): h = A @ h
    h = KB_CAP * np.tanh(h / KB_CAP); h[pin] = 0
    high = mesh('high', S + vnorm(S, Fs) * h[:, None], Fs); m = high.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 1
    low = mesh('low', Pk, F, uv); others = mesh('others', P, IX[rest_].reshape(-1, 3))
    nm, ao = bake(low, high, others, 'NORMAL'), bake(low, high, others, 'AO')
    k = np.clip((nm[:, :, 2:] * 2 - 1 - KB_STEEP[0]) / (KB_STEEP[1] - KB_STEEP[0]), 0, 1); img = np.dstack([.5 + (nm[:, :, :2] - .5) * k, ao[:, :, 0]]); img[-KB_MARGIN // 2:, :KB_MARGIN // 2] = (.5, .5, 1)   # texel at uv (0, 0) = no fold, open: what every vertex off the kit reads
    im = Image.fromarray(np.floor(np.clip(img, 0, 1) * 255 + .5).astype(np.uint8)); im.save(a + '/tex/kit_folds.webp', quality=KB_WEBP_Q, method=6)
    back = np.asarray(Image.open(a + '/tex/kit_folds.webp').convert('RGB'), float) / 255; print('kit_folds.webp', __import__('os').path.getsize(a + '/tex/kit_folds.webp'), 'bytes; rms error per channel', np.sqrt(((back - img) ** 2).mean((0, 1))).round(4).tolist())
    if proof: im.save(proof + '/kit_folds.png'); np.savez(proof + '/kit_bake.npz', S=S, h=h, uv=uv, lab=lab, nm=nm, ao=ao); b.ops.wm.save_as_mainfile(filepath=proof + '/kit_bake.blend')

if __name__ == '__main__': main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
