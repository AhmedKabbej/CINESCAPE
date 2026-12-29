"""Cinescape - plateau de l'ecran de chargement (bobine, pellicules, sol, lumiere).
Usage : FORMAT = 'desktop' | 'mobile', puis exec() dans Blender.
Les positions sont donnees en pixels du guide + profondeur (m), puis projetees par la camera."""
import bpy, math
from mathutils import Vector, Matrix

FORMAT = globals().get('FORMAT', 'desktop')
MOB = FORMAT == 'mobile'
W, H = (1080, 1920) if MOB else (1920, 1080)
FOCAL, SENSOR, CAM_H = 40.0, 36.0, 0.5
K = SENSOR / max(W, H) / FOCAL            # tangente par pixel
HORIZON = 1651 if MOB else 864            # ligne d'horizon (px)
PITCH = math.atan((HORIZON - H / 2) * K)  # camera inclinee vers le haut
F0, F1 = 1, 241                           # image 241 == image 1
# Tous les mouvements se repetent exactement toutes les 60 images (1 ouverture, 4 et 1 perforations).
AMBER = (1.0, 0.58, 0.29)

# ---------- nettoyage ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.curves, bpy.data.materials,
             bpy.data.lights, bpy.data.cameras, bpy.data.actions):
    for d in list(coll): coll.remove(d)
for c in list(bpy.data.collections): bpy.data.collections.remove(c)
sc = bpy.context.scene

def link(o, coll=None):
    (coll or sc.collection).objects.link(o); return o
def collection(name):
    c = bpy.data.collections.new(name); sc.collection.children.link(c); return c
C_REEL, C_FILM, C_FORE, C_FLOOR = map(collection, ('Bobine', 'Pellicule', 'Pellicule_1er_plan', 'Sol'))
C_LIGHT = collection('Lumieres')

# ---------- camera ----------
cam = bpy.data.cameras.new('Camera'); cam_o = link(bpy.data.objects.new('Camera', cam))
cam.lens, cam.sensor_width, cam.sensor_fit = FOCAL, SENSOR, 'AUTO'
cam_o.location = (0, 0, CAM_H); cam_o.rotation_euler = (math.pi / 2 + PITCH, 0, 0)
cam.clip_start = 0.05; cam.clip_end = 500
cam.dof.use_dof = True; cam.dof.focus_distance = 4.0; cam.dof.aperture_fstop = 0.95
cam.dof.aperture_blades = 0
sc.camera = cam_o
M = Matrix.Translation(cam_o.location) @ cam_o.rotation_euler.to_matrix().to_4x4()
R = M.to_3x3()
def P(px, py, d):
    return M @ Vector(((px - W / 2) * K * d, -(py - H / 2) * K * d, -d))

# ---------- animation lineaire ----------
def linear(idblock):
    act = idblock.animation_data.action
    curves = []
    if hasattr(act, 'layers') and len(act.layers):
        for l in act.layers:
            for s in l.strips:
                for cb in s.channelbags: curves += list(cb.fcurves)
    else: curves = list(act.fcurves)
    for fc in curves:
        fc.extrapolation = 'LINEAR'
        for k in fc.keyframe_points: k.interpolation = 'LINEAR'

