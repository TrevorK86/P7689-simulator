# -*- coding: utf-8 -*-
# P7689 real 3D model builder (Blender 5.3, units: mm)
import bpy, bmesh, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PROFILE = None
_pf = os.path.join(HERE, "profile_width.json")
if os.path.exists(_pf):
    import json as _json
    _pd = _json.load(open(_pf, "r"))
    PROFILE = list(zip(_pd["z"], _pd["hw"]))
S = 0.14994          # mm per pixel of the 350x1060 studio reference
CX, ZY = 175.0, 121.0

def px(x, y):
    # X right, Z up (negative down the phone), front face = -Y
    return ((x - CX) * S, -(y - ZY) * S)

# body-only outline (pixel coords from the traced silhouette, antenna removed)
BODY_PX = [(247,241),(298,296),(301,301),(305,317),(307,342),(306,363),(312,372),(311,396),(313,407),(308,416),
           (309,671),(301,892),(299,914),(296,926),(290,939),(279,955),(263,970),(238,983),(216,987),(153,988),
           (118,985),(105,981),(84,968),(65,947),(56,929),(51,908),(44,746),(42,560),(38,557),(39,531),(37,522),
           (38,516),(43,513),(41,509),(42,481),(44,478),(40,476),(37,464),(41,407),(39,374),(43,358),(49,352),
           (49,325),(53,305),(64,281),(71,271),(88,254),(101,245),(115,238),(145,229),(168,226),(197,227),(221,232)]
BODY = [((x - CX) * S, (y - ZY) * S) for x, y in BODY_PX]   # profile table in top-down mm
Z_TOP = -(226 - ZY) * S   # -15.7 (phone top of body)
Z_BOT = -(988 - ZY) * S   # -130  (phone bottom)

# ---------- scene reset ----------
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for blk in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
    for it in list(blk):
        if it.users == 0:
            blk.remove(it)

scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 0.001
scene.unit_settings.length_unit = 'MILLIMETERS'

# ---------- materials ----------
def make_mat(name, color, metallic=0.0, rough=0.5, emission=None, estr=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = None
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            bsdf = n; break
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = estr
    return m

M_BODY = make_mat('MAT-body-back-light', (0.68, 0.75, 0.84), 0.30, 0.50)
M_FRONT = make_mat('MAT-front-dark', (0.255, 0.272, 0.289), 0.30, 0.55)
M_KEY = make_mat('MAT-key-chrome', (0.86, 0.88, 0.90), 0.65, 0.26)
M_MIRROR = make_mat('MAT-rocker-mirror', (0.90, 0.92, 0.94), 0.55, 0.20)
M_BEZEL = make_mat('MAT-bezel', (0.68, 0.78, 0.73), 0.0, 0.50)
M_SCREEN = make_mat('MAT-screen', (0.02, 0.20, 0.40), 0.0, 0.12, (0.02, 0.22, 0.45), 0.7)
M_DARK = make_mat('MAT-dark', (0.06, 0.07, 0.08), 0.2, 0.45)
M_STRIP = make_mat('MAT-side-gold', (0.56, 0.47, 0.37), 0.55, 0.35)
M_ANT = make_mat('MAT-antenna', (0.28, 0.31, 0.33), 0.2, 0.55)
M_TEXT = make_mat('MAT-text-dark', (0.12, 0.15, 0.16), 0.1, 0.5)
M_BLACK = make_mat('MAT-black', (0.01, 0.01, 0.012), 0.0, 0.6)
M_GOLD = make_mat('MAT-gold', (0.85, 0.66, 0.22), 0.9, 0.28)
M_SEAM = make_mat('MAT-seam', (0.30, 0.32, 0.34), 0.2, 0.55)
M_SOFT = make_mat('MAT-rocker-soft', (0.17, 0.15, 0.14), 0.05, 0.62)
M_GLASS = make_mat('MAT-glass', (0.85, 0.93, 0.97), 0.0, 0.05)
for _n in M_GLASS.node_tree.nodes:
    if _n.type == 'BSDF_PRINCIPLED':
        _n.inputs['Alpha'].default_value = 0.16
        break
for _attr, _val in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED'), ('shadow_method', 'NONE')):
    try: setattr(M_GLASS, _attr, _val)
    except Exception: pass
M_POWER_RED = make_mat('MAT-power-red', (0.56, 0.24, 0.22), 0.05, 0.55)
M_KEY_RED = make_mat('MAT-key-red', (0.82, 0.12, 0.12), 0.05, 0.5)
M_KEY_GREEN = make_mat('MAT-key-green', (0.10, 0.68, 0.22), 0.05, 0.5)

def make_decal_mat(name, png):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = None
    for n in nt.nodes:
        if n.type == 'BSDF_PRINCIPLED': bsdf = n; break
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(png)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    for attr, val in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED'), ('shadow_method', 'NONE')):
        try: setattr(m, attr, val)
        except Exception: pass
    return m

def decal_plane(name, png, w, h, x, y, z, back=False):
    rot = (math.radians(90), 0, math.radians(180)) if back else (math.radians(90), 0, 0)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(x, y, z), rotation=rot)
    ob = bpy.context.active_object; ob.name = name
    ob.scale = (w, h, 1.0)
    ob.data.materials.append(make_decal_mat('MAT-decal-' + name, png))
    return ob

def decal_patch(name, png, cx, cz, w, h, yfunc, nx=14, nz=8):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    grid = []
    for j in range(nz + 1):
        v = j / nz
        z = cz - h / 2.0 + h * v
        row = []
        for i in range(nx + 1):
            u = i / nx
            x = cx - w / 2.0 + w * u
            row.append((bm.verts.new((x, yfunc(x, z), z)), u, v))
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            a = grid[j][i]; b = grid[j][i + 1]; c = grid[j + 1][i + 1]; d = grid[j + 1][i]
            f = bm.faces.new((a[0], b[0], c[0], d[0]))
            for lp, vert in zip(f.loops, (a, b, c, d)):
                lp[uvl].uv = (vert[1], vert[2])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(make_decal_mat('MAT-decal-' + name, png))
    return ob

# ---------- profile functions ----------
def interp(tbl, z):
    if z <= tbl[0][0]: return tbl[0][1]
    if z >= tbl[-1][0]: return tbl[-1][1]
    for i in range(len(tbl)-1):
        z0, v0 = tbl[i]; z1, v1 = tbl[i+1]
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0) if z1 > z0 else 0.0
            return v0 + (v1 - v0) * t
    return tbl[-1][1]

# half thickness along length (soap-bar profile: thickest around the display/keys zone)
THK = [(15.7, 4.5), (17.5, 6.15), (20, 7.2), (24, 7.8), (30, 8.18), (40, 8.48), (52, 8.63), (64, 8.63),
       (78, 8.55), (92, 8.4), (104, 8.18), (112, 7.88), (118, 7.43), (123, 6.68), (126.5, 5.48), (128.8, 3.9), (130.2, 1.8)]

def half_width(z):
    if PROFILE:
        return max(0.0, interp(PROFILE, -z))
    z = -z
    xs = []
    n = len(BODY)
    for i in range(n):
        x1, z1 = BODY[i]; x2, z2 = BODY[(i+1) % n]
        if (z1 <= z < z2) or (z2 <= z < z1):
            t = (z - z1) / (z2 - z1)
            xs.append(x1 + (x2 - x1) * t)
    if not xs: return 0.0
    return (max(xs) - min(xs)) * 0.5

def half_thick(z):
    return interp(THK, -z)

PE = 8.0  # superellipse exponent (higher = flatter faces, tighter corners)

