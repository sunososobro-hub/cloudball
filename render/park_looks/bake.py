"""render/park_looks/bake.py: the ONE rebake script for look B1 (#1056 part 2).
Usage: python render/park_looks/bake.py [--size 1024] [--samples 48] [--out assets/park]   (needs `pip install bpy`, Blender 5.x as a module)
Builds the static park (ground, wall, poles, stands, roofs, towers, scoreboard) from layout.js (dumped by dump_layout.mjs), the same numbers
render/park_looks/park.js builds in the browser, gives it a lightmap UV, bakes sun shadow + sky occlusion (Cycles, CPU) into one image
and exports a GLB (UV0 = world-planar for detail maps, UV1 = lightmap) + the lightmap (WebP) + park_b1_bake.json (scale to undo)."""
import argparse, json, math, subprocess, sys
from pathlib import Path
import bpy, bmesh
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('--size', type=int, default=1024); ap.add_argument('--samples', type=int, default=48); ap.add_argument('--out', default=str(HERE.parents[1] / 'assets' / 'park'))
ap.add_argument('--sun', type=float, default=4.0, help='sun strength (the bake is normalised afterwards)'); ap.add_argument('--sky', type=float, default=.8, help='sky ambient strength')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
bpy.ops.wm.read_factory_settings(use_empty=True)   # no default cube / light / camera
L = json.loads(subprocess.run(['node', str(HERE / 'dump_layout.mjs')], check=True, capture_output=True, text=True).stdout)
S = L['stand']

# three.js (x right, y up, z toward the plate) -> Blender (x, -z, y); the glTF exporter's +Y-up option maps it back unchanged.
def B(p): return (p[0], -p[2], p[1])
def rot_y(p, a): c, s = math.cos(a), math.sin(a); return (p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c)   # three's rotation.y
def rot_x(p, a): c, s = math.cos(a), math.sin(a); return (p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c)   # three's rotation.x
def add(p, q): return (p[0] + q[0], p[1] + q[1], p[2] + q[2])

verts, faces = [], []
def poly(pts):
    i = len(verts); verts.extend(B(p) for p in pts); faces.append(tuple(range(i, i + len(pts))))
def outward(f0):
    """flip the faces added since f0 when their signed volume is negative (inside-out solid); the shared helper of prism and cyl"""
    vol = 0
    for f in faces[f0:]:
        a = Vector(verts[f[0]])
        for k in range(1, len(f) - 1): vol += a.dot(Vector(verts[f[k]]).cross(Vector(verts[f[k + 1]])))
    if vol < 0: faces[f0:] = [f[::-1] for f in faces[f0:]]
