"""The key art of the series: Rhea and two constables beside her car, and the city behind them. Also the posters of the coming cases.

  blender --background --factory-startup --python blender/art/make_art.py -- <out folder> [street] [suspects] [squad] [city] [far] [near] [tram] [letter] [bell] [hotel] [--draft]
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELS = os.path.join(ROOT, "public", "assets", "models")
args = sys.argv[sys.argv.index("--") + 1:]
DRAFT = "--draft" in args
OUT, *SHOTS = [a for a in args if not a.startswith("--")]
SHOTS = SHOTS or ["squad", "city"]


def fresh(width, height, clear):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"
    s.cycles.samples = 48 if DRAFT else 64
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = width, height
    s.render.resolution_percentage = 50 if DRAFT else 100
    s.render.film_transparent = clear
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.1, 0.16, 0.28, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.2
    return s


def aim(o, at):
    o.rotation_euler = (Vector(at) - o.location).to_track_quat("-Z", "Y").to_euler()


def lamp(at, to, power, size, colour):
    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.size, d.color = power, size, colour
    o = bpy.data.objects.new("l", d)
    o.location = at
    bpy.context.scene.collection.objects.link(o)
    aim(o, to)
    return o


def camera(at, to, lens, focus=None, fstop=2.8):
    d = bpy.data.cameras.new("c")
    o = bpy.data.objects.new("c", d)
    o.location, d.lens = at, lens
    bpy.context.scene.collection.objects.link(o)
    aim(o, to)
    if focus:
        d.dof.use_dof, d.dof.focus_distance, d.dof.aperture_fstop = True, (Vector(focus) - Vector(at)).length, fstop
    bpy.context.scene.camera = o


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return {o.name.split(".")[0]: o for o in set(bpy.data.objects) - before}


def person(name, at, yaw, pose):
    """Everyone is made facing +Y, which is towards the camera."""
    got = load(os.path.join(MODELS, "people", f"{name}.glb"))
    rig, mesh = got[name], got[f"{name}_mesh"]
    bpy.data.objects.remove(got[f"{name}_light"])
    for m in mesh.data.materials:
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b and m.name.split(".")[0].endswith("_skin"):
            b.inputs["Subsurface Weight"].default_value = 0.12
            b.inputs["Subsurface Radius"].default_value = (0.012, 0.005, 0.003)
            b.inputs["Subsurface Scale"].default_value = 1.0
        if b and m.name.split(".")[0].endswith("_hair"):
            for l in list(b.inputs["Roughness"].links):
                m.node_tree.links.remove(l)
            b.inputs["Roughness"].default_value, b.inputs["Specular IOR Level"].default_value = 0.6, 0.2
    bpy.context.view_layer.update()

    def turn(bone, axis, angle):
        """Turns a bone about an axis of the person's body."""
        bpy.context.view_layer.update()
        p = rig.pose.bones[bone]
        here = Matrix.Translation(p.matrix.translation)
        p.matrix = here @ Matrix.Rotation(angle, 4, axis) @ here.inverted() @ p.matrix

    for bone, axis, angle in pose.get("turn", ()):
        turn(bone, axis, angle)
    for side, (hand, elbow) in pose.get("hands", {}).items():
        reach(rig, side, Vector(hand), Vector(elbow))
    rig.rotation_mode = "XYZ"
    rig.rotation_euler = (0, 0, yaw)
    rig.location = at
    return rig


def reach(rig, side, hand, elbow):
    """Puts a hand at a place on the body, with the elbow towards another."""
    bpy.context.view_layer.update()
    bones = rig.pose.bones
    upper, lower, palm = bones[f"upperarm_{side}"], bones[f"lowerarm_{side}"], bones[f"hand_{side}"]
    s, e, h = upper.matrix.translation.copy(), lower.matrix.translation.copy(), palm.matrix.translation.copy()
    a, b = (e - s).length, (h - e).length
    way = hand - s
    d = min(way.length, (a + b) * 0.999)
    way.normalize()
    out = elbow - s
    out = (out - way * out.dot(way)).normalized()
    along = (a * a - b * b + d * d) / (2 * d)
    mid = s + way * along + out * math.sqrt(max(0, a * a - along * along))
    for bone, old, new in ((upper, e - s, mid - s), (lower, None, s + way * d - mid)):
        bpy.context.view_layer.update()
        at = bone.matrix.translation.copy()
        old = old or palm.matrix.translation - at
        q = old.rotation_difference(new).to_matrix().to_4x4()
        bone.matrix = Matrix.Translation(at) @ q @ Matrix.Translation(-at) @ bone.matrix