# numeric/keypad section: the whole lower (dark front shell) region is thinned ~20%
# relative to the screen section; the back panel is untouched.
def dent(x, z):
    zz = -z
    T_screen = 2.0 * half_thick(-50.2)      # screen-area full thickness (~17.3 mm)
    T_target = 0.80 * T_screen              # numeric region target (~13.8 mm)
    lo0, lo1, hi0, hi1 = 71.0, 93.0, 118.0, 126.0
    if zz <= lo0 or zz >= hi1: return 0.0
    if zz < lo1:
        t = (zz - lo0) / (lo1 - lo0); w = t * t * (3.0 - 2.0 * t)
    elif zz <= hi0:
        w = 1.0
    else:
        t = (hi1 - zz) / (hi1 - hi0); w = t * t * (3.0 - 2.0 * t)
    d = 2.0 * half_thick(z) - T_target
    if d <= 0.0: return 0.0
    hw = half_width(z)
    if hw <= 0: return 0.0
    r = min(1.0, abs(x) / hw)
    f = (1.0 - r ** PE) ** (1.0 / PE)      # 1 at centre, 0 at the side edge
    return d * w * f

def _zone(x, zz, cx, cz, hx, hz, p):
    u = abs((x - cx) / hx); v = abs((zz - cz) / hz)
    return (u ** p + v ** p) ** (1.0 / p)

BEZEL_TOP_ZZ = 33.3
BEZEL_HH = 40.2
BEZEL_HW = 16.9

BEZEL_PROFILE = [(0, 0.2822), (0.0078, 0.3659), (0.0156, 0.492), (0.0234, 0.6179), (0.0312, 0.7106), (0.0684, 0.8059), (0.1074, 0.8812), (0.1465, 0.9328), (0.1855, 0.9612), (0.2246, 0.9778), (0.2637, 0.9857), (0.3027, 0.9911), (0.3418, 0.9946), (0.3809, 0.9964), (0.4199, 0.9946), (0.459, 0.9898), (0.498, 0.9821), (0.5371, 0.9704), (0.5762, 0.9537), (0.6152, 0.9315), (0.6543, 0.9042), (0.6934, 0.8718), (0.7324, 0.8337), (0.7715, 0.7888), (0.8105, 0.7372), (0.8496, 0.6817), (0.8887, 0.6286), (0.9043, 0.5826), (0.9199, 0.5433), (0.9355, 0.5055), (0.9512, 0.457), (0.9668, 0.3324), (0.9824, 0.1902), (0.9922, 0.0887), (1, 0)]

def bezel_rel_w(t):
    if t <= 0.0 or t >= 1.0: return 0.0
    return interp(BEZEL_PROFILE, t)

def bezel_bump(x, z):
    if x * x + (z + 73.8) ** 2 < 4.95 ** 2:
        return 0.0
    zz = -z
    t = (zz - BEZEL_TOP_ZZ) / BEZEL_HH
    if t <= 0.0 or t >= 1.0: return 0.0
    w = BEZEL_HW * bezel_rel_w(t)
    if w <= 1e-6: return 0.0
    u = abs(x) / w
    if u >= 1.0: return 0.0
    e = min(t, 1.0 - t) / 0.05
    st = min(1.0, e); st = st * st * (3.0 - 2.0 * st)
    return 1.25 * (1.0 - u * u) ** 1.2 * st

def screen_recess(x, z):
    return 0.0

MIC_CX, MIC_CZ = 4.4, -120.6
MIC_ROT = math.radians(15.0)

def mic_bump(x, z):
    dx = x - MIC_CX; dz = z - MIC_CZ
    cr, sr = math.cos(MIC_ROT), math.sin(MIC_ROT)
    rx = dx * cr + dz * sr
    rz = -dx * sr + dz * cr
    u = abs(rx / 7.5); v = abs(rz / 5.0)
    m = (u ** 2.2 + v ** 2.2) ** (1.0 / 2.2)
    return 0.0 if m >= 1.0 else 3.0 * (1.0 - m * m) ** 1.5

def front_surface(x, z):
    hw = half_width(z); ht = half_thick(z)
    if hw <= 0 or ht <= 0: return 0.0
    r = min(1.0, abs(x) / hw)
    return -ht * (1.0 - r ** PE) ** (1.0 / PE) + dent(x, z) - bezel_bump(x, z) + screen_recess(x, z) - mic_bump(x, z)

def front_y(x, z):
    return front_surface(x, z)

BEZEL_OFF = 0.16

def back_taper(z):
    # back panel gently thins from the 4-key level (zz=100) down to the charging port
    zz = -z
    if zz <= 100.0: return 0.0
    t = min(1.0, (zz - 100.0) / 28.0)
    return 2.4 * t * t * (3.0 - 2.0 * t)

def latch_dish(x, z):
    # planar slope inside the battery-cover latch: outer (bottom) flush 0 -> inner (top / seam side) 1mm deep
    u = x / 5.65; v = (z + 53.4) / 7.55
    if u * u + v * v >= 1.0: return 0.0
    s_ = (z + 60.95) / (60.95 - 45.85)
    return 1.0 * max(0.0, min(1.0, s_))

def back_y(x, z):
    hw = half_width(z); ht = half_thick(z)
    if hw <= 0 or ht <= 0: return 0.0
    r = min(1.0, abs(x) / hw)
    f = (1.0 - r ** PE) ** (1.0 / PE)
    yv = max(0.0, ht - back_taper(z)) * f - latch_dish(x, z)
    if abs(z + 45.4) < 0.5:
        yv -= 0.55 * (0.5 - abs(z + 45.4)) / 0.5
    return yv

SEAM_Z0 = -(226 - ZY) * S
SEAM_Z1 = -(946 - ZY) * S

# ---------- body mesh ----------
def build_body():
    N = 96
    _angs = set([round(2 * math.pi * k / 160, 5) for k in range(160)])
    for yy in (0.10, 0.22, 0.32, 0.40, 0.50):
        th0 = math.asin(min(0.999, (yy / 8.7) ** (PE / 2.0)))
        for a in (th0, -th0, math.pi - th0, math.pi + th0):
            _angs.add(round(a % (2 * math.pi), 5))
    angles = sorted(_angs)
    M = len(angles)
    bm = bmesh.new()
    rings = []
    for i in range(N + 1):
        t = i / N
        # denser sampling near the ends
        z = Z_TOP + (Z_BOT - Z_TOP) * (0.5 - 0.5 * math.cos(math.pi * t))  
        hw = max(0.35, half_width(z))
        ht = max(0.35, half_thick(z))
        # tiny closing rounding only for the last ~1.2mm so the end face is not a flat disc
        for _end, _R in ((Z_TOP, 1.2), (Z_BOT, 1.2)):
            _d = (z - _end) if _end == Z_TOP else (_end - z)
            if 0.0 <= _d < _R:
                _f = math.sqrt(max(0.0, 1.0 - (1.0 - _d / _R) ** 2))
                hw *= max(0.02, _f); ht *= max(0.02, _f)
        ring = []
        for k in range(M):
            th = angles[k]
            c = math.cos(th); s = math.sin(th)
            x = hw * math.copysign(abs(c) ** (2.0 / PE), c)
            y = ht * math.copysign(abs(s) ** (2.0 / PE), s)
            if y > 0:
                y = y * max(0.05, (ht - back_taper(z)) / ht) - latch_dish(x, z)
                if abs(z + 45.4) < 0.5:
                    y -= 0.55 * (0.5 - abs(z + 45.4)) / 0.5
            if y < 0: y += dent(x, z) - bezel_bump(x, z) + screen_recess(x, z) - mic_bump(x, z)
            ay = abs(y)
            if ay < 0.5 and SEAM_Z1 <= z <= SEAM_Z0:
                g = 0.45 if ay <= 0.32 else 0.45 * (0.5 - ay) / 0.18
                g = min(g, abs(x) * 0.55)
                x -= math.copysign(g, x)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(N):
        a = rings[i]; b = rings[i + 1]
        for k in range(M):
            bm.faces.new((a[k], a[(k + 1) % M], b[(k + 1) % M], b[k]))
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('GEO-body')
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new('GEO-body', me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_BODY)
    ob.data.materials.append(M_FRONT)
    ob.data.materials.append(M_BEZEL)
    ob.data.materials.append(M_DARK)
    for p in me.polygons:
        cz_ = p.center.z
        if p.center.y < -0.05:
            p.material_index = 1
        else:
            p.material_index = 0
    return ob

