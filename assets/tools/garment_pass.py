"""#1678 part 2 (F): the jersey torso as a loose garment (part 3, C: and each pant leg, see LEG_*), done on the packed body (assets/players.b64.txt) so it needs no MakeHuman clone.
build_players.py leaves the jersey following the torso's V taper down to a tight tuck. Here, per build:
  1. pattern: the torso piece falls almost straight from its widest point (chest, shoulder blades, under the arms) and only turns in over
     the last few centimetres above the belt, where it is tucked (the blouse over the belt);
  2. cloth: that pattern, cut a little bigger, is settled by Blender's cloth sim (cloth_pass.cloth_settle) over the old surface as the
     body, pinned at the shoulder band and at its seams (belt line, armholes, collar) only, so the spare cloth sags onto the belt;
  3. write-back into the pack's positions: out past the pattern (soft cap) and back in toward the body where the cloth folded, never closer
     than G_KEEP_OFF to the old surface. The folds are shape, so the torso's entries in cloth_folds.b64.txt (the old sim's bump) are cleared.
Same vertices, weights, faces and header fields; the header gains `garment` (the constants used), and a pack that has it is refused:
always start from build_players.py's output. Then rerun kit_ao.py.
Part 3: each pant leg (pants vertices led by the thigh / knee bones) gets the same pattern + cloth + write-back around build_players'
thigh -> knee line: it falls from above the knee instead of hugging the calf and pouches over the elastic hem it is gathered into
(the sock seam), the way a baseball pant blouses over the stirrup sock.
Usage: python3 garment_pass.py <assets folder> --from <players.b64.txt as build_players.py / pack_players.py wrote it>   (needs `pip install bpy`)"""
import sys, json, base64, struct, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from cloth_pass import cloth_settle

G_BINS = 48            # Angle bins around the torso axis
G_TOP = .1             # The widest point is searched down to this far below the shoulder joints (armpit level), as build_players DRAPE_TOP
G_SLOPE = .10          # Max inward run per metre of drop below the widest point (build_players used .12: the body's taper showed)
G_SMOOTH = 2           # 1-2-1 passes over the bin profile
G_BLOUSE_H = .06       # The fall turns in to the belt line over this height (m): the blouse over the belt
G_PATTERN_MAX = .03    # Cap on the pattern's push-out (m): a jersey, not a poncho
G_COLL_IN = .005       # Body under the cloth = the old surface sunk this far along its normals (m), as cloth_pass LEG_COLL_IN
G_SHRINK = -.05        # The cloth is cut this share bigger than the pattern (spare length is what sags onto the belt)
G_FRAMES = 45          # Sim frames (24 fps)
G_SIM_MAX = .008       # Soft cap on the sim's own push-out past the pattern (m)
G_RING_BELOW = .12     # Seam vertices this far below y_top or lower are the belt line (the armholes and the collar are above)
G_KEEP_OFF = .004      # A fold's valley stays this far outside the old surface (m)
PIECE_BONES = ('spine', 'pelvis')   # Old 16-bone groups whose jersey vertices are the torso piece
# Part 3: pant legs. Look constants read off the before/after sheet like the jersey's (the leg's own taper knee -> hem is ~4 cm in radius)
LEG_TOP = .08          # The fall starts this far above the knee joint (m): the thigh above keeps build_players' drape
LEG_SLOPE = .14        # Max inward run per metre of drop (m/m): a pant leg tapers more than a jersey, less than the calf
LEG_BLOUSE_H = .05     # The fall turns in to the hem over this height (m): the pouch over the sock
LEG_PATTERN_MAX = .025 # Cap on the leg pattern's push-out (m); legs must not meet (cloth_pass LEG_CLOTH_MAX_OUT)
LEG_SHRINK = -.035     # Spare cloth share, as cloth_pass LEG_CLOTH_SHRINK (at -.05 a leg pinned at both ends buckles)
LEG_SIM_MAX = .006     # Soft cap on the sim's own push-out past the pattern (m)
LEG_RING_UP = .02      # Seam vertices within this of the lowest pants vertex are the hem (the hip edge is far above)