def fingers(side, amount):
    sign = 1 if side == "l" else -1
    return [(f"{f}_0{i}_{side}", "Y", sign * -amount) for f in ("index", "middle", "ring", "pinky") for i in (1, 2, 3)]


def car(at, yaw, police=False, beam=14):
    got = load(os.path.join(MODELS, "car.glb"))
    holder = bpy.data.objects.new("car-place", None)
    bpy.context.scene.collection.objects.link(holder)
    for name in ("carLight", "lampCover") if police else ("carLight", "police", "lightbar", "lampCover"):
        bpy.data.objects.remove(got[name])
    for name in ("car", "police", "lightbar") if police else ("car",):
        got[name].parent = holder
    wheel = got["wheel"]
    for x, y in WHEELS:
        w = wheel.copy()
        bpy.context.scene.collection.objects.link(w)
        w.parent = holder
        w.location = (x, y, 0.33)
        w.rotation_mode = "XYZ"
        w.rotation_euler = (0, 0, 0 if x > 0 else math.pi)
    bpy.data.objects.remove(wheel)
    for m in {slot.material for o in holder.children for slot in o.material_slots}:
        if m.name.split(".")[0] == "blue":
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (0.05, 0.25, 1, 1), 90
        if m.name.startswith("paint"):
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            for l in list(b.inputs["Base Color"].links):
                m.node_tree.links.remove(l)
            b.inputs["Base Color"].default_value = (0.2, 0.23, 0.27, 1) if police else (0.004, 0.01, 0.028, 1)
            b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 0.5, 0.28
            b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 1, 0.03
        if m.name.startswith("headlight"):
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (0.85, 0.94, 1, 1), beam
    holder.location, holder.rotation_euler = at, (0, 0, yaw)


WHEELS = [(0.78, 1.36), (-0.78, 1.36), (0.78, -1.32), (-0.78, -1.32)]

POCKETS = {"turn": [("head", "X", 0.05), ("neck_01", "Z", -0.1), ("spine_03", "Z", 0.08), ("thigh_l", "Y", 0.07), ("thigh_r", "Y", -0.07)],
           "hands": {"l": ((-0.15, 0.05, 0.86), (-0.7, -0.3, 1.0)), "r": ((0.15, 0.05, 0.86), (0.7, -0.3, 1.0))}}
REST = {"turn": [("neck_01", "Z", 0.12), ("thigh_l", "Y", 0.09), ("thigh_r", "Y", -0.09)],
        "hands": {"l": ((-0.05, -0.20, 0.92), (-0.7, -0.2, 1.0)), "r": ((0.05, -0.20, 0.94), (0.7, -0.2, 1.0))}}
BLUE, ICE, WARM, RED = (0.12, 0.35, 1), (0.6, 0.82, 1), (1, 0.8, 0.6), (1, 0.09, 0.06)


def lights(mid):
    x, y, z = mid
    lamp((x + 2.6, y + 3.6, z + 1.5), mid, 250, 1.1, WARM)
    lamp((x - 3.4, y + 1.8, z + 0.6), mid, 60, 2.0, BLUE)
    lamp((x - 2.2, y - 2.6, z + 0.9), mid, 560, 1.0, BLUE)
    lamp((x + 2.6, y - 2.4, z + 0.9), mid, 430, 1.0, RED)


def shoot(name):
    s = bpy.context.scene
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if s.render.film_transparent else "RGB"
    s.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("DONE", name)