body = build_body()

def build_bezel_panel():
    nv = 92; nu = 40
    bm = bmesh.new(); rows = []
    for j in range(nv + 1):
        t = 0.5 - 0.5 * math.cos(math.pi * j / nv)
        w = max(0.06, BEZEL_HW * bezel_rel_w(t))
        z = -(BEZEL_TOP_ZZ + t * BEZEL_HH)
        row = []
        for i in range(nu + 1):
            u = -1.0 + 2.0 * i / nu
            x = u * w
            y = front_surface(x, z) - BEZEL_OFF
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for j in range(nv):
        a = rows[j]; b = rows[j + 1]
        for i in range(nu):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('GEO-bezel-panel'); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new('GEO-bezel-panel', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_BEZEL)
    md = ob.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.25; md.offset = -1.0
    return ob

build_bezel_panel()

# ---------- plate helpers ----------
def rr(w, h, r, seg=5):
    r = min(r, w * 0.5 - 0.01, h * 0.5 - 0.01)
    pts = []
    cs = [(w/2 - r, h/2 - r, 0), (-(w/2 - r), h/2 - r, 90), (-(w/2 - r), -(h/2 - r), 180), (w/2 - r, -(h/2 - r), 270)]
    for cx, cz, a0 in cs:
        for i in range(seg + 1):
            a = math.radians(a0 + 90.0 * i / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts

def plate_xz(name, pts, thick, yc, mat, bevel=0.25):
    bm = bmesh.new()
    top = [bm.verts.new((x, yc - thick/2, z)) for x, z in pts]
    bot = [bm.verts.new((x, yc + thick/2, z)) for x, z in pts]
    n = len(pts)
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    for i in range(n):
        bm.faces.new((top[i], top[(i+1) % n], bot[(i+1) % n], bot[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    if bevel > 0:
        md = ob.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 3; md.limit_method = 'ANGLE'
    return ob

def plate_px(name, x1, y1, x2, y2, mat, corner=0.45, thick=2.4, proud=0.6, bevel=0.25, side='front'):
    ax, az = px(x1, y1); bx, bz = px(x2, y2)
    xc = (ax + bx) / 2; zc = (az + bz) / 2
    w = abs(bx - ax); h = abs(bz - az)
    r = min(w, h) * corner
    pts = [(x + xc, z + zc) for x, z in rr(w, h, r)]
    if side == 'front':
        sy = front_y(xc, zc)
        yc = sy + proud - 0.5 * thick   # outer face sits proud mm in front of the surface
    else:
        sy = back_y(xc, zc)
        yc = sy - proud + 0.5 * thick
    return plate_xz(name, pts, thick, yc, mat, bevel)

# ---------- front bezel: smooth raised boss in the body surface + recessed screen ----------
scr_cx, scr_cz = px(175, 455.5)
SC = 8
sx = rr(27.6, 21.4, 1.6, SC)
_ys = []
for _i in range(21):
    _x = -13.4 + 26.8 * _i / 20.0
    for _j in range(17):
        _z = scr_cz + 10.0 - 20.0 * _j / 16.0
        _ys.append(front_surface(_x, _z))
scr_out_y = min(_ys) - BEZEL_OFF - 0.06
screen = plate_xz('GEO-screen', [(x + scr_cx, z + scr_cz) for x, z in sx], 1.2, scr_out_y + 0.6, M_SCREEN, 0.15)
# slightly-arched transparent glass cover over the screen window (1mm thick)
def build_screen_glass():
    # one continuous glass sheet covering the whole grey-green bezel + screen area
    _bf = front_surface(0.0, scr_cz) - BEZEL_OFF
    nv, nu = 92, 40
    bm = bmesh.new(); rows = []
    for j in range(nv + 1):
        t = 0.5 - 0.5 * math.cos(math.pi * j / nv)
        w = max(0.06, BEZEL_HW * bezel_rel_w(t))
        z = -(BEZEL_TOP_ZZ + t * BEZEL_HH)
        row = []
        for i in range(nu + 1):
            u = -1.0 + 2.0 * i / nu
            x = u * w
            arch = 0.28 * (1.0 - u * u) * max(0.0, math.sin(math.pi * t))
            row.append(bm.verts.new((x, front_surface(x, z) - BEZEL_OFF - 0.02 - arch, z)))
        rows.append(row)
    for j in range(nv):
        for i in range(nu):
            a = rows[j][i]; b = rows[j][i + 1]; c = rows[j + 1][i + 1]; d = rows[j + 1][i]
            bm.faces.new((a, b, c, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('GEO-screen-glass'); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new('GEO-screen-glass', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_GLASS)
    md = ob.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 1.0; md.offset = -1.0
    return ob
build_screen_glass()
build_screen_glass()
bz_out_y = front_surface(0.0, px(175, 469)[1]) - 0.02

# ---------- front keys: smooth domed bumps ----------
DOME_DEPTH = 1.05
DOME_P = 3.2
DOME_E = 0.72

def dome_h(u, v, p=DOME_P, depth=None):
    m = (abs(u) ** p + abs(v) ** p) ** (1.0 / p)
    return 0.0 if m >= 1.0 else (DOME_DEPTH if depth is None else depth) * (1.0 - m * m) ** DOME_E

def dome_key(name, x1, y1, x2, y2, nx=18, nv=8, p=DOME_P, rot=0.0, depth=None):
    ax, az = px(x1, y1); bx, bz = px(x2, y2)
    xc = (ax + bx) / 2.0; zc = (az + bz) / 2.0
    W = abs(bx - ax); H = abs(bz - az)
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    bm = bmesh.new(); rows = []
    for i in range(0, nx + 1):
        u = -1.0 + 2.0 * i / nx
        vmax = (1.0 - min(1.0, abs(u) ** p)) ** (1.0 / p) * 0.999
        if i == 0 or i == nx or vmax < 0.03:
            dx = u * W / 2.0; dz = 0.0
            if rot:
                dx, dz = dx * ca - dz * sa, dx * sa + dz * ca
            x = xc + dx; z = zc + dz
            y = front_surface(x, z) - dome_h(u, 0.0, p)
            rows.append([bm.verts.new((x, y, z))])
            continue
        row = []
        for j in range(nv + 1):
            v = -vmax + 2.0 * vmax * j / nv
            dx = u * W / 2.0; dz = v * H / 2.0
            if rot:
                dx, dz = dx * ca - dz * sa, dx * sa + dz * ca
            x = xc + dx; z = zc + dz
            y = front_surface(x, z) - dome_h(u, v, p, depth)
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a = rows[i]; b = rows[i + 1]
        if len(a) == 1 and len(b) > 1:
            for j in range(nv):
                bm.faces.new((a[0], b[j + 1], b[j]))
        elif len(b) == 1 and len(a) > 1:
            for j in range(nv):
                bm.faces.new((a[j], a[j + 1], b[0]))
        elif len(a) > 1 and len(b) > 1:
            for j in range(nv):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_KEY)
    return ob

def dome_key_egg(name, x1, y1, x2, y2, rot, p=2.2, nx=18, ny=14, point=1):
    # watermelon-seed shape: rounded at one end, pointed at the other (point = +1 -> tip at +x)
    ax, az = px(x1, y1); bx, bz = px(x2, y2)
    xc = (ax + bx) / 2.0; zc = (az + bz) / 2.0
    W = abs(bx - ax); H = abs(bz - az)
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    bm = bmesh.new(); rows = []
    for i in range(0, nx + 1):
        u = (-1.0 + 2.0 * i / nx) * point
        # vertical half-extent shrinks towards the pointed end
        g = max(0.05, (0.5 - 0.5 * u) ** 0.32)
        vmax = (1.0 - min(1.0, abs(u) ** p)) ** (1.0 / p) * g
        if i == 0 or i == nx or vmax < 0.03:
            dx = u * W / 2.0; dz = 0.0
            dx, dz = dx * ca - dz * sa, dx * sa + dz * ca
            rows.append([bm.verts.new((xc + dx, front_surface(xc + dx, zc + dz) , zc + dz))])
            continue
        row = []
        for j in range(0, ny + 1):
            v = -1.0 + 2.0 * j / ny
            vv = v * vmax
            mm = (abs(u) ** p + (abs(vv) / g) ** p) ** (1.0 / p)
            h = 0.0 if mm >= 1.0 else DOME_DEPTH * (1.0 - mm * mm) ** DOME_E
            dx = u * W / 2.0; dz = vv * H / 2.0
            dx, dz = dx * ca - dz * sa, dx * sa + dz * ca
            x = xc + dx; z = zc + dz
            row.append(bm.verts.new((x, front_surface(x, z) - h, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a = rows[i]; b = rows[i + 1]
        if len(a) == 1 and len(b) > 1:
            for j in range(ny):
                bm.faces.new((a[0], b[j + 1], b[j]))
        elif len(b) == 1 and len(a) > 1:
            for j in range(ny):
                bm.faces.new((a[j], a[j + 1], b[0]))
        elif len(a) > 1 and len(b) > 1:
            for j in range(ny):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_KEY)
    return ob

keys = [
    ('C', 59, 579, 121, 619), ('M', 143, 590, 207, 634), ('OK', 224, 579, 286, 619),
    ('MSG', 57, 656, 120, 694), ('UP', 225, 657, 287, 695)
]
KEY_SHAPE = {'C': (2.2, -20.0), 'M': (2.0, 0.0), 'OK': (2.2, 20.0), 'MSG': (2.2, -15.0), 'UP': (2.2, 15.0)}
for nm, x1, y1, x2, y2 in keys:
    _p, _rot = KEY_SHAPE.get(nm, (DOME_P, 0.0))
    if nm == 'C':
        dome_key_egg('GEO-key-C', x1, y1, x2, y2, _rot, 2.2, 18, 14, 1)
    elif nm == 'OK':
        # literal mirror copy of the C key, placed at the OK position
        _cxo = ((x1 + x2) / 2.0 - CX) * S
        _cxc = ((59 + 121) / 2.0 - CX) * S
        _c_src = bpy.data.objects.get('GEO-key-C')
        _me2 = _c_src.data.copy()
        for _v in _me2.vertices:
            _v.co.x = -_v.co.x + (_cxo + _cxc)
        _ob2 = bpy.data.objects.new('GEO-key-OK', _me2)
        bpy.context.collection.objects.link(_ob2)
    elif nm == 'M':
        dome_key('GEO-key-M', x1, y1, x2, y2, 20, 8, _p, _rot)
    else:
        dome_key('GEO-key-' + nm, x1, y1, x2, y2, 20, 8, _p, _rot)

digits = [('1',66,724),('2',144,724),('3',222,724),('4',66,770),('5',144,770),('6',222,770),
          ('7',66,816),('8',144,816),('9',222,816),('*',66,862),('0',144,862),('#',222,862)]
for nm, x1, y1 in digits:
    _drot = -15.0 if x1 < 100 else (15.0 if x1 > 200 else 0.0)
    _dy = -13.34 if (x1 < 100 or x1 > 200) else 0.0
    dome_key('GEO-digit-' + nm, x1, y1 + _dy, x1 + 62, y1 + 34 + _dy, 14, 6, 2.6, _drot)
dome_key('GEO-key-POWER', 90, 913, 130, 937, 14, 6, 2.2, -20.0)

def key_top_y(x1, y1, x2, y2, dz=0.0, dx=0.0):
    ax, az = px(x1, y1); bx, bz = px(x2, y2)
    xc = (ax + bx) / 2.0; zc = (az + bz) / 2.0; H = abs(bz - az)
    v = dz / (H / 2.0)
    return front_surface(xc + dx, zc + dz) - dome_h(0.0, max(-0.99, min(0.99, v))) - 0.04

# ---------- center rocker: pointed-end lens chrome bar + dark centre button with up/down triangles ----------
rcx, rcz = px(175, 671)
RW, RH, RD = 13.0, 4.7, 1.85

def build_rocker_bar():
    nx = 40; nv = 10
    bm = bmesh.new(); rows = []
    for i in range(1, nx):
        u = -1.0 + 2.0 * i / nx
        hz = RH / 2.0 * max(0.0, 1.0 - u * u) ** 0.78
        if hz < 0.05: hz = 0.05
        row = []
        for j in range(nv + 1):
            vv = -1.0 + 2.0 * j / nv
            x = rcx + u * RW / 2.0
            z = rcz + vv * hz
            h = RD * max(0.0, 1.0 - u * u) ** 0.5 * max(0.0, 1.0 - vv * vv) ** 0.5
            y = front_surface(x, z) - h
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a = rows[i]; b = rows[i + 1]
        for j in range(nv):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('GEO-rocker-bar'); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new('GEO-rocker-bar', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_MIRROR)
    ob.data.materials.append(M_SOFT)
    for pl in ob.data.polygons:
        if abs(pl.center.x - rcx) < 2.35: pl.material_index = 1
    return ob

build_rocker_bar()
fs_r = front_surface(rcx, rcz)
mid_face = fs_r - RD

def rocker_tri(name, dz, up):
    w, h = 2.1, 1.05
    if up:
        pts = [(rcx - w / 2, rcz + dz - h / 2), (rcx + w / 2, rcz + dz - h / 2), (rcx, rcz + dz + h / 2)]
    else:
        pts = [(rcx - w / 2, rcz + dz + h / 2), (rcx + w / 2, rcz + dz + h / 2), (rcx, rcz + dz - h / 2)]
    plate_xz(name, pts, 0.18, mid_face - 0.03 + 0.09, M_KEY, 0.04)

rocker_tri('GEO-rocker-tri-up', 0.68, True)
rocker_tri('GEO-rocker-tri-down', -0.68, False)

# ---------- antenna ----------
ax_px, _ = px(275, 121)   # antenna centre x = +15mm
ANT_Y = 4.4
# antenna: thicker (front edge unchanged, back edge +2mm); split by a carved groove band at z=-22
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=3.9, radius2=3.4, depth=17.75, location=(ax_px, ANT_Y, -12.875))
ant = bpy.context.active_object; ant.name = 'GEO-antenna'; ant.data.materials.append(M_ANT)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3.05, depth=0.5, location=(ax_px, ANT_Y, -22.0))
_grv = bpy.context.active_object; _grv.name = 'GEO-antenna-groove'; _grv.data.materials.append(M_SEAM)
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=2.9, radius2=3.9, depth=21.75, location=(ax_px, ANT_Y, -33.125))
ant2 = bpy.context.active_object; ant2.name = 'GEO-antenna-lower'; ant2.data.materials.append(M_BODY)
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=3.4, radius2=2.4, depth=1.0, location=(ax_px, ANT_Y, -3.5))
atip = bpy.context.active_object; atip.name = 'GEO-antenna-tip'; atip.data.materials.append(M_ANT)

def antenna_slot_cut(theta_deg, zc=-12.0, length=8.9, width=0.45, r_ant=3.4, depth=0.42, n=16):
    th = math.radians(theta_deg)
    ux, uy = math.cos(th), math.sin(th)
    tx, ty = -math.sin(th), math.cos(th)
    bm = bmesh.new()
    r_in, r_out = r_ant - depth, r_ant + 0.6
    rings = []
    for i in range(n):
        t = -1.0 + 2.0 * i / (n - 1)
        hw = width * (1.0 - abs(t) ** 0.9) + 0.02
        row = []
        for (rad, sgn) in ((r_out, -1), (r_out, 1), (r_in, 1), (r_in, -1)):
            x = ax_px + ux * rad + tx * sgn * hw
            y = ANT_Y + uy * rad + ty * sgn * hw
            row.append(bm.verts.new((x, y, zc + t * length / 2.0)))
        rings.append(row)
    for i in range(n - 1):
        a = rings[i]; b = rings[i + 1]
        for k4 in range(4):
            k2 = (k4 + 1) % 4
            bm.faces.new((a[k4], a[k2], b[k2], b[k4]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('CUT-antenna-slot'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('CUT-antenna-slot', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_ANT)
    return ob

_ant_ob = bpy.data.objects.get('GEO-antenna')
if _ant_ob is not None:
    for _ang in (0, 90, 180, 270):
        _sc = antenna_slot_cut(_ang)
        _md = _ant_ob.modifiers.new('slot', 'BOOLEAN'); _md.operation = 'DIFFERENCE'; _md.object = _sc
        bpy.context.view_layer.objects.active = _ant_ob
        bpy.ops.object.modifier_apply(modifier=_md.name)
        bpy.data.objects.remove(_sc, do_unlink=True)

# ---------- side details ----------
def plate_yz(name, pts, thick, xc, mat, bevel=0.15):
    bm = bmesh.new()
    a = [bm.verts.new((xc - thick / 2.0, y, z)) for y, z in pts]
    b = [bm.verts.new((xc + thick / 2.0, y, z)) for y, z in pts]
    n = len(pts)
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    if bevel > 0:
        md = ob.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 3; md.limit_method = 'ANGLE'
    return ob

# side strips & button coordinates
z1 = -(358 - ZY) * S; z2 = -(477 - ZY) * S; zc = (z1 + z2) / 2.0
z1b = -(517 - ZY) * S; z2b = -(560 - ZY) * S; zcb = (z1b + z2b) / 2.0
zr = -(388 - ZY) * S
# rounded-square side button (squircle), slightly domed
def side_dome(name, zc, half_z, half_y, p=2.8, depth=1.1, nx=18, nv=8, rim=0.0, mat=None, sign=1.0):
    bm = bmesh.new(); rows = []
    for i in range(0, nx + 1):
        u = -1.0 + 2.0 * i / nx
        vmax = (1.0 - min(1.0, abs(u) ** p)) ** (1.0 / p) * 0.999
        if i == 0 or i == nx or vmax < 0.03:
            z = zc + u * half_z
            rows.append([bm.verts.new((sign * half_width(z), 0.0, z))])
            continue
        row = []
        for j in range(nv + 1):
            v = -vmax + 2.0 * vmax * j / nv
            y = v * half_y
            z = zc + u * half_z
            htz = max(0.1, half_thick(z))
            f = (1.0 - min(1.0, abs(y) / htz) ** PE) ** (1.0 / PE)
            m = (abs(u) ** p + abs(v) ** p) ** (1.0 / p)
            if m >= 1.0:
                h = 0.0
            elif rim > 0.0:
                t = min(1.0, (1.0 - m) / rim)
                h = depth * t * t * (3.0 - 2.0 * t)
            else:
                h = depth * (1.0 - m * m) ** 0.7
            row.append(bm.verts.new((sign * (half_width(z) * f + h), y, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a = rows[i]; b = rows[i + 1]
        if len(a) == 1 and len(b) > 1:
            for j in range(nv):
                bm.faces.new((a[0], b[j + 1], b[j]))
        elif len(b) == 1 and len(a) > 1:
            for j in range(nv):
                bm.faces.new((a[j], a[j + 1], b[0]))
        elif len(a) > 1 and len(b) > 1:
            for j in range(nv):
                bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat if mat is not None else M_KEY)
    return ob

side_dome('GEO-side-button-R', zr, 2.6, 2.5, 3.4, 1.05, 20, 10, 0.29, M_STRIP)
side_dome('GEO-vol-strip', zc, abs(z2 - z1) / 2.0, 2.3, 3.0, 0.72, 22, 8, 0.30, M_STRIP, -1.0)
side_dome('GEO-side-note', zcb, abs(z2b - z1b) / 2.0, 1.95, 3.0, 0.66, 16, 8, 0.33, M_STRIP, -1.0)
# 3.5mm headphone jack: flat ring conforming to the left side surface
zj = -(330 - ZY) * S

def side_ring(name, zc, r_in, r_out, sign=-1, off=0.04, n=40):
    bm = bmesh.new(); rows = []
    for rad in (r_in, r_out):
        row = []
        for k in range(n):
            th = 2.0 * math.pi * k / n
            y = rad * math.sin(th)
            z = zc + rad * math.cos(th)
            htz = max(0.1, half_thick(z))
            f = (1.0 - min(1.0, abs(y) / htz) ** PE) ** (1.0 / PE)
            x = sign * (half_width(z) * f + off)
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    a, b = rows
    for k in range(n):
        k2 = (k + 1) % n
        bm.faces.new((a[k], a[k2], b[k2], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_BLACK)
    return ob

side_ring('GEO-headphone-jack', zj, 1.15, 1.78)

# (seam bars across the buttons removed: the parting line stops at the buttons)

# ---------- back details ----------
def back_patch(name, z0, z1, halfw, mat, off=0.3, nz=26, nx=10, round_top=7.0, round_bot=12.0):
    bm = bmesh.new()
    rows = []
    for i in range(nz + 1):
        z = z0 + (z1 - z0) * i / nz
        f = 1.0
        if round_top > 0 and (z - z0) < round_top:
            u = (round_top - (z - z0)) / round_top
            f = min(f, math.sqrt(max(0.0, 1.0 - u * u)))
        if round_bot > 0 and (z1 - z) < round_bot:
            u = (round_bot - (z1 - z)) / round_bot
            f = min(f, math.sqrt(max(0.0, 1.0 - u * u)))
        hw = min(halfw * f, half_width(z) * 0.97)
        row = []
        for k in range(nx + 1):
            x = -hw + 2.0 * hw * k / nx if nx > 0 else 0.0
            y = back_y(x, z) + off
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for i in range(nz):
        for k in range(nx):
            bm.faces.new((rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    md = ob.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.9; md.offset = -1.0
    return ob

# battery door (spans from the seam at z=-45.5 to near the bottom)
DOOR_Z0 = -45.4
DOOR_Z1 = -(966 - ZY) * S   # near the bottom of the phone
back_patch('GEO-battery-door', DOOR_Z0, DOOR_Z1, 15.9, M_BODY, off=0.30, round_top=5.0, round_bot=14.0)
# battery-cover seam: flush dark line on the back and around the sides
# (battery-cover seam is now carved into the back surface)

# battery-cover seam wraps around both sides to the body equator
def wrap_seam(name, z0, half=0.36, off=0.42, n=56):
    bm = bmesh.new(); rows = []
    hw0 = half_width(z0); ht0 = half_thick(z0)
    for k in range(n + 1):
        th = math.pi * k / n
        c = math.cos(th); s = math.sin(th)
        x = hw0 * math.copysign(abs(c) ** (2.0 / PE), c)
        y = ht0 * math.copysign(abs(s) ** (2.0 / PE), s)
        r = math.hypot(x, y) or 1.0
        f = 1.0 + off / r
        row = []
        for dz in (half, -half):
            row.append(bm.verts.new((x * f, y * f, z0 + dz)))
        rows.append(row)
    for k in range(n):
        a = rows[k]; b = rows[k + 1]
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_SEAM)
    return ob

wrap_seam('GEO-back-seam-wrap', DOOR_Z0, 0.42, 0.05, 72)

# V-shaped back-cover release button (teardrop latch) hanging from the seam
def latch_pts(halfw, ztop, zbot, arc=1.3, n=8):
    # top edge is a concave arc whose corners reach ztop (to join the seam groove above)
    pts = []
    for i in range(9):
        u = -1.0 + 2.0 * i / 8.0
        pts.append((halfw * u, ztop - arc * (1.0 - u * u)))
    right = []
    for i in range(1, n + 1):
        t = i / n
        right.append((halfw * (1.0 - t ** 2.0) ** 0.62, ztop + (zbot - ztop) * t))
    left = [(-x, z) for x, z in reversed(right[:-1])]
    return pts + right + left

latch_outer = latch_pts(6.3, DOOR_Z0, DOOR_Z0 - 16.0, 1.35)
latch_inner = latch_pts(5.65, DOOR_Z0 - 0.15, DOOR_Z0 - 15.1, 1.45)
lz_c = (latch_outer[0][1] + latch_outer[len(latch_outer)//2][1]) / 2.0
latch_y = back_y(0, DOOR_Z0 - 8.0) + 0.30
# (latch is now an outline groove cut into the body + flush surface; see cut block)

# P7689 badge: kidney-shaped silicone nameplate half-embedded in the curved back
def build_badge():
    zc = px(175, 249)[1] - 4.3
    W = 8.2; H = 2.7; ARC = 2.4; nx = 34; nz = 8
    bm = bmesh.new()
    rows = []
    for i in range(1, nx):
        u = -1.0 + 2.0 * i / nx
        x = W * u
        hh = H * max(0.0, 1.0 - u * u) ** 0.5
        if hh < 0.12: hh = 0.12
        mid = zc - 2.4 + ARC * (1.0 - u * u)
        row = []
        for j in range(nz + 1):
            z = mid - hh + 2.0 * hh * j / nz
            y = back_y(x, z) + 0.06
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a = rows[i]; b = rows[i + 1]
        for j in range(nz):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('GEO-badge-p7689'); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new('GEO-badge-p7689', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_DARK)
    md = ob.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.55; md.offset = -1.0
    return ob
build_badge()

# round black screw plug (belt-clip screw cover)
kz = -(392 - ZY) * S

def flush_disc(name, cx, cz, R, mat, off=0.03, nr=12):
    nt = 40
    bm = bmesh.new()
    cv = bm.verts.new((cx, back_y(cx, cz) + off, cz))
    rings = []
    for i in range(1, nr + 1):
        rr_ = R * i / nr
        row = []
        for j in range(nt):
            th = 2.0 * math.pi * j / nt
            x = cx + rr_ * math.cos(th); z = cz + rr_ * math.sin(th)
            row.append(bm.verts.new((x, back_y(x, z) + off, z)))
        rings.append(row)
    for j in range(nt):
        bm.faces.new((cv, rings[0][j], rings[0][(j + 1) % nt]))
    for i in range(nr - 1):
        a = rings[i]; b = rings[i + 1]
        for j in range(nt):
            j2 = (j + 1) % nt
            bm.faces.new((a[j], b[j], b[j2], a[j2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons: pl.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    return ob

flush_disc('GEO-back-screw-plug', 0.0, kz, 2.85, M_DARK, 0.03)

# M logo ring on the battery door
mz = -(700 - ZY) * S
decal_plane('GEO-logo-back', os.path.join(HERE, 'tex', 'logo_round.png'), 8.0, 8.0,
            0.0, back_y(0, mz) + 0.32, mz, back=True)

# ---------- text ----------
def add_text(name, text, size, x, z, y, mat, extrude=0.25):
    cu = bpy.data.curves.new(name, type='FONT')
    cu.body = text
    cu.size = size
    cu.extrude = extrude
    cu.align_x = 'CENTER'
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    ob.location = (x, y, z)
    ob.rotation_euler = (math.radians(90), 0, 0)
    cu.materials.append(mat)
    return ob

add_text('GEO-text-motorola', 'WATALARO', 3.0, 1.0, px(175, 372)[1], front_surface(1.0, px(175, 372)[1]) - BEZEL_OFF - 0.04, M_TEXT, 0.02)
add_text('GEO-text-timeport', 'TIMEPART', 3.3, 0.0, px(175, 560)[1], front_surface(0.0, px(175, 560)[1]) - BEZEL_OFF - 0.04, M_TEXT, 0.02)
cu = add_text('GEO-text-p7689', 'P7689', 2.2, 0.0, px(175, 283)[1], back_y(0, px(175, 283)[1]) + 0.16, M_KEY, 0.02)
cu.rotation_euler = (math.radians(90), 0, math.radians(180))

def frame_xz(name, outer, inner, thick, yc, mat, bevel=0.25):
    bm = bmesh.new()
    of = [bm.verts.new((x, yc - thick/2, z)) for x, z in outer]
    innf = [bm.verts.new((x, yc - thick/2, z)) for x, z in inner]
    ob_ = [bm.verts.new((x, yc + thick/2, z)) for x, z in outer]
    innb = [bm.verts.new((x, yc + thick/2, z)) for x, z in inner]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((of[i], of[j], innf[j], innf[i]))
        bm.faces.new((ob_[i], innb[i], innb[j], ob_[j]))
        bm.faces.new((of[i], ob_[i], ob_[j], of[j]))
        bm.faces.new((innf[i], innf[j], innb[j], innb[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    if bevel > 0:
        md = ob.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 3; md.limit_method = 'ANGLE'
    return ob

# ---------- detail pass: sockets, legends, icons, earpiece, logo oval, LCD border ----------
def bar_xz(name, cx, cz, length, thick, ang_deg, y, mat, depth=0.22):
    a = math.radians(ang_deg)
    ca, sa = math.cos(a), math.sin(a)
    hw, hh = length / 2.0, thick / 2.0
    pts = []
    for ux, uz in [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]:
        pts.append((cx + ux * ca - uz * sa, cz + ux * sa + uz * ca))
    return plate_xz(name, pts, depth, y, mat, 0.04)

def key_geo(x1, y1, x2, y2):
    cx = ((x1 + x2) / 2.0 - CX) * S
    cz = -((y1 + y2) / 2.0 - ZY) * S
    return cx, cz

def key_face_y(cx, cz, thick, proud):
    return front_y(cx, cz) + proud - thick

def add_legend(nm, text, size, x1, y1, x2, y2, dz=0.0, thick=2.4, proud=0.8, y_extra=0.0, dx=0.0, mat=None):
    cx, cz = key_geo(x1, y1, x2, y2)
    y = key_top_y(x1, y1, x2, y2, dz, dx) - y_extra
    return add_text(nm, text, size, cx + dx, cz + dz, y, mat if mat is not None else M_TEXT, 0.10)

# (sockets removed: keys are smooth domed bumps without borders)

for nm, txt, sz in [('C', 'C', 2.4), ('M', 'M', 2.6), ('OK', 'OK', 2.0)]:
    k = [t for t in keys if t[0] == nm][0]
    _cdz = -1.0 if nm in ('C', 'OK') else 0.0
    add_legend('GEO-leg-' + nm, txt, sz, k[1], k[2], k[3], k[4], _cdz, 2.6, 0.85, 0.0, 0.0, M_KEY_RED if nm == 'C' else (M_KEY_GREEN if nm == 'OK' else None))

SUB = {'2': 'ABC', '3': 'DEF', '4': 'GHI', '5': 'JKL', '6': 'MNO', '7': 'PQRS', '8': 'TUV', '9': 'WXYZ', '0': '+'}
for i, (nm, x1, y1) in enumerate(digits):
    _outer = (x1 < 100 or x1 > 200)
    _ldz = 1.0 if _outer else -1.0
    _ldy = -13.34 if _outer else 0.0
    _ldx = -3.0 if _outer else 0.0
    _sx2 = 2.0 if _outer else 0.0     # net shift: 3 mm to the upper-left of the previous position
    _sz2 = -2.0 if _outer else 0.0
    add_legend('GEO-leg-d' + str(i), nm, 2.4, x1, y1 + _ldy, x1 + 62, y1 + 34 + _ldy, 0.62 + _ldz + _sz2, 2.4, 0.8, 0.0, _ldx + _sx2)
    if nm in SUB:
        _sdz = (-0.95 + _ldz) if _outer else -1.15
        add_legend('GEO-leg-s' + str(i), SUB[nm], 1.25, x1, y1 + _ldy, x1 + 62, y1 + 34 + _ldy, _sdz + _sz2, 2.4, 0.8, 0.35, _ldx + _sx2)

kx, kz = key_geo(57, 656, 120, 694)
kz = kz + 0.0
ky = key_top_y(57, 656, 120, 694) - 0.02
ow, oh = 2.93, 1.93
bar_xz('GEO-msg-t', kx, kz + oh / 2, ow, 0.42, 0, ky, M_TEXT)
bar_xz('GEO-msg-b', kx, kz - oh / 2, ow, 0.42, 0, ky, M_TEXT)
bar_xz('GEO-msg-l', kx - ow / 2, kz, oh, 0.42, 90, ky, M_TEXT)
bar_xz('GEO-msg-r', kx + ow / 2, kz, oh, 0.42, 90, ky, M_TEXT)
_vlen = math.hypot(ow / 2.0, oh * 0.6)
_vang = math.degrees(math.atan2(oh * 0.6, ow / 2.0))
bar_xz('GEO-msg-v1', kx - ow / 4, kz + oh * 0.2, _vlen, 0.26, -_vang, ky - 0.02, M_TEXT)
bar_xz('GEO-msg-v2', kx + ow / 4, kz + oh * 0.2, _vlen, 0.26, _vang, ky - 0.02, M_TEXT)

ux, uz = key_geo(225, 657, 287, 695)
uz = uz + 0.0
uy = key_top_y(225, 657, 287, 695) - 0.02
bar_xz('GEO-up-stem', ux, uz - 0.05, 1.9, 0.42, 90, uy, M_TEXT)
bar_xz('GEO-up-l', ux - 0.45, uz + 0.475, 1.24, 0.40, 43.4, uy, M_TEXT)
bar_xz('GEO-up-r', ux + 0.45, uz + 0.475, 1.24, 0.40, -43.4, uy, M_TEXT)

pxc, pzc = key_geo(90, 913, 130, 937)
pyc = key_top_y(90, 913, 130, 937) - 0.02
bpy.ops.mesh.primitive_torus_add(major_radius=0.85, minor_radius=0.16, major_segments=24, minor_segments=8,
                                 location=(pxc, pyc, pzc - 0.1), rotation=(math.radians(90), 0, 0))
pi = bpy.context.active_object; pi.name = 'GEO-power-ring'; pi.data.materials.append(M_POWER_RED)
bar_xz('GEO-power-stem', pxc, pzc + 0.5, 1.05, 0.3, 90, pyc, M_POWER_RED)

# (earpiece is now a cut hole - see the cut block below)

lx = -10.7; lz = px(175, 372)[1] + 1.08
decal_patch('GEO-logo-front', os.path.join(HERE, 'tex', 'logo_oval.png'), lx, lz, 2.75, 2.15,
            lambda x, z: front_surface(x, z) - BEZEL_OFF - 0.04)

bc_cx, bc_cz = scr_cx, scr_cz
lo = [(x + bc_cx, z + bc_cz) for x, z in rr(28.4, 22.2, 1.9, 8)]
li = [(x + bc_cx, z + bc_cz) for x, z in rr(27.3, 21.1, 1.5, 8)]
frame_xz('GEO-lcd-border', lo, li, 0.6, scr_out_y - 0.30, M_DARK, 0.1)

# latch outline: flush dark line on the back cover
frame_xz('GEO-latch-line', latch_outer, latch_inner, 0.12, back_y(0.0, DOOR_Z0 - 8.0) + latch_dish(0.0, DOOR_Z0 - 8.0) + 0.33, M_SEAM, 0.0)

# microphone bump, front bottom-right (small round dome with a tiny hole)
# (microphone is now a cut hole - see the cut block below)

# ---------- part seams (分件线) ----------
def side_seam(name, z0, z1, n=54, half_gap=0.32, side=1):
    bm = bmesh.new()
    rows = []
    for i in range(n + 1):
        z = z0 + (z1 - z0) * i / n
        hw = half_width(z)
        row = []
        for dy in (-half_gap, half_gap):
            ht = max(0.1, half_thick(z))
            r = min(0.999, abs(dy) / ht)
            x = hw * (1.0 - r ** PE) ** (1.0 / PE)
            row.append(bm.verts.new((side * (x + 0.05), dy, z)))
        rows.append(row)
    for i in range(n):
        a = rows[i]; b = rows[i + 1]
        if side > 0:
            bm.faces.new((a[0], a[1], b[1], b[0]))
        else:
            bm.faces.new((a[0], b[0], b[1], a[1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(M_DARK)
    return ob

SEAM_Z0 = -(226 - ZY) * S
SEAM_Z1 = -(960 - ZY) * S
# parting line is now carved into the body mesh as a 1mm groove (see build_body)

# (antenna seam ring is now a carved groove band - see antenna block)


# (lanyard slot plate removed: now a real through-hole cut in the body)

# (obsolete side slot plate removed)


# ---------- bottom charging port (black socket + gold pins) ----------
def bottom_z(x, y):
    zlo, zhi = Z_BOT - 0.6, -124.0
    R = 3.0
    for _ in range(40):
        zm = (zlo + zhi) / 2.0
        d = Z_BOT - zm
        f = 1.0
        if 0 <= d < R:
            f = math.sqrt(max(0.0, 1.0 - (1.0 - d / R) ** 2))
        hw = max(0.02, half_width(zm) * f)
        ht = max(0.02, half_thick(zm) * f)
        m = (abs(x) / hw) ** PE + (abs(y) / ht) ** PE
        if m <= 1.0: zhi = zm
        else: zlo = zm
    return (zlo + zhi) / 2.0

def bottom_poly(name, cx, cy, pts, mat, off=0.06):
    bm = bmesh.new(); vs = []
    for px_, py_ in pts:
        x = cx + px_; y = cy + py_
        vs.append(bm.verts.new((x, y, bottom_z(x, y) - off)))
    bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    return ob

# (bottom charging port is now a real pocket with 12 pins - see the cut block)

# ---------- recessed screen pocket (4 mm deep) + rocker pocket ----------
def _cut(target, cutter, name):
    md = target.modifiers.new(name, 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = cutter
    try: md.material_mode = 'TRANSFER'
    except Exception: pass
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.data.objects.remove(cutter, do_unlink=True)

def _box_cutter(name, cx, cz, w, h, r, y_lo, y_hi):
    return plate_xz(name, [(x + cx, z + cz) for x, z in rr(w, h, r, 8)], y_hi - y_lo, (y_hi + y_lo) / 2.0, M_DARK, 0.0)

bezel_panel = bpy.data.objects.get('GEO-bezel-panel')
if bezel_panel and len(bezel_panel.modifiers) > 0:
    bpy.context.view_layer.objects.active = bezel_panel
    for _m in list(bezel_panel.modifiers):
        bpy.ops.object.modifier_apply(modifier=_m.name)

# semicircular notch at the panel/glass bottom for the M key
_glass_ob = bpy.data.objects.get('GEO-screen-glass')
if _glass_ob and len(_glass_ob.modifiers) > 0:
    bpy.context.view_layer.objects.active = _glass_ob
    for _m in list(_glass_ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=_m.name)
for _tgt in (bezel_panel, _glass_ob):
    if _tgt is None: continue
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=4.95, depth=30.0, location=(0.0, -20.0, -73.8), rotation=(math.radians(90), 0, 0))
    _mk = bpy.context.active_object; _mk.name = 'CUT-mkey-notch'
    _md = _tgt.modifiers.new('mkey_notch', 'BOOLEAN'); _md.operation = 'DIFFERENCE'; _md.object = _mk
    bpy.context.view_layer.objects.active = _tgt
    bpy.ops.object.modifier_apply(modifier=_md.name)
    bpy.data.objects.remove(_mk, do_unlink=True)

bezel_face = front_surface(0.0, scr_cz) - BEZEL_OFF
scr_face_y = bezel_face + 3.0
Y_IN = -40.0

_cut(body, _box_cutter('CUT-screen', scr_cx, scr_cz, 28.5, 22.3, 1.8, Y_IN, scr_face_y), 'cut_screen')

# latch outline groove, connected up to the battery-cover seam groove
# (latch outline is drawn as a flush line below)

# (battery-cover seam drawn as flush line below)

if bezel_panel:
    _cut(bezel_panel, _box_cutter('CUT-screen-b', scr_cx, scr_cz, 28.5, 22.3, 1.8, Y_IN, scr_face_y), 'cut_screen_b')

# earpiece slot hole and microphone hole (real recesses, not raised parts)
ez_c = -(283 - ZY) * S
fs_e = front_surface(0.0, ez_c)
_cut(body, _box_cutter('CUT-earpiece', 0.0, ez_c, 1.9, 6.8, 0.9, Y_IN, fs_e + 1.1), 'cut_earpiece')
plate_xz('GEO-earpiece-floor', [(x, z + ez_c) for x, z in rr(1.9, 6.8, 0.9, 6)], 0.4, fs_e + 1.05 + 0.2, M_DARK, 0.05)
mpx_c, mpz_c = MIC_CX, MIC_CZ
fs_m = front_surface(mpx_c, mpz_c)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.58, depth=20.0, location=(mpx_c, fs_m - 8.0, mpz_c), rotation=(math.radians(90), 0, 0))
cut_mic = bpy.context.active_object; cut_mic.name = 'CUT-mic'; cut_mic.data.materials.append(M_DARK)
_cut(body, cut_mic, 'cut_mic')

# bottom charging port: pocket 15.5 wide x 2.3 thick, 4 mm deep; 12 gold pins (6 upper + 6 lower)
# (mouth flare removed: the slot keeps its 2.3mm thickness; no wider opening)
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, -128.0))
_port_cut = bpy.context.active_object; _port_cut.name = 'CUT-port'
_port_cut.scale = (15.5, 2.3, 4.0)
_mb = _port_cut.modifiers.new('bev', 'BEVEL'); _mb.width = 0.4; _mb.segments = 2
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bpy.ops.object.modifier_apply(modifier=_mb.name)
_port_cut.data.materials.append(M_BLACK)
_cut(body, _port_cut, 'cut_port')

_blk_idx = None
for _i, _mm in enumerate(body.data.materials):
    if _mm is M_BLACK: _blk_idx = _i
if _blk_idx is None:
    body.data.materials.append(M_BLACK); _blk_idx = len(body.data.materials) - 1
for _pp in body.data.polygons:
    if abs(_pp.center.x) < 7.6 and abs(_pp.center.y) < 1.2 and _pp.center.z < -125.9:
        _pp.material_index = _blk_idx

# headphone jack: real hole 4 mm deep, black inside (left side)
zj_h = -(330 - ZY) * S
_hwj = half_width(zj_h)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1.15, depth=4.6, location=(-_hwj + 1.8, 0.0, zj_h), rotation=(0, math.radians(90), 0))
_jack_cut = bpy.context.active_object; _jack_cut.name = 'CUT-jack'
_jack_cut.data.materials.append(M_BLACK)
_cut(body, _jack_cut, 'cut_jack')
for _pp in body.data.polygons:
    if abs(_pp.center.y) < 1.25 and abs(_pp.center.z - zj_h) < 1.25 and -_hwj - 0.3 < _pp.center.x < -_hwj + 4.1:
        _pp.material_index = _blk_idx

# (lanyard tunnel rolled back - removed)
for _row_y, _tag in ((0.55, 'top'), (-0.55, 'bot')):
    for _i in range(6):
        _px = -5.75 + _i * 2.3
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(_px, _row_y, -126.13))
        _pin = bpy.context.active_object
        _pin.name = 'GEO-port-pin-' + _tag + str(_i)
        _pin.scale = (1.05, 0.5, 0.26)
        _pin.data.materials.append(M_GOLD)

# two metal contacts on the inner left / right walls of the port pocket
for _sx in (-1, 1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(_sx * 7.55, 0.0, -127.4))
    _ct = bpy.context.active_object
    _ct.name = 'GEO-port-contact-' + ('L' if _sx < 0 else 'R')
    _ct.scale = (0.32, 1.6, 2.2)
    _ct.data.materials.append(M_GOLD)


scr_ob = bpy.data.objects.get('GEO-screen')
if scr_ob: scr_ob.location.y += (scr_face_y - 0.03) - scr_out_y
lcdb = bpy.data.objects.get('GEO-lcd-border')
if lcdb: lcdb.location.y += (bezel_face - 0.15) - (scr_out_y - 0.30) + 1.0


# ---------- lights / camera / world ----------
world = bpy.data.worlds.get('World') or bpy.data.worlds.new('World')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = (0.86, 0.88, 0.90, 1)
bg.inputs[1].default_value = 0.55

def add_area(name, loc, rot, energy, size):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = size
    ob = bpy.data.objects.new(name, ld); bpy.context.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = rot
    return ob

add_area('LGT-key', (-160, -260, 190), (math.radians(50), 0, math.radians(-32)), 150, 220)
add_area('LGT-fill', (200, -160, 60), (math.radians(80), 0, math.radians(50)), 40, 240)
add_area('LGT-rim', (0, 260, 150), (math.radians(120), 0, 0), 55, 220)

camd = bpy.data.cameras.new('CAM-main'); camd.lens = 70
camo = bpy.data.objects.new('CAM-main', camd); bpy.context.collection.objects.link(camo)
scene.camera = camo

def point(cam, loc, target):
    cam.location = loc
    d = Vector(target) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

scene.render.engine = 'BLENDER_EEVEE'
try:
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
except Exception as e:
    print('view transform:', e)
scene.render.resolution_x = 700; scene.render.resolution_y = 1000
scene.render.film_transparent = False

def render(name, loc, target, res=(700, 1000), lens=70):
    scene.render.resolution_x, scene.render.resolution_y = res
    camd.lens = lens
    point(camo, loc, target)
    scene.render.filepath = os.path.join(HERE, name)
    bpy.ops.render.render(write_still=True)

CZ = -73.0
render('preview-front.png', (0, -420, CZ), (0, 0, CZ))
render('preview-back.png', (0, 420, CZ), (0, 0, CZ))
render('preview-side-left.png', (-420, 0, CZ), (0, 0, CZ), res=(520, 1000), lens=85)
render('preview-hero.png', (-230, -320, CZ + 85), (0, 0, CZ + 6), res=(800, 1000), lens=75)

# ---- orthographic silhouette renders for mask comparison ----
scene.render.film_transparent = True
camd.type = 'ORTHO'
camd.ortho_scale = 145.0
for nm, loc, tgt in [('ortho-front', (0, -420, CZ), (0, 0, CZ)), ('ortho-back', (0, 420, CZ), (0, 0, CZ)),
                     ('ortho-left', (-420, 0, CZ), (0, 0, CZ)), ('ortho-right', (420, 0, CZ), (0, 0, CZ))]:
    scene.render.resolution_x, scene.render.resolution_y = 500, 1000
    point(camo, loc, tgt)
    scene.render.filepath = os.path.join(HERE, nm + '.png')
    bpy.ops.render.render(write_still=True)
scene.render.film_transparent = False

# save .blend (mm units)
blend_path = os.path.join(HERE, 'P7689.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend_path)

# export GLB in metres (scale down)
for ob in list(bpy.context.scene.objects):
    if ob.type in ('MESH', 'FONT'):
        ob.location = ob.location * 0.001
        ob.scale = ob.scale * 0.001
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, 'P7689.glb'), export_format='GLB')
print('DONE build_p7689')
