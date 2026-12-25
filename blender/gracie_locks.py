"""
Gracie's long hair: wavy ribbons ("locks") for the ears, moustache, beard, mop-top and tail.

Each lock starts on her skin, falls with gravity, keeps clear of her head, and carries a
wave.  In the game an alpha texture turns every ribbon into a dozen fine strands.
"""
import numpy as np
import gracie_shape as g
from sdfkit import *

SEG = 6        # pieces along a lock
VARIANTS = 8   # columns in the strand texture


def scatter(part, density, spacing, rng, tries=9000):
    """Evenly spaced random points on a part.  density(v, n) -> 0..1 chooses where."""
    tri = np.concatenate([part.q[:, [0, 1, 2]], part.q[:, [0, 2, 3]]])
    a, b, c = (part.v[tri[:, i]] for i in range(3))
    area = norm(np.cross(b - a, c - a))
    d = np.clip(density(part.v, part.n), 0, 1)
    wt = area * d[tri].mean(1)
    if wt.sum() <= 0:
        return None
    f = rng.choice(len(tri), tries, p=wt / wt.sum())
    r1, r2 = np.sqrt(rng.random(tries)), rng.random(tries)
    bc = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], -1)
    pts = (part.v[tri[f]] * bc[..., None]).sum(1)
    keep = []
    free = np.ones(tries, dtype=bool)
    while free.any():                       # take a point, strike out its neighbours, repeat
        i = int(np.argmax(free))
        keep.append(i)
        free &= ((pts - pts[i]) ** 2).sum(-1) >= spacing * spacing
    keep = np.array(keep)
    t, w = tri[f[keep]], bc[keep]
    pick = lambda arr: (arr[t] * w[..., None]).sum(1)
    names, sw = part.w
    return dict(p=pts[keep], n=unit(pick(part.n)), col=pick(part.col), L=pick(part.fur[:, :1])[:, 0],
                comb=pick(part.comb), names=names, w=pick(sw))


def grow(p, d0, pull, length, rng, stiff=0.35, wave=0.0, turns=1.2, solid=None, gap=0.004):
    """Integrate lock centre lines.  Returns (locks, SEG+1, 3)."""
    n = len(p)
    pts = np.zeros((n, SEG + 1, 3))
    pts[:, 0] = p
    d = unit(d0)
    step = (np.broadcast_to(length, n) / SEG)[:, None]
    q = p.copy()
    for i in range(SEG):
        d = unit(d + pull * (1 - stiff) * (0.35 + 0.65 * i / SEG))
        q = q + d * step
        if solid is not None:
            s = solid(q)
            m = s < gap
            if m.any():
                nn = unit(gradient(solid, q[m], 1e-3))
                q[m] += nn * (gap - s[m])[:, None]
        pts[:, i + 1] = q
    if np.any(wave):
        t = np.linspace(0, 1, SEG + 1)
        tan = unit(np.gradient(pts, axis=1))
        ref = np.cross(tan, np.tile(vec(0.21, 0.93, 0.31), (n, 1))[:, None, :])
        side = unit(ref)
        up = np.cross(side, tan)
        ph = rng.random(n)[:, None] * 6.283
        hand = np.where(rng.random(n) < 0.5, 1, -1)[:, None]
        a = 6.283 * np.broadcast_to(turns, n)[:, None] * t[None] * hand + ph
        amp = np.broadcast_to(wave, n)[:, None] * np.minimum(1, t[None] * 2.2)
        off = side * (np.cos(a) * amp)[..., None] + up * (np.sin(a) * amp * 0.6)[..., None]
        pts = pts + off - off[:, :1]
    return pts


