"""Cinescape - acte 2 : objectif vintage qui s'ouvre sur la salle, dans le meme plateau que build_scene.py.
blender -b --python build_lens.py -- preview | final"""
import bpy, math, os, sys, json
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); MODE = sys.argv[-1]
g = {'FORMAT': 'desktop'}; exec(compile(open(os.path.join(HERE, 'build_scene.py')).read(), 'build_scene', 'exec'), g)
P, R, K, area, C_LIGHT, sc, cam_o = (g[k] for k in ('P', 'R', 'K', 'area', 'C_LIGHT', 'sc', 'cam_o'))
for n in ('Bobine', 'Pellicule', 'Pellicule_1er_plan'):
    for o in list(bpy.data.collections[n].objects): bpy.data.objects.remove(o)
for o in list(C_LIGHT.objects):
    if any(k in o.name for k in ('bobine', 'pellicule', '1er_plan')): bpy.data.objects.remove(o)

PX, PY, RPX, D = 893, 470, 215, 4.0        # centre et rayon de l'objectif dans l'image (px)
S = RPX * K * D
C = bpy.data.collections.new('Objectif'); sc.collection.children.link(C)
root = bpy.data.objects.new('Objectif', None); C.objects.link(root)
c0 = P(PX, PY, D); z = (cam_o.location - c0).normalized(); up = R @ Vector((0, 1, 0)); x = up.cross(z).normalized(); y = z.cross(x)
root.matrix_world = Matrix.Translation(c0) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Scale(S, 4)
cam_o.data.dof.focus_distance = D + .02; cam_o.data.dof.aperture_fstop = 1.6