def squad():
    fresh(2600, 1500, True)
    person("rhea", (0, 0.5, 0), -0.12, POCKETS)
    person("lund", (0.62, -0.45, 0), 0.22, REST)
    person("officer", (-0.64, -0.5, 0), -0.28, REST)
    car((-0.5, -2.3, 0), -1.0)
    lights((0, 0.2, 1.3))
    lamp((-1.5, -1.0, 4.5), (-0.8, -2.4, 0.6), 170, 3.5, ICE)
    camera((0.05, 5.2, 1.0), (-0.12, 0, 1.2), 61, (0, 0.6, 1.5), 4)
    shoot("squad")


def city():
    """Rows of towers with their lights on, just before dawn."""
    s = fresh(2560, 1440, False)
    s.view_settings.look = "AgX - Medium High Contrast"
    rng = random.Random(9)
    tree = s.world.node_tree
    n, l = tree.nodes, tree.links
    pos, sep, ramp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    l.new(pos.outputs["Generated"], sep.inputs[0])
    l.new(sep.outputs["Z"], ramp.inputs[0])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[0].position = (0.42, 0.2, 0.11, 1), 0.0
    ramp.color_ramp.elements[1].color, ramp.color_ramp.elements[1].position = (0.006, 0.011, 0.022, 1), 0.5
    e = ramp.color_ramp.elements.new(0.16)
    e.color = (0.055, 0.075, 0.12, 1)
    l.new(ramp.outputs[0], n["Background"].inputs[0])
    n["Background"].inputs[1].default_value = 1.3
    for row in range(7):
        t = row / 6
        m = bpy.data.materials.new(f"row{row}")
        m.use_nodes = True
        mn, ml = m.node_tree.nodes, m.node_tree.links
        mn.clear()
        air = [a + (b - a) * t ** 0.8 for a, b in zip((0.002, 0.0035, 0.007), (0.085, 0.08, 0.1))]
        brick, geo, em, out = mn.new("ShaderNodeTexBrick"), mn.new("ShaderNodeTexCoord"), mn.new("ShaderNodeEmission"), mn.new("ShaderNodeOutputMaterial")
        turn = mn.new("ShaderNodeMapping")
        turn.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
        brick.offset, brick.squash = 0, 1
        lit = [a + (b - a) * (0.75 - 0.55 * t) for a, b in zip(air, (1.0, 0.56, 0.22))]
        brick.inputs["Color1"].default_value = (*lit, 1)
        brick.inputs["Color2"].default_value = (*air, 1)
        brick.inputs["Mortar"].default_value = (*air, 1)
        brick.inputs["Scale"].default_value = 1
        brick.inputs["Brick Width"].default_value, brick.inputs["Row Height"].default_value = 1.6, 1.5
        brick.inputs["Mortar Size"].default_value, brick.inputs["Bias"].default_value = 0.42, 0.45
        ml.new(geo.outputs["Object"], turn.inputs[0])
        ml.new(turn.outputs[0], brick.inputs["Vector"])
        ml.new(brick.outputs["Color"], em.inputs[0])
        ml.new(em.outputs[0], out.inputs[0])
        far = -70 - row * 32
        x = -170 - row * 25
        while x < 170 + row * 25:
            w, h = rng.uniform(8, 17), rng.uniform(14, 34) + row * 7 + (rng.random() < 0.16) * rng.uniform(15, 40)
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x + w / 2, far, 0))
            b = bpy.context.object
            b.scale = (w, 10, h * 2)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            b.data.materials.append(m)
            if rng.random() < 0.3:
                bpy.ops.mesh.primitive_cube_add(size=1, location=(x + w / 2, far, h + 4))
                b = bpy.context.object
                b.scale = (0.5, 0.5, 9)
                b.data.materials.append(m)
            x += w + rng.uniform(0.5, 5)
    camera((0, 60, 9), (0, -60, 27), 30)
    shoot("city")


