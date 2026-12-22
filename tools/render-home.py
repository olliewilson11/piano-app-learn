"""Render the home artwork with Blender 4.3 from the repository root.
Run blender -b -P tools/render-home.py, then refresh the asset inventory.
"""
import bpy
from mathutils import Vector
from math import pi, sin
from pathlib import Path
B = bpy
O = B.ops
O.wm.read_factory_settings(use_empty=True)
s = B.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 30
s.cycles.use_denoising = False
s.render.film_transparent = True
s.render.image_settings.file_format = 'WEBP'
s.render.image_settings.quality = 94
s.render.image_settings.color_mode = 'RGBA'
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - Medium High Contrast'
s.world = B.data.worlds.new('sky')
s.world.color = (0.4, 0.43, 0.64)

def mat(col, rough=0.27, metal=0.07):
    m = B.data.materials.new(col)
    m.use_nodes = True
    a = m.node_tree.nodes.get('Principled BSDF').inputs
    a['Base Color'].default_value = [(int(col[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)] + [1]
    a['Roughness'].default_value = rough
    a['Metallic'].default_value = metal
    return m
ink = mat('191932')
shell = mat('6051db')
edge = mat('b5a3ff')
mint = mat('62f7d4')
peach = mat('ff805f')
gold = mat('ffb738')
bone = mat('fffdf6')
violet = mat('9873ff')
gray = mat('494568')
pink = mat('ff6387')

def finish(m, r=0):
    a = B.context.object
    a.data.materials.append(m)
    if r:
        mod = a.modifiers.new('bevel', 'BEVEL')
        mod.width = r
        mod.segments = 6
        mod.harden_normals = True
        a.modifiers.new('norm', 'WEIGHTED_NORMAL')
    return a

def cube(x, y, z, w, d, h, m, r=0.05):
    O.mesh.primitive_cube_add(location=(x, y, z))
    a = B.context.object
    a.dimensions = (w, d, h)
    O.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(m, r)

def sphere(x, y, z, r, m):
    O.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=r, location=(x, y, z))
    O.object.shade_smooth()
    return finish(m)

def cyl(x, y, z, r, h, m):
    O.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=h, location=(x, y, z))
    return finish(m, 0.024)

def light(loc, color, power, size):
    O.object.light_add(type='AREA', location=loc)
    a = B.context.object
    a.data.energy = power
    a.data.color = color
    a.data.shape = 'DISK'
    a.data.size = size
    a.rotation_euler = (-a.location).to_track_quat('-Z', 'Y').to_euler()
light((-3, -4, 7), (1, 0.89, 0.83), 930, 5)
light((4, 4, 4), (0.63, 0.75, 1), 1220, 3)
light((-6, 3, 2), (0.77, 0.6, 1), 650, 4)
light((5, -3, 2), (0.84, 0.8, 1), 340, 5)
O.object.camera_add()
cam = B.context.object
s.camera = cam
cam.data.type = 'ORTHO'

