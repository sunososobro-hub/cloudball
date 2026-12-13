"""#1678 part 2 (F) + part 3 (B): the jersey torso, and in part 3 the two pant legs, as loose garments, done on the packed body (assets/players.b64.txt) so it needs no MakeHuman clone.
build_players.py leaves the jersey following the torso's V taper down to a tight tuck. Here, per build:
  1. pattern: the torso piece falls almost straight from its widest point (chest, shoulder blades, under the arms) and only turns in over
     the last few centimetres above the belt, where it is tucked (the blouse over the belt);
  2. cloth: that pattern, cut a little bigger, is settled by Blender's cloth sim (cloth_pass.cloth_settle) over the old surface as the
     body, pinned at the shoulder band and at its seams (belt line, armholes, collar) only, so the spare cloth sags onto the belt;
  3. write-back into the pack's positions: out past the pattern (soft cap) and back in toward the body where the cloth folded, never closer
     than G_KEEP_OFF to the old surface. The folds are shape, so the torso's entries in cloth_folds.b64.txt (the old sim's bump) are cleared.
Same vertices, weights, faces and header fields; the header gains `garment` (the constants used), and a pack that has it is refused:
always start from build_players.py's output. Then rerun kit_ao.py.
Part 3: each pant leg is the same recipe around its own thigh -> knee -> ankle line (cloth_settle takes the axis as a function of height): the pants
fall from the thigh with a gentle taper (G_LEG_SLOPE) instead of following the calf, and pouch over the hem (G_BLOUSE_H above the seam).
Part 4 (#1678): the two jersey sleeves (jersey vertices whose strongest old bone group is the shoulder), around the shoulder -> elbow line (the arm hangs
about 40 deg off vertical, so the slices are taken across that line, not across y): a straight fall from just under the shoulder cap (G_SLEEVE_SLOPE) and a
pouch over the cuff (G_BLOUSE_H above the cuff seam), settled by the same cloth sim with ('line', shoulder, elbow) as the axis.
Part 5 (#1678): cloth thickness at the cuffs and the collar. Their seams stay on the skin, so the cloth used to run onto the arm / neck with no
edge. Now the first ring of free cloth vertices next to the cuff seam and the collar seam stands at least G_HEM_LIP off the old surface (along its
normal) and the second ring half of it, after the sim: the trim strip between the seam and that ring becomes the hem's edge (a lip), no new faces.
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
G_LEG_SLOPE = .02      # Pant legs: max inward run per metre of drop (the thigh -> knee taper of the body is about .1)
G_LEG_TOP = .0         # A leg's fall starts at its highest vertex
G_LEG_RING = .45       # Seam vertices of a leg lower than this (m) are the hem
G_KEEP_OFF = .004      # A fold's valley stays this far outside the old surface (m)
G_SLEEVE_SLOPE = .02   # Sleeves: max inward run per metre along the arm
G_SLEEVE_TOP = .04     # A sleeve's fall starts this far along the arm below its highest point (the cap stays as it was)
G_SLEEVE_RING = .02    # Seam vertices of a sleeve this close to its far end (m) are the cuff (the armhole is at the other end)
G_HEM_LIP = .005       # Cuff / collar: the first cloth ring off the seam stands this far off the old surface (m): G_KEEP_OFF + ~1 mm of doubled hem
G_COLLAR_W = .12       # Collar seam: jersey / skin seam vertices above the fall's top within this half width (the neck opening; the armholes are wider)
SLEEVE_BONES = {'L': 'shL', 'R': 'shR'}
LEG_BONES = {'L': ('thL', 'knL'), 'R': ('thR', 'knR')}
PIECE_BONES = ('spine', 'pelvis')   # Old 16-bone groups whose jersey vertices are the torso piece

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

def pattern(P, idx, free, ax, y_top, ring, slope=None):
    """Radial push-out of the free piece vertices to the straight-fall profile: per angle bin, walking down from y_top, the radius may
    shrink by at most G_SLOPE per metre; the push fades to 0 at the belt line over G_BLOUSE_H. ring = bool over idx: the belt-line seam
    (it dips in front on the power / heavy builds, so its height is taken per angle). Returns the new positions of idx."""
    slope = G_SLOPE if slope is None else slope
    Q = P[idx]; A = np.array(ax(Q[:, 1])).T if callable(ax) else np.tile(np.array(ax, float), (len(Q), 1)); d = Q[:, [0, 2]] - A; r = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0])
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
    w = np.clip((Q[:, 1] - y_belt) / G_BLOUSE_H, 0, 1); w = w * w * (3 - 2 * w) * np.clip((y_top - Q[:, 1]) / .03, 0, 1) * free
    out = np.minimum(np.maximum(tgt - r, 0) * w, G_PATTERN_MAX); s = (r + out) / np.maximum(r, 1e-9)
    R = Q.copy(); R[:, 0] = A[:, 0] + d[:, 0] * s; R[:, 2] = A[:, 1] + d[:, 1] * s; return R

def sleeve_pattern(P, idx, free, sh, el, ring):
    """pattern() for a sleeve: slices across the shoulder -> elbow line (s = distance down the arm from the sleeve's start), 1 cm each. ring = bool over idx: the cuff seam."""
    Q = P[idx]; u = (el - sh) / np.linalg.norm(el - sh); s = (Q - sh) @ u; f = sh + np.outer(s, u); d = Q - f; r = np.linalg.norm(d, axis=1)
    e1 = np.array([1., 0, 0]) - u[0] * u; e1 /= np.linalg.norm(e1); e2 = np.cross(u, e1); a = np.arctan2(d @ e2, d @ e1)
    b = np.floor((a + np.pi) / (2 * np.pi) * G_BINS).astype(int) % G_BINS; s_top = s.min() + G_SLEEVE_TOP
    sb = np.array([s[ring & (b == j)].mean() if (ring & (b == j)).any() else np.nan for j in range(G_BINS)]); ok = ~np.isnan(sb)
    sb[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), sb[ok], period=G_BINS); s_cuff = sb[b]
    ss = np.arange(s_top, s.max() + 1e-9, .01); prof = np.zeros((len(ss), G_BINS))
    for k, y in enumerate(ss):
        m = np.abs(s - y) < .012
        for j in range(G_BINS): prof[k, j] = r[m & (b == j)].max() if (m & (b == j)).any() else 0
    for k in range(len(ss)):
        z = prof[k] == 0
        if z.any() and (~z).any(): prof[k, z] = np.interp(np.flatnonzero(z), np.flatnonzero(~z), prof[k, ~z], period=G_BINS)
    fall = prof.copy()
    for k in range(1, len(ss)): fall[k] = np.maximum(prof[k], fall[k - 1] - G_SLEEVE_SLOPE * .01)
    for _ in range(G_SMOOTH): fall = (np.roll(fall, 1, 1) + 2 * fall + np.roll(fall, -1, 1)) / 4
    k = np.clip((s - s_top) / .01, 0, len(ss) - 1); k0 = np.floor(k).astype(int); k1 = np.minimum(k0 + 1, len(ss) - 1); t = k - k0
    fb = (a + np.pi) / (2 * np.pi) * G_BINS - .5; b0 = np.floor(fb).astype(int) % G_BINS; b1 = (b0 + 1) % G_BINS; u_ = fb - np.floor(fb)
    tgt = (fall[k0, b0] * (1 - u_) + fall[k0, b1] * u_) * (1 - t) + (fall[k1, b0] * (1 - u_) + fall[k1, b1] * u_) * t
    w = np.clip((s_cuff - s) / G_BLOUSE_H, 0, 1); w = w * w * (3 - 2 * w) * np.clip((s - s_top) / .03, 0, 1) * free
    out = np.minimum(np.maximum(tgt - r, 0) * w, G_PATTERN_MAX); sc = (r + out) / np.maximum(r, 1e-9)
    return f + d * sc[:, None]

