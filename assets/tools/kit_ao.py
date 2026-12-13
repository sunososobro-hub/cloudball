"""#1678 part 1 (F): bake the uniform's ambient occlusion per pack vertex -> assets/kit_ao.b64.txt.
The cloth sim's fold heights (cloth_folds.b64.txt) are a bump only: under flat light a crease shows nothing. Here the folds are
put into the shape (vertex moved along its normal by height x KAO_FOLD_GAIN), then every jersey / pants vertex casts short rays
over its hemisphere against the whole body; the share that hit is its occlusion (0 open .. 1 shut). Short rays only (KAO_RANGE),
so the bake holds what stays true in every pose (crease valleys, the blouse over the belt, crotch seam, armpit seam, cuffs) and
not the arm that happens to hang next to the torso in the rest pose. numpy only, deterministic (fixed ray set, no RNG).
Usage: python3 assets/tools/kit_ao.py <assets folder>   (rerun whenever players.b64.txt or cloth_folds.b64.txt is rebuilt)
Format: base64 of 'KAO1', u32 vertex count, then one u8 per vertex (occlusion x 255; 0 off the kit)."""
import sys, json, base64, struct, numpy as np

KAO_RANGE = .06        # Ray length (m): a fold wave is ~3 cm, the belt overhang ~2 cm; an arm at rest is farther than this
KAO_RAYS = 96          # Rays per vertex (cosine-weighted Fibonacci set around the normal)
KAO_BIAS = .0015       # Ray start offset along the normal (m): clears the vertex's own triangles
KAO_FOLD_GAIN = 2.     # Fold heights are put into the shape at the renderer's bump gain (render/cloth_folds.js CLOTH_FOLD_GAIN_DEFAULT)
KAO_SMOOTH = 1         # Neighbour-averaging passes over kit edges (takes the ray-count grain off)
KAO_TRI_PAD = .03      # A triangle is a candidate when its centroid is within KAO_RANGE + this of the vertex (longest edge ~3 cm)
KIT = ('jersey', 'pants')

def load_pack(a):
    raw = base64.b64decode(open(a + '/players.b64.txt').read().strip()); assert raw[:4] == b'YDPL'
    hl = struct.unpack_from('<I', raw, 4)[0]; H = json.loads(raw[8:8 + hl]); n, o = H['n'], 8 + hl
    P = np.array(H['lo']) + np.frombuffer(raw, np.uint16, n * 3, o).reshape(n, 3) * np.array(H['ps'])
    o += n * 6 + (len(H['kinds']) - 1) * n * 6 + n * 8
    return H, P, np.frombuffer(raw, np.uint16, H['ni'], o).astype(np.int64)

def load_folds(a, n):
    try: raw = base64.b64decode(open(a + '/cloth_folds.b64.txt').read().strip())
    except OSError: return np.zeros(n)
    if raw[:4] != b'CBF1' or struct.unpack_from('<I', raw, 4)[0] != n: return np.zeros(n)
    return np.frombuffer(raw, np.int8, n, 12) * struct.unpack_from('<f', raw, 8)[0]

def weld(P, F):
    """The pack splits vertices at material borders: same position = one surface point (normals and neighbours cross the border)."""
    _, inv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)
    return inv, inv[F]

def normals(P, F, inv):
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); acc = np.zeros((inv.max() + 1, 3))
    for k in range(3): np.add.at(acc, inv[F[:, k]], fn)
    N = acc[inv]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def hemi(n):
    """Cosine-weighted directions around +z (Fibonacci spiral): equal weight per ray = the diffuse ambient integral."""
    i = np.arange(n) + .5; r = np.sqrt(i / n); t = i * np.pi * (3 - np.sqrt(5))
    return np.stack([r * np.cos(t), r * np.sin(t), np.sqrt(1 - r * r)], 1)

def frame(nrm):
    a = np.array([1., 0, 0]) if abs(nrm[0]) < .9 else np.array([0, 1., 0])
    t = np.cross(nrm, a); t /= np.linalg.norm(t); return np.stack([t, np.cross(nrm, t), nrm], 1)

def hits(o, D, A, E1, E2):
    """Moller-Trumbore, rays (o, D[r]) against triangles (A, E1, E2): bool per ray, any hit with 0 < t < KAO_RANGE."""
    pv = np.cross(D[:, None, :], E2[None]); det = (E1[None] * pv).sum(2); ok = np.abs(det) > 1e-14
    inv = np.where(ok, 1 / np.where(ok, det, 1), 0); tv = (o - A)[None]
    u = (tv * pv).sum(2) * inv; qv = np.cross(tv, E1[None]); v = (D[:, None, :] * qv).sum(2) * inv; t = (E2[None] * qv).sum(2) * inv
    return (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-5) & (t < KAO_RANGE)).any(1)

def bake(H, P, IX, fold):
    F = IX.reshape(-1, 3); n = H['n']; inv, Fw = weld(P, F)
    kit = np.zeros(n, bool)
    for st, c, nm in H['groups']:
        if nm in KIT: kit[IX[st:st + c]] = True
    Pd = P + normals(P, F, inv) * (fold * KAO_FOLD_GAIN)[:, None]   # folds live on kit vertices only: border copies stay together
    N = normals(Pd, F, inv); A = Pd[F[:, 0]]; E1 = Pd[F[:, 1]] - A; E2 = Pd[F[:, 2]] - A; C = Pd[F].mean(1); R = hemi(KAO_RAYS)
    occ = np.zeros(n); reach = (KAO_RANGE + KAO_TRI_PAD) ** 2
    for v in np.flatnonzero(kit):
        near = ((C - Pd[v]) ** 2).sum(1) < reach; near &= ~(Fw == inv[v]).any(1); m = np.flatnonzero(near)
        if len(m): occ[v] = hits(Pd[v] + N[v] * KAO_BIAS, R @ frame(N[v]).T, A[m], E1[m], E2[m]).mean()
    nb = [set() for _ in range(inv.max() + 1)]   # neighbours over welded points, kit faces only
    for f, fw in zip(F, Fw):
        if kit[f].all():
            for a in fw: nb[a].update(x for x in fw if x != a)
    for _ in range(KAO_SMOOTH):
        w = np.zeros(inv.max() + 1); cnt = np.zeros(inv.max() + 1); np.add.at(w, inv[kit], occ[kit]); np.add.at(cnt, inv[kit], 1)
        w = w / np.maximum(cnt, 1); occ = np.where(kit, [(w[inv[i]] + np.mean([w[j] for j in nb[inv[i]]])) / 2 if nb[inv[i]] else w[inv[i]] for i in range(n)], 0)
    return np.clip(occ, 0, 1), kit

if __name__ == '__main__':
    a = sys.argv[1]; H, P, IX = load_pack(a); occ, kit = bake(H, P, IX, load_folds(a, H['n']))
    q = np.floor(occ * 255 + .5).astype(np.uint8); out = b'KAO1' + struct.pack('<I', H['n']) + q.tobytes()
    open(a + '/kit_ao.b64.txt', 'w').write(base64.b64encode(out).decode())
    k = occ[kit]; print('kit_ao.b64.txt', len(out), 'bytes raw;', int(kit.sum()), 'kit vertices, mean %.3f, p95 %.3f, max %.3f, over .25: %d' % (k.mean(), np.percentile(k, 95), k.max(), (k > .25).sum()))