def stuff(name, colour, rough=0.6, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"].inputs
    b["Base Color"].default_value, b["Roughness"].default_value, b["Metallic"].default_value = (*colour, 1), rough, metal
    b["Emission Color"].default_value, b["Emission Strength"].default_value = (*colour, 1), glow
    return m


def finish(m, bevel=0.0, smooth=False):
    o = bpy.context.object
    if m:
        o.data.materials.append(m)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments = bevel, 4
    if smooth:
        bpy.ops.object.shade_smooth()
    return o


def box(at, size, m, bevel=0.0, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=turn)
    bpy.context.object.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(m, bevel)


def rod(at, radius, length, m, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=length, location=at, rotation=turn, vertices=64)
    return finish(m, 0, True)


def words(text, at, size, m, turn=(math.pi / 2, 0, math.pi)):
    c = bpy.data.curves.new("t", "FONT")
    c.body, c.size, c.align_x, c.align_y, c.extrude = text, size, "CENTER", "CENTER", 0.004
    o = bpy.data.objects.new("t", c)
    o.location, o.rotation_euler = at, turn
    o.data.materials.append(m)
    bpy.context.scene.collection.objects.link(o)


def poster(sky, air):
    s = fresh(900, 1200, False)
    b = s.world.node_tree.nodes["Background"].inputs
    b[0].default_value, b[1].default_value = (*sky, 1), 1
    if air:
        box((0, -8, 6), (40, 40, 14), None).data.materials.clear()
        m = bpy.data.materials.new("air")
        m.use_nodes = True
        m.node_tree.nodes.clear()
        v, o = m.node_tree.nodes.new("ShaderNodeVolumePrincipled"), m.node_tree.nodes.new("ShaderNodeOutputMaterial")
        v.inputs["Density"].default_value, v.inputs["Color"].default_value = air, (0.7, 0.85, 1, 1)
        m.node_tree.links.new(v.outputs[0], o.inputs["Volume"])
        bpy.context.object.data.materials.append(m)


def tram():
    poster((0.012, 0.022, 0.045), 0.035)
    paint, cream, dark = stuff("p", (0.01, 0.12, 0.5), 0.25), stuff("c", (0.75, 0.8, 0.85), 0.35), stuff("d", (0.01, 0.015, 0.03), 0.3)
    warm, lens, steel = stuff("w", (1, 0.72, 0.36), 1, 0, 3.5), stuff("h", (0.9, 0.96, 1), 1, 0, 60), stuff("s", (0.6, 0.65, 0.7), 0.25, 1)
    ground = stuff("g", (0.02, 0.03, 0.05), 0.18)
    box((0, 0, -0.05), (30, 60, 0.1), ground)
    for x in (-0.72, 0.72):
        box((x, 0, 0.01), (0.07, 60, 0.03), steel)
    box((0, -4, 1.05), (2.3, 8, 1.3), paint, 0.16)
    box((0, -4, 2.2), (2.24, 7.95, 1.3), dark, 0.12)
    box((0, -4, 3.05), (2.4, 8.1, 0.45), cream, 0.16)
    box((0, -4, 1.62), (2.36, 8.05, 0.1), cream, 0.03)
    for x in (-0.55, 0.55):
        box((x, 0.0, 2.2), (0.95, 0.03, 1.0), warm, 0.01)
    box((0, 0.02, 2.2), (0.09, 0.06, 1.1), cream, 0.01)
    box((0, 0.06, 3.05), (0.8, 0.06, 0.32), dark, 0.02)
    words("14", (0, 0.1, 3.05), 0.3, warm)
    for x in (-0.7, 0.7):
        rod((x, 0.03, 1.05), 0.17, 0.1, steel, (math.pi / 2, 0, 0))
        rod((x, 0.09, 1.05), 0.13, 0.04, lens, (math.pi / 2, 0, 0))
    box((0, 0.05, 0.5), (2.0, 0.25, 0.22), dark, 0.06)
    for x in (-0.6, 0.6):
        box((x * 0.6, -3, 3.7), (0.04, 0.04, 1.2), steel, 0, (0, x, 0))
    lamp((4, 5, 5), (0, 0, 1.5), 170, 2, (0.5, 0.75, 1))
    lamp((-4, -2, 5), (0, -2, 2), 420, 2, BLUE)
    camera((1.3, 7.6, 1.15), (0, 0, 1.75), 42)
    shoot("tram")


def letter():
    poster((0.02, 0.03, 0.06), 0)
    paper, flap, wax, ink = stuff("p", (0.82, 0.78, 0.68), 0.8), stuff("f", (0.74, 0.7, 0.6), 0.8), stuff("w", (0.5, 0.01, 0.015), 0.28), stuff("i", (0.02, 0.02, 0.06), 0.5)
    box((0, 0, -0.05), (20, 20, 0.1), stuff("t", (0.008, 0.01, 0.018), 0.25))
    holder = bpy.data.objects.new("e", None)
    bpy.context.scene.collection.objects.link(holder)
    parts = [box((0, 0, 0.03), (2.3, 1.6, 0.05), paper, 0.015)]
    mesh = bpy.data.meshes.new("flap")
    mesh.from_pydata([(-1.13, 0.79, 0.06), (1.13, 0.79, 0.06), (0, -0.12, 0.1), (-1.13, 0.79, 0.075), (1.13, 0.79, 0.075), (0, -0.12, 0.115)], [], [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)])
    o = bpy.data.objects.new("flap", mesh)
    mesh.materials.append(flap)
    bpy.context.scene.collection.objects.link(o)
    parts.append(o)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.25, location=(0, -0.08, 0.11), segments=48, ring_count=24)
    bpy.context.object.scale = (1, 0.94, 0.2)
    parts.append(finish(wax, 0, True))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, location=(0, -0.08, 0.15))
    parts.append(finish(wax, 0, True))
    for w, h, a in ((0.02, 0.13, 0), (0.02, 0.1, -1.9)):
        parts.append(box((-math.sin(a) * h / 2, -0.08 + math.cos(a) * h / 2, 0.165), (w, h, 0.02), wax, 0.005, (0, 0, a)))
    for p in parts:
        p.parent = holder
    holder.rotation_euler = (0, 0, 0.3)
    lamp((-2.6, 2.6, 1.7), (0, 0, 0), 190, 0.35, WARM)
    lamp((3, 1, 2.2), (0, 0, 0), 70, 1.5, BLUE)
    camera((0, -2.3, 4.1), (0, 0.02, 0), 48, (0, 0, 0.1), 5)
    shoot("letter")


