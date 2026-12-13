# render/park_looks/bake.py: the ONE rebake script of look B1 (#1056 part 2; owner 2026-11-30 09:02: hybrid, baked static light).
# Builds the static park (wall, poles, stands, roofs, light towers, scoreboard, the field-map ground plane) in Blender from the
# layout that `node render/park_looks/dump_layout.mjs` prints (same numbers park.js builds from), smart-projects a lightmap UV,
# bakes sun shadow + sky AO (Cycles, CPU, lighting only: direct + indirect, no colour) into ONE 1024 px lightmap, and writes
#   render/park_looks/bake/park_b1.glb      geometry, TEXCOORD_0 = world xz over the field-map frame, TEXCOORD_1 = lightmap UV;
#                                           one material per role (ground wall trim stand roof steel board) for look_b1 to replace
#   render/park_looks/bake/park_b1_lm.webp  the lightmap (sRGB-encoded irradiance / ref, grey, < 300 KB)
#   render/park_looks/bake/park_b1.json     {ref, res, samples, roles, ...}: look_b1 multiplies the lightMap by `ref`'s inverse sense
# Usage: pip install bpy pillow numpy   (bpy 5.3 wheel is 427 MB)   then   python3 render/park_looks/bake.py [--res 1024] [--samples 32]
# Deterministic: fixed Cycles seed and layout, so a rerun on the same layout and bpy gives the same files (up to float noise).
import bpy, bmesh, json, math, os, subprocess, sys, argparse
from mathutils import Matrix, Vector
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'bake')
ROLES = ['ground', 'wall', 'trim', 'stand', 'roof', 'steel', 'board', 'seat', 'lamp']
SUN_DIR = (.45, .62, .64)            # look_b1.js SUN_DIR (three.js axes)
SUN_STRENGTH, SKY_RGB, SKY_STRENGTH = 3.0, (.55, .68, .9), .8
LM_MARGIN_PX, LM_ISLAND_MARGIN = 6, .004
ap = argparse.ArgumentParser(); ap.add_argument('--res', type=int, default=1024); ap.add_argument('--samples', type=int, default=32)
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])

L = json.loads(subprocess.check_output(['node', os.path.join(HERE, 'dump_layout.mjs')], text=True))
G = L['ground']
# three.js axes (x right, y up, z toward the stands) -> Blender (x, -z, y); the glTF exporter maps back to y-up.
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
bm = bmesh.new(); mat_of = {}
for i, r in enumerate(ROLES): mat_of[r] = i

def face(pts, role, M):               # pts: three.js-space points, M: three.js-space transform
    vs = [bm.verts.new(C @ (M @ Vector(p))) for p in pts]
    try: f = bm.faces.new(vs)
    except ValueError: return None
    f.material_index = mat_of[role]; return f
def solid(role, M, quads):            # closed solid: faces given, then outward normals
    fs = [face(q, role, M) for q in quads]; fs = [f for f in fs if f]
    # weld the solid's corners first: face() makes fresh verts per quad, and recalc_face_normals only orients faces that share edges
    # (unwelded, every quad kept its hand-written winding and about half faced into the solid: they baked to 0, hence the LM_FLOOR).
    bmesh.ops.remove_doubles(bm, verts=list({v for f in fs if f.is_valid for v in f.verts}), dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in fs if f.is_valid])
def box(role, M, sx, sy, sz):
    x, y, z = sx / 2, sy / 2, sz / 2; p = [(sx_, sy_, sz_) for sx_ in (-x, x) for sy_ in (-y, y) for sz_ in (-z, z)]
    q = lambda *i: [p[k] for k in i]
    solid(role, M, [q(0, 1, 3, 2), q(4, 6, 7, 5), q(0, 4, 5, 1), q(2, 3, 7, 6), q(0, 2, 6, 4), q(1, 5, 7, 3)])
def cyl(role, M, r0, r1, h, n=8, y0=0.):      # r0 at the foot, r1 at the top; axis +y from y0
    a = [2 * math.pi * k / n for k in range(n)]; lo = [(r0 * math.cos(t), y0, r0 * math.sin(t)) for t in a]; hi = [(r1 * math.cos(t), y0 + h, r1 * math.sin(t)) for t in a]
    solid(role, M, [[lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]] for k in range(n)] + [lo[::-1], hi])
