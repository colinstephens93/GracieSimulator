"""
sdfkit - a tiny sculpting toolkit used to model Gracie inside Blender.

Shapes are described as signed distance fields (SDFs): soft blobs that melt into
each other like clay.  `mesh_from_sdf` turns a field into an even quad mesh, which
is exactly what shell fur needs (evenly spaced points, smooth normals).

Everything is plain numpy, so it runs in Blender's bundled Python.
"""
import numpy as np


# --------------------------------------------------------------------------- #
# maths helpers
# --------------------------------------------------------------------------- #
def vec(*a):
    return np.array(a, dtype=np.float64)


def norm(v):
    return np.sqrt((v * v).sum(-1))


def unit(v, eps=1e-12):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(norm(v)[..., None], eps)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def rot(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix from XYZ euler angles in degrees (columns = local axes)."""
    rx, ry, rz = np.radians([rx, ry, rz])
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Z @ Y @ X


# --------------------------------------------------------------------------- #
# primitives - every one takes points (N,3) and returns distances (N,)
# --------------------------------------------------------------------------- #
def ellipsoid(p, c, r, R=None):
    q = p - np.asarray(c, dtype=np.float64)
    if R is not None:
        q = q @ R
    r = np.asarray(r, dtype=np.float64)
    k0 = norm(q / r)
    k1 = norm(q / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def sphere(p, c, r):
    return norm(p - np.asarray(c, dtype=np.float64)) - r


def round_cone(p, a, b, r1, r2):
    """Capsule whose radius changes from r1 (at a) to r2 (at b)."""
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    w = pa * l2 - ba[None, :] * y[:, None]
    x2 = (w * w).sum(-1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    m1 = np.sign(z) * a2 * z2 > k
    m2 = np.sign(y) * a2 * y2 < k
    d = np.where(m2, np.sqrt(x2 + y2) * il2 - r1, d)
    d = np.where(m1, np.sqrt(x2 + z2) * il2 - r2, d)
    return d


def smin(a, b, k):
    """Smooth union."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    """Smooth intersection.  smax(a, -b, k) carves b out of a."""
    return -smin(-a, -b, k)


def mirrored(p):
    """Fold space so anything modelled at +X also appears at -X."""
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


# --------------------------------------------------------------------------- #
# polylines (used for skin weights, hair flow, tails ...)
# --------------------------------------------------------------------------- #
def closest_on_polyline(p, pts):
    """Return (distance, t along the polyline measured in segments, closest point)."""
    pts = np.asarray(pts, dtype=np.float64)
    best = np.full(len(p), 1e9)
    bt = np.zeros(len(p))
    bc = np.zeros_like(p)
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        ab = b - a
        t = np.clip(((p - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
        c = a + ab[None, :] * t[:, None]
        d = norm(p - c)
        m = d < best
        best = np.where(m, d, best)
        bt = np.where(m, i + t, bt)
        bc = np.where(m[:, None], c, bc)
    return best, bt, bc


# --------------------------------------------------------------------------- #
# meshing: naive surface nets on a rectilinear grid
# --------------------------------------------------------------------------- #
def axis(lo, hi, step, fine=None):
    """
    Grid coordinates from lo to hi.  `fine` is a list of (lo, hi, step) zones that get a
    different step, so small features (toes, lips) receive more polygons.
    """
    out = [lo]
    fine = fine or []
    while out[-1] < hi:
        x = out[-1]
        s = step
        for a, b, fs in fine:
            if a <= x < b:
                s = fs
        out.append(x + s)
    return np.array(out)


def sym_axis(half, step, fine=None):
    """Axis that is mirror symmetric about 0, so the mesh is symmetric too."""
    pos = axis(step * 0.5, half, step, fine)
    return np.concatenate([-pos[::-1], pos])


def surface_nets(f, xs, ys, zs):
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], -1)
    F = f(P).reshape(X.shape)
    nx, ny, nz = F.shape
    inside = F < 0

    acc = np.zeros((nx - 1, ny - 1, nz - 1, 3))
    cnt = np.zeros((nx - 1, ny - 1, nz - 1))
    G = np.stack([X, Y, Z], -1)

    def edge(ax):
        s0 = [slice(None)] * 3
        s1 = [slice(None)] * 3
        s0[ax] = slice(0, -1)
        s1[ax] = slice(1, None)
        s0, s1 = tuple(s0), tuple(s1)
        cross = inside[s0] != inside[s1]
        f0, f1 = F[s0], F[s1]
        t = np.where(cross, f0 / np.where(cross, f0 - f1, 1.0), 0.0)
        pt = G[s0] + (G[s1] - G[s0]) * t[..., None]
        return cross, pt

    crosses = []
    for ax in range(3):
        cross, pt = edge(ax)
        crosses.append(cross)
        o = [a for a in range(3) if a != ax]
        for da in (0, 1):
            for db in (0, 1):
                sl_e = [slice(None)] * 3
                sl_c = [slice(None)] * 3
                for a, d in zip(o, (da, db)):
                    n = (nx, ny, nz)[a]
                    sl_e[a] = slice(d, n - 1 + d)
                    sl_c[a] = slice(0, n - 1)
                sl_e, sl_c = tuple(sl_e), tuple(sl_c)
                c = cross[sl_e]
                acc[sl_c] += pt[sl_e] * c[..., None]
                cnt[sl_c] += c

    has = cnt > 0
    idx = -np.ones(has.shape, dtype=np.int64)
    idx[has] = np.arange(has.sum())
    verts = acc[has] / cnt[has][:, None]

    faces = []
    for ax in range(3):
        cross = crosses[ax]
        b, c = [a for a in range(3) if a != ax]
        # interior edges only
        sl = [slice(None)] * 3
        sl[b] = slice(1, -1)
        sl[c] = slice(1, -1)
        ii = np.argwhere(cross[tuple(sl)])
        ii[:, b] += 1
        ii[:, c] += 1

        def cell(db, dc):
            q = ii.copy()
            q[:, b] += db
            q[:, c] += dc
            return idx[q[:, 0], q[:, 1], q[:, 2]]

        quad = np.stack([cell(-1, -1), cell(0, -1), cell(0, 0), cell(-1, 0)], -1)
        sgn = inside[ii[:, 0], ii[:, 1], ii[:, 2]]
        flip = sgn if ax != 1 else ~sgn
        quad = np.where(flip[:, None], quad, quad[:, ::-1])
        faces.append(quad)
    return verts, np.concatenate(faces)


def gradient(f, p, e=4e-4):
    g = np.zeros_like(p)
    for a in range(3):
        d = np.zeros(3)
        d[a] = e
        g[:, a] = (f(p + d) - f(p - d)) / (2 * e)
    return g


def neighbours(nv, faces):
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]], faces[:, [3, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e, axis=0)
    return e


def mesh_from_sdf(f, xs, ys, zs, relax=6):
    """Mesh the field, then alternate evening-out and snapping back on to the surface."""
    v, q = surface_nets(f, xs, ys, zs)
    e = neighbours(len(v), q)
    deg = np.bincount(e[:, 0], minlength=len(v)).astype(float)[:, None]
    for _ in range(relax):
        avg = np.zeros_like(v)
        np.add.at(avg, e[:, 0], v[e[:, 1]])
        avg /= np.maximum(deg, 1)
        n = unit(gradient(f, v))
        d = avg - v
        d -= n * (d * n).sum(-1, keepdims=True)  # slide along the surface only
        v = v + d * 0.55
        g = gradient(f, v)
        v = v - g * (f(v) / np.maximum((g * g).sum(-1), 1e-6))[:, None]
    n = unit(gradient(f, v))
    return v, q, n


# --------------------------------------------------------------------------- #
# cheap tileable-free value noise (for coat colour variation)
# --------------------------------------------------------------------------- #
def noise3(p, scale, seed=0):
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    u = f * f * (3 - 2 * f)

    def h(ix, iy, iz):
        n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 974711) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0

    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2])
                r = r + w * h(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz)
    return r


def srgb(r, g, b):
    c = np.array([r, g, b], dtype=np.float64) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