def bell():
    poster((0.02, 0.032, 0.065), 0)
    bronze, stone, wood = stuff("b", (0.55, 0.3, 0.09), 0.26, 1), stuff("s", (0.09, 0.13, 0.22), 0.9), stuff("w", (0.04, 0.025, 0.02), 0.7)
    outline = [(0, 1.12), (0.3, 1.1), (0.42, 1.0), (0.47, 0.8), (0.52, 0.5), (0.62, 0.25), (0.8, 0.06), (0.86, 0), (0.8, -0.02), (0.7, 0.06), (0.5, 0.3), (0.4, 0.8), (0, 1.0)]
    mesh = bpy.data.meshes.new("bell")
    mesh.from_pydata([(x, 0, z) for x, z in outline], [(i, i + 1) for i in range(len(outline) - 1)], [])
    o = bpy.data.objects.new("bell", mesh)
    bpy.context.scene.collection.objects.link(o)
    mesh.materials.append(bronze)
    turn = o.modifiers.new("s", "SCREW")
    turn.steps = turn.render_steps = 96
    turn.use_smooth_shade = turn.use_merge_vertices = True
    o.location, o.rotation_euler = (0, 0, 1.0), (0, 0.2, 0)
    for z, r in ((0.3, 0.61), (0.36, 0.585), (0.88, 0.47)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.014, location=(math.sin(0.2) * z, 0, 1 + math.cos(0.2) * z), rotation=(0, 0.2, 0), major_segments=96)
        finish(bronze, 0, True)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.15, location=(-0.12, 0, 0.93))
    finish(bronze, 0, True)
    box((0.22, 0, 2.28), (3.6, 0.3, 0.3), wood, 0.02)
    rod((0.23, 0, 2.12), 0.06, 0.3, bronze, (0, 0.2, 0))
    for x in (-1.75, 1.75):
        for i in range(9):
            box((x, 0.1, -0.9 + i * 0.5), (0.72 + 0.08 * (i % 2), 0.9, 0.48), stone, 0.03)
    for i in range(13):
        a = math.pi * i / 12
        box((math.cos(a) * 1.72, 0.1, 2.75 + math.sin(a) * 1.5), (0.62, 0.9, 0.44), stone, 0.03, (0, -a, 0))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=2.6, location=(1.6, -26, 9.5))
    finish(stuff("moon", (0.75, 0.88, 1), 1, 0, 2.2), 0, True)
    lamp((-2.2, 4, 2.6), (0, 0, 1.5), 260, 1.2, WARM)
    lamp((2.5, -2.5, 3.5), (0, 0, 1.6), 420, 1.2, ICE)
    lamp((3, 3, 0.4), (0, 0, 1.6), 60, 1.6, BLUE)
    camera((0, 6.4, 0.5), (0, 0, 1.75), 46)
    shoot("bell")