# ---------- materiaux ----------
def principled(name, color, metallic=0, rough=.4, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat
    return m, b
MAT_METAL, _ = principled('Metal_bobine', (.36, .30, .235), 1, .33)
MAT_DARK, _ = principled('Metal_sombre', (.2, .15, .11), 1, .45)
MAT_FLOOR, _ = principled('Sol_noir_brillant', (.03, .024, .02), 0, .27)

def film_material(name, perfs, fade=None, frames=True):
    """UV : u = perforations le long de la bande, v = mm en travers (0-35)."""
    m, b = principled(name, (.02, .012, .008), 0, .22, 0)
    nt = m.node_tree; N, L = nt.nodes, nt.links
    def math_(op, a, c=None, d=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, c, d)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs[0], sep.inputs[0])
    val = N.new('ShaderNodeValue'); val.name = val.label = 'Defilement (perforations)'
    val.outputs[0].default_value = 0; val.outputs[0].keyframe_insert('default_value', frame=F0)
    val.outputs[0].default_value = perfs; val.outputs[0].keyframe_insert('default_value', frame=F1)
    linear(nt)
    u = math_('ADD', sep.outputs[0], val.outputs[0]); v = sep.outputs[1]
    side = math_('ABSOLUTE', math_('SUBTRACT', v, 17.5))            # distance au centre (mm)
    # perforation 1.98 x 2.8 mm, coins arrondis, pas 4.75 mm
    x = math_('MULTIPLY', math_('SUBTRACT', math_('FLOORED_MODULO', u, 1.0), .5), 4.75)
    qx = math_('MAXIMUM', math_('SUBTRACT', math_('ABSOLUTE', x), 1.15 - .5), 0)
    qy = math_('MAXIMUM', math_('SUBTRACT', math_('ABSOLUTE', math_('SUBTRACT', side, 14.1)), 1.4 - .5), 0)
    r = math_('SQRT', math_('ADD', math_('MULTIPLY', qx, qx), math_('MULTIPLY', qy, qy)))
    hole = math_('LESS_THAN', r, .5)
    # image (4 perforations) : 24 mm utiles, separation claire entre les images
    fr = math_('MULTIPLY', math_('ABSOLUTE', math_('SUBTRACT', math_('FLOORED_MODULO', math_('DIVIDE', u, 4), 1.0), .5)), 19)
    pic = math_('MULTIPLY', math_('LESS_THAN', side, 11.6), math_('LESS_THAN', fr, 9.0 if frames else 99))
    frame_line = math_('MULTIPLY', math_('LESS_THAN', side, 11.6), math_('GREATER_THAN', fr, 9.0))
    border = N.new('ShaderNodeMix'); border.data_type = 'RGBA'; L.new(frame_line, border.inputs[0])
    border.inputs[6].default_value = (.42, .30, .20, 1); border.inputs[7].default_value = (.07, .04, .022, 1)
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; L.new(pic, mix.inputs[0]); L.new(border.outputs[2], mix.inputs[6])
    mix.inputs[7].default_value = (.013, .007, .004, 1)
    col = mix.outputs[2]
    if fade:                                                         # s'eteint dans le fond
        mr = N.new('ShaderNodeMapRange'); L.new(sep.outputs[0], mr.inputs[0])
        mr.inputs[1].default_value, mr.inputs[2].default_value = fade
        mr.interpolation_type = 'SMOOTHSTEP'
        hole = math_('MAXIMUM', hole, mr.outputs[0])
    L.new(col, b.inputs['Base Color'])
    rg = N.new('ShaderNodeMix'); L.new(pic, rg.inputs[0]); rg.inputs[2].default_value = .38; rg.inputs[3].default_value = .33
    L.new(rg.outputs[0], b.inputs['Roughness'])
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    tr = N.new('ShaderNodeBsdfTransparent'); ms = N.new('ShaderNodeMixShader')
    L.new(hole, ms.inputs[0]); L.new(b.outputs[0], ms.inputs[1]); L.new(tr.outputs[0], ms.inputs[2])
    L.new(ms.outputs[0], out.inputs['Surface'])
    return m

# ---------- bande le long d'une trajectoire ----------
def catmull(pts, n=80):
    q = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]; out = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for j in range(n):
            t = j / n
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [pts[-1]]
def ribbon(name, ctrl, width, coll, cup=.05, seg=16):
    """ctrl : (px, py, profondeur, vrille en degres)"""
    pts = catmull([P(*c[:3]) for c in ctrl]); tw = [x.x for x in catmull([Vector((c[3], 0, 0)) for c in ctrl])]
    pitch = width * 4.75 / 35; up0 = R @ Vector((0, 1, 0))
    verts, uvs, s = [], [], 0
    for i, p in enumerate(pts):
        if i: s += (p - pts[i - 1]).length
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        w = (up0 - t * up0.dot(t)).normalized(); w = Matrix.Rotation(math.radians(tw[i]), 3, t) @ w
        n = t.cross(w)
        for j in range(seg + 1):
            y = j / seg - .5
            verts.append(p + w * y * width + n * (cup * width * (1 - 4 * y * y))); uvs.append((s / pitch, (y + .5) * 35))
    faces = [(i * (seg + 1) + j, (i + 1) * (seg + 1) + j, (i + 1) * (seg + 1) + j + 1, i * (seg + 1) + j + 1)
             for i in range(len(pts) - 1) for j in range(seg)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); lay = me.uv_layers.new(name='UVMap')
    for l in me.loops: lay.data[l.index].uv = uvs[l.vertex_index]
    me.shade_smooth()
    return link(bpy.data.objects.new(name, me), coll), s / pitch

