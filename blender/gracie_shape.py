"""
Gracie's shape: every part of her as a soft sculpted volume, plus coat colour,
fur length, fur direction and skin weights for each point.

Axes (Blender): she faces -Y, Z is up, +X is HER left.   Units are metres.
All proportions were measured from the four reference photos:
  * eyes sit 47% of the way down the face, the nose 75%
  * eye spacing is about 0.44 of the head width, and twice the nose width
  * the ears hang past the chin and make the whole head 1.8x wider
"""
import numpy as np
from sdfkit import *

# --------------------------------------------------------------------------- #
# skeleton (rest pose = standing square)
# --------------------------------------------------------------------------- #
H0 = vec(0, -0.330, 0.592)  # centre of the skull; the head is modelled around this ...
HS = 1.17  # ... and scaled: with all that hair, Gracie's head is big for her body


def head_to_world(p):
    return np.asarray(p) * HS + H0


def world_to_head(p):
    return (np.asarray(p) - H0) / HS


JOINTS = {
    "root": (0, 0, 0),
    "hips": (0, 0.190, 0.385),
    "spine1": (0, 0.110, 0.400),
    "spine2": (0, 0.015, 0.402),
    "chest": (0, -0.080, 0.395),
    "neck1": (0, -0.160, 0.405),
    "neck2": (0, -0.218, 0.468),
    "head": (0, -0.270, 0.535),
    "headEnd": (0, -0.420, 0.575),
    "tail1": (0, 0.258, 0.430),
    "tail2": (0, 0.306, 0.462),
    "tail3": (0, 0.347, 0.506),
    "tail4": (0, 0.372, 0.560),
    "tail5": (0, 0.378, 0.616),
    "tailEnd": (0, 0.362, 0.668),
}
_SIDE = {  # her left side; mirrored for the right
    "shoulder": (0.052, -0.118, 0.392),
    "arm1": (0.066, -0.156, 0.302),
    "arm2": (0.071, -0.098, 0.222),
    "hand": (0.069, -0.110, 0.096),
    "paw": (0.069, -0.126, 0.030),
    "pawEnd": (0.069, -0.182, 0.012),
    "thigh": (0.062, 0.182, 0.352),
    "shin": (0.074, 0.112, 0.232),
    "foot": (0.070, 0.222, 0.120),
    "hpaw": (0.070, 0.206, 0.030),
    "hpawEnd": (0.070, 0.150, 0.012),
}
EAR = np.array([[0.058, 0.012, 0.038], [0.091, 0.014, 0.012], [0.114, 0.010, -0.044], [0.122, 0.006, -0.104]])
EYE = vec(0.0435, -0.0465, 0.004)  # head space, her left eye
EYE_R = 0.0162

for i, k in enumerate(("ear1", "ear2", "ear3", "earEnd")):
    _SIDE[k] = tuple(head_to_world(EAR[i]))
_SIDE["eye"] = tuple(head_to_world(EYE))
_SIDE["eyeEnd"] = tuple(head_to_world(EYE + vec(0, -0.03, 0)))

JAW_PIVOT = vec(0, -0.018, -0.052)
JOINTS["jaw"] = tuple(head_to_world(JAW_PIVOT))
JOINTS["jawEnd"] = tuple(head_to_world(vec(0, -0.125, -0.086)))
TONGUE = np.array([[0, -0.052, -0.0745], [0, -0.079, -0.0735], [0, -0.103, -0.0735], [0, -0.127, -0.0755]])
for i, k in enumerate(("tongue1", "tongue2", "tongue3", "tongueEnd")):
    JOINTS[k] = tuple(head_to_world(TONGUE[i]))

for k, (x, y, z) in _SIDE.items():
    JOINTS[k + ".L"] = (x, y, z)
    JOINTS[k + ".R"] = (-x, y, z)

# bone: (head joint, tail joint, parent)
BONES = {
    "root": ("root", None, None),
    "hips": ("hips", "spine1", "root"),
    "spine1": ("spine1", "spine2", "hips"),
    "spine2": ("spine2", "chest", "spine1"),
    "chest": ("chest", "neck1", "spine2"),
    "neck1": ("neck1", "neck2", "chest"),
    "neck2": ("neck2", "head", "neck1"),
    "head": ("head", "headEnd", "neck2"),
    "jaw": ("jaw", "jawEnd", "head"),
    "tongue1": ("tongue1", "tongue2", "jaw"),
    "tongue2": ("tongue2", "tongue3", "tongue1"),
    "tongue3": ("tongue3", "tongueEnd", "tongue2"),
    "tail1": ("tail1", "tail2", "hips"),
    "tail2": ("tail2", "tail3", "tail1"),
    "tail3": ("tail3", "tail4", "tail2"),
    "tail4": ("tail4", "tail5", "tail3"),
    "tail5": ("tail5", "tailEnd", "tail4"),
}
for s in (".L", ".R"):
    BONES.update({
        "shoulder" + s: ("shoulder" + s, "arm1" + s, "chest"),
        "arm1" + s: ("arm1" + s, "arm2" + s, "shoulder" + s),
        "arm2" + s: ("arm2" + s, "hand" + s, "arm1" + s),
        "hand" + s: ("hand" + s, "paw" + s, "arm2" + s),
        "paw" + s: ("paw" + s, "pawEnd" + s, "hand" + s),
        "thigh" + s: ("thigh" + s, "shin" + s, "hips"),
        "shin" + s: ("shin" + s, "foot" + s, "thigh" + s),
        "foot" + s: ("foot" + s, "hpaw" + s, "shin" + s),
        "hpaw" + s: ("hpaw" + s, "hpawEnd" + s, "foot" + s),
        "ear1" + s: ("ear1" + s, "ear2" + s, "head"),
        "ear2" + s: ("ear2" + s, "ear3" + s, "ear1" + s),
        "ear3" + s: ("ear3" + s, "earEnd" + s, "ear2" + s),
        "eye" + s: ("eye" + s, "eyeEnd" + s, "head"),
        "lidU" + s: ("eye" + s, "eyeEnd" + s, "head"),
        "lidD" + s: ("eye" + s, "eyeEnd" + s, "head"),
    })