def hotel():
    poster((0.01, 0.03, 0.08), 0.02)
    wall, trim, carpet, door = stuff("w", (0.02, 0.06, 0.09), 0.6), stuff("t", (0.55, 0.62, 0.7), 0.4), stuff("c", (0.25, 0.012, 0.03), 0.9), stuff("d", (0.06, 0.025, 0.012), 0.35)
    brass, glow = stuff("b", (0.8, 0.5, 0.16), 0.25, 1), stuff("g", (1, 0.72, 0.38), 1, 0, 14)
    box((0, 0, -0.05), (3, 20, 0.1), carpet)
    box((0, 0, 3.05), (3, 20, 0.1), trim)
    box((0, -6.1, 1.5), (3, 0.2, 3.2), wall)
    for x in (-1.45, 1.45):
        box((x, 0, 1.5), (0.1, 20, 3.2), wall)
        for z, h in ((0.1, 0.2), (1.0, 0.07), (2.9, 0.14)):
            box((x * 0.96, 0, z), (0.05, 20, h), trim, 0.01)
        for y in (-3.6, -0.6, 2.4):
            box((x * 0.965, y, 1.05), (0.06, 1.05, 2.15), trim, 0.01)
            box((x * 0.945, y, 1.02), (0.06, 0.9, 2.05), door, 0.01)
            rod((x * 0.9, y + 0.34, 1.0), 0.035, 0.08, brass, (0, math.pi / 2, 0))
        for y in (-2.1, 0.9):
            rod((x * 0.9, y, 1.95), 0.07, 0.24, glow)
    box((0, -5.98, 1.1), (1.25, 0.08, 2.3), trim, 0.01)
    box((-0.12, -5.93, 1.05), (0.82, 0.05, 2.1), door, 0.01)
    box((0.42, -5.92, 1.05), (0.2, 0.02, 2.1), stuff("gap", (1, 0.8, 0.5), 1, 0, 26))
    words("1", (-0.12, -5.89, 1.6), 0.34, brass)
    lamp((0.35, -5.3, 1.3), (0.1, 2, 0), 90, 0.4, (1, 0.75, 0.45))
    lamp((0, 4.5, 2.7), (0, 0, 0.6), 60, 1.2, BLUE)
    camera((0, 4.6, 1.15), (0, -6, 1.3), 33)
    shoot("hotel")


STRIDE = {"turn": [("thigh_l", "X", 0.36), ("calf_l", "X", -0.1), ("thigh_r", "X", -0.26), ("calf_r", "X", -0.4), ("spine_01", "X", -0.05), ("spine_03", "Z", 0.12), ("neck_01", "Z", -0.12), ("head", "X", 0.04)],
          "hands": {"r": ((0.27, 0.34, 1.16), (0.55, -0.3, 0.7)), "l": ((-0.29, -0.16, 0.84), (-0.5, -0.6, 1.0))}}


def wet_road():
    road = stuff("road", (0.012, 0.014, 0.018), 0.3)
    n, l = road.node_tree.nodes, road.node_tree.links
    where, noise, wet, fine, bump = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeBump")
    noise.inputs["Scale"].default_value, fine.inputs["Scale"].default_value = 0.8, 45
    for t in (noise, fine):
        l.new(where.outputs["Object"], t.inputs["Vector"])
    for key, value in (("From Min", 0.42), ("From Max", 0.6), ("To Min", 0.04), ("To Max", 0.42)):
        wet.inputs[key].default_value = value
    l.new(noise.outputs["Fac"], wet.inputs["Value"])
    l.new(wet.outputs[0], n["Principled BSDF"].inputs["Roughness"])
    l.new(fine.outputs["Fac"], bump.inputs["Height"])
    l.new(wet.outputs[0], bump.inputs["Strength"])
    bump.inputs["Distance"].default_value = 0.006
    l.new(bump.outputs[0], n["Principled BSDF"].inputs["Normal"])
    box((0, -40, -0.05), (120, 120, 0.1), road)