def main(assets, src):
    H, Pq, D, tail = unpack(open(src).read())
    if 'garment' in H: sys.exit('this pack already went through garment_pass.py: start from the build_players.py / pack_players.py output (--from)')
    n, lo, ps, ds = H['n'], np.array(H['lo']), np.array(H['ps']), H['ds']
    JI = np.frombuffer(tail, np.uint8, n * 4).reshape(n, 4); W = np.frombuffer(tail, np.uint8, n * 4, n * 4).reshape(n, 4)
    IX = np.frombuffer(tail, np.uint16, H['ni'], n * 8).astype(np.int64); F = IX.reshape(-1, 3); faces = [list(map(int, f)) for f in F]
    g = np.array(H['group']); w16 = np.zeros((n, 16))
    for k in range(4): np.add.at(w16, (np.arange(n), g[JI[:, k]]), W[:, k])
    jer = np.zeros(n, bool)
    for st, c, nm in H['groups']:
        if nm == 'jersey': jer[IX[st:st + c]] = True
    tors = np.flatnonzero(jer & np.isin(w16.argmax(1), [H['bones'].index(b) for b in PIECE_BONES]))
    sel = set(map(int, tors)); edge = {}
    for f in faces:
        if all(i in sel for i in f):
            for a in range(3): e = tuple(sorted((f[a], f[(a + 1) % 3]))); edge[e] = edge.get(e, 0) + 1
    # Seams stay where they are: open edges of the piece, and every vertex another part also uses (belt, skin; a belt triangle lying
    # wholly on the seam ring would otherwise count as cloth and free one of its vertices)
    jf = np.zeros(len(F), bool)
    for st, c, nm in H['groups']:
        if nm == 'jersey': jf[st // 3:(st + c) // 3] = True
    border = {i for e, c in edge.items() if c == 1 for i in e} | (set(map(int, F[~jf].ravel())) & sel)
    free = np.array([i not in border for i in tors], float)
    J = H['joints']; ax = (0., J['spine'][2]); y_top = (J['shL'][1] + J['shR'][1]) / 2 - G_TOP
    # Part 5: the collar seam = torso vertices another (non-jersey) part also uses, above the fall's top (the belt line is far below)
    # (most of the collar band is neck-weighted jersey, outside every piece: its lip vertices are moved by the lip alone)
    oth = np.zeros(n, bool); oth[F[~jf].ravel()] = True; Py = lo[1] + Pq[:, 1] * ps[1]; Px = lo[0] + Pq[:, 0] * ps[0]
    hem_rings = [np.flatnonzero(jer & oth & (Py > y_top) & (np.abs(Px) < G_COLLAR_W))]
    # Part 3: the pant legs, one piece per leg (pants vertices whose strongest old bone group is the thigh or the knee)
    pan = np.zeros(n, bool)
    for st, c, nm in H['groups']:
        if nm == 'pants': pan[IX[st:st + c]] = True
    pf = np.zeros(len(F), bool)
    for st, c, nm in H['groups']:
        if nm == 'pants': pf[st // 3:(st + c) // 3] = True
    pieces = [('torso', tors, free, ax, y_top, None, None, G_SLOPE)]
    allb = set(border); P0 = lo + Pq * ps
    for side, bn in LEG_BONES.items():
        leg = np.flatnonzero(pan & np.isin(w16.argmax(1), [H['bones'].index(b) for b in bn])); ls = set(map(int, leg)); ledge = {}
        for f in faces:
            if all(i in ls for i in f):
                for a in range(3): e = tuple(sorted((f[a], f[(a + 1) % 3]))); ledge[e] = ledge.get(e, 0) + 1
        lb = {i for e, c in ledge.items() if c == 1 for i in e} | (set(map(int, F[~pf].ravel())) & ls); allb |= lb
        th, kn, ft = (np.array(J[b + side]) for b in ('th', 'kn', 'ft'))
        axf = lambda y, th=th, kn=kn, ft=ft: (np.interp(y, [ft[1], kn[1], th[1]], [ft[0], kn[0], th[0]]), np.interp(y, [ft[1], kn[1], th[1]], [ft[2], kn[2], th[2]]))
        lfree = np.array([i not in lb for i in leg], float); ltop = P0[leg, 1].max() + G_LEG_TOP
        pieces.append(('leg' + side, leg, lfree, axf, ltop, (lfree == 0) & (P0[leg, 1] < G_LEG_RING), ltop, G_LEG_SLOPE))
    for side, bn in SLEEVE_BONES.items():
        sl = np.flatnonzero(jer & (w16.argmax(1) == H['bones'].index(bn))); ss_ = set(map(int, sl)); sedge = {}
        for f in faces:
            if all(i in ss_ for i in f):
                for a in range(3): e = tuple(sorted((f[a], f[(a + 1) % 3]))); sedge[e] = sedge.get(e, 0) + 1
        sb_ = {i for e, c in sedge.items() if c == 1 for i in e} | (set(map(int, F[~jf].ravel())) & ss_); allb |= sb_
        sh, el = np.array(J['sh' + side]), np.array(J['el' + side]); u = (el - sh) / np.linalg.norm(el - sh); sfar = ((P0[sl] - sh) @ u).max()
        sfree = np.array([i not in sb_ for i in sl], float); sring = (sfree == 0) & (((P0[sl] - sh) @ u) > sfar - G_SLEEVE_RING)
        pieces.append(('sleeve' + side, sl, sfree, ('line', sh, el), None, sring, None, None)); hem_rings.append(sl[sring])
    fixed = np.array(sorted(allb)); nb = [set() for _ in range(n)]
    for f in faces:
        for a in f: nb[a].update(f)
    lip1, lip2 = set(), set(); cloth = (set(map(int, np.concatenate([p[1] for p in pieces]))) | set(map(int, np.flatnonzero(jer & ~oth)))) - allb
    for rg in hem_rings:
        r1 = {j for i in rg for j in nb[int(i)] if j in cloth}; lip1 |= r1; lip2 |= {j for i in r1 for j in nb[i] if j in cloth} - r1
    lip2 -= lip1; lip1, lip2 = np.array(sorted(lip1), int), np.array(sorted(lip2), int)
    moved = np.unique(np.concatenate([p[1] for p in pieces] + [lip1, lip2])); bump = np.concatenate([p[1] for p in pieces if not p[0].startswith('sleeve')])
    builds = [P0] + [P0 + d * ds for d in D]; new = []
    for kind, P in zip(H['kinds'], builds):
        Ps = P.copy(); N = vnormals(P, F)
        for name, idx, fr, axp, ytop, ring, _, slope in pieces:
            if ring is None: ring = (fr == 0) & (P[idx, 1] < ytop - G_RING_BELOW)
            Ps[idx] = sleeve_pattern(P, idx, fr, axp[1], axp[2], ring) if isinstance(axp, tuple) and axp[0] == 'line' else pattern(P, idx, fr, axp, ytop, ring, slope); pat = np.linalg.norm(Ps[idx] - P[idx], axis=1).max()
            body = P.copy(); body[idx] -= N[idx] * G_COLL_IN
            room = np.zeros(n); room[idx] = np.maximum(np.linalg.norm(Ps[idx] - P[idx], axis=1) - G_KEEP_OFF, 0)   # folds may dip back toward the body, never into it
            sim = cloth_settle(Ps, body, faces, idx, axp, ytop, None, G_SHRINK, G_SIM_MAX, True, frames=G_FRAMES, in_max=room)
            Ps[fixed] = P[fixed]
            print(kind, name, 'pattern max %.1f mm, sim max %.1f mm, moved > 5 mm: %d of %d' % (pat * 1e3, sim * 1e3, (np.linalg.norm(Ps[idx] - P[idx], axis=1) > .005).sum(), len(idx)))
        for ix, h in ((lip1, G_HEM_LIP), (lip2, G_HEM_LIP / 2)):   # part 5: the hem lip (push-out only, along the old normal)
            out = ((Ps[ix] - P[ix]) * N[ix]).sum(1); Ps[ix] += N[ix] * np.maximum(h - out, 0)[:, None]
        print(kind, 'hem lip: %d + %d vertices on %d seam vertices (collar + cuffs)' % (len(lip1), len(lip2), sum(len(r) for r in hem_rings)))
        new.append(Ps)
    tors = moved; full = P0.copy(); full[tors] = new[0][tors]
    for k in range(3):   # an axis the looser jersey outgrows (the back of the jersey was the pack's z minimum) gets a new range: all of it is requantised, < 4 um
        if full[:, k].min() < lo[k] or full[:, k].max() > lo[k] + 65535 * ps[k]:
            lo[k] = full[:, k].min(); ps[k] = (full[:, k].max() - lo[k]) / 65535; Pq[:, k] = np.floor((full[:, k] - lo[k]) / ps[k] + .5).astype(np.uint16)
    Pq[tors] = np.floor((full[tors] - lo) / ps + .5).astype(np.uint16); base = lo + Pq[tors] * ps; H['lo'], H['ps'] = lo.tolist(), ps.tolist()
    for d, Pk in zip(D, new[1:]):
        v = np.floor((Pk[tors] - base) / ds + .5); assert np.abs(v).max() < 32767; d[tors] = v.astype(np.int16)
    H['garment'] = {'v': 4, 'piece': 'jersey torso + sleeves + pant legs + hem lip', 'hemLip': G_HEM_LIP, 'sleeveSlope': G_SLEEVE_SLOPE, 'legSlope': G_LEG_SLOPE, 'slope': G_SLOPE, 'blouse': G_BLOUSE_H, 'shrink': G_SHRINK, 'frames': G_FRAMES}
    open(assets + '/players.b64.txt', 'w').write(repack(H, Pq, D, tail))
    # The torso's old fold heights belonged to the old shape, and this sim's folds are in the shape itself (in_max): its bump channel is
    # cleared (at this vertex spacing a centimetre-deep bump only shows facets); every other vertex keeps its value
    fp = assets + '/cloth_folds.b64.txt'; fr = bytearray(base64.b64decode(open(fp).read().strip())); assert fr[:4] == b'CBF1' and struct.unpack_from('<I', fr, 4)[0] == n
    h = np.frombuffer(bytes(fr[12:]), np.int8).copy(); h[bump] = 0   # the sleeves keep theirs (part 24's sim bump: the only fold heights left in the file, cloth_folds.check.mjs needs some); their shape got only the straight fall + cuff pouch
    open(fp, 'w').write(base64.b64encode(bytes(fr[:12]) + h.tobytes()).decode())
    print('players.b64.txt + cloth_folds.b64.txt written;', len(tors), 'vertices (torso + sleeves + legs),', len(fixed), 'on seams')

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--from']; main(a[0], a[1] if '--from' in sys.argv else a[0] + '/players.b64.txt')