def ribbons(name, pts, face, width, col0, col1, weights, soft_n, rng, bow=0.22, twist=0.6):
    """Turn centre lines into bowed ribbons, three points across."""
    n, m, _ = pts.shape
    tan = unit(np.gradient(pts, axis=1))
    # turn each ribbon a random amount about itself so the hair has depth from every side
    k = unit(pts[:, -1] - pts[:, 0])
    a = rng.normal(0, twist, n)[:, None]
    face = face * np.cos(a) + np.cross(k, face) * np.sin(a) + k * (k * face).sum(-1, keepdims=True) * (1 - np.cos(a))
    f = np.broadcast_to(face[:, None, :], pts.shape)
    side = unit(np.cross(tan, f))
    nn = unit(np.cross(side, tan))
    t = np.linspace(0, 1, m)
    prof = np.interp(t, [0, 0.25, 0.7, 1.0], [0.70, 1.0, 0.95, 0.70])
    w = np.broadcast_to(width, n)[:, None] * prof[None]
    cols = []
    uvs = []
    vs = []
    var = rng.integers(0, VARIANTS, n)
    flip = rng.random(n) < 0.5
    for j, u in enumerate((0.0, 0.5, 1.0)):
        s = (u - 0.5)
        vs.append(pts + side * (w * s)[..., None] + nn * (w * bow * (1 - (2 * s) ** 2))[..., None])
        uu = np.where(flip, 1 - u, u)
        uvs.append(np.stack([np.broadcast_to(((var + 0.02 + 0.96 * uu) / VARIANTS)[:, None], (n, m)),
                             np.broadcast_to(t[None], (n, m))], -1))
        cols.append(col0[:, None] + (col1 - col0)[:, None] * (t[None, :, None] ** 1.2))
    v = np.stack(vs, 2).reshape(-1, 3)
    uv = np.stack(uvs, 2).reshape(-1, 2)
    col = np.stack(cols, 2).reshape(-1, 3)
    nrm = np.repeat(unit(soft_n(pts) + 0.35 * nn), 3, axis=1).reshape(-1, 3)
    tg = np.repeat(tan, 3, axis=1).reshape(-1, 3)
    q = []
    base = (np.arange(n) * m * 3)[:, None]
    for i in range(m - 1):
        for j in range(2):
            a = i * 3 + j
            q.append(base + np.array([a, a + 1, a + 4, a + 3])[None])
    q = np.concatenate(q)
    names, W = weights(pts)
    W = np.repeat(W.reshape(n, m, -1), 3, axis=1).reshape(n * m * 3, -1)
    # _FUR for locks: x = sway phase, y = t along the lock, z = looseness
    fur = np.stack([np.repeat(rng.random(n), m * 3), np.tile(np.repeat(t, 3), n), np.ones(n * m * 3), np.ones(n * m * 3)], -1)
    return g.Part(name, v, q, nrm, np.clip(col, 0, 1), fur, tg, (names, W), uv)


def rigid(names, w):
    return lambda pts: (names, np.repeat(w, pts.shape[1], axis=0))


def jitter(c, rng, amt=0.06):
    return c * (1 + (rng.random((len(c), 1)) - 0.5) * 2 * amt)


def clear_of_eyes(path, keep=0.0230):
    """True for locks that never cross in front of an eye."""
    h = g.mirrored(g.world_to_head(path.reshape(-1, 3)))
    # a little extra room above the inner corner keeps her expression open and soft
    dx, dz = h[:, 0] - (g.EYE[0] - 0.004), h[:, 2] - (g.EYE[2] + 0.004)
    d = np.sqrt(dx ** 2 + (dz * 1.05) ** 2)
    bad = (d < keep) & (h[:, 1] < -0.020)
    return ~bad.reshape(path.shape[:2]).any(1)


def pick(s, m):
    return {k: (v if k == "names" else v[m]) for k, v in s.items()}


def ear_solid(side):
    def f(p):
        h = g.world_to_head(p) * [side, 1, 1]
        return np.minimum(g.f_head(h) - 0.012, g.f_ear(h) - 0.004) * g.HS
    return f


def head_solid(p):
    return g.f_head(g.world_to_head(p)) * g.HS