def beam(at, to, power):
    d = bpy.data.lights.new("beam", "SPOT")
    d.energy, d.spot_size, d.spot_blend, d.shadow_soft_size, d.color = power, 0.75, 1, 0.08, (0.72, 0.86, 1)
    o = bpy.data.objects.new("beam", d)
    o.location = at
    bpy.context.scene.collection.objects.link(o)
    aim(o, to)


def mist(density):
    """The air over the road. Thin, so that lights glow in it."""
    box((0, -30, 14), (60, 90, 30), None)
    air = bpy.data.materials.new("air")
    air.use_nodes = True
    air.node_tree.nodes.clear()
    v, o = air.node_tree.nodes.new("ShaderNodeVolumePrincipled"), air.node_tree.nodes.new("ShaderNodeOutputMaterial")
    v.inputs["Density"].default_value, v.inputs["Color"].default_value = density, (0.75, 0.85, 1, 1)
    air.node_tree.links.new(v.outputs[0], o.inputs["Volume"])
    bpy.context.object.data.materials.clear()
    bpy.context.object.data.materials.append(air)
    return bpy.context.object


def far():
    """The loading screen: Rhea far away, black against the lights of her car."""
    s = fresh(2400, 1350, False)
    s.cycles.volume_step_rate, s.cycles.volume_bounces = 0.6, 0
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.022, 0.045, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    wet_road()
    car((0, -15, 0), 0, beam=160)
    # The lamps stand close behind her, so that her shadow and that of her coat reach through the mist to us.
    for x in (-0.66, 0.66):
        beam((x, -12.6, 0.72), (x * 0.5, 6, 1.5), 5000)
    person("rhea", (0, 0, 0), 0.34, POCKETS)
    mist(0.026)
    lamp((0, -40, 4), (0, -10, 1.5), 2600, 16, (0.14, 0.38, 1)).visible_glossy = False
    # The glow that she stands in front of.
    glow = lamp((0, -11, 1.2), (0, 0, 1.6), 900, 1.6, (0.5, 0.72, 1))
    glow.visible_camera = glow.visible_glossy = False
    camera((0, 13, 0.5), (0, 0, 1.75), 42)
    shoot("far")


def near():
    """The start menu: Rhea close, looking into the empty side of the picture, where the menu is."""
    s = fresh(2400, 1350, False)
    s.cycles.volume_step_rate, s.cycles.volume_bounces = 2, 0
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.022, 0.045, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    person("rhea", (0, 0, 0), -0.55, POCKETS)
    mist(0.022)
    lit = [lamp((1.5, 1.5, 2.2), (0, 0, 1.55), 15, 0.4, WARM), lamp((1.7, -0.9, 1.9), (0, 0, 1.5), 120, 0.5, (0.6, 0.8, 1)), lamp((-1.5, -0.8, 1.9), (0, 0, 1.5), 90, 0.5, BLUE), lamp((-1.4, 0.7, 1.5), (0, 0, 1.45), 7, 0.6, RED)]
    for o in lit:
        o.visible_volume_scatter = False
    # A pale glow in the mist behind her, so that her outline is clear.
    d = bpy.data.lights.new("glow", "POINT")
    d.energy, d.shadow_soft_size, d.color = 420, 0.6, (0.42, 0.64, 1)
    glow = bpy.data.objects.new("glow", d)
    glow.location = (0.4, -9, 1.5)
    bpy.context.scene.collection.objects.link(glow)
    glow.visible_camera = glow.visible_glossy = False
    camera((0.1, 2.5, 1.42), (0, 0, 1.44), 62, (0, 0.13, 1.56), 2.4)
    s.camera.data.shift_x = -0.2
    shoot("near")