def mat(name, col, metal, rough, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    return m
BRASS = mat('Laiton', (.50, .36, .20), 1, .30); BLACK = mat('Noir_anodise', (.022, .018, .015), .0, .34)
INNER = mat('Noir_mat', (.010, .008, .007), 0, .55); INK = mat('Gravure', (.95, .72, .42), 0, .5, .10)
BLADE = mat('Lamelles', (.20, .165, .13), 1, .34)

def add(o, m=None):
    for c in list(o.users_collection): c.objects.unlink(o)
    C.objects.link(o); o.parent = root; o.matrix_parent_inverse = Matrix()
    if m: o.data.materials.append(m)
    return o
def lathe(name, prof, m, n=256, knurl=0):
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for (r, zz, *k) in prof:
            rr = r + (knurl * (1 if (i // 2) % 2 else -1) if k else 0); v.append((rr * math.cos(a), rr * math.sin(a), zz))
    q = len(prof)
    for i in range(n):
        for j in range(q - 1): f.append((i * q + j, ((i + 1) % n) * q + j, ((i + 1) % n) * q + j + 1, i * q + j + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); me.shade_smooth()
    try: me.set_sharp_from_angle(angle=math.radians(25))
    except Exception: pass
    return add(bpy.data.objects.new(name, me), m)
# couronne avant, bague gravee, gorges internes, bague moletee
lathe('Couronne', [(.985, -.9), (1.0, -.06), (.992, -.02), (.965, 0), (.925, 0), (.91, -.012), (.905, -.05)], BRASS)
lathe('Bague_gravee', [(.907, -.05), (.72, -.05)], BLACK)
lathe('Filet', [(.722, -.06), (.722, -.038), (.712, -.03), (.698, -.03), (.688, -.045), (.688, -.09)], BRASS)
steps = [(.69, -.08)]
for i in range(5): r = .69 - .008 * i; steps += [(r, -.10 - .035 * i), (r - .008, -.105 - .035 * i)]
lathe('Gorges', steps + [(.645, -.32)], INNER)
lathe('Bague_diaph', [(.65, -.30), (.625, -.315), (.625, -.36)], BRASS)
lathe('Molette', [(1.0, -.20), (1.045, -.22, 1), (1.045, -.42, 1), (1.0, -.44)], BLACK, 360, .010)
lathe('Fond', [(.99, -.9), (0.0001, -.9)], INNER)
# gravure
def engrave(txt, start, size, r):
    cu = bpy.data.curves.new('Cercle_texte', 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); n = 256; sp.points.add(n - 1); sp.use_cyclic_u = True
    for i, p in enumerate(sp.points):
        a = start - 2 * math.pi * i / n; p.co = (r * math.cos(a), r * math.sin(a), 0, 1)
    cu.use_path = True; co = add(bpy.data.objects.new('Cercle_texte', cu)); co.location.z = -.046
    t = bpy.data.curves.new('Gravure', 'FONT'); t.body = txt; t.size = size; t.space_character = 1.35; t.extrude = .002; t.follow_curve = co
    o = add(bpy.data.objects.new('Gravure', t), INK); o.location.z = -.046; return o
engrave('CINESCAPE', math.radians(127), .098, .782); engrave('35 mm   1:1.4', math.radians(-52), .070, .79)
for i in range(120):
    a = 2 * math.pi * i / 120
    if (math.radians(48) < a < math.radians(132)) or math.radians(252) < a < math.radians(314): continue
    L = .05 if i % 10 == 0 else .024
    bpy.ops.mesh.primitive_cube_add(size=1); o = add(bpy.context.object, INK); o.scale = (L, .0045, .003)
    o.location = ((.885 - L / 2) * math.cos(a), (.885 - L / 2) * math.sin(a), -.047); o.rotation_euler.z = a
# diaphragme : 12 lamelles en recouvrement cyclique
NB, ZB, RHO = 12, -.34, .72
nt = BLADE.node_tree; N, L_ = nt.nodes, nt.links; tc = N.new('ShaderNodeTexCoord'); tc.object = root
sp = N.new('ShaderNodeSeparateXYZ'); L_.new(tc.outputs['Object'], sp.inputs[0])
def mt(op, a, b):
    n = N.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: L_.new(v, n.inputs[i])
    return n.outputs[0]
rad = mt('SQRT', mt('ADD', mt('MULTIPLY', sp.outputs[0], sp.outputs[0]), mt('MULTIPLY', sp.outputs[1], sp.outputs[1])), 0)
bs = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); ou = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
tr = N.new('ShaderNodeBsdfTransparent'); ms = N.new('ShaderNodeMixShader')
L_.new(mt('GREATER_THAN', rad, .80), ms.inputs[0]); L_.new(bs.outputs[0], ms.inputs[1]); L_.new(tr.outputs[0], ms.inputs[2]); L_.new(ms.outputs[0], ou.inputs[0])
blades = []
ny = 48
for k in range(NB):
    v, f = [], []
    for i in range(ny + 1):
        yy = -.85 + 1.7 * i / ny; xe = -yy * yy / (2 * RHO); tilt = .045 * yy
        v += [(xe, yy, tilt), (xe + .006, yy, tilt + .004), (1.0, yy, tilt + .004)]
    for i in range(ny):
        for j in range(2): f.append((i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3))
    me = bpy.data.meshes.new('Lamelle'); me.from_pydata(v, [], f); me.materials.append(BLADE)
    o = add(bpy.data.objects.new(f'Lamelle_{k+1:02d}', me)); blades.append(o)
FPS, HOLD, OPEN, END = 24, 6, 44, 50       # tient 6 images, s'ouvre en 44, reste ouvert
R0, R1 = .035, .60
def ease(t): t = max(0, min(1, t)); return t * t * t * (t * (6 * t - 15) + 10)
def r_at(fr): return R0 + (R1 - R0) * ease((fr - HOLD) / OPEN)
for fr in range(1, END + 1):
    r = r_at(fr); e = (r - R0) / (R1 - R0)
    for k, o in enumerate(blades):
        a = 2 * math.pi * k / NB + e * math.radians(55)
        o.location = (r * math.cos(a), r * math.sin(a), ZB); o.rotation_euler = (0, 0, a)
        o.keyframe_insert('location', frame=fr); o.keyframe_insert('rotation_euler', index=2, frame=fr)
# lentille frontale : reflets seulement
gm = bpy.data.materials.new('Verre'); gm.use_nodes = True; nt = gm.node_tree; nt.nodes.clear()
tr = nt.nodes.new('ShaderNodeBsdfTransparent'); gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .05
gl.inputs['Color'].default_value = (1, .78, .52, 1); lw = nt.nodes.new('ShaderNodeFresnel'); lw.inputs[0].default_value = 1.35
ms = nt.nodes.new('ShaderNodeMixShader'); ou = nt.nodes.new('ShaderNodeOutputMaterial')
nt.links.new(lw.outputs[0], ms.inputs[0]); nt.links.new(tr.outputs[0], ms.inputs[1]); nt.links.new(gl.outputs[0], ms.inputs[2]); nt.links.new(ms.outputs[0], ou.inputs[0])
rs = 1.05; q = [(.688 * i / 24, math.sqrt(rs * rs - (.688 * i / 24) ** 2) - math.sqrt(rs * rs - .688 ** 2) - .10) for i in range(24, -1, -1)]
q[-1] = (.0001, q[-1][1]); lathe('Lentille', q, gm)
# lumieres : meme cle ambree en haut a gauche que la bobine
area('Cle_objectif', P(PX - 620, PY - 760, 3.1), c0, .5, 26, C)
area('Contre_objectif', P(PX + 640, PY + 120, 3.7), c0, .35, 8, C)
area('Face_objectif', P(PX - 330, PY - 330, 2.2), c0, .22, 2.6, C)
for o in C_LIGHT.objects:
    if 'objectif' in o.name: o.data.shape = 'DISK'
print('RAYON', json.dumps([round(r_at(f) * RPX * D / (D - ZB * S), 1) for f in range(1, END + 1)]))
sc.frame_start, sc.frame_end = 1, END; sc.cycles.samples = 96
sc.render.filepath = '//render/lens/lens_####.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'cinescape_lens.blend'))
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
for d in p.devices: d.use = True
if MODE == 'preview':
    sc.render.resolution_percentage = 60; sc.cycles.samples = 64
    for f in (1, 28):
        sc.frame_set(f); sc.render.filepath = os.path.join(HERE, f'render/previews/lens{f}.png'); bpy.ops.render.render(write_still=True)
elif MODE == 'final': bpy.ops.render.render(animation=True)