# ---------- bobine : N ouvertures identiques, metal uniforme => boucle exacte ----------
N_OPEN, STEPS = 5, 4                       # 4 ouvertures en 10 s = 2,5 s par ouverture
rx, ry, rd, rr = (110, 175, 1.6, 370) if MOB else (22, 312, 1.6, 368)
RAD = rr * K * rd
def flange(name, z, mat, thick):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = thick * RAD; cu.bevel_depth = .012 * RAD; cu.bevel_resolution = 3
    def poly(pts):
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
        for q, (x, y) in zip(sp.points, pts): q.co = (x * RAD, y * RAD, 0, 1)
    circ = lambda r, cx=0, cy=0, n=160: [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    poly(circ(.985)); poly(circ(.1))
    for k in range(N_OPEN):
        a = 2 * math.pi * (k + .25) / N_OPEN
        # ouverture en trapeze arrondi : contour polaire decale puis arrondi par echantillonnage
        r1, r2, rc, gap = .27, .77, .085, .085
        def lim(r): return math.pi / N_OPEN - math.asin(min(.99, (gap + rc) / r))
        core = []
        n = 24
        for i in range(n + 1): core.append((r2 - rc, -lim(r2 - rc) + 2 * lim(r2 - rc) * i / n))
        for i in range(n + 1): core.append((r1 + rc, lim(r1 + rc) - 2 * lim(r1 + rc) * i / n))
        xy = [Vector((r * math.cos(a + t), r * math.sin(a + t))) for r, t in core]
        out = []
        for i, p in enumerate(xy):                              # decalage exterieur avec coins ronds
            e0 = (p - xy[i - 1]); e1 = (xy[(i + 1) % len(xy)] - p)
            if e0.length < 1e-6 or e1.length < 1e-6: continue
            a0 = math.atan2(e0.y, e0.x) - math.pi / 2; a1 = math.atan2(e1.y, e1.x) - math.pi / 2
            da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
            m_ = 10 if abs(da) > .3 else 1
            for j in range(m_ + (m_ > 1)):
                aa = a0 + da * (j / m_ if m_ > 1 else .5); out.append((p.x + rc * math.cos(aa), p.y + rc * math.sin(aa)))
        poly(out)
        b = a + math.pi / N_OPEN
        poly(circ(.022, .885 * math.cos(b), .885 * math.sin(b), 24))
    o = link(bpy.data.objects.new(name, cu), C_REEL); o.location.z = z * RAD; cu.materials.append(mat); return o
axis = link(bpy.data.objects.new('Bobine_support', None), C_REEL)
axis.matrix_world = Matrix.Translation(P(rx, ry, rd)) @ (R @ Matrix.Rotation(math.radians(20), 3, 'Y') @ Matrix.Rotation(math.radians(-6), 3, 'X')).to_4x4()
spin = link(bpy.data.objects.new('Bobine_rotation', None), C_REEL); spin.parent = axis
def ring(name, r, t, z, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=r * RAD, minor_radius=t * RAD, major_segments=192, minor_segments=20)
    o = bpy.context.object; o.name = name
    for c in list(o.users_collection): c.objects.unlink(o)
    link(o, C_REEL); o.location = (0, 0, z * RAD); o.data.materials.append(mat); o.data.shade_smooth(); return o
parts = [flange('Flasque_avant', 0, MAT_METAL, .012), flange('Flasque_arriere', -.24, MAT_DARK, .012),
         ring('Jante', .985, .022, .01, MAT_METAL), ring('Jante_arriere', .985, .022, -.25, MAT_DARK),
         ring('Moulure', .83, .012, .02, MAT_METAL), ring('Moyeu', .13, .022, .02, MAT_METAL)]
for o in parts: o.parent = spin
spin.rotation_euler.z = 0; spin.keyframe_insert('rotation_euler', index=2, frame=F0)
spin.rotation_euler.z = -math.radians(360 / N_OPEN * STEPS); spin.keyframe_insert('rotation_euler', index=2, frame=F1)
linear(spin)

# ---------- pellicules ----------
if MOB:
    FILM_W = .36
    path = [(1330, 1150, 3.0, 0), (1130, 1262, 3.4, 0), (985, 1345, 4.0, 0), (860, 1425, 4.8, 0), (765, 1490, 5.8, 0),
            (712, 1535, 7, 0), (700, 1565, 8.3, 0), (725, 1585, 9.6, 0), (790, 1597, 11, 0), (900, 1605, 13, 0)]
else:
    FILM_W = .44
    path = [(2200, 165, 2.5, 0), (1945, 268, 3.0, 0), (1770, 350, 3.6, 0), (1620, 440, 4.4, 0), (1500, 535, 5.4, 0),
            (1425, 610, 6.6, 0), (1405, 665, 8, 0), (1428, 700, 9.5, 0), (1485, 720, 11, 0), (1570, 733, 13, 0)]
film, n_u = ribbon('Pellicule_droite', path, FILM_W, C_FILM)
film.data.materials.append(film_material('Pellicule', 16, (n_u * .62, n_u * .86)))
if not MOB:
    fore, _ = ribbon('Pellicule_1er_plan', [(-530, 685, 1.36, 14), (-230, 720, 1.33, 14), (0, 820, 1.29, 12), (190, 955, 1.25, 8),
                                            (360, 1115, 1.21, 4), (530, 1305, 1.17, 0), (690, 1525, 1.13, 0)], .34, C_FORE)
    fore.data.materials.append(film_material('Pellicule_1er_plan', -4, frames=False))

# ---------- sol ----------
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0)); floor = bpy.context.object; floor.name = 'Sol'
for c in list(floor.users_collection): c.objects.unlink(floor)
link(floor, C_FLOOR); floor.data.materials.append(MAT_FLOOR)

