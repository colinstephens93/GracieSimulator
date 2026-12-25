"""
Real hair for the .blend file, so Gracie is just as fluffy inside Blender as in the game.

Strands are grown from the same coat data the game uses (length, direction, curl, colour) and
pinned to her skin, so they follow when you pose the rig.
"""
import bpy
import numpy as np

import gracie_locks as gl
import gracie_shape as g
from sdfkit import *

PTS = 7


def coat_strands(parts, n, rng):
    """Short coat: strands gather into little curled clumps."""
    out = []
    off = 0
    area_all = []
    for p in parts:
        tri = np.concatenate([p.q[:, [0, 1, 2]], p.q[:, [0, 2, 3]]])
        a, b, c = (p.v[tri[:, i]] for i in range(3))
        L = p.fur[:, 0][tri].mean(1)
        area_all.append((tri, norm(np.cross(b - a, c - a)) * (L > 0.0015)))
    total = sum(w.sum() for _, w in area_all)
    for p, (tri, w) in zip(parts, area_all):
        m = int(n * w.sum() / total)
        face_n = len(p.q)
        if m:
            f = rng.choice(len(tri), m, p=w / w.sum())
            r1, r2 = np.sqrt(rng.random(m)), rng.random(m)
            bc = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], -1)
            t = tri[f]
            pick = lambda arr: (arr[t] * bc[..., None]).sum(1)
            pos, nor, col, fur, comb = pick(p.v), unit(pick(p.n)), pick(p.col), pick(p.fur), pick(p.comb)
            # nearest clump centre
            cen = pos[rng.choice(m, max(1, m // 26), replace=False)]
            near = np.zeros(m, dtype=int)
            for s in range(0, m, 4000):
                near[s:s + 4000] = ((pos[s:s + 4000, None] - cen[None]) ** 2).sum(-1).argmin(1)
            curl = fur[:, 1:2]
            toward = cen[near] - pos
            toward -= nor * (toward * nor).sum(-1, keepdims=True)
            L = fur[:, :1] * (0.80 + 0.30 * rng.random((m, 1)))
            lay = np.minimum(norm(comb), 0.95)[:, None]
            side = unit(np.cross(nor, comb + rng.normal(0, 0.05, (m, 3))))
            up = np.cross(side, nor)
            ph = (near * 2.399)[:, None] + rng.normal(0, 0.35, (m, 1))
            pts = np.zeros((m, PTS, 3))
            for i in range(PTS):
                h = i / (PTS - 1)
                q = pos + L * (nor * h * (1 - 0.5 * lay * h) + comb * h * h * 1.05) + toward * (0.62 * curl + 0.15) * h ** 0.8
                a = ph + h * (3.0 + 4.6 * curl)
                rad = 0.0048 * curl * np.sin(np.pi * min(1, h * 1.2) * 0.5)
                q += (side * np.cos(a) + up * np.sin(a)) * rad + rng.normal(0, 0.0006, (m, 3)) * h
                pts[:, i] = q
            tone = 0.93 + 0.14 * rng.random((m, 1))
            out.append(dict(pts=pts, col=col * tone, rad=np.full(m, 0.00042), face=(f % face_n) + off, second=f >= face_n, bc=bc))
        off += face_n
    return out


def lock_strands(parts, per, rng, find_face):
    """Long hair: a fan of fine strands inside every ribbon, splitting into wisps at the tip."""
    out = []
    m = gl.SEG + 1
    for p in parts:
        n = len(p.v) // (m * 3)
        V = p.v.reshape(n, m, 3, 3)
        C = p.col.reshape(n, m, 3, 3)[:, :, 1]
        mid, half = V[:, :, 1], (V[:, :, 2] - V[:, :, 0]) * 0.5
        t = np.linspace(0, 1, m)
        wisps = rng.normal(0, 0.55, (n, 4))
        for _ in range(per):
            u0 = rng.uniform(-0.9, 0.9, n)
            w = wisps[np.arange(n), np.abs(wisps - u0[:, None]).argmin(1)] + rng.normal(0, 0.10, n)
            e = (t * t * (3 - 2 * t))[None]
            u = u0[:, None] * (1 - e) + w[:, None] * e
            pts = mid + half * u[..., None] + rng.normal(0, 0.0007, (n, 1, 3)) * t[None, :, None]
            cut = 0.80 + 0.20 * rng.random(n)
            idx = np.linspace(0, 1, PTS)[None] * cut[:, None] * (m - 1)
            i0 = np.minimum(idx.astype(int), m - 2)
            fr = (idx - i0)[..., None]
            r = np.arange(n)[:, None]
            q = pts[r, i0] * (1 - fr) + pts[r, i0 + 1] * fr
            face, second, bc = find_face(q[:, 0])
            out.append(dict(pts=q, col=C[:, m // 2] * (0.86 + 0.26 * rng.random((n, 1))), rad=np.full(n, 0.00036), face=face, second=second, bc=bc))
    return out


def surface_uvs(ob):
    """Unwrap the coat so every strand can remember which spot of skin it grows from."""
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.new(name="Roots")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros(len(ob.data.loops) * 2, dtype=np.float32)
    ob.data.uv_layers["Roots"].data.foreach_get("uv", uv)
    return uv.reshape(-1, 4, 2)                      # every face is a quad


def grow(fur_ob, rig, groups, coat=42000, per_lock=20):
    rng = np.random.default_rng(3)
    parts = groups["GracieFur"]
    uv = surface_uvs(fur_ob)
    quads = np.concatenate([p.q + o for p, o in zip(parts, np.cumsum([0] + [len(p.v) for p in parts]))])
    verts = np.concatenate([p.v for p in parts])
    centre = verts[quads].mean(1)

    def find_face(roots):
        f = np.concatenate([((roots[s:s + 1500, None] - centre[None]) ** 2).sum(-1).argmin(1) for s in range(0, len(roots), 1500)])
        return f, np.zeros(len(roots), dtype=bool), np.full((len(roots), 3), 1 / 3)

    sets = coat_strands(parts, coat, rng) + lock_strands(groups["GracieLocks"], per_lock, rng, find_face)
    pts = np.concatenate([s["pts"] for s in sets])
    col = np.clip(np.concatenate([s["col"] for s in sets]), 0, 1)
    rad = np.concatenate([s["rad"] for s in sets])
    face, second, bc = (np.concatenate([s[k] for s in sets]) for k in ("face", "second", "bc"))
    corner = np.where(second[:, None], [[0, 2, 3]], [[0, 1, 2]])
    root_uv = (uv[face[:, None], corner] * bc[..., None]).sum(1)
    n = len(pts)

    cu = bpy.data.hair_curves.new("GracieHair")
    cu.add_curves([PTS] * n)
    cu.attributes["position"].data.foreach_set("vector", pts.astype(np.float32).ravel())
    taper = np.interp(np.linspace(0, 1, PTS), [0, 0.6, 1], [1, 0.8, 0.12])
    cu.attributes.new("radius", "FLOAT", "POINT").data.foreach_set("value", (rad[:, None] * taper[None]).astype(np.float32).ravel())
    cu.attributes.new("Coat", "FLOAT_COLOR", "CURVE").data.foreach_set("color", np.concatenate([col, np.ones((n, 1))], -1).astype(np.float32).ravel())
    cu.attributes.new("surface_uv_coordinate", "FLOAT2", "CURVE").data.foreach_set("vector", root_uv.astype(np.float32).ravel())
    ob = bpy.data.objects.new("GracieHair", cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = rig

    # follow the skin when she is posed
    fur_ob.add_rest_position_attribute = True
    cu.surface, cu.surface_uv_map = fur_ob, "Roots"
    ng = bpy.data.node_groups.new("Follow skin", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    i, d, o = ng.nodes.new("NodeGroupInput"), ng.nodes.new("GeometryNodeDeformCurvesOnSurface"), ng.nodes.new("NodeGroupOutput")
    i.location, o.location = (-220, 0), (220, 0)
    ng.links.new(i.outputs[0], d.inputs[0])
    ng.links.new(d.outputs[0], o.inputs[0])
    ob.modifiers.new("Follow skin", "NODES").node_group = ng

    m = bpy.data.materials.new("Hair")
    m.use_nodes = True
    nt = m.node_tree
    b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    at = nt.nodes.new("ShaderNodeAttribute")
    at.attribute_name, at.location = "Coat", (-300, 200)
    nt.links.new(at.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.62
    b.inputs["Specular IOR Level"].default_value = 0.25
    b.inputs["Subsurface Weight"].default_value = 0.0
    b.inputs["Sheen Weight"].default_value = 0.25
    cu.materials.append(m)
    print("HAIR", n, "strands")
    return ob