def unpack(txt):
    raw = bytearray(base64.b64decode(txt.strip())); assert raw[:4] == b'YDPL'
    hl = struct.unpack_from('<I', raw, 4)[0]; H = json.loads(raw[8:8 + hl].decode()); n, o = H['n'], 8 + hl
    Pq = np.frombuffer(raw, np.uint16, n * 3, o).reshape(n, 3).copy(); o += n * 6
    D = [np.frombuffer(raw, np.int16, n * 3, o + k * n * 6).reshape(n, 3).copy() for k in range(len(H['kinds']) - 1)]; o += len(D) * n * 6
    return H, Pq, D, bytes(raw[o:])   # tail = joints, weights, indices: untouched

def repack(H, Pq, D, tail):
    hj = json.dumps(H, separators=(',', ':')).encode()
    while (8 + len(hj)) % 4: hj += b' '
    return base64.b64encode(b'YDPL' + struct.pack('<I', len(hj)) + hj + Pq.tobytes() + b''.join(d.tobytes() for d in D) + tail).decode()

def vnormals(P, F):
    _, inv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)   # material-border copies share a normal
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); acc = np.zeros((inv.max() + 1, 3))
    for k in range(3): np.add.at(acc, inv[F[:, k]], fn)
    N = acc[inv]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def pattern(P, idx, free, ax, y_top, ring, slope=G_SLOPE, blouse=G_BLOUSE_H, pmax=G_PATTERN_MAX):
    """Radial push-out of the free piece vertices to the straight-fall profile: per angle bin, walking down from y_top, the radius may
    shrink by at most G_SLOPE per metre; the push fades to 0 at the belt line over G_BLOUSE_H. ring = bool over idx: the belt-line seam
    (it dips in front on the power / heavy builds, so its height is taken per angle). ax = (x, z) or ax(y) -> (x, z) (a pant leg).
    Returns the new positions of idx."""
    Q = P[idx]; c = np.array([ax(y) for y in Q[:, 1]]) if callable(ax) else np.tile(np.array(ax, float), (len(Q), 1)); d = Q[:, [0, 2]] - c; r = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0])
    b = np.floor((a + np.pi) / (2 * np.pi) * G_BINS).astype(int) % G_BINS; y_min = Q[:, 1].min()
    yb = np.array([Q[ring & (b == j), 1].mean() if (ring & (b == j)).any() else np.nan for j in range(G_BINS)]); ok = ~np.isnan(yb)
    yb[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), yb[ok], period=G_BINS); y_belt = yb[b]
    ys = np.arange(y_top, y_min - 1e-9, -.01); prof = np.zeros((len(ys), G_BINS))
    for k, y in enumerate(ys):   # body radius per 1 cm slice and bin (max over the slice), empty bins filled from the bins beside them
        m = np.abs(Q[:, 1] - y) < .012
        for j in range(G_BINS): prof[k, j] = r[m & (b == j)].max() if (m & (b == j)).any() else 0
    for k in range(len(ys)):
        z = prof[k] == 0
        if z.any() and (~z).any(): prof[k, z] = np.interp(np.flatnonzero(z), np.flatnonzero(~z), prof[k, ~z], period=G_BINS)
    fall = prof.copy()
    for k in range(1, len(ys)): fall[k] = np.maximum(prof[k], fall[k - 1] - slope * .01)
    for _ in range(G_SMOOTH): fall = (np.roll(fall, 1, 1) + 2 * fall + np.roll(fall, -1, 1)) / 4
    k = np.clip((y_top - Q[:, 1]) / .01, 0, len(ys) - 1); k0 = np.floor(k).astype(int); k1 = np.minimum(k0 + 1, len(ys) - 1); t = k - k0
    fb = (a + np.pi) / (2 * np.pi) * G_BINS - .5; b0 = np.floor(fb).astype(int) % G_BINS; b1 = (b0 + 1) % G_BINS; u = fb - np.floor(fb)
    tgt = (fall[k0, b0] * (1 - u) + fall[k0, b1] * u) * (1 - t) + (fall[k1, b0] * (1 - u) + fall[k1, b1] * u) * t
    w = np.clip((Q[:, 1] - y_belt) / blouse, 0, 1); w = w * w * (3 - 2 * w) * np.clip((y_top - Q[:, 1]) / .03, 0, 1) * free
    out = np.minimum(np.maximum(tgt - r, 0) * w, pmax); s = (r + out) / np.maximum(r, 1e-9)
    R = Q.copy(); R[:, 0] = c[:, 0] + d[:, 0] * s; R[:, 2] = c[:, 1] + d[:, 1] * s; return R