# ---------- lumieres (liees chacune a leur objet, invisibles a la camera) ----------
def area(name, loc, target, size, power, recv, color=AMBER, size_y=None):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = color; l.size = size
    if size_y: l.shape = 'RECTANGLE'; l.size_y = size_y
    o = link(bpy.data.objects.new(name, l), C_LIGHT); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    o.light_linking.receiver_collection = recv
    return o
globals().update(area=area, P=P)
cx = 540 if MOB else 960
def glint(name, strip, px, py, recv, size, power, dist=1.2, size_y=None, up=0.0):
    """Place une lumiere pile dans le reflet speculaire de la bande au point (px, py) de l'image."""
    me = strip.data; best = None
    for p in me.polygons:
        q = M.inverted() @ p.center
        if q.z > -.05: continue
        x, y = q.x / -q.z / K + W / 2, -q.y / -q.z / K + H / 2
        e = (x - px) ** 2 + (y - py) ** 2
        if best is None or e < best[0]: best = (e, p.center.copy(), p.normal.copy())
    _, c, n = best; v = (c - cam_o.location).normalized(); r_ = v - n * 2 * v.dot(n)
    return area(name, c + r_ * dist + Vector((0, 0, up)), c, size, power, recv, size_y=size_y)
rc_ = P(rx, ry, rd)
area('Cle_bobine', P(rx + 420, -330, 1.25), P(rx + 60, ry - 120, rd), .16, .5, C_REEL)
area('Contre_bobine', P(rx + 900, 250, 2.3), rc_, .2, 1.5, C_REEL)
fm = P(*path[2][:3])
area('Cle_pellicule', P(cx - 500, -700, 1.6), fm, .6, 30, C_FILM)
glint('Eclat_pellicule_1', film, 1880, 300, C_FILM, .06, .42, 1.4)
glint('Eclat_pellicule_2', film, 1625, 470, C_FILM, .05, .3, 1.4)
if not MOB:
    area('Cle_1er_plan', P(700, -500, .35), P(200, 760, .86), .2, 2.6, C_FORE)
    glint('Eclat_1er_plan', fore, 185, 700, C_FORE, .06, .55, .8)
