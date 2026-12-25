"""
Builds Gracie's play pen in Blender: picket fence, name sign, oak tree, hedge with white
dahlias (from the garden photo), paw-print blanket (from the sofa photo), bowl, ball, biscuit.

    blender -b --factory-startup --python build_pen.py -- --glb FILE [--blend FILE] [--preview PNG]

Colours are painted per point; leaves and the blanket get their patterns in the game.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sdfkit import *  # noqa: E402,F403

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


rng = np.random.default_rng(12)
PEN = 3.45      # distance from the centre to the middle of each fence side
SIDES = 8


class Soup:
    """Collects simple pieces into one mesh."""

    def __init__(s):
        s.v, s.f, s.c, s.uv, s.n = [], [], [], [], []
        s.count = 0

    def add(s, v, f, col, uv=None, n=None):
        v = np.asarray(v, dtype=float)
        s.v.append(v)
        s.f += [tuple(int(i) + s.count for i in q) for q in f]
        col = np.asarray(col, dtype=float)
        s.c.append(np.broadcast_to(col, (len(v), 3)) if col.ndim == 1 else col)
        s.uv.append(np.zeros((len(v), 2)) if uv is None else np.asarray(uv, dtype=float))
        s.n.append(np.full((len(v), 3), np.nan) if n is None else np.asarray(n, dtype=float))
        s.count += len(v)

    def build(s, name, smooth_shading=False):
        v, c, uv, n = map(np.concatenate, (s.v, s.c, s.uv, s.n))
        me = bpy.data.meshes.new(name)
        me.from_pydata(v.tolist(), [], s.f)
        me.polygons.foreach_set("use_smooth", np.full(len(me.polygons), smooth_shading, dtype=bool))
        a = me.color_attributes.new("Paint", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", np.concatenate([np.clip(c, 0, 1), np.ones((len(c), 1))], -1).astype(np.float32).ravel())
        me.color_attributes.active_color = a
        li = np.zeros(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", li)
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", (uv[li] * [1, -1] + [0, 1]).astype(np.float32).ravel())
        if not np.isnan(n).any():
            me.normals_split_custom_set_from_vertices(unit(n).tolist())
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Paint"
        nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.85
        me.materials.append(m)
        return ob


def box(sx, sy, sz, taper=1.0):
    x, y, z = sx / 2, sy / 2, sz
    v = np.array([[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0],
                  [-x * taper, -y * taper, z], [x * taper, -y * taper, z], [x * taper, y * taper, z], [-x * taper, y * taper, z]])
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def picket(w, t, h):
    """A picket with a soft rounded top."""
    k = 7
    a = np.linspace(0, np.pi, k)
    prof = [(-w / 2, 0), (w / 2, 0)] + [(np.cos(q) * w / 2, h - w * 0.55 + np.sin(q) * w * 0.55) for q in a]
    m = len(prof)
    v = [(x, -t / 2, z) for x, z in prof] + [(x, t / 2, z) for x, z in prof]
    f = [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))]
    f += [(i, i + m, (i + 1) % m + m, (i + 1) % m) for i in range(m)]
    return np.array(v), [tuple(reversed(q)) if i > 1 else q for i, q in enumerate(f)]


def lathe(profile, seg=28):
    pr = np.array(profile, dtype=float)
    v, f = [], []
    for i in range(seg):
        a = 2 * np.pi * i / seg
        v += [(r * np.cos(a), r * np.sin(a), z) for r, z in pr]
    m = len(pr)
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(m - 1):
            f.append((i * m + k, j * m + k, j * m + k + 1, i * m + k + 1))
    return np.array(v), f


def place(v, a=0.0, at=(0, 0, 0)):
    c, s = math.cos(a), math.sin(a)
    R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    return np.asarray(v) @ R.T + np.asarray(at)


# --------------------------------------------------------------------------- #
def fence():
    s = Soup()
    paint = srgb(246, 243, 235)
    half = PEN * math.tan(math.pi / SIDES)
    for k in range(SIDES):
        a = 2 * math.pi * k / SIDES
        out = np.array([math.cos(a), math.sin(a), 0])
        ang = a + math.pi / 2
        n = 19
        for i in range(n):
            u = -half + (i + 0.5) * 2 * half / n
            h = 0.52 + 0.035 * math.cos(u / half * math.pi)       # a gentle scallop along each panel
            v, f = picket(0.078, 0.018, h)
            c = paint * (0.93 + 0.09 * rng.random())
            shade = np.clip(0.55 + v[:, 2:3] / 0.16, 0, 1)
            col = c * (shade + (1 - shade) * np.array([0.62, 0.72, 0.42]))
            v = place(v + [0, 0, 0.02], 0, (0, 0, 0))
            v[:, 0] += u
            s.add(place(v, ang, out * PEN), f, col)
        for z in (0.13, 0.38):
            v, f = box(2 * half, 0.024, 0.05)
            s.add(place(v + [0, -0.021, z], ang, out * PEN), f, paint * 0.90)
        # posts with ball caps
        p = out * PEN + np.array([-math.sin(a), math.cos(a), 0]) * half
        v, f = box(0.085, 0.085, 0.62)
        s.add(place(v, ang + math.pi / SIDES, p), f, paint * 0.97)
        v, f = lathe([(0.0, 0.0), (0.055, 0.0), (0.055, 0.014), (0.022, 0.022), (0.044, 0.050), (0.048, 0.070), (0.036, 0.094), (0.0, 0.104)], 12)
        s.add(place(v + [0, 0, 0.62], 0, p), f, paint)
    return s.build("Fence")


def sign():
    """A wooden name board hung on the back of the pen."""
    s = Soup()
    W, H, T = 0.92, 0.30, 0.028
    k = 10
    pts = []
    for cx, cz, a0 in ((W / 2 - H / 2, 0, -90), (-W / 2 + H / 2, 0, 90)):
        for i in range(k + 1):
            a = math.radians(a0 + 180 * i / k)
            pts.append((cx + math.cos(a) * H / 2, cz + math.sin(a) * H / 2))
    m = len(pts)
    v = np.array([(x, -T / 2, z) for x, z in pts] + [(x, T / 2, z) for x, z in pts])
    f = [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))] + [((i + 1) % m, (i + 1) % m + m, i + m, i) for i in range(m)]
    wood = srgb(176, 122, 74)
    s.add(v, f, wood)
    # pale border
    inner = np.array(pts) * [0.955, 0.86]
    rim = np.array(pts) * [0.975, 0.92]
    v = np.array([(x, -T / 2 - 0.0015, z) for x, z in rim] + [(x, -T / 2 - 0.0015, z) for x, z in inner])
    s.add(v, [(i, (i + 1) % m, (i + 1) % m + m, i + m) for i in range(m)], srgb(247, 236, 212))
    ob = s.build("Sign")
    # raised lettering
    font_path = os.path.join(HERE, "..", "game", "assets", "grandstander-800.woff2")
    cu = bpy.data.curves.new("Name", "FONT")
    cu.body = "Gracie"
    try:
        cu.font = bpy.data.fonts.load(os.path.normpath(font_path))
    except Exception as e:  # falls back to Blender's own font
        print("font fallback:", e)
    cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = 0.225, 0.005, "CENTER", "CENTER", 5
    t = bpy.data.objects.new("Name", cu)
    bpy.context.scene.collection.objects.link(t)
    t.rotation_euler = (math.pi / 2, 0, 0)
    t.location = (0, -T / 2 - 0.004, 0.006)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.transform(t.matrix_world)
    v = np.array([p.co[:] for p in me.vertices])
    f = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(t)
    base = np.array([p.co[:] for p in ob.data.vertices])
    s.add(v, f, srgb(252, 244, 226))
    old = ob.data
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(old)
    ob = s.build("Sign")
    ob.location = (0, PEN - 0.045, 0.40)       # facing the camera's starting side
    print("sign bbox", v.min(0).round(3), v.max(0).round(3), len(base) + len(v), "verts")
    return ob


def leaf_cards(s, centre, radii, count, size, cols, seed, bottom=-0.6, up=0.35):
    """A leafy volume made of small cards whose light follows the whole crown, not each card."""
    r = np.random.default_rng(seed)
    centre, radii = np.asarray(centre, float), np.asarray(radii, float)
    for _ in range(count):
        d = unit(r.normal(0, 1, 3))
        if d[2] < bottom:
            d[2] = -d[2]
        p = centre + d * radii * (0.72 + 0.30 * r.random())
        n = unit(d / radii)
        t = unit(np.cross(n, r.normal(0, 1, 3)))
        b = np.cross(n, t)
        tilt = r.normal(0, 0.45, 2)
        t2, b2 = unit(t + n * tilt[0]), unit(b + n * tilt[1])
        z = size * (0.75 + 0.55 * r.random())
        v = np.array([p - t2 * z - b2 * z, p + t2 * z - b2 * z, p + t2 * z + b2 * z, p - t2 * z + b2 * z])
        k = int(r.integers(0, 4))
        u0, v0 = (k % 2) * 0.5, (k // 2) * 0.5
        uv = np.array([[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]])
        height = np.clip((d[2] + 0.5) / 1.5, 0, 1)
        c = lerp(np.asarray(cols[0]), np.asarray(cols[1]), height) * (0.86 + 0.28 * r.random())
        nn = unit(np.stack([(q - centre) / radii ** 2 for q in v]) * 1.0 + n * 0.3 + [0, 0, up])
        s.add(v, [(0, 1, 2, 3)], c, uv, nn)


def tree(at, scale, seed, leaves, trunk, crown_cols):
    r = np.random.default_rng(seed)
    at = np.asarray(at, float)
    bark = srgb(104, 84, 68)

    def limb(path, r0, r1, seg=9):
        path = np.array(path)
        n = len(path)
        tan = unit(np.gradient(path, axis=0))
        v, f = [], []
        for i in range(n):
            a = unit(np.cross(tan[i], [0.31, 0.95, 0.1]))
            b = np.cross(tan[i], a)
            rad = lerp(r0, r1, i / (n - 1)) * (1.0 if i else 1.45)
            for j in range(seg):
                w = 2 * np.pi * j / seg
                rr = rad * (1 + 0.10 * math.sin(w * 3 + i))
                v.append(path[i] + a * math.cos(w) * rr + b * math.sin(w) * rr)
        for i in range(n - 1):
            for j in range(seg):
                k = (j + 1) % seg
                f.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j))
        v = np.array(v)
        c = bark * (0.75 + 0.45 * noise3(v, 0.11, 4))[:, None]
        trunk.add(v, f, c)

    h = 1.9 * scale
    limb([at + [0, 0, -0.1], at + [0.02, 0.01, 0.35 * h], at + [0.07 * scale, 0, 0.7 * h], at + [0.05 * scale, 0.03, 1.15 * h]], 0.21 * scale, 0.13 * scale, 11)
    for i in range(6):
        a = i * 1.05 + r.random() * 0.5
        d = np.array([math.cos(a), math.sin(a), 0])
        z0 = h * (0.78 + 0.06 * i)
        limb([at + [0.06 * scale, 0, z0], at + d * 0.42 * scale + [0, 0, z0 + 0.30 * scale], at + d * 1.05 * scale + [0, 0, z0 + 0.62 * scale]], 0.085 * scale, 0.028 * scale, 6)
    top = at + [0, 0, h + 1.05 * scale]
    leaf_cards(leaves, top, (1.75 * scale, 1.75 * scale, 1.10 * scale), 190, 0.30 * scale, crown_cols, seed + 1, bottom=-0.45)
    for i in range(7):
        a = i * 0.9 + r.random() * 0.4
        c = top + np.array([math.cos(a) * 1.25, math.sin(a) * 1.25, -0.35 + 0.55 * r.random()]) * scale
        leaf_cards(leaves, c, np.array([0.80, 0.80, 0.55]) * scale, 46, 0.24 * scale, crown_cols, seed + 10 + i, bottom=-0.35)


def dahlia(s, at, d, size, r):
    """Layered white petals, like the blooms behind her in the garden photo."""
    d = unit(np.asarray(d, float))
    t = unit(np.cross(d, [0.2, 0.3, 0.9]))
    b = np.cross(d, t)
    at = np.asarray(at, float)
    for ring, (n, L, up, shade) in enumerate(((11, 1.0, 0.18, 0.90), (9, 0.74, 0.50, 0.96), (6, 0.46, 0.80, 1.0))):
        for i in range(n):
            a = 2 * np.pi * (i + 0.5 * (ring % 2)) / n + r.random() * 0.12
            o = t * math.cos(a) + b * math.sin(a)
            w = np.cross(d, o)
            tip = at + (o * L + d * (up * 0.55 + ring * 0.06)) * size
            mid = at + (o * L * 0.55 + d * (up * 0.42 + ring * 0.05)) * size
            v = np.array([at + d * ring * 0.05 * size, mid - w * 0.15 * size, tip, mid + w * 0.15 * size])
            c = np.stack([srgb(238, 226, 170), srgb(250, 246, 226), srgb(255, 253, 246), srgb(250, 246, 226)]) * shade
            s.add(v, [(0, 1, 2, 3)], c, None, np.tile(unit(d + o * 0.35), (4, 1)))


def garden():
    leaves, trunk, flowers = Soup(), Soup(), Soup()
    oak = (srgb(44, 74, 34), srgb(128, 158, 74))
    tree((-2.6, 5.6, 0), 1.55, 3, leaves, trunk, oak)
    tree((4.9, 5.0, 0), 1.10, 21, leaves, trunk, (srgb(52, 84, 40), srgb(142, 170, 84)))
    tree((-6.4, -1.8, 0), 1.20, 41, leaves, trunk, (srgb(48, 78, 38), srgb(126, 160, 78)))
    tree((3.6, -6.3, 0), 1.25, 61, leaves, trunk, oak)
    # hedge all the way round
    hedge = (srgb(50, 82, 38), srgb(118, 154, 72))
    r = np.random.default_rng(5)
    n = 30
    for i in range(n):
        a = 2 * math.pi * i / n + r.random() * 0.08
        R = PEN + 0.86 + 0.16 * r.random()
        c = np.array([math.cos(a) * R, math.sin(a) * R, 0.40 + 0.08 * r.random()])
        rad = np.array([0.60, 0.60, 0.50 + 0.14 * r.random()])
        leaf_cards(leaves, c, rad, 112, 0.130, hedge, 100 + i, bottom=-0.45)
        v, f = lathe([(0.0, -0.9), (0.72, -0.55), (0.80, 0.0), (0.62, 0.50), (0.0, 0.80)], 9)
        trunk.add(v * rad * 0.88 + c, f, srgb(66, 98, 46))
        for _ in range(int(r.integers(2, 5))):
            b = a + math.pi + r.normal(0, 0.55)
            d = unit(np.array([math.cos(b) * 0.9, math.sin(b) * 0.9, 0.25 + 0.75 * r.random()]))
            dahlia(flowers, c + d * rad * 1.06, unit(d + [0, 0, 0.35]), 0.050 + 0.030 * r.random(), r)
    print("leaves", leaves.count, "flowers", flowers.count)
    return leaves.build("Leaves", True), trunk.build("Trunk", True), flowers.build("Flowers", True)


# --------------------------------------------------------------------------- #
def cloth(name, sx, sy, thick, nx, ny):
    """A plump quilted pad."""
    s = Soup()
    u, v = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny), indexing="ij")
    # superellipse outline for soft corners
    k = 5.0
    rr = (np.abs(u) ** k + np.abs(v) ** k) ** (1 / k)
    m = np.maximum(np.abs(u), np.abs(v))
    sc = np.where(rr > 1e-6, m / np.maximum(rr, 1e-6), 1)
    x, y = u * sc * sx / 2, v * sc * sy / 2
    edge = np.clip(1 - m, 0, 1)
    puff = np.sqrt(np.clip(1 - (1 - np.clip(edge / 0.16, 0, 1)) ** 2, 0, 1))
    quilt = 0.80 + 0.20 * np.abs(np.sin(u * np.pi * 2.0) * np.sin(v * np.pi * 1.5)) ** 0.45
    P = np.stack([x.ravel(), y.ravel(), np.zeros(x.size)], -1)
    z = thick * puff * quilt + 0.006 * (noise3(P, 0.13, 2).reshape(x.shape) - 0.5) * puff
    P[:, 2] = z.ravel()
    uv = np.stack([(x / sx + 0.5).ravel(), (y / sy + 0.5).ravel()], -1)
    f = [(i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1) for i in range(nx - 1) for j in range(ny - 1)]
    s.add(P, f, srgb(255, 255, 255), uv)
    return s.build(name, True)


def bowl():
    s = Soup()
    blue = srgb(140, 178, 224)            # the blue of her favourite jumper
    prof = [(0.0, 0.006), (0.078, 0.006), (0.088, 0.0), (0.104, 0.002), (0.098, 0.052), (0.094, 0.060), (0.086, 0.058), (0.076, 0.024), (0.0, 0.020)]
    v, f = lathe(prof, 40)
    c = np.tile(blue, (len(v), 1))
    inside = np.arange(len(v)) % len(prof) >= 6
    c[inside] = srgb(236, 240, 244)
    s.add(v, f, c)
    ob = s.build("Bowl", True)
    s = Soup()
    v, f = lathe([(0.0, 0.0), (0.083, 0.0)], 32)
    s.add(v, [q[:3] if q[0] == q[3] else q for q in f], srgb(150, 196, 214))
    w = s.build("Water", True)
    w.location = (0, 0, 0.047)
    return ob, w


def ball():
    """A tennis ball; the seam is painted along the classic curve."""
    s = Soup()
    r = 0.034
    nu, nv = 40, 24
    v, uv = [], []
    for j in range(nv + 1):
        a = math.pi * j / nv
        for i in range(nu):
            b = 2 * math.pi * i / nu
            v.append((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)))
    v = np.array(v)
    t = np.linspace(0, 2 * np.pi, 160, endpoint=False)
    A, B = 0.75, 0.25
    seam = np.stack([A * np.cos(t) + B * np.cos(3 * t), A * np.sin(t) - B * np.sin(3 * t), 2 * math.sqrt(A * B) * np.sin(2 * t)], -1)
    d = np.sqrt(((v[:, None] - unit(seam)[None]) ** 2).sum(-1)).min(1)
    felt = srgb(214, 232, 72)
    c = np.tile(felt, (len(v), 1)) * (0.94 + 0.12 * noise3(v, 0.10, 3))[:, None]
    c = np.where((d < 0.10)[:, None], srgb(246, 246, 236), c)
    f = [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu, j * nu + (i + 1) % nu) for j in range(nv) for i in range(nu)]
    s.add(v * r, f, c)
    return s.build("Ball", True)


def biscuit():
    """A bone-shaped treat."""
    def f(p):
        q = mirrored(p)
        d = round_cone(p, (-0.016, 0, 0), (0.016, 0, 0), 0.0078, 0.0078)
        for sy in (1, -1):
            d = smin(d, sphere(q, (0.0205, 0.0072 * sy, 0), 0.0096), 0.004)
        d = smax(d, np.abs(p[:, 2]) - 0.0052, 0.003)
        for x in (-0.009, 0.0, 0.009):       # fork holes
            d = smax(d, -sphere(p, (x, 0, 0.0062), 0.0021), 0.0012)
        return d
    xs, ys, zs = sym_axis(0.036, 0.0022), sym_axis(0.022, 0.0022), axis(-0.009, 0.010, 0.0020)
    v, q, n = mesh_from_sdf(f, xs, ys, zs, relax=3)
    s = Soup()
    top = smoothstep(0.2, 0.9, n[:, 2])
    c = srgb(206, 142, 78) * (1 - top[:, None]) + srgb(232, 178, 108) * top[:, None]
    c = c * (0.88 + 0.24 * noise3(v, 0.006, 2))[:, None]
    s.add(v, q.tolist(), c, None, n)
    return s.build("Biscuit", True)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fence()
    sign()
    garden()
    cloth("Blanket", 1.05, 0.80, 0.050, 37, 29)
    bowl()
    ball()
    biscuit()
    if opt("--blend"):
        # lay the props out nicely for anyone opening the file
        for nm, loc, rz in (("Blanket", (-1.5, 1.6, 0), 0.35), ("Bowl", (1.7, 1.5, 0), 0), ("Water", (1.7, 1.5, 0.047), 0), ("Ball", (0.8, -0.5, 0.034), 0), ("Biscuit", (0.3, -0.7, 0.006), 0.4)):
            o = bpy.data.objects[nm]
            o.location, o.rotation_euler = loc, (0, 0, rz)
        bpy.ops.wm.save_as_mainfile(filepath=opt("--blend"), compress=True)
    if opt("--glb"):
        for nm in ("Blanket", "Bowl", "Water", "Ball", "Biscuit"):
            bpy.data.objects[nm].location = (0, 0, 0.047 if nm == "Water" else 0)
            bpy.data.objects[nm].rotation_euler = (0, 0, 0)
        bpy.ops.export_scene.gltf(filepath=opt("--glb"), export_format="GLB", export_yup=True, export_normals=True,
                                  export_animations=False, export_vertex_color="ACTIVE", export_materials="EXPORT")
        print("GLB", os.path.getsize(opt("--glb")) // 1024, "KB")