def piece(H, IX, F, faces, w16, grp, bones, side=0):
    """Vertices of one garment piece (group grp, strongest old-16 bone in bones, x sign side or 0 = both) and its seam vertices:
    open edges of the piece and every vertex another part also uses (belt, skin, sock; a triangle of another part lying wholly on
    the seam ring would otherwise count as cloth and free one of its vertices)."""
    n = H['n']
    inn = np.zeros(n, bool); gf = np.zeros(len(F), bool)
    for st, c, nm in H['groups']:
        if nm == grp: inn[IX[st:st + c]] = True; gf[st // 3:(st + c) // 3] = True
    m = inn & np.isin(w16.argmax(1), [H['bones'].index(b) for b in bones])
    if side: m &= np.sign(H['_x']) == side
    idx = np.flatnonzero(m); sel = set(map(int, idx)); edge = {}
    for f in faces:
        if all(i in sel for i in f):
            for a in range(3): e = tuple(sorted((f[a], f[(a + 1) % 3]))); edge[e] = edge.get(e, 0) + 1
    border = {i for e, c in edge.items() if c == 1 for i in e} | (set(map(int, F[~gf].ravel())) & sel)
    return idx, np.array(sorted(border)), np.array([i not in border for i in idx], float)

def main(assets, src):
    H, Pq, D, tail = unpack(open(src).read())
    if 'garment' in H: sys.exit('this pack already went through garment_pass.py: start from the build_players.py / pack_players.py output (--from)')
    n, lo, ps, ds = H['n'], np.array(H['lo']), np.array(H['ps']), H['ds']
    JI = np.frombuffer(tail, np.uint8, n * 4).reshape(n, 4); W = np.frombuffer(tail, np.uint8, n * 4, n * 4).reshape(n, 4)
    IX = np.frombuffer(tail, np.uint16, H['ni'], n * 8).astype(np.int64); F = IX.reshape(-1, 3); faces = [list(map(int, f)) for f in F]
    g = np.array(H['group']); w16 = np.zeros((n, 16))
    for k in range(4): np.add.at(w16, (np.arange(n), g[JI[:, k]]), W[:, k])
    P0 = lo + Pq * ps; H['_x'] = P0[:, 0]; J = H['joints']
    tors, fixed, free = piece(H, IX, F, faces, w16, 'jersey', PIECE_BONES)
    y_top = (J['shL'][1] + J['shR'][1]) / 2 - G_TOP
    # (name, vertices, seam vertices, free share, axis, y_top, ring(P) -> bool over the piece, sim body sink, constants)
    pieces = [('jersey torso', tors, fixed, free, (0., J['spine'][2]), y_top, lambda P, i, fr, yt: (fr == 0) & (P[i, 1] < yt - G_RING_BELOW),
               G_SLOPE, G_BLOUSE_H, G_PATTERN_MAX, G_SHRINK, G_SIM_MAX)]
    for sd, sg in (('L', -1), ('R', 1)):
        th, kn = J['th' + sd], J['kn' + sd]
        def lax(y, th=th, kn=kn):   # build_players.py's pant-leg axis: the thigh -> knee line, carried on below the knee
            t = (th[1] - y) / (th[1] - kn[1]); return (th[0] + t * (kn[0] - th[0]), th[2] + t * (kn[2] - th[2]))
        leg, lfix, lfree = piece(H, IX, F, faces, w16, 'pants', ('th' + sd, 'kn' + sd), sg)
        pieces.append(('pant leg ' + sd, leg, lfix, lfree, lax, kn[1] + LEG_TOP,
                       lambda P, i, fr, yt: (fr == 0) & (P[i, 1] < P[i, 1].min() + LEG_RING_UP),
                       LEG_SLOPE, LEG_BLOUSE_H, LEG_PATTERN_MAX, LEG_SHRINK, LEG_SIM_MAX))
    del H['_x']
    builds = [P0] + [P0 + d * ds for d in D]; new = []
    for kind, P in zip(H['kinds'], builds):
        Ps = P.copy(); N = vnormals(P, F)
        for name, idx, fix, fr, ax, yt, ring, slope, blouse, pmax, shrink, smax in pieces:
            Ps[idx] = pattern(P, idx, fr, ax, yt, ring(P, idx, fr, yt), slope, blouse, pmax); pat = np.linalg.norm(Ps[idx] - P[idx], axis=1).max()
            body = P.copy(); body[idx] -= N[idx] * G_COLL_IN
            room = np.zeros(n); room[idx] = np.maximum(np.linalg.norm(Ps[idx] - P[idx], axis=1) - G_KEEP_OFF, 0)   # folds may dip back toward the body, never into it
            sim = cloth_settle(Ps, body, faces, idx, ax, yt, None, shrink, smax, True, frames=G_FRAMES, in_max=room)
            Ps[fix] = P[fix]
            print(kind, name, 'pattern max %.1f mm, sim max %.1f mm, moved > 5 mm: %d of %d' % (pat * 1e3, sim * 1e3, (np.linalg.norm(Ps[idx] - P[idx], axis=1) > .005).sum(), len(idx)))
        new.append(Ps)
    moved = np.concatenate([pc[1] for pc in pieces])
    full = P0.copy(); full[moved] = new[0][moved]
    for k in range(3):   # an axis the looser kit outgrows (the back of the jersey was the pack's z minimum) gets a new range: all of it is requantised, < 4 um
        if full[:, k].min() < lo[k] or full[:, k].max() > lo[k] + 65535 * ps[k]:
            lo[k] = full[:, k].min(); ps[k] = (full[:, k].max() - lo[k]) / 65535; Pq[:, k] = np.floor((full[:, k] - lo[k]) / ps[k] + .5).astype(np.uint16)
    Pq[moved] = np.floor((full[moved] - lo) / ps + .5).astype(np.uint16); base = lo + Pq[moved] * ps; H['lo'], H['ps'] = lo.tolist(), ps.tolist()
    for d, Pk in zip(D, new[1:]):
        v = np.floor((Pk[moved] - base) / ds + .5); assert np.abs(v).max() < 32767; d[moved] = v.astype(np.int16)
    H['garment'] = {'v': 2, 'piece': 'jersey torso', 'slope': G_SLOPE, 'blouse': G_BLOUSE_H, 'shrink': G_SHRINK, 'frames': G_FRAMES,
                    'legs': {'top': LEG_TOP, 'slope': LEG_SLOPE, 'blouse': LEG_BLOUSE_H, 'shrink': LEG_SHRINK}}
    open(assets + '/players.b64.txt', 'w').write(repack(H, Pq, D, tail))
    # The pieces' old fold heights belonged to the old shape, and this sim's folds are in the shape itself (in_max): their bump channel is
    # cleared (at this vertex spacing a centimetre-deep bump only shows facets); every other vertex keeps its value
    fp = assets + '/cloth_folds.b64.txt'; fr = bytearray(base64.b64decode(open(fp).read().strip())); assert fr[:4] == b'CBF1' and struct.unpack_from('<I', fr, 4)[0] == n
    h = np.frombuffer(bytes(fr[12:]), np.int8).copy(); h[moved] = 0
    open(fp, 'w').write(base64.b64encode(bytes(fr[:12]) + h.tobytes()).decode())
    print('players.b64.txt + cloth_folds.b64.txt written;', ', '.join('%s %d vertices (%d on seams)' % (pc[0], len(pc[1]), len(pc[2])) for pc in pieces))

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--from']; main(a[0], a[1] if '--from' in sys.argv else a[0] + '/players.b64.txt')