# --------------------------------------------------------------------------- #
def ears(part, side, rng):
    """Long wavy curtains.  Three passes: the outside of the ear, its edges, and the inside."""
    pts0 = g.head_to_world(g.EAR * [side, 1, 1])
    H = lambda v: g.world_to_head(v)
    cen = pts0.mean(0)
    out = []
    solid = ear_solid(side)
    for face, spacing, lens, width in (("outer", 0.0098, (0.060, 0.098), (0.017, 0.026)),
                                       ("edge", 0.0098, (0.060, 0.090), (0.016, 0.023)),
                                       ("inner", 0.0135, (0.050, 0.075), (0.016, 0.023))):
        def dens(v, n):
            o = n[:, 0] * side
            low = smoothstep(0.045, 0.015, H(v)[:, 2])
            if face == "outer":
                return smoothstep(0.15, 0.5, o + 0.6 * n[:, 2])
            if face == "edge":
                return smoothstep(0.75, 0.35, np.abs(o)) * low
            return smoothstep(-0.3, -0.6, o) * low
        s = scatter(part, dens, spacing, rng)
        n = len(s["p"])
        _, t, _ = closest_on_polyline(s["p"], pts0)
        f = t / 3
        L = lerp(*lens, rng.random(n)) * lerp(0.95, 1.0, f)
        d0 = s["n"] * 0.65 + vec(0, 0, -0.75) + rng.normal(0, 0.12, (n, 3))
        pull = np.tile(vec(side * (0.16 if face != "inner" else 0.02), 0, -1.0), (n, 1)) + rng.normal(0, 0.09, (n, 3))
        pull[:, 1] += (s["p"][:, 1] - pts0[0, 1]) * 3.5
        path = grow(s["p"], d0, pull * 0.75, L, rng, 0.25, wave=lerp(0.0025, 0.0070, rng.random(n)),
                    turns=lerp(0.8, 1.8, rng.random(n)), solid=solid, gap=0.003)
        r = rng.random(n)
        c0 = jitter(g.mix(s["col"], g.CREAM, 0.30 * (1 - f)), rng)
        tip = np.where((r < 0.30)[:, None], g.mix(np.tile(g.CREAM, (n, 1)), g.APRICOT, 0.45 * np.ones(n)),
                       np.where((r < 0.72)[:, None], np.tile(g.APRICOT, (n, 1)), np.tile(g.DEEP, (n, 1))))
        c1 = jitter(g.mix(s["col"], np.ones(3) * tip, 0.75 * np.ones(n)), rng)
        if face == "inner":
            c0, c1 = c0 * 0.88, c1 * 0.88
        names = [k + (".L" if side > 0 else ".R") for k in ("ear1", "ear2", "ear3")]
        weights = lambda P, names=names: g.chain_weights(P.reshape(-1, 3), pts0, names, "head", 0.30)
        soft = lambda P: unit(vec(side * 1.0, 0, 0.12) + (P - cen) * [0, 8, 0])
        out.append(ribbons("ear", path, s["n"], lerp(*width, rng.random(n)), c0, c1, weights, soft, rng, twist=0.75))
    return out