def prism(profile, ends, place):
    """profile = [(u, y)] polygon; extruded along x from ends[0] to ends[1]; place(p) maps local -> world (three coords)."""
    f0 = len(faces); ring = lambda x: [place((x, y, u)) for u, y in profile]
    a, b = ring(ends[0]), ring(ends[1]); n = len(profile)
    poly(a[::-1]); poly(b)
    for k in range(n): poly([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    outward(f0)
def box(size, place):
    h = [s / 2 for s in size]; prism([(-h[2], -h[1]), (-h[2], h[1]), (h[2], h[1]), (h[2], -h[1])], (-h[0], h[0]), place)
def cyl(r0, r1, h, seg, place):   # r0 at the top, r1 at the bottom, like three's CylinderGeometry
    top = [(r0 * math.cos(2 * math.pi * k / seg), h / 2, r0 * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
    bot = [(r1 * math.cos(2 * math.pi * k / seg), -h / 2, r1 * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
    top, bot = [place(p) for p in top], [place(p) for p in bot]
    f0 = len(faces); poly(top[::-1]); poly(bot)
    for k in range(seg): poly([bot[k], bot[(k + 1) % seg], top[(k + 1) % seg], top[k]])
    outward(f0)

g = L['ground']; x1, z1 = g['x0'] + g['w'], g['z0'] + g['h']
poly([(g['x0'], 0, g['z0']), (x1, 0, g['z0']), (x1, 0, z1), (g['x0'], 0, z1)][::-1])
# wall: open arc (CylinderGeometry thetaStart .75 pi, length pi/2), seen from inside; baked on both faces
SEG = 48
for k in range(SEG):
    pts = []
    for t in (.75 * math.pi + math.pi / 2 * k / SEG, .75 * math.pi + math.pi / 2 * (k + 1) / SEG): pts.append(t)
    p = lambda t, y: (L['wallR'] * math.sin(t), y, L['wallR'] * math.cos(t))
    poly([p(pts[0], 0), p(pts[1], 0), p(pts[1], L['wallH']), p(pts[0], L['wallH'])]); poly([p(pts[1], 0), p(pts[0], 0), p(pts[0], L['wallH']), p(pts[1], L['wallH'])])
for s in (-1, 1): cyl(.18, .18, L['poleH'], 8, lambda p, s=s: add(p, (s * L['wallR'] * math.sqrt(.5), L['poleH'] / 2, -L['wallR'] * math.sqrt(.5))))
for x, z, yaw, ln, rows, roof, base in L['stands']:
    prof = [(-.1, 0), (-.1, base + S['frontH'])]
    for r in range(rows):
        y = base + S['frontH'] + r * S['rowRise']; prof += [(r * S['rowD'], y), ((r + 1) * S['rowD'], y)]
    top = base + S['frontH'] + rows * S['rowRise'] + S['backWall']; prof += [(rows * S['rowD'], top), (rows * S['rowD'] + 1, top), (rows * S['rowD'] + 1, 0)]
    prism(prof, (-ln / 2, ln / 2), lambda p, x=x, z=z, yaw=yaw: add(rot_y(p, yaw), (x, 0, z)))
    if roof:
        rt = base + S['frontH'] + rows * S['rowRise']
        box((ln + 2, .5, rows * .9 + 6), lambda p, x=x, z=z, yaw=yaw, rt=rt, rows=rows: add(rot_y(add(rot_x(p, -.08), (0, rt + 8, rows * .45 - 2)), yaw), (x, 0, z)))
for x, z in L['towers']:
    cyl(.5, .8, L['towerH'], 8, lambda p, x=x, z=z: add(p, (x, L['towerH'] / 2, z)))
    ang = math.atan2(x - 0, z + 45)   # the lamp box faces (0, 0, -45): three's lookAt turns +z toward the target
    box((9, 4, .6), lambda p, x=x, z=z, ang=ang: add(rot_y(p, ang + math.pi), (x, L['towerH'], z)))
sb = L['scoreboard']; t = sb['az'] * math.pi / 180; sx, sz = math.sin(t) * sb['r'], -math.cos(t) * sb['r']; face = math.atan2(-sx, -sz)
box(sb['size'], lambda p: add(rot_y(p, face), (sx, sb['y'], sz)))
box((2, 13, 1), lambda p: add(p, (sx, 6.5, sz)))

me = bpy.data.meshes.new('park'); me.from_pydata(verts, [], faces); me.update()
ob = bpy.data.objects.new('park', me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
# outward normals: every closed solid points out; the ground, the wall and its back side are double-sided by construction
# UV0 = world-planar (detail maps), UV1 = lightmap atlas
uv0 = me.uv_layers.new(name='uv0')
for lp in me.loops:
    v = me.vertices[lp.vertex_index].co; uv0.data[lp.index].uv = ((v.x - g['x0']) / g['w'], (-v.y - g['z0']) / g['h'])
lm = me.uv_layers.new(name='lightmap'); me.uv_layers.active = lm
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')

# one white diffuse material + the bake target image
img = bpy.data.images.new('lightmap', A.size, A.size, float_buffer=True); mat = bpy.data.materials.new('park'); mat.use_nodes = True
nt = mat.node_tree; node = nt.nodes.new('ShaderNodeTexImage'); node.image = img; nt.nodes.active = node; ob.data.materials.append(mat)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples; sc.cycles.use_denoising = True
w = bpy.data.worlds.new('sky'); w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.45, .6, .95, 1); bg.inputs[1].default_value = A.sky; sc.world = w
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = A.sun; sun.angle = math.radians(1.2); so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
d = Vector(B(L['sun'])).normalized(); so.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.render.bake.use_pass_color = False; sc.render.bake.margin = 8
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})

# normalise: lit ground -> 1.0 (99.5th percentile), store the scale so the page can undo it
import numpy as np
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :3]; lum = px @ np.array([.2126, .7152, .0722], dtype=np.float32)
scale = float(np.percentile(lum[lum > 0], 99.5)); out = Path(A.out); out.mkdir(parents=True, exist_ok=True)
srgb = np.clip(px / scale, 0, 1) ** (1 / 2.2)
from PIL import Image
Image.fromarray((srgb.reshape(A.size, A.size, 3)[::-1] * 255 + .5).astype(np.uint8)).save(out / 'park_b1_lightmap.webp', quality=80)   # Blender pixel rows run bottom-up
# the exported material carries no bake texture: look_b1 sets lightMap itself from the WebP
mat.node_tree.nodes.remove(node)
bpy.ops.export_scene.gltf(filepath=str(out / 'park_b1.glb'), export_format='GLB', export_yup=True, export_texcoords=True, export_normals=True, export_apply=True)
(out / 'park_b1_bake.json').write_text(json.dumps({ 'size': A.size, 'samples': A.samples, 'sun': A.sun, 'sky': A.sky, 'lightScale': round(scale, 4), 'uv': ['uv0', 'lightmap'],
  'tris': len(me.polygons), 'meanLit': round(float(np.mean(np.clip(px.mean(1) / scale, 0, 1))), 4) }, indent=1))
print('baked', out, 'scale', scale)
