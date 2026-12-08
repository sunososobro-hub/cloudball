"""#1421 part 22 (A): a Blender cloth pass on the jersey torso, used by build_players.py after bridge() / drape().
The jersey faces are simulated as cloth over the skin (collision), pinned at the shoulder band, the tuck at the belt
and every open edge (collar, armholes), with a small negative shrink so the fabric is a little bigger than the body
and settles into soft hangs and folds. The settled shape is written back push-out only (never into the body) and
capped, so every pose, mocap clip and rig user keeps working: same vertices, same weights, same faces.
Needs `pip install bpy` (5.3). Deterministic up to float noise (fixed frame count, no self collision)."""
import numpy as np

CLOTH_FRAMES = 30          # Frames simulated (24 fps): long enough to settle, short enough to stay near the drape
CLOTH_SHRINK = -.035       # Fabric is this share bigger than the body it covers (negative shrink = looser)
CLOTH_MASS = .25           # kg per vertex group unit (Blender cloth mass): light jersey knit
CLOTH_TENSION = 8.         # Stretch stiffness: soft knit
CLOTH_BEND = .15           # Bending stiffness: drapes, does not stand
CLOTH_COLL = .004          # Collision distance to the skin (m)
CLOTH_PIN_BAND = .035      # Vertices within this of the top band / the tuck are pinned (m)
CLOTH_MAX_OUT = .03        # Cap on the outward move (m)

def cloth_settle(Ps, skinP, faces, idx, ax, y_top, y_lo):
    """Ps: cloth positions (changed in place); skinP: body positions for collision; faces: all body faces (vertex
    lists); idx: the jersey torso vertices; ax = (x, z) of the torso axis; y_top / y_lo: drape top band / tuck."""
    import bpy, bmesh
    sel = set(int(i) for i in idx)
    cf = [f for f in faces if all(i in sel for i in f)]
    if not cf: return 0.
    vs = sorted({i for f in cf for i in f}); loc = {v: k for k, v in enumerate(vs)}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, CLOTH_FRAMES
    def mk(name, P, F):
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in P], [], F); me.update()
        ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob
    body = mk('skin', skinP, [list(f) for f in faces])
    m = body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = CLOTH_COLL
    cl = mk('jersey', Ps[vs], [[loc[i] for i in f] for f in cf])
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
    s.shear_stiffness = CLOTH_TENSION; s.bending_stiffness = CLOTH_BEND; s.shrink_min = CLOTH_SHRINK
    s.vertex_group_mass = 'pin'
    md.collision_settings.distance_min = CLOTH_COLL; md.collision_settings.use_self_collision = False
    md.point_cache.frame_start, md.point_cache.frame_end = 1, CLOTH_FRAMES
    for fr in range(1, CLOTH_FRAMES + 1): sc.frame_set(fr)
    ev = cl.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    R = np.array([tuple(v.co) for v in ev.vertices]); cl.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    # Write back push-out only, radial from the torso axis, capped
    Q = Ps[vs]; c = np.array(ax)
    d0 = Q[:, [0, 2]] - c; r0 = np.hypot(d0[:, 0], d0[:, 1])
    d1 = R[:, [0, 2]] - c; r1 = np.hypot(d1[:, 0], d1[:, 1])
    out = np.clip(r1 - r0, 0, CLOTH_MAX_OUT); s_ = (r0 + out) / np.maximum(r0, 1e-9)
    Ps[vs, 0] = c[0] + d0[:, 0] * s_; Ps[vs, 2] = c[1] + d0[:, 1] * s_
    return float(out.max())