def prism(role, M, prof, x0, x1):             # profile (z, y) points extruded along x; non-convex profile -> n-gon caps
    P = lambda x: [(x, y, z) for z, y in prof]
    n = len(prof); a, b = P(x0), P(x1)
    solid(role, M, [[a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]] for k in range(n)] + [a[::-1], b])
def arc_wall(role, r, h, t=.3):               # open arc of the wall (135..225 deg of the three.js cylinder), t thick, closed solid
    n = 48; th = [math.pi * .75 + math.pi / 2 * k / n for k in range(n + 1)]
    ring = lambda rr, y: [(rr * math.sin(a), y, rr * math.cos(a)) for a in th]
    o0, o1, i0, i1 = ring(r + t / 2, 0), ring(r + t / 2, h), ring(r - t / 2, 0), ring(r - t / 2, h); I = Matrix.Identity(4)
    qs = [[o0[k], o0[k + 1], o1[k + 1], o1[k]] for k in range(n)] + [[i0[k + 1], i0[k], i1[k], i1[k + 1]] for k in range(n)]
    qs += [[i1[k], i1[k + 1], o1[k + 1], o1[k]] for k in range(n)] + [[o0[k], o0[k + 1], i0[k + 1], i0[k]] for k in range(n)]
    qs += [[o0[0], o1[0], i1[0], i0[0]], [o0[n], i0[n], i1[n], o1[n]]]
    solid(role, I, qs)

I4 = Matrix.Identity(4); T = lambda x, y, z: Matrix.Translation((x, y, z)); RY = lambda a: Matrix.Rotation(a, 4, 'Y'); RX = lambda a: Matrix.Rotation(a, 4, 'X')
face([(G['x0'], 0, G['z0'] + G['h']), (G['x0'] + G['w'], 0, G['z0'] + G['h']), (G['x0'] + G['w'], 0, G['z0']), (G['x0'], 0, G['z0'])], 'ground', I4)  # up normal
arc_wall('wall', L['wallR'], L['wallH'])
for s in (-1, 1): cyl('trim', T(s * L['wallR'] * math.sqrt(.5), 0, -L['wallR'] * math.sqrt(.5)), .18, .18, L['poleH'])
nw, nh, nz = L['net']
for x in (-nw / 2, -nw / 6, nw / 6, nw / 2): cyl('steel', T(x, 0, nz + .05), .09, .09, nh)   # the net itself is transparent: poles only
R = L['rows']
EXT = []     # extra faces (blender-space pts, role, probe point): seats, rails, truss, lamps. They are not baked: after the bake each takes the
             # lightmap UV of the baked surface nearest its probe (one texel per seat), so the lightmap stays ONE image and its islands do not multiply.
def ext_face(pts, role, probe): EXT.append(([tuple(C @ Vector(p)) for p in pts], role, tuple(C @ Vector(probe))))
def ext_box(role, M, sx, sy, sz, probe):      # M: three.js-space transform, box centred on the origin, 6 faces
    x, y, z = sx / 2, sy / 2, sz / 2; p = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        f = [M @ Vector(p[k]) for k in q]; n = (f[1] - f[0]).cross(f[2] - f[1]); ctr = sum(f, Vector()) / 4 - M @ Vector((0, 0, 0))
        ext_face(f[::-1] if n.dot(ctr) < 0 else f, role, probe)   # outward = away from the box centre
def bar(role, a, b, w, probe):                # a square bar from a to b (three.js points)
    a, b = Vector(a), Vector(b); d = b - a; ext_box(role, T(*((a + b) / 2)) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(), w, w, d.length, probe)
