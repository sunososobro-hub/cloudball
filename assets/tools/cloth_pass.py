"""#1421 part 22 (A): a Blender cloth pass on the jersey torso (part 23: and on each pant leg), used by build_players.py after bridge() / drape().
The jersey faces are simulated as cloth over the skin (collision), pinned at the shoulder band, the tuck at the belt
and every open edge (collar, armholes), with a small negative shrink so the fabric is a little bigger than the body
and settles into soft hangs and folds. The settled shape is written back push-out only (never into the body) and
capped, so every pose, mocap clip and rig user keeps working: same vertices, same weights, same faces.
Needs `pip install bpy` (5.3). Deterministic up to float noise (fixed frame count, no self collision)."""
import numpy as np

GRAVITY = 9.81             # m/s^2, along -y (body space is y-up)
CLOTH_FRAMES = 30          # Frames simulated (24 fps): long enough to settle, short enough to stay near the drape
CLOTH_SHRINK = -.035       # Fabric is this share bigger than the body it covers (negative shrink = looser)
CLOTH_MASS = .25           # kg per vertex group unit (Blender cloth mass): light jersey knit
CLOTH_TENSION = 8.         # Stretch stiffness: soft knit
CLOTH_BEND = .15           # Bending stiffness: drapes, does not stand
CLOTH_COLL = .004          # Collision distance to the skin (m)
CLOTH_PIN_BAND = .035      # Vertices within this of the top band / the tuck are pinned (m)
CLOTH_MAX_OUT = .03        # Cap on the outward move (m)
# #1421 part 23: pant legs through the same pass. Pinned at the hip band (pants meet the belt and the other leg) and the
# hem band (gathered into the sock), so the leg between hangs loose around the thigh and the knee.
LEG_CLOTH_SHRINK = -.035   # Same share as the jersey; at -.05 the leg pinned at both ends starts to buckle upward
LEG_COLL_IN = .005         # Pants collider = the leg's start shape sunk this far along the normals (m)
LEG_CLOTH_MAX_OUT = .025   # Soft cap on the outward move for the pants (m, tanh: no flat plateau); legs must not meet

def cloth_settle(Ps, skinP, faces, idx, ax, y_top, y_lo, shrink=CLOTH_SHRINK, max_out=CLOTH_MAX_OUT, soft=False):
    """Ps: cloth positions (changed in place); skinP: body positions for collision; faces: all body faces (vertex
    lists); idx: the garment piece vertices; ax = (x, z) of the piece axis, or ax(y) -> (x, z) (a pant leg follows
    the thigh -> knee line); y_top / y_lo: pinned top band / bottom band (jersey: drape top / tuck; pants: hip / hem).
    soft: the cap is max_out * tanh(move / max_out) instead of a clip (no flat plateau where many vertices hit it)."""
    import bpy, bmesh
    sel = set(int(i) for i in idx)
    cf = [f for f in faces if all(i in sel for i in f)]
    if not cf: return 0.
    vs = sorted({i for f in cf for i in f}); loc = {v: k for k, v in enumerate(vs)}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, CLOTH_FRAMES
    sc.gravity = (0., -GRAVITY, 0.)   # Our meshes are y-up; Blender's default pulls along -z (backwards here, part 22 bug)
    def mk(name, P, F):
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in P], [], F); me.update()
        ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
    body = mk('skin', skinP, [list(f) for f in faces])
    m = body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = CLOTH_COLL
    cl = mk('cloth', Ps[vs], [[loc[i] for i in f] for f in cf])
    # Pins: shoulder band, tuck, open edges (they meet the collar, the sleeves and the belt: seams must not split)
    edge = {}
    for f in cf:
        for a in range(len(f)):
            e = tuple(sorted((f[a], f[(a + 1) % len(f)]))); edge[e] = edge.get(e, 0) + 1
    border = {i for e, c in edge.items() if c == 1 for i in e}
    pin = [loc[i] for i in vs if i in border or Ps[i, 1] > y_top - CLOTH_PIN_BAND or Ps[i, 1] < y_lo + CLOTH_PIN_BAND]
    g = cl.vertex_groups.new(name='pin'); g.add(pin, 1., 'REPLACE')
    md = cl.modifiers.new('cloth', 'CLOTH'); s = md.settings
    s.quality = 8; s.mass = CLOTH_MASS; s.tension_stiffness = s.compression_stiffness = CLOTH_TENSION
    s.shear_stiffness = CLOTH_TENSION; s.bending_stiffness = CLOTH_BEND; s.shrink_min = shrink
    s.vertex_group_mass = 'pin'
    md.collision_settings.distance_min = CLOTH_COLL; md.collision_settings.use_self_collision = False
    md.point_cache.frame_start, md.point_cache.frame_end = 1, CLOTH_FRAMES
    for fr in range(1, CLOTH_FRAMES + 1): sc.frame_set(fr)
    ev = cl.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    R = np.array([tuple(v.co) for v in ev.vertices]); cl.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    # Write back push-out only, radial from the piece axis, capped
    Q = Ps[vs]; c = np.array([ax(y) for y in Q[:, 1]]) if callable(ax) else np.array(ax)
    d0 = Q[:, [0, 2]] - c; r0 = np.hypot(d0[:, 0], d0[:, 1])
    d1 = R[:, [0, 2]] - c; r1 = np.hypot(d1[:, 0], d1[:, 1])
    out = np.maximum(r1 - r0, 0); out = max_out * np.tanh(out / max_out) if soft else np.minimum(out, max_out); s_ = (r0 + out) / np.maximum(r0, 1e-9)
    c = c.reshape(-1, 2)
    Ps[vs, 0] = c[:, 0] + d0[:, 0] * s_; Ps[vs, 2] = c[:, 1] + d0[:, 1] * s_
    return float(out.max())