# flaque : cartes lumineuses vues seulement par le reflet du sol
D_, HT = 40, 4.5
bpy.ops.mesh.primitive_plane_add(size=1); pl = bpy.context.object; pl.name = 'Lueur_reflet'
for c in list(pl.users_collection): c.objects.unlink(pl)
link(pl, C_LIGHT); g0 = P(cx, HORIZON, D_)
pl.location = (g0.x, g0.y, HT / 2); pl.rotation_euler = (math.pi / 2, 0, 0); pl.scale = (1100 * K * D_, HT, 1)
mg = bpy.data.materials.new('Lueur_reflet'); mg.use_nodes = True; nt = mg.node_tree; nt.nodes.clear()
def mt(op, a, b=None):
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]
tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sx.inputs[0])
tot = 0
for off, sig, amp in ((-235, 40, 1.0), (-90, 130, .32), (40, 45, .30), (225, 34, .85)):   # colonnes de lumiere (px)
    q = mt('DIVIDE', mt('SUBTRACT', sx.outputs[0], .5 + off / 1100), sig / 1100)
    tot = mt('ADD', tot, mt('MULTIPLY', mt('EXPONENT', mt('MULTIPLY', mt('MULTIPLY', q, q), -.5)), amp))
fall = mt('POWER', mt('SUBTRACT', 1.0, sx.outputs[1]), 1.6)
em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*AMBER, 1)
nt.links.new(mt('MULTIPLY', mt('MULTIPLY', tot, fall), globals().get('GLOW', 1.25)), em.inputs[1])
ou = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0], ou.inputs[0])
pl.data.materials.append(mg); pl.visible_camera = pl.visible_diffuse = pl.visible_shadow = False
pl.light_linking.receiver_collection = C_FLOOR
# micro-relief fixe du sol, etire en largeur
nt = MAT_FLOOR.node_tree; tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); nz = nt.nodes.new('ShaderNodeTexNoise')
bp = nt.nodes.new('ShaderNodeBump'); mp.inputs['Scale'].default_value = (.6, 5, 1); nz.inputs['Scale'].default_value = 1.2
bp.inputs['Strength'].default_value = .06; bp.inputs['Distance'].default_value = .02
nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], nz.inputs[0]); nt.links.new(nz.outputs[0], bp.inputs['Height'])
nt.links.new(bp.outputs[0], next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Normal'])
sp = bpy.data.lights.new('Flaque', 'SPOT'); sp.energy = 330000; sp.color = AMBER; sp.spot_size = math.radians(95); sp.spot_blend = 1; sp.shadow_soft_size = .5
so = link(bpy.data.objects.new('Flaque', sp), C_LIGHT); t = P(cx, HORIZON, 62); t.z = 0; so.location = (t.x, t.y + 1, 22)
so.rotation_euler = (t - so.location).to_track_quat('-Z', 'Y').to_euler(); so.visible_camera = False; so.visible_glossy = False
so.light_linking.receiver_collection = C_FLOOR

# ---------- vide : noir chaud #0A0705 vu par la camera et les reflets ----------
w = sc.world or bpy.data.worlds.new('Vide'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
VOID = globals().get('VOID', (.0100, .0080, .0064))
o = nt.nodes.new('ShaderNodeOutputWorld'); mx = nt.nodes.new('ShaderNodeMixShader'); lp = nt.nodes.new('ShaderNodeLightPath')
b0 = nt.nodes.new('ShaderNodeBackground'); b0.inputs[0].default_value = (0, 0, 0, 1)
b1 = nt.nodes.new('ShaderNodeBackground'); b1.inputs[0].default_value = (*VOID, 1)
orr = nt.nodes.new('ShaderNodeMath'); orr.operation = 'MAXIMUM'
nt.links.new(lp.outputs['Is Camera Ray'], orr.inputs[0]); nt.links.new(lp.outputs['Is Glossy Ray'], orr.inputs[1]); nt.links.new(orr.outputs[0], mx.inputs[0]); nt.links.new(b0.outputs[0], mx.inputs[1])
nt.links.new(b1.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])

# ---------- rendu ----------
r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.fps = 24; sc.frame_start, sc.frame_end = 1, 240; r.use_motion_blur = False; r.use_persistent_data = True
c = sc.cycles; c.device = 'GPU'; c.samples = 128; c.use_adaptive_sampling = False; c.use_denoising = True
c.denoiser = 'OPENIMAGEDENOISE'; c.seed = 7; c.use_animated_seed = False   # grain fige => pas de scintillement
c.max_bounces = 6; c.transparent_max_bounces = 12; c.sample_clamp_indirect = 2; c.sample_clamp_direct = 12
c.caustics_reflective = c.caustics_refractive = False
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
sc.frame_set(1)
