"""
Builds Gracie in Blender: meshes, skeleton, skin weights, materials.

    blender -b --factory-startup --python build_gracie.py -- [options]

    --preview DIR   render check views (add --fluff to see the coat volume, not bare skin)
    --views a,b     which views to render (front, three, side, back, face, top)
    --glb FILE      export the game model
    --blend FILE    save an editable .blend
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gracie_shape as g  # noqa: E402
import sdfkit as k  # noqa: E402

try:
    import gracie_locks as gl  # long wavy hair (ears, moustache, topknot, tail)
except ImportError:
    gl = None

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def flag(name):
    return name in argv


# --------------------------------------------------------------------------- #
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mesh(name, parts):
    v = np.concatenate([p.v for p in parts])
    n = np.concatenate([p.n for p in parts])
    off = np.cumsum([0] + [len(p.v) for p in parts])
    faces = np.concatenate([p.q + o for p, o in zip(parts, off)])
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], faces.tolist())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))

    col = np.concatenate([p.col for p in parts])
    a = me.color_attributes.new("Coat", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([col, np.concatenate([p.fur[:, 3:4] for p in parts])], -1).astype(np.float32).ravel())
    me.color_attributes.active_color = a
    a = me.attributes.new("_FUR", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.concatenate([p.fur[:, :3] for p in parts]).astype(np.float32).ravel())
    a = me.attributes.new("_COMB", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.concatenate([p.comb for p in parts]).astype(np.float32).ravel())
    if all(p.uv is not None for p in parts):
        uv = np.concatenate([p.uv for p in parts]) * [1, -1] + [0, 1]  # glTF flips V back
        lay = me.uv_layers.new(name="UVMap")
        li = np.zeros(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", li)
        lay.data.foreach_set("uv", uv[li].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(k.unit(n).tolist())
    me.validate()

    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # skin weights: strongest four bones per point
    for p, o in zip(parts, off):
        names, w = p.w
        w = w.copy()
        if w.shape[1] > 4:
            cut = np.sort(w, -1)[:, -4][:, None]
            w[w < cut] = 0
        w[w < 0.01] = 0
        w /= w.sum(-1, keepdims=True)
        for j, b in enumerate(names):
            idx = np.nonzero(w[:, j] > 0)[0]
            if not len(idx):
                continue
            vg = ob.vertex_groups.get(b) or ob.vertex_groups.new(name=b)
            for i in idx:
                vg.add([int(i + o)], float(w[i, j]), "REPLACE")
    return ob


def make_rig():
    arm = bpy.data.armatures.new("GracieRig")
    ob = bpy.data.objects.new("GracieRig", arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (h, t, parent) in g.BONES.items():
        b = arm.edit_bones.new(name)
        b.head = g.rest_joint(h)
        b.tail = g.rest_joint(t) if t else (0, 0.12, 0)
        if name.startswith("lid"):
            b.tail = Vector(b.head) + (Vector(b.tail) - Vector(b.head)) * 0.7
        b.use_deform = name != "root"
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type = "STICK"
    ob.show_in_front = True
    return ob


def material(name, rough=0.9, coat=0.0, spec=0.3, attr="Coat"):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    at = nt.nodes.new("ShaderNodeVertexColor")
    at.layer_name = attr
    at.location = (-300, 200)
    nt.links.new(at.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Specular IOR Level"].default_value = spec
    return m


def build():
    groups = g.all_parts()
    if gl:
        groups["GracieLocks"] = gl.all_locks(groups)
    for ps in groups.values():
        for p in ps:
            g.compact_part(p)
    rig = make_rig()
    mats = {
        "GracieFur": material("Coat"),
        "GracieLocks": material("LongHair", 0.7),
        "GracieEyes": material("Eyes", 0.05, 1.0, 0.8),
        "GracieNose": material("Nose", 0.32, 0.35, 0.6),
        "GracieTongue": material("Tongue", 0.25, 0.4, 0.6),
    }
    obs = {}
    for name, parts in groups.items():
        ob = make_mesh(name, parts)
        ob.data.materials.append(mats[name])
        ob.parent = rig
        md = ob.modifiers.new("Rig", "ARMATURE")
        md.object = rig
        obs[name] = ob
    return rig, obs, groups


# --------------------------------------------------------------------------- #
VIEWS = {  # name: (camera position, target, lens)
    "front": ((0, -2.2, 0.55), (0, 0, 0.36), 70),
    "three": ((1.25, -1.75, 0.75), (0, -0.05, 0.36), 70),
    "side": ((2.4, -0.05, 0.50), (0, -0.05, 0.36), 70),
    "back": ((-1.3, 1.8, 0.85), (0, 0.0, 0.36), 70),
    "face": ((0.0, -1.30, 0.66), (0, -0.33, 0.605), 95),
    "face3": ((0.60, -1.15, 0.70), (0, -0.33, 0.605), 95),
    "top": ((0.0, -0.9, 1.9), (0, -0.05, 0.36), 70),
}


def studio(res=620, samples=24):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = samples
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("Studio")
    sc.world = w
    w.use_nodes = True
    bg = next(x for x in w.node_tree.nodes if x.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.62, 0.66, 0.70, 1)
    bg.inputs[1].default_value = 0.95
    for nm, rot, e, c in (("Key", (48, 0, 32), 2.3, (1, 0.94, 0.84)), ("Rim", (60, 0, 200), 0.9, (1, 0.95, 0.88))):
        l = bpy.data.lights.new(nm, "SUN")
        l.energy, l.color, l.angle = e, c, 0.05
        o = bpy.data.objects.new(nm, l)
        o.rotation_euler = [math.radians(a) for a in rot]
        sc.collection.objects.link(o)


def shoot(outdir, names):
    sc = bpy.context.scene
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    os.makedirs(outdir, exist_ok=True)
    for n in names:
        pos, tgt, lens = VIEWS[n]
        cam.location = pos
        cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        sc.render.filepath = os.path.join(outdir, n + ".png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def fluff_hull(groups):
    """Preview only: push the coat out to about 85% of its length to judge the silhouette."""
    parts = []
    for p in groups["GracieFur"]:
        L = p.fur[:, :1]
        v = p.v + p.n * L * 0.85 * (1 - 0.35 * k.norm(p.comb)[:, None]) + p.comb * L * 0.6
        parts.append(g.Part(p.name, v, p.q, p.n, p.col, p.fur, p.comb, p.w))
    return parts


if __name__ == "__main__":
    clean()
    rig, obs, groups = build()
    if opt("--glb"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in [rig, *obs.values()]:
            o.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=opt("--glb"), export_format="GLB", use_selection=True, export_yup=True,
            export_attributes=True, export_normals=True, export_tangents=False, export_skins=True,
            export_animations=False, export_materials="EXPORT", export_vertex_color="ACTIVE",
            export_all_influences=False, export_def_bones=False, export_rest_position_armature=True,
        )
        print("GLB", os.path.getsize(opt("--glb")) // 1024, "KB")
    if opt("--blend") or flag("--hair"):
        import gracie_hair
        hair = gracie_hair.grow(obs["GracieFur"], rig, groups)
        obs["GracieLocks"].hide_viewport = obs["GracieLocks"].hide_render = True  # the game's version of her long hair
        # open her eyes: the lids rest closed so they can blink either way
        for b in rig.pose.bones:
            if b.name.startswith("lid"):
                b.rotation_mode = "QUATERNION"
                q = Matrix.Rotation(-0.57 if b.name.startswith("lidU") else 0.44, 3, "X").to_quaternion()
                rest = b.bone.matrix_local.to_quaternion()
                b.rotation_quaternion = rest.inverted() @ q @ rest
    if opt("--preview"):
        if flag("--fluff"):
            obs["GracieFur"].hide_render = True
            h = make_mesh("Hull", fluff_hull(groups))
            h.data.materials.append(bpy.data.materials["Coat"])
        studio(int(opt("--res", "620")))
        if flag("--pose"):  # quick proof that the fur follows the skeleton
            for nm, ax, deg in (("neck2", "X", -18), ("head", "Z", 28), ("tail1", "Z", 24), ("tail3", "Z", 20), ("jaw", "X", 14)):
                b = rig.pose.bones[nm]
                b.rotation_mode = "QUATERNION"
                rest = b.bone.matrix_local.to_quaternion()
                b.rotation_quaternion = rest.inverted() @ Matrix.Rotation(math.radians(deg), 3, ax).to_quaternion() @ rest
        shoot(opt("--preview"), opt("--views", "front,three,side,face").split(","))
    if opt("--blend"):
        if "Key" not in bpy.data.objects:
            studio(1080, 64)
        cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
        bpy.context.scene.collection.objects.link(cam)
        bpy.context.scene.camera = cam
        cam.location = (0.95, -1.75, 0.72)
        cam.rotation_euler = (Vector((0, -0.12, 0.34)) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 62
        bpy.ops.wm.save_as_mainfile(filepath=opt("--blend"), compress=True)
        print("BLEND", os.path.getsize(opt("--blend")) // 1024, "KB")