def head_hair(part, rng):
    H = lambda v: g.world_to_head(v)
    out = []
    skull = g.H0 + vec(0, 0.01, -0.01)
    soft = lambda P: unit(P - skull)
    one = lambda s: rigid(["head"], np.ones((len(s["p"]), 1)))

    # -- mop-top: loose curls standing up and tumbling outwards
    def crown(v, n):
        x, y, z = H(v).T
        front = smoothstep(-0.052, -0.040, y) + smoothstep(0.031, 0.040, z)
        fore = smoothstep(0.020, 0.012, np.abs(x)) * smoothstep(0.004, 0.012, z)
        return np.clip(smoothstep(0.018, 0.032, z) * np.clip(front, 0, 1) + fore, 0, 1)
    s = scatter(part, crown, 0.0098, rng)
    n = len(s["p"])
    x, y, z = H(s["p"]).T
    fore = smoothstep(-0.015, -0.050, y)                       # forehead
    mid = np.exp(-((x / 0.016) ** 2))                          # between the eyes
    L = lerp(0.040, 0.060, rng.random(n)) * lerp(1, 0.70, fore * (1 - mid))
    d0 = s["n"] * 0.9 + rng.normal(0, 0.30, (n, 3))
    pull = np.stack([np.sign(x) * lerp(0.75, 0.55, fore) * smoothstep(0, 0.03, np.abs(x)), lerp(0.25, -0.55, fore), lerp(-0.55, -0.35, fore)], -1)
    path = grow(s["p"], d0, pull * 0.80, L, rng, 0.20, wave=lerp(0.004, 0.0090, rng.random(n)), turns=lerp(0.8, 1.7, rng.random(n)), solid=head_solid, gap=0.020)
    ok = clear_of_eyes(path)
    s, path, n = pick(s, ok), path[ok], int(ok.sum())
    c0 = jitter(g.mix(s["col"], g.CREAM, 0.4 * np.ones(n)), rng, 0.05)
    c1 = jitter(g.mix(np.tile(g.WHITE, (n, 1)), g.WARM, 0.8 * rng.random(n)), rng, 0.05)
    out.append(ribbons("crown", path, s["n"], lerp(0.015, 0.023, rng.random(n)), c0, c1, one(s), soft, rng, twist=0.8))

    # -- cheeks and sideburns, sweeping down and back into the ears
    def cheek(v, n):
        x, y, z = H(v).T
        return smoothstep(0.040, 0.052, np.abs(x)) * smoothstep(0.022, 0.008, z) * smoothstep(-0.056, -0.044, y) * smoothstep(0.055, 0.03, y)
    s = scatter(part, cheek, 0.0110, rng)
    n = len(s["p"])
    x, y, z = H(s["p"]).T
    L = lerp(0.032, 0.046, rng.random(n))
    d0 = s["n"] * 0.7 + s["comb"] * 0.8 + rng.normal(0, 0.14, (n, 3))
    pull = np.stack([np.sign(x) * 0.25, np.full(n, 0.15), np.full(n, -1.0)], -1)
    path = grow(s["p"], d0, pull * 0.5, L, rng, 0.3, wave=0.004, turns=1.0, solid=head_solid, gap=0.010)
    ok = clear_of_eyes(path)
    s, path, n = pick(s, ok), path[ok], int(ok.sum())
    c0 = jitter(s["col"], rng, 0.05)
    c1 = jitter(g.mix(np.tile(g.CREAM, (n, 1)), g.APRICOT, 0.55 * rng.random(n)), rng, 0.05)
    out.append(ribbons("cheek", path, s["n"], lerp(0.013, 0.019, rng.random(n)), c0, c1, one(s), soft, rng))

    # -- moustache: parts down the middle and sweeps out over the lips
    def tache(v, n):
        x, y, z = H(v).T
        nose = g.f_nose(H(v))
        return smoothstep(-0.056, -0.070, y) * smoothstep(0.0025, 0.007, np.abs(x)) * smoothstep(0.008, 0.016, nose) * smoothstep(-0.35, 0.0, n[:, 2] + 0.25)
    s = scatter(part, tache, 0.0082, rng, 20000)
    n = len(s["p"])
    x, y, z = H(s["p"]).T
    low = smoothstep(-0.040, -0.066, z)
    back = smoothstep(-0.125, -0.065, y)
    L = lerp(0.028, 0.044, rng.random(n)) * lerp(0.80, 1.1, back)
    d0 = s["n"] * 0.75 + s["comb"] * 0.8 + rng.normal(0, 0.10, (n, 3))
    pull = np.stack([np.sign(x) * 0.60, 0.28 * np.ones(n), -0.95 * np.ones(n)], -1)
    path = grow(s["p"], d0, pull * 0.55, L, rng, 0.30, wave=lerp(0.0015, 0.0045, rng.random(n)), turns=0.9, solid=head_solid, gap=0.007)
    ok = clear_of_eyes(path, 0.019)
    s, path, n, low = pick(s, ok), path[ok], int(ok.sum()), low[ok]
    c0 = jitter(g.mix(s["col"], g.WHITE, 0.6 * np.ones(n)), rng, 0.04)
    c1 = jitter(g.mix(np.tile(g.WHITE, (n, 1)), g.APRICOT, np.clip(0.95 * low + 0.25 * rng.random(n) - 0.05, 0, 1)), rng, 0.05)
    out.append(ribbons("tache", path, s["n"], lerp(0.013, 0.020, rng.random(n)), c0, c1, one(s),
                       lambda P: unit(P - (g.H0 + vec(0, -0.09, -0.06))), rng))
    return out