def street():
    """The title page: Rhea walks out of the lights of a car on an empty road. Two pictures, so that she can move apart from the road."""
    s = fresh(2400, 1350, False)
    s.cycles.volume_step_rate, s.cycles.volume_bounces = 2, 0
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.022, 0.045, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.5
    wet_road()
    car((1.15, -7.5, 0), -0.1, beam=90)
    # The lights of the car reach through the mist, on both sides of her.
    for x in (0.42, 1.72):
        beam((x, -5.1, 0.7), (x * 0.6 - 0.2, 5, 1.0), 1500)
    others = set(bpy.data.objects)
    rhea = person("rhea", (0, 0.5, -0.03), 0.06, {**STRIDE, "turn": STRIDE["turn"] + fingers("r", 0.45)})
    bpy.context.view_layer.update()
    hand = rhea.matrix_world @ rhea.pose.bones["middle_01_r"].matrix.translation
    way = Vector((0.2, 1, -0.16)).normalized()
    q = way.to_track_quat("Z", "Y").to_euler()
    grip = stuff("grip", (0.01, 0.01, 0.012), 0.3, 0.6)
    rod(hand + way * 0.03, 0.017, 0.2, grip, q)
    rod(hand + way * 0.14, 0.027, 0.05, grip, q)
    rod(hand + way * 0.166, 0.023, 0.004, stuff("beam", (0.9, 0.96, 1), 1, 0, 120), q)
    hers = set(bpy.data.objects) - others
    fog = mist(0.02)
    lit = [lamp((2.2, 3.2, 2.5), (0, 0.5, 1.45), 105, 0.7, WARM), lamp((-2.8, -1.0, 2.1), (0, 0.5, 1.3), 420, 0.6, BLUE), lamp((2.6, -1.2, 2.0), (0, 0.5, 1.3), 170, 0.6, RED)]
    # These light her only. In the mist and on the wet road they would show as patches.
    for o in lit:
        o.visible_volume_scatter = o.visible_glossy = False
    # A wide, dim glow far behind, so that the road ends in blue mist and not in black.
    lamp((-3, -40, 3), (-1, -12, 1.5), 2400, 14, (0.14, 0.38, 1)).visible_glossy = False
    camera((0.12, 4.7, 0.62), (0.02, 0, 1.2), 46, (0, 0.6, 1.5), 5)
    # She stands to the right of the middle, and the title has the empty side.
    s.camera.data.shift_x = -0.18
    for h in hers:
        h.visible_camera = False
    shoot("street")
    s.render.film_transparent = True
    bpy.data.objects.remove(fog)
    for h in others:
        h.visible_camera = False
    for h in hers:
        h.visible_camera = True
    for o in lit:
        o.visible_glossy = True
    shoot("walk")


def suspects():
    """Everyone who may have done it, as if brought in and put under one lamp."""
    for name, yaw, tall, pose in (("walt", 0.25, 1.62, POCKETS), ("mina", -0.2, 1.52, REST), ("otto", 0.12, 1.66, REST), ("nora", -0.28, 1.5, POCKETS)):
        fresh(800, 1100, False)
        s = bpy.context.scene
        s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.1
        rig = person(name, (0, 0, 0), yaw, pose)
        eye = (rig.matrix_world @ rig.pose.bones["eye_l"].matrix.translation).z
        box((0, -1.6, 1.5), (8, 0.1, 5), stuff("wall", (0.01, 0.014, 0.02), 0.75))
        lamp((1.3, 1.5, eye + 0.9), (0, 0, eye - 0.1), 80, 0.5, WARM)
        lamp((-1.5, -0.7, eye + 0.3), (0, 0, eye - 0.1), 95, 0.5, BLUE)
        lamp((1.6, -0.9, eye + 0.2), (0, 0, eye - 0.1), 40, 0.5, RED)
        lamp((0, -0.7, eye + 1.5), (0, -1.6, eye), 26, 0.6, BLUE)
        camera((0, 2.3, eye - 0.08), (0, 0, eye - 0.1), 128, (0, 0.13, eye), 4)
        shoot(f"suspect-{name}")


for shot in SHOTS:
    {"street": street, "suspects": suspects, "squad": squad, "city": city, "far": far, "near": near, "tram": tram, "letter": letter, "bell": bell, "hotel": hotel}[shot]()