def stand_ext(s, M, infield):                 # seats (same grid as crowd_seats.js), aisle nosings and the front rail of one stand
    base, rows, ln = s['base'], s['rows'], s['len']; SW, D, RS, FH = .55, R['rowD'], R['rowRise'], R['frontH']
    for row in range(rows):
        y = base + FH + row * RS; z0 = row * D; k = 0; lx = -ln / 2 + .4
        while lx < ln / 2 - .3:
            if k % 12 == 11:                                   # aisle: a light nosing strip on the tread, no seat
                ext_face([M @ Vector(p) for p in ((lx - .27, y + .01, z0 + .02), (lx - .27, y + .01, z0 + .2), (lx + .27, y + .01, z0 + .2), (lx + .27, y + .01, z0 + .02))], 'trim', M @ Vector((lx, y, z0 + .1)))
            else:
                a, b = lx - .25, lx + .25; pr = M @ Vector((lx, y, z0 + .45))
                ext_face([M @ Vector(p) for p in ((b, y + .7, z0 + .8), (b, y + .12, z0 + .74), (a, y + .12, z0 + .74), (a, y + .7, z0 + .8))], 'seat', pr)   # back (faces the field)
                if infield: ext_face([M @ Vector(p) for p in ((b, y + .14, z0 + .74), (b, y + .14, z0 + .22), (a, y + .14, z0 + .22), (a, y + .14, z0 + .74))], 'seat', pr)   # cushion
            lx += SW; k += 1
    ytop = base + FH; n = int(ln // 2.4) + 1                    # front rail: top bar + posts every 2.4 m, 1 m above the front wall
    xs = [-ln / 2 + ln * i / n for i in range(n + 1)]
    for i in range(n): bar('steel', M @ Vector((xs[i], ytop + 1, -.05)), M @ Vector((xs[i + 1], ytop + 1, -.05)), .07, M @ Vector((xs[i], ytop, -.05)))
    for x_ in xs: bar('steel', M @ Vector((x_, ytop, -.05)), M @ Vector((x_, ytop + 1, -.05)), .05, M @ Vector((x_, ytop, -.05)))
for s in L['stands']:
    base, rows = s['base'], s['rows']; M = T(s['x'], 0, s['z']) @ RY(s['ry'])
    prof = [(-.1, 0), (-.1, base + R['frontH'])]
    for r in range(rows): y = base + R['frontH'] + r * R['rowRise']; prof += [(r * R['rowD'], y), ((r + 1) * R['rowD'], y)]
    top = base + R['frontH'] + rows * R['rowRise'] + R['backWall']; prof += [(rows * R['rowD'], top), (rows * R['rowD'] + 1, top), (rows * R['rowD'] + 1, 0)]
    prism('stand', M, prof, -s['len'] / 2, s['len'] / 2)
    stand_ext(s, M, s['base'] == 0)
    if s['roof']:
        t0 = base + R['frontH'] + rows * R['rowRise']; box('roof', M @ T(0, t0 + 8, rows * .45 - 2) @ RX(-.08), s['len'] + 2, .5, rows * .9 + 6)
for x, z in L['towers']:                      # steel lattice tower: 4 tapering legs, 6 bays of rings + X-brace, one lamp head with panel rows
    cyl('steel', T(x, 0, z), .35, .25, 46, 6)                  # the baked core mast
    H, NB = 46., 6; hw = lambda y: 1.3 - .6 * y / H; pr = Vector((x, 20, z))
    cs = lambda y: [(x + sx * hw(y), y, z + sz * hw(y)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(NB):
        y0, y1 = H * i / NB, H * (i + 1) / NB; c0, c1 = cs(y0), cs(y1); pr = Vector((x, (y0 + y1) / 2, z))
        for k in range(4):
            bar('steel', c0[k], c1[k], .16, pr); bar('steel', c0[k], c0[(k + 1) % 4], .09, pr)
            bar('steel', c0[k], c1[(k + 1) % 4], .07, pr)
    for k in range(4): bar('steel', cs(H)[k], cs(H)[(k + 1) % 4], .09, Vector((x, H - 1, z)))
    aim = (Vector((0, 0, -45)) - Vector((x, 46, z))).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    box('steel', T(x, 46, z) @ aim, 9, 4, .6)
    for r_ in range(3):                                         # 3 rows x 6 lamp panels on the field side of the head
        for c_ in range(6): ext_box('lamp', T(x, 46, z) @ aim @ T(-3.75 + c_ * 1.5, -1.2 + r_ * 1.2, .5), 1.3, 1.0, .25, (x, 46, z))
sb = L['scoreboard']; t = math.radians(sb['angleDeg']); sp = Vector((math.sin(t) * sb['r'], sb['y'], -math.cos(t) * sb['r']))
box('board', T(*sp) @ (Vector(sb['aim']) - sp).to_track_quat('Z', 'Y').to_matrix().to_4x4(), *sb['size']); box('steel', T(sp.x, 6.5, sp.z), *sb['post'])

# ---- mesh, UV0 (planar over the field-map frame), materials
bpy.ops.wm.read_factory_settings(use_empty=True)
me = bpy.data.meshes.new('park'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('park', me); bpy.context.scene.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
uv0 = me.uv_layers.new(name='uv0')
for lp in me.loops:
    v = me.vertices[lp.vertex_index].co; x, z = v.x, -v.y; uv0.data[lp.index].uv = ((x - G['x0']) / G['w'], 1 - (z - G['z0']) / G['h'])
lm = me.uv_layers.new(name='lm'); me.uv_layers.active = lm
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=LM_ISLAND_MARGIN, scale_to_bounds=True); bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('lightmap', A.res, A.res, float_buffer=True, alpha=False)
for r in ROLES:
    m = bpy.data.materials.new(r); m.use_nodes = True; nt = m.node_tree; nt.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.8, .8, .8, 1)
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; nt.nodes.active = n; me.materials.append(m)  # active image node = the bake target

# ---- lights and bake
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples; sc.cycles.seed = 1056; sc.cycles.use_denoising = True
w = bpy.data.worlds.new('sky'); w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (*SKY_RGB, 1); bg.inputs[1].default_value = SKY_STRENGTH; sc.world = w
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = SUN_STRENGTH; sun.angle = math.radians(.9)   # a soft real-sun edge
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
so.rotation_euler = (C @ Vector(SUN_DIR)).to_track_quat('Z', 'Y').to_euler()
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=LM_MARGIN_PX, margin_type='EXTEND', use_clear=True)


# ---- extras: lightmap UV by nearest baked surface, UV0 planar, then merged into the one mesh
from mathutils.bvhtree import BVHTree
from mathutils import geometry
me.calc_loop_triangles(); co = [v.co.copy() for v in me.vertices]; lt = me.loop_triangles; lmd = me.uv_layers['lm'].data
bvh = BVHTree.FromPolygons(co, [tuple(t.vertices) for t in lt])
def lm_at(p):
    loc, nrm, i, d = bvh.find_nearest(Vector(p)); t = lt[i]; vs = [co[k] for k in t.vertices]; us = [Vector((*lmd[l].uv, 0)) for l in t.loops]
    return geometry.barycentric_transform(loc, vs[0], vs[1], vs[2], us[0], us[1], us[2])
bmf = bmesh.new(); bmf.from_mesh(me); u0 = bmf.loops.layers.uv['uv0']; u1 = bmf.loops.layers.uv['lm']; cache = {}
for pts, role, probe in EXT:
    c = Vector(sum((Vector(p) for p in pts), Vector()) / len(pts)); n = (Vector(pts[1]) - Vector(pts[0])).cross(Vector(pts[2]) - Vector(pts[1]))
    if probe not in cache: cache[probe] = lm_at(probe)
    f = bmf.faces.new([bmf.verts.new(p) for p in pts]); f.material_index = mat_of[role]
    for lp in f.loops:
        x, z = lp.vert.co.x, -lp.vert.co.y; lp[u0].uv = ((x - G['x0']) / G['w'], 1 - (z - G['z0']) / G['h']); lp[u1].uv = cache[probe].xy
bmf.to_mesh(me); bmf.free()

# ---- lightmap -> webp (irradiance / ref, sRGB encoded), glb, sidecar
px = np.empty(A.res * A.res * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(A.res, A.res, 4)[::-1, :, :3]   # top-down rows
lum = px @ np.array([.2126, .7152, .0722], dtype=np.float32); cov = lum > 1e-5
ref = float(np.percentile(lum[cov], 99)); k = np.clip(lum / ref, 0, 1)
enc = np.where(k <= .0031308, k * 12.92, 1.055 * np.power(k, 1 / 2.4) - .055)
os.makedirs(OUT, exist_ok=True)
Image.fromarray((enc * 255 + .5).astype(np.uint8), 'L').convert('RGB').save(os.path.join(OUT, 'park_b1_lm.webp'), quality=82, method=6)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'park_b1.glb'), export_format='GLB', export_yup=True, export_apply=True, export_image_format='NONE',
                          export_texcoords=True, export_normals=True, export_materials='EXPORT', use_selection=False)
json.dump({'ref': ref, 'res': A.res, 'samples': A.samples, 'roles': ROLES, 'uv': ['uv0 = field-map frame', 'lm = lightmap'], 'sun': SUN_DIR,
           'colorSpace': 'srgb', 'coverage': float(cov.mean())}, open(os.path.join(OUT, 'park_b1.json'), 'w'), indent=1)
print('baked', A.res, 'px', A.samples, 'spp, ref', round(ref, 3), 'coverage', round(float(cov.mean()), 3), 'faces', len(me.polygons))