def beard(part, rng):
    H = lambda v: g.world_to_head(v)
    s = scatter(part, lambda v, n: smoothstep(0.25, -0.25, n[:, 2]) * smoothstep(-0.030, -0.055, H(v)[:, 1])
                * (1 - smoothstep(-0.104, -0.114, H(v)[:, 1]) * smoothstep(-0.097, -0.089, H(v)[:, 2])), 0.0080, rng, 20000)
    n = len(s["p"])
    x, y, z = H(s["p"]).T
    L = lerp(0.024, 0.037, rng.random(n))
    pull = np.stack([np.sign(x) * 0.12, -0.10 * np.ones(n), -1.0 * np.ones(n)], -1)
    path = grow(s["p"], s["n"] * 0.8 + rng.normal(0, 0.12, (n, 3)) + vec(0, -0.25, -0.2), pull * 0.45, L, rng, 0.3, wave=0.003, turns=0.9)
    c0 = jitter(s["col"], rng, 0.05)
    c1 = jitter(g.mix(np.tile(g.CREAM, (n, 1)), g.APRICOT, np.clip(np.abs(x) / 0.02 * 0.6 + 0.3 * rng.random(n), 0, 1)), rng, 0.05)
    return [ribbons("beard", path, s["n"], lerp(0.012, 0.017, rng.random(n)), c0, c1, rigid(["jaw"], np.ones((n, 1))),
                    lambda P: unit(P - (g.H0 + vec(0, -0.08, -0.06))), rng)]


def tail(part, rng):
    """A feathery plume that sweeps back and droops."""
    names = ["tail1", "tail2", "tail3", "tail4", "tail5"]
    out = []
    for spacing, lens in ((0.0092, (0.060, 0.105)), (0.0125, (0.085, 0.125))):
        s = scatter(part, lambda v, n: smoothstep(-0.02, 0.10, closest_on_polyline(v, g.TAIL)[1] / 5), spacing, rng)
        n = len(s["p"])
        _, t, _ = closest_on_polyline(s["p"], g.TAIL)
        f = t / 5
        seg = np.clip(t.astype(int), 0, 4)
        along = unit(g.TAIL[1:] - g.TAIL[:-1])[seg]
        L = lerp(*lens, rng.random(n)) * lerp(0.60, 1.0, smoothstep(0, 0.35, f))
        d0 = s["n"] * 0.55 + along * 0.95 + rng.normal(0, 0.14, (n, 3))
        pull = along * 0.5 + vec(0, 0.45, -0.75)
        path = grow(s["p"], d0, pull * 0.42, L, rng, 0.3, wave=lerp(0.003, 0.008, rng.random(n)), turns=lerp(0.7, 1.5, rng.random(n)))
        c0 = jitter(s["col"], rng, 0.05)
        c1 = jitter(g.mix(np.tile(g.WHITE, (n, 1)), g.WARM, 0.95 * rng.random(n)), rng, 0.05)
        nm, w = g.chain_weights(s["p"], g.TAIL, names, "hips", 0.35)
        soft = lambda P: unit(P - closest_on_polyline(P.reshape(-1, 3), g.TAIL)[2].reshape(P.shape))
        out.append(ribbons("tail", path, s["n"], lerp(0.022, 0.034, rng.random(n)), c0, c1, rigid(nm, w), soft, rng, twist=0.9))
    return out


def all_locks(groups):
    P = {p.name: p for p in groups["GracieFur"]}
    rng = np.random.default_rng(7)
    out = ears(P["ear.L"], 1, rng) + ears(P["ear.R"], -1, rng)
    out += head_hair(P["head"], rng) + beard(P["jaw"], rng) + tail(P["tail"], rng)
    return out