# --------------------------------------------------------------------------- #
# coat colours, sampled from the photos (sRGB -> linear)
# --------------------------------------------------------------------------- #
CREAM = srgb(246, 233, 214)
WARM = srgb(241, 219, 192)
WHITE = srgb(252, 245, 234)
APRICOT = srgb(229, 188, 143)
DEEP = srgb(203, 151, 100)
EYESHADE = srgb(112, 78, 54)
SKIN_DARK = srgb(44, 33, 31)
MUZZLE_GREY = srgb(140, 124, 118)
PAD = srgb(92, 66, 66)


def mix(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[:, None]


def gauss(p, c, r):
    q = (p - np.asarray(c)) / np.asarray(r)
    return np.exp(-(q * q).sum(-1))


# --------------------------------------------------------------------------- #
# volumes
# --------------------------------------------------------------------------- #
def f_trunk(p):
    d = ellipsoid(p, (0, -0.080, 0.342), (0.092, 0.140, 0.108))
    d = smin(d, ellipsoid(p, (0, -0.168, 0.350), (0.064, 0.064, 0.078)), 0.045)
    d = smin(d, ellipsoid(p, (0, 0.060, 0.352), (0.083, 0.145, 0.091)), 0.05)
    d = smin(d, ellipsoid(p, (0, 0.180, 0.362), (0.083, 0.083, 0.087)), 0.05)
    d = smin(d, round_cone(p, (0, -0.155, 0.385), (0, -0.280, 0.545), 0.080, 0.062), 0.05)
    return d


def f_foreleg(q):
    d = ellipsoid(q, (0.060, -0.138, 0.335), (0.041, 0.058, 0.085), rot(rx=-15))
    d = smin(d, round_cone(q, (0.066, -0.150, 0.302), (0.071, -0.098, 0.224), 0.042, 0.032), 0.03)
    d = smin(d, round_cone(q, (0.071, -0.098, 0.224), (0.069, -0.108, 0.098), 0.032, 0.0225), 0.015)
    d = smin(d, round_cone(q, (0.069, -0.108, 0.098), (0.069, -0.122, 0.036), 0.0225, 0.0225), 0.012)
    d = smin(d, ellipsoid(q, (0.069, -0.142, 0.0235), (0.0285, 0.040, 0.0225)), 0.014)
    for dx, dy in ((-0.0195, -0.166), (-0.0068, -0.178), (0.0068, -0.178), (0.0195, -0.166)):
        d = smin(d, ellipsoid(q, (0.069 + dx, dy, 0.0150), (0.0088, 0.0150, 0.0130)), 0.005)
    return d


def f_hindleg(q):
    d = ellipsoid(q, (0.063, 0.166, 0.318), (0.041, 0.066, 0.096), rot(rx=20))
    d = smin(d, round_cone(q, (0.062, 0.176, 0.345), (0.073, 0.118, 0.236), 0.050, 0.037), 0.03)
    d = smin(d, round_cone(q, (0.073, 0.122, 0.236), (0.070, 0.220, 0.122), 0.036, 0.0225), 0.018)
    d = smin(d, round_cone(q, (0.070, 0.220, 0.122), (0.070, 0.206, 0.036), 0.0225, 0.0220), 0.012)
    d = smin(d, ellipsoid(q, (0.070, 0.188, 0.0225), (0.0272, 0.038, 0.0215)), 0.014)
    for dx, dy in ((-0.0185, 0.166), (-0.0065, 0.155), (0.0065, 0.155), (0.0185, 0.166)):
        d = smin(d, ellipsoid(q, (0.070 + dx, dy, 0.0145), (0.0085, 0.0145, 0.0125)), 0.005)
    return d


def f_body(p):
    q = mirrored(p)
    d = smin(f_trunk(p), f_foreleg(q), 0.028)
    d = smin(d, f_hindleg(q), 0.032)
    return smax(d, 0.0015 - p[:, 2], 0.006)  # flat soles


def f_head(p):
    """p in head space."""
    q = mirrored(p)
    d = ellipsoid(p, (0, 0.004, 0.010), (0.066, 0.070, 0.058))
    d = smin(d, ellipsoid(q, (0.038, -0.035, 0.034), (0.022, 0.018, 0.013)), 0.022)  # brows
    d = smin(d, ellipsoid(q, (0.041, -0.016, -0.036), (0.033, 0.046, 0.036)), 0.028)  # cheeks
    d = smin(d, round_cone(p, (0, -0.045, -0.028), (0, -0.124, -0.049), 0.0365, 0.0250), 0.030)  # muzzle
    d = smin(d, ellipsoid(q, (0.0165, -0.119, -0.0585), (0.0180, 0.0230, 0.0165)), 0.012)  # lips
    d = smax(d, -ellipsoid(q, (0.0345, -0.0685, 0.0115), (0.0145, 0.0140, 0.0165)), 0.012)  # hollow beside and above the inner eye
    d = smax(d, -sphere(q, EYE, EYE_R * 1.10), 0.005)  # eye sockets
    return d


def f_jaw(p):
    d = round_cone(p, (0, -0.034, -0.081), (0, -0.107, -0.0868), 0.0262, 0.0180)
    return smax(d, p[:, 2] + 0.0755, 0.004)


def f_ear(p):
    """Her left ear (head space): a soft flat flap.  Width is modelled by squashing Y."""
    _, t, c = closest_on_polyline(p * [1, 0.2, 1], EAR * [1, 0.2, 1])
    s = t / 3.0
    width = lerp(0.026, 0.043, smoothstep(0, 0.55, s)) * lerp(1.0, 0.80, smoothstep(0.7, 1.0, s))
    thick = 0.0075
    q = p - c * [1, 0, 1]
    q[:, 1] = p[:, 1] - np.interp(s, np.linspace(0, 1, 4), EAR[:, 1])
    a = np.sqrt((q[:, 0] / thick) ** 2 + (q[:, 2] / thick) ** 2 + (q[:, 1] / width) ** 2)
    return (a - 1.0) * thick


TAIL = np.array([JOINTS[k] for k in ("tail1", "tail2", "tail3", "tail4", "tail5", "tailEnd")])


def f_tail(p):
    d = np.full(len(p), 1e9)
    r = np.linspace(0.0165, 0.0085, 6)
    for i in range(5):
        d = smin(d, round_cone(p, TAIL[i], TAIL[i + 1], r[i], r[i + 1]), 0.008)
    return d


def f_nose(p):
    q = mirrored(p)
    c = vec(0, -0.1445, -0.0475)
    d = ellipsoid(p, c, (0.0205, 0.0140, 0.0150))
    d = smin(d, ellipsoid(p, c + vec(0, 0.004, 0.0065), (0.0185, 0.0150, 0.0085)), 0.006)
    d = smin(d, ellipsoid(q, c + vec(0.0130, -0.0015, -0.0040), (0.0090, 0.0105, 0.0095)), 0.006)
    d = smin(d, ellipsoid(p, c + vec(0, -0.002, -0.0120), (0.0070, 0.0090, 0.0065)), 0.006)
    # nostrils: a round hole with a comma-shaped slit sweeping out and back
    d = smax(d, -ellipsoid(q, c + vec(0.0092, -0.0125, -0.0035), (0.0046, 0.0068, 0.0043), rot(rz=18)), 0.0022)
    d = smax(d, -ellipsoid(q, c + vec(0.0165, -0.0085, -0.0070), (0.0060, 0.0050, 0.0017), rot(ry=22)), 0.0020)
    d = smax(d, -round_cone(p, c + vec(0, -0.0158, -0.002), c + vec(0, -0.0110, -0.018), 0.0010, 0.0014), 0.0016)
    return d


# --------------------------------------------------------------------------- #
# skin weights
# --------------------------------------------------------------------------- #
def _seg(a, b):
    return np.array([a, b], dtype=np.float64)


def capsule_weights(p, table):
    """table: bone -> (a, b, radius, softness).  Nearest capsule wins, blended softly."""
    names = list(table)
    d = np.stack([closest_on_polyline(p, _seg(a, b))[0] - r for a, b, r, _ in table.values()], -1)
    tau = np.array([t for *_, t in table.values()])
    d = d - d.min(-1, keepdims=True)
    w = np.exp(-d / tau)
    return names, w / w.sum(-1, keepdims=True)


def chain_weights(p, pts, bones, root=None, root_len=0.35):
    """Smooth weights along a chain (ears, tail, tongue)."""
    _, t, _ = closest_on_polyline(p, pts)
    n = len(bones)
    w = np.stack([np.clip(1 - np.abs(t - (i + 0.5)), 0, 1) for i in range(n)], -1)
    w[:, 0] = np.where(t < 0.5, 1, w[:, 0])
    w[:, -1] = np.where(t > n - 0.5, 1, w[:, -1])
    names = list(bones)
    if root:
        r = 1 - smoothstep(0, root_len, t)
        w = np.concatenate([w * (1 - r[:, None]), r[:, None]], -1)
        names.append(root)
    return names, w / w.sum(-1, keepdims=True)


def J(k):
    return np.array(JOINTS[k], dtype=np.float64)


def body_table():
    t = {
        "hips": ((0, 0.235, 0.372), (0, 0.150, 0.380), 0.080, 0.013),
        "spine1": ((0, 0.150, 0.380), (0, 0.060, 0.380), 0.078, 0.013),
        "spine2": ((0, 0.060, 0.380), (0, -0.035, 0.370), 0.082, 0.013),
        "chest": ((0, -0.035, 0.370), (0, -0.150, 0.370), 0.088, 0.013),
        "neck1": ((0, -0.165, 0.400), (0, -0.218, 0.468), 0.072, 0.012),
        "neck2": ((0, -0.218, 0.468), (0, -0.275, 0.540), 0.062, 0.012),
    }
    for s, m in ((".L", 1), (".R", -1)):
        k = vec(m, 1, 1)
        t["shoulder" + s] = (vec(0.054, -0.120, 0.380) * k, vec(0.064, -0.150, 0.315) * k, 0.041, 0.013)
        t["arm1" + s] = (vec(0.066, -0.152, 0.300) * k, J("arm2.L") * k, 0.036, 0.010)
        t["arm2" + s] = (J("arm2.L") * k, J("hand.L") * k, 0.026, 0.008)
        t["hand" + s] = (J("hand.L") * k, J("paw.L") * k, 0.0225, 0.007)
        t["paw" + s] = (J("paw.L") * k + vec(0, -0.004, -0.006), J("pawEnd.L") * k, 0.024, 0.006)
        t["thigh" + s] = (vec(0.063, 0.178, 0.338) * k, J("shin.L") * k, 0.047, 0.013)
        t["shin" + s] = (J("shin.L") * k, J("foot.L") * k, 0.028, 0.009)
        t["foot" + s] = (J("foot.L") * k, J("hpaw.L") * k, 0.0220, 0.007)
        t["hpaw" + s] = (J("hpaw.L") * k + vec(0, -0.004, -0.006), J("hpawEnd.L") * k, 0.024, 0.006)
    return t


# --------------------------------------------------------------------------- #
# parts: geometry + coat
# --------------------------------------------------------------------------- #
class Part:
    """verts, quads, normals, colour(linear), fur(length, curl, scale, ao), comb, weights"""

    def __init__(s, name, v, q, n, col, fur, comb, w, uv=None):
        s.name, s.v, s.q, s.n, s.col, s.fur, s.comb, s.w, s.uv = name, v, q, n, col, fur, comb, w, uv

    def __repr__(s):
        return f"{s.name}: {len(s.v)} verts, {len(s.q)} faces"


def flow(n, field, laid):
    """Fur direction: `field` flattened on to the surface, scaled by how laid-down the coat is."""
    f = field - n * (field * n).sum(-1, keepdims=True)
    return unit(f) * np.clip(norm(f) / np.maximum(norm(field), 1e-9), 0, 1)[:, None] * np.asarray(laid).reshape(-1, 1)


def fur4(length, curl, scale=1.0, ao=1.0):
    m = len(length)
    return np.stack([length, np.broadcast_to(curl, m), np.broadcast_to(scale, m), np.broadcast_to(ao, m)], -1).astype(np.float64)


def make_body(step=0.0175):
    xs = sym_axis(0.150, step, [(0.0, 0.105, step * 0.86)])
    ys = axis(-0.360, 0.300, step, [(-0.21, -0.11, step * 0.75), (0.14, 0.22, step * 0.75)])
    zs = axis(-0.012, 0.660, step, [(-0.02, 0.050, step * 0.46)])
    v, q, n = mesh_from_sdf(f_body, xs, ys, zs)
    x, y, z = v.T
    ax = np.abs(x)

    top = smoothstep(0.30, 0.46, z)
    leg = 1 - smoothstep(0.20, 0.30, z)
    paw = 1 - smoothstep(0.018, 0.062, z)
    toe = paw * (np.maximum(smoothstep(-0.135, -0.172, y), smoothstep(0.200, 0.166, y) * (y > 0.05)))
    sole = (n[:, 2] < -0.6) & (z < 0.012)
    # toe beans: one big pad and four little ones under each paw
    bean = np.zeros(len(v))
    for cx, cy, dy in ((0.069, -0.136, -1), (0.070, 0.194, -1)):
        q2 = np.stack([ax - cx, y - cy], -1)
        bean = np.maximum(bean, np.exp(-((q2[:, 0] / 0.0150) ** 4 + (q2[:, 1] / 0.0125) ** 4)))
        for tx, ty in ((-0.0190, -0.0265), (-0.0066, -0.0375), (0.0066, -0.0375), (0.0190, -0.0265)):
            bean = np.maximum(bean, np.exp(-(((q2[:, 0] - tx) / 0.0068) ** 4 + ((q2[:, 1] - ty) / 0.0095) ** 4)))
    bean = bean * sole
    neck = smoothstep(0.42, 0.52, z) * (y < -0.1)

    # length of the coat, metres
    L = np.full(len(v), 0.0290)
    L = lerp(L, 0.0260, leg)
    L = lerp(L, 0.0330, neck)
    L = L + 0.007 * gauss(v, (0, -0.235, 0.37), (0.08, 0.06, 0.08))  # chest ruff
    L = L + 0.004 * smoothstep(0.35, 0.28, z) * smoothstep(-0.1, 0.0, y) * smoothstep(0.2, 0.1, y)  # tummy
    L = lerp(L, 0.0200, paw)
    L = lerp(L, 0.0125, toe)
    L = np.where(sole, lerp(0.0055, 0.0, smoothstep(0.25, 0.6, bean)), L)
    L = L * (0.92 + 0.16 * noise3(v, 0.03, 3))

    col = np.tile(CREAM, (len(v), 1))
    col = mix(col, WARM, 0.55 * noise3(v, 0.055, 1) + 0.18 * top)
    col = mix(col, WHITE, 0.45 * smoothstep(0.33, 0.27, z) * (1 - leg) + 0.25 * leg * (1 - paw))
    col = mix(col, APRICOT, 0.42 * gauss(v, (0.105, -0.150, 0.315), (0.045, 0.05, 0.05)))  # patch on her left shoulder
    col = mix(col, APRICOT, 0.30 * paw)
    col = mix(col, DEEP, 0.42 * toe)
    col = np.where(sole[:, None], mix(np.tile(APRICOT, (len(v), 1)), PAD, smoothstep(0.25, 0.6, bean)), col)

    down = np.zeros_like(v)
    down[:, 2] = -1.0
    down[:, 1] = 0.75 * smoothstep(0.24, 0.34, z)
    down[:, 0] = np.sign(x) * 0.25
    front = smoothstep(-0.17, -0.22, y) * smoothstep(0.24, 0.32, z)
    down[:, 1] = down[:, 1] * (1 - front)
    laid = lerp(0.38, 0.55, leg) * (1 - 0.5 * toe)
    comb = flow(n, down, laid)
    comb[toe > 0.3] = flow(n, np.tile(vec(0, -1, -0.4), (len(v), 1)), 0.6)[toe > 0.3]

    curl = lerp(1.0, 0.75, paw)
    names, w = capsule_weights(v, body_table())
    ao = lerp(1.0, 0.93, gauss(v * [1, 0, 1], (0, 0, 0.255), (0.07, 1, 0.04)))
    return Part("body", v, q, n, col, fur4(L, curl, 1.0, ao), comb, (names, w))


def make_head(step=0.0098):
    xs = sym_axis(0.088, step, [(0.0, 0.066, step * 0.72)])
    ys = axis(-0.160, 0.088, step, [(-0.170, -0.030, step * 0.72)])
    zs = axis(-0.100, 0.084, step, [(-0.085, 0.035, step * 0.72)])
    p, q, n = mesh_from_sdf(f_head, xs, ys, zs)
    x, y, z = p.T
    ax = np.abs(x)
    m = mirrored(p)

    d_eye = norm((m - EYE) * [1, 1, 1.1]) - EYE_R
    near_eye = 1 - smoothstep(0.002, 0.026, d_eye)
    socket = d_eye < 0.0026
    d_nose = f_nose(p)
    near_nose = 1 - smoothstep(0.0, 0.020, d_nose)
    muzzle = smoothstep(-0.050, -0.085, y)
    crown = smoothstep(0.018, 0.055, z)
    under = (smoothstep(-0.70, -0.92, n[:, 2]) * smoothstep(-0.060, -0.068, z) * smoothstep(-0.126, -0.120, y)
             * smoothstep(-0.026, -0.036, y) * smoothstep(0.0215, 0.0180, ax))  # roof of the mouth
    lip = muzzle * smoothstep(-0.060, -0.072, z)

    # -- length
    L = np.full(len(p), 0.0290)
    L = lerp(L, 0.0400, crown)
    L = lerp(L, 0.0330, smoothstep(0.045, 0.062, ax) * (1 - crown) * smoothstep(0.03, -0.02, z))  # cheeks
    side = smoothstep(0.008, 0.026, ax)
    L = lerp(L, lerp(0.0150, 0.0300, side), muzzle)
    L = lerp(L, 0.0180, muzzle * lip)
    L = lerp(L, 0.0085, smoothstep(-0.118, -0.130, y) * smoothstep(0.022, 0.010, ax))  # short hair below the nose
    over = gauss(m, EYE + vec(-0.006, -0.01, 0.024), (0.024, 0.04, 0.013))  # soft arch above each eye
    L = lerp(L, 0.0170, over)
    inner = gauss(m, EYE + vec(-0.011, -0.015, 0.014), (0.013, 0.03, 0.013))
    L = lerp(L, 0.0050, np.clip(inner * 1.2, 0, 1))
    L = lerp(L, 0.0045, near_eye ** 0.8)
    L = lerp(L, 0.0025, near_nose ** 0.7)
    L = np.where(under > 0.5, 0.0, L)
    L = np.where(socket, 0.0, L)
    L = L * (0.93 + 0.14 * noise3(p, 0.02, 9))

    # -- colour
    col = np.tile(CREAM, (len(p), 1))
    col = mix(col, WARM, 0.35 * noise3(p, 0.03, 5) + 0.25 * smoothstep(0.045, 0.07, ax))
    blaze = np.exp(-((ax / lerp(0.016, 0.034, muzzle)) ** 2)) * smoothstep(-0.040, -0.058, y)
    col = mix(col, WHITE, 0.9 * np.maximum(blaze, 0.75 * muzzle))
    tear = gauss(m, EYE + vec(-0.011, -0.012, 0.000), (0.0125, 0.02, 0.012))
    col = mix(col, EYESHADE, 0.95 * np.clip(tear, 0, 1))
    col = mix(col, APRICOT, 0.75 * gauss(m, EYE + vec(0.006, -0.01, -0.016), (0.020, 0.03, 0.014)))
    col = mix(col, APRICOT, 0.55 * gauss(m, EYE + vec(0.004, -0.01, 0.020), (0.022, 0.03, 0.010)))
    col = mix(col, EYESHADE, 0.80 * smoothstep(0.0085, 0.0025, d_eye))
    col = mix(col, SKIN_DARK, smoothstep(0.0040, 0.0015, d_eye))
    beard = muzzle * smoothstep(-0.048, -0.072, z) * smoothstep(0.004, 0.022, ax)
    col = mix(col, DEEP, 0.60 * beard)
    grey = np.exp(-((ax / 0.006) ** 2)) * smoothstep(0.034, 0.004, d_nose) * (z > -0.045)
    col = mix(col, MUZZLE_GREY, 0.75 * grey)  # the grey line running up from her nose
    col = mix(col, SKIN_DARK, smoothstep(0.004, 0.0, d_nose))
    col = np.where((under > 0.5)[:, None], srgb(70, 34, 36), col)

    # -- direction: crown stands up and tips forward, muzzle parts down the middle
    f = np.zeros_like(p)
    f += np.outer(crown, vec(0, -0.55, 0.25))
    f[:, 0] += crown * np.sign(x) * smoothstep(0.0, 0.05, ax) * 0.8
    f += np.outer((1 - crown) * (1 - muzzle), vec(0, 0.35, -1.0))
    f[:, 0] += (1 - crown) * (1 - muzzle) * np.sign(x) * 0.7
    f[:, 0] += muzzle * np.sign(x) * smoothstep(0.0, 0.010, ax) * 1.1
    f[:, 1] += muzzle * 0.55
    f[:, 2] += muzzle * -0.75
    away = unit(m - EYE)
    away[:, 0] *= np.where(x < 0, -1, 1)
    f = lerp(f, away, (near_eye * 0.7)[:, None])
    laid = np.full(len(p), 0.60)
    laid = lerp(laid, 0.42, crown)
    laid = lerp(laid, 0.70, muzzle)
    comb = flow(n, f, laid)

    curl = lerp(lerp(0.35, 0.80, crown), 0.12, muzzle)
    v = head_to_world(p)
    ao = np.ones(len(p)) * lerp(1.0, 0.75, smoothstep(-0.04, -0.075, z) * (1 - muzzle))
    # the back of the head stretches a little into the neck
    r = 0.45 * smoothstep(0.030, 0.075, y) * smoothstep(0.03, -0.05, z)
    return Part("head", v, q, n, col, fur4(L * HS, curl, 0.9, ao), comb, (["head", "neck2"], np.stack([1 - r, r], -1)))


def make_jaw(step=0.0060):
    xs = sym_axis(0.036, step, None)
    ys = axis(-0.136, 0.004, step)
    zs = axis(-0.118, -0.066, step)
    p, q, n = mesh_from_sdf(f_jaw, xs, ys, zs)
    x, y, z = p.T
    ax = np.abs(x)
    top = n[:, 2] > 0.55
    rim = smoothstep(-0.0835, -0.0775, z)
    L = np.where(top, 0.0, lerp(0.0225, 0.0030, rim))
    L = L * lerp(1.0, 0.45, smoothstep(-0.100, -0.116, y) * smoothstep(-0.100, -0.090, z))
    L = L * (0.92 + 0.16 * noise3(p, 0.02, 4))
    col = np.tile(CREAM, (len(p), 1))
    col = mix(col, APRICOT, 0.55 * smoothstep(0.004, 0.018, ax) + 0.2)
    col = mix(col, WHITE, 0.6 * gauss(p, (0, -0.118, -0.095), (0.014, 0.02, 0.012)))
    col = mix(col, SKIN_DARK, smoothstep(-0.0815, -0.0780, z))
    col = np.where(top[:, None], srgb(92, 38, 42), col)
    f = np.tile(vec(0, -0.35, -1.0), (len(p), 1))
    comb = flow(n, f, 0.6)
    return Part("jaw", head_to_world(p), q, n, col, fur4(L * HS, 0.25, 0.9, 1.0), comb, (["jaw"], np.ones((len(p), 1))))


def make_ear(side, step=0.0085):
    xs = axis(0.040, 0.136, step * 0.62)
    ys = axis(-0.050, 0.070, step)
    zs = axis(-0.128, 0.062, step)
    p, q, n = mesh_from_sdf(f_ear, xs, ys, zs, relax=5)
    x, y, z = p.T
    _, t, _ = closest_on_polyline(p, EAR)
    s = t / 3.0
    outer = smoothstep(-0.2, 0.5, n[:, 0] + 0.8 * n[:, 2] * (s < 0.35))
    L = lerp(0.0150, 0.0260, outer) * lerp(1.15, 1.0, s)
    col = mix(np.tile(CREAM, (len(p), 1)), APRICOT, smoothstep(0.02, 0.45, s))
    col = mix(col, DEEP, 0.55 * smoothstep(0.50, 1.0, s))
    col = mix(col, CREAM, 0.35 * noise3(p, 0.018, 8) * outer)
    f = np.tile(vec(0.05, 0.0, -1.0), (len(p), 1))
    f[:, 1] = (y - 0.01) * 6.0
    comb = flow(n, f, 0.85)
    names, w = chain_weights(p, EAR, ["ear1.L", "ear2.L", "ear3.L"], "head", 0.30)
    if side < 0:
        flipx = vec(-1, 1, 1)
        p, n, comb, q = p * flipx, n * flipx, comb * flipx, q[:, ::-1]
        names = [k.replace(".L", ".R") for k in names]
    ao = lerp(0.85, 1.0, outer)
    return Part("ear" + (".L" if side > 0 else ".R"), head_to_world(p), q, n, col, fur4(L * HS, 0.10, 0.9, ao), comb, (names, w))


def make_tail(step=0.0100):
    xs = sym_axis(0.026, step)
    ys = axis(0.225, 0.410, step)
    zs = axis(0.400, 0.690, step)
    v, q, n = mesh_from_sdf(f_tail, xs, ys, zs, relax=5)
    _, t, c = closest_on_polyline(v, TAIL)
    s = t / 5.0
    seg = np.clip(t.astype(int), 0, 4)
    d = unit(TAIL[1:] - TAIL[:-1])[seg]
    L = lerp(0.0300, 0.0400, smoothstep(0.0, 0.35, s))
    col = mix(np.tile(CREAM, (len(v), 1)), WHITE, 0.55 * smoothstep(0.1, 0.7, s))
    col = mix(col, WARM, 0.5 * noise3(v, 0.03, 2))
    comb = flow(n, d + vec(0, 0.25, -0.35), 0.8)
    names, w = chain_weights(v, TAIL, ["tail1", "tail2", "tail3", "tail4", "tail5"], "hips", 0.35)
    return Part("tail", v, q, n, col, fur4(L, 0.30, 0.9, 1.0), comb, (names, w))


def make_lid(side, upper):
    """Half-dome eyelid.  At rest its edge crosses the middle of the eye; bones open it."""
    nu, nv = 16, 7
    r = EYE_R * 1.055
    v, n, edge = [], [], []
    for j in range(nv + 1):
        a = np.pi * 0.5 * (j / nv) * 1.12  # 0 = lid edge, sweeping up over the eye
        for i in range(nu + 1):
            b = np.pi * (i / nu)
            # semicircle from the inner corner to the outer corner, tilted back by a
            d = np.array([-np.cos(b), -np.sin(b) * np.cos(a), np.sin(b) * np.sin(a)])
            v.append(d * r)
            n.append(d)
            edge.append(j / nv)
    v, n, edge = np.array(v), np.array(n), np.array(edge)
    # tuck a small lip under the edge so the lid has thickness
    lip = v[: nu + 1] * (EYE_R * 0.985 / r)
    v = np.concatenate([v, lip])
    n = np.concatenate([n, np.tile(vec(0, -0.3, -1), (nu + 1, 1))])
    edge = np.concatenate([edge, np.zeros(nu + 1)])
    q = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            q.append((a, a + 1, a + nu + 2, a + nu + 1))
    base = (nv + 1) * (nu + 1)
    for i in range(nu):
        q.append((base + i, base + i + 1, i + 1, i))
    q = np.array(q)
    if not upper:
        v, n, q = v * [1, 1, -1], n * [1, 1, -1], q[:, ::-1]
    # eyes look a little outwards
    R = rot(rz=side * 10) @ rot(ry=side * 7)
    v, n = v @ R.T, n @ R.T
    e = EYE * [side, 1, 1]
    # dark skin at the lashes, brown shading above it, then fur that matches the hair around
    shade = mix(EYESHADE[None], DEEP, np.array([0.22]))[0]
    col = mix(np.tile(SKIN_DARK, (len(v), 1)), shade, smoothstep(0.06, 0.20, edge))
    col = mix(col, WARM, 0.85 * smoothstep(0.36, 0.72, edge))
    L = 0.0090 * smoothstep(0.16, 0.50, edge)
    f = np.tile(vec(side * 0.3, 0, 1.0 if upper else -1.0), (len(v), 1))
    comb = flow(n, f, 0.8)
    s = ".L" if side > 0 else ".R"
    # face winding: make sure quads face outwards
    a, b, c = v[q[:, 0]], v[q[:, 1]], v[q[:, 2]]
    out = (np.cross(b - a, c - a) * (a + b + c)).sum(-1)
    q = np.where(out[:, None] < 0, q[:, ::-1], q)
    return Part(("lidU" if upper else "lidD") + s, head_to_world(v + e), q, unit(n), col, fur4(L, 0.0, 0.6, 1.0), comb,
                ([("lidU" if upper else "lidD") + s], np.ones((len(v), 1))))


def make_eye(side):
    """Eyeball; UV.x = angle from the centre of the gaze (0..1 = 0..90 degrees) for the iris shader."""
    nu, nv = 24, 14
    v, uv, q = [], [], []
    for j in range(nv + 1):
        a = np.pi * j / nv
        for i in range(nu):
            b = 2 * np.pi * i / nu
            v.append((np.sin(a) * np.cos(b), -np.cos(a), np.sin(a) * np.sin(b)))
            uv.append((a / (np.pi * 0.5), i / nu))
    for j in range(nv):
        for i in range(nu):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            q.append((a, b, b + nu, a + nu))
    v, uv, q = np.array(v), np.array(uv), np.array(q)
    n = v.copy()
    R = rot(rz=side * 10)
    v, n = v @ R.T, n @ R.T
    a, b, c = v[q[:, 0]], v[q[:, 1]], v[q[:, 2]]
    out = (np.cross(b - a, c - a) * (a + b + c)).sum(-1)
    d = v[q[:, 0]] - v[q[:, 2]]
    q = np.where(((np.cross(b - a, c - a) + np.cross(c - a, v[q[:, 3]] - a)) * (a + b + c)).sum(-1)[:, None] < 0, q[:, ::-1], q)
    s = ".L" if side > 0 else ".R"
    m = len(v)
    r = uv[:, 0]                                        # pupil, iris, rim, white (Blender view; the game paints its own)
    col = mix(np.tile(srgb(6, 5, 5), (m, 1)), srgb(98, 58, 34), smoothstep(0.24, 0.36, r))
    col = mix(col, srgb(34, 20, 14), smoothstep(0.46, 0.62, r))
    col = mix(col, srgb(150, 136, 128), smoothstep(0.66, 0.80, r))
    return Part("eye" + s, head_to_world(v * EYE_R + EYE * [side, 1, 1]), q, n, col,
                fur4(np.zeros(m), 0.0), np.zeros((m, 3)), (["eye" + s], np.ones((m, 1))), uv)


def make_nose(step=0.0021):
    xs = sym_axis(0.026, step)
    ys = axis(-0.1635, -0.124, step)
    zs = axis(-0.0715, -0.028, step)
    p, q, n = mesh_from_sdf(f_nose, xs, ys, zs, relax=4)
    m = mirrored(p)
    c = vec(0, -0.1445, -0.0475)
    hole = np.maximum(gauss(m, c + vec(0.0092, -0.0105, -0.0035), (0.0048, 0.0075, 0.0046)),
                      0.8 * gauss(m, c + vec(0.0165, -0.0085, -0.0070), (0.0058, 0.0060, 0.0024)))
    col = np.tile(srgb(38, 32, 34), (len(p), 1))
    col = mix(col, srgb(74, 62, 64), 0.6 * smoothstep(0.2, 0.9, n[:, 2]))
    col = mix(col, srgb(6, 4, 5), 1.15 * hole)
    return Part("nose", head_to_world(p), q, n, col, fur4(np.zeros(len(p)), 0.0), np.zeros_like(p), (["head"], np.ones((len(p), 1))))


def make_tongue():
    """A soft pink tongue lying in the lower jaw; three bones let it loll out."""
    ns, nr = 14, 12
    C = TONGUE
    v, n, q, col = [], [], [], []
    for i in range(ns + 1):
        s = i / ns
        t = s * 3
        k = min(int(t), 2)
        c = C[k] + (C[k + 1] - C[k]) * (t - k)
        w = 0.0135 * np.sqrt(max(1 - max(0, (s - 0.62) / 0.38) ** 2.4, 1e-7)) * lerp(0.82, 1.0, min(1, s * 3))
        h = 0.0034 * np.sqrt(max(1 - max(0, (s - 0.7) / 0.3) ** 2.4, 1e-7))
        for j in range(nr):
            a = 2 * np.pi * j / nr
            x, z = np.cos(a), np.sin(a)
            groove = 0.0011 * np.exp(-((x / 0.22) ** 2)) * (z > 0)
            v.append(c + vec(x * w, 0, z * h - groove))
            n.append(unit(vec(x / max(w, 1e-3), -2.0 * max(0, s - 0.8) / 0.01, z / max(h, 5e-4))))
            col.append(lerp(srgb(214, 98, 104), srgb(232, 128, 130), 0.5 + 0.5 * z) * lerp(0.62, 1.0, min(1, s * 1.8)))
    for i in range(ns):
        for j in range(nr):
            a, b = i * nr + j, i * nr + (j + 1) % nr
            q.append((a, a + nr, b + nr, b))
    v, n, q, col = np.array(v), np.array(n), np.array(q), np.array(col)
    m = len(v)
    names, w = chain_weights(v, TONGUE, ["tongue1", "tongue2", "tongue3"])
    a, b, c = v[q[:, 0]], v[q[:, 1]], v[q[:, 2]]
    fn = np.cross(b - a, c - a)
    flip = (fn * n[q].mean(1)).sum(-1) < 0
    q = np.where(flip[:, None], q[:, ::-1], q)
    return Part("tongue", head_to_world(v), q, n, col, fur4(np.zeros(m), 0.0), np.zeros((m, 3)), (names, w))


LEG_TRIM = 0.030


def compact(v):
    """Shorten the legs a little: Gracie is a compact doodle, not a show poodle."""
    v = np.array(v, dtype=np.float64)
    v[..., 2] -= LEG_TRIM * smoothstep(0.035, 0.300, v[..., 2])
    return v


def compact_part(p):
    z = p.v[:, 2]
    e = 1e-3
    dz = 1 - LEG_TRIM * (smoothstep(0.035, 0.300, z + e) - smoothstep(0.035, 0.300, z - e)) / (2 * e)
    p.n = unit(p.n / np.stack([np.ones_like(dz), np.ones_like(dz), dz], -1))
    p.v = compact(p.v)
    return p


def rest_joint(name):
    return compact(np.array(JOINTS[name], dtype=np.float64))


def all_parts():
    fur = [make_body(), make_head(), make_jaw(), make_ear(1), make_ear(-1), make_tail()]
    for s in (1, -1):
        fur += [make_lid(s, True), make_lid(s, False)]
    return {
        "GracieFur": fur,
        "GracieEyes": [make_eye(1), make_eye(-1)],
        "GracieNose": [make_nose()],
        "GracieTongue": [make_tongue()],
    }