def view(loc, scale, z=0):
    cam.location = loc
    cam.rotation_euler = (Vector((0, 0, z)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = scale

def render(name, w=400, h=400):
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.render.filepath = str(Path(__file__).resolve().parents[1] / 'art' / (name + '.webp'))
    O.render.render(write_still=True)

def clear():
    for a in list(s.objects):
        if a.type in ('MESH', 'CURVE'):
            B.data.objects.remove(a, do_unlink=True)

def keyboard():
    cube(0, 0, 0, 6.12, 3, 0.48, shell, 0.21)
    cube(0, 0, 0.14, 6.06, 2.97, 0.39, edge, 0.16)
    cube(0, 0.99, 0.33, 5.96, 0.97, 0.24, shell, 0.1)
    cube(0, -0.36, 0.31, 5.79, 2.12, 0.18, ink, 0.07)
    for i in range(12):
        x = (i - 5.5) * 0.47
        cube(x, -0.47, 0.47, 0.454, 2.04, 0.38, bone if i != 4 else mint, 0.058)
        if i in [0, 1, 3, 4, 5, 7, 8, 10]:
            cube(x + 0.234, -0.11, 0.74, 0.274, 1.2, 0.35, ink, 0.047)
    for x in [-2.52, -2.02]:
        cyl(x, 0.98, 0.55, 0.18, 0.23, ink)
        cube(x, 1.07, 0.666, 0.03, 0.11, 0.012, mint, 0.004)
    for i in range(4):
        cube(-1.43 + i * 0.37, 0.99, 0.5, 0.28, 0.29, 0.13, [peach, gold, mint, edge][i], 0.045)
    cube(0.54, 0.99, 0.46, 1.08, 0.46, 0.062, ink, 0.03)
    for i in range(13):
        cube(0.11 + i * 0.071, 0.99, 0.495, 0.035, 0.055 + 0.19 * abs(sin(i * 0.7)), 0.012, mint, 0.005)
    for i in range(10):
        cube(1.47 + i * 0.13, 1, 0.457, 0.06, 0.48, 0.025, ink, 0.011)

def note(x, y, z, r, m):
    a = sphere(x, y, z, 0.45 * r, m)
    a.scale = (1, 0.6, 0.74)
    a.rotation_euler.y = -0.38
    cube(x + 0.315 * r, y, z + 0.66 * r, 0.239 * r, 0.28 * r, 1.48 * r, m, 0.11 * r)
    a = cube(x + 0.564 * r, y, z + 1.2 * r, 0.77 * r, 0.28 * r, 0.39 * r, m, 0.112 * r)
    a.rotation_euler.y = 0.25

# Large keyboard and small standalone icons
keyboard()
view((-6, -11, 10), 8.65, 0.38)
note(-2.49, 1.0, 1.39, 0.75, mint)
note(2.86, -1.69, 1.42, 0.68, peach)
for x, y, z, r, m in [(-3.38, -0.7, 0.83, 0.135, gold), (3.41, 0.4, 0.38, 0.12, mint), (-0.7, 1.86, 1.25, 0.16, violet), (-1.95, -2.04, 0.29, 0.08, mint)]:
    sphere(x, y, z, r, m)
render('stage', 1200, 850)
clear()

# Large keyboard and small standalone icons
keyboard()
view((5, -11, 11), 7.4, 0.34)
render('keys')
clear()
note(-0.29, 0, -0.58, 1, violet)
view((-4, -11, 4), 2.42, 0.1)
render('tune')
clear()
c = B.data.curves.new('heart', 'CURVE')
c.dimensions = '2D'
c.fill_mode = 'BOTH'
c.bevel_depth = 0.14
c.bevel_resolution = 12
c.extrude = 0.044
c.resolution_u = 32
o = B.data.objects.new('heart', c)
s.collection.objects.link(o)
o.data.materials.append(pink)
u = c.splines.new('BEZIER')
u.use_cyclic_u = True
coords = [((0, 0.335), (-0.035, 0.335), (0.035, 0.335)), ((0.37, 0.532), (0.185, 0.532), (0.615, 0.532)), ((0.76, 0.13), (0.76, 0.365), (0.76, -0.145)), ((0, -0.705), (0.115, -0.705), (-0.115, -0.705)), ((-0.76, 0.13), (-0.76, -0.145), (-0.76, 0.365)), ((-0.37, 0.532), (-0.615, 0.532), (-0.185, 0.532))]
u.bezier_points.add(len(coords) - 1)
for b, (co, l, r) in zip(u.bezier_points, coords):
    b.co = (*co, 0)
    b.handle_left = (*l, 0)
    b.handle_right = (*r, 0)
o.rotation_euler = (pi / 2, 0.17, 0)
view((4, -12, 3.2), 2.13, -0.07)
render('favourite')
clear()
O.mesh.primitive_cone_add(vertices=4, radius1=1.03, radius2=0.25, depth=1.9, location=(0, 0, 0), rotation=(0, 0, pi / 4))
finish(peach, 0.09)
cube(0, 0, -0.96, 1.49, 1.49, 0.21, ink, 0.09)
a = cube(0, -0.53, 0, 0.4, 0.115, 1.68, ink)
a.rotation_euler.x = -0.28
for i in range(9):
    z = i * 0.15 - 0.51
    cube(0, -0.6 + 0.29 * z, z, 0.28 if i % 2 == 0 else 0.16, 0.04, 0.022, bone, 0.01)
a = cube(-0.31, -0.85, 0, 0.073, 0.088, 2.04, gold, 0.036)
a.rotation_euler.y = -0.34
a = cube(-0.51, -0.86, 0.57, 0.38, 0.24, 0.28, gold, 0.04)
a.rotation_euler.y = -0.34
view((5, -12, 3), 2.88, -0.08)
render('tempo')
