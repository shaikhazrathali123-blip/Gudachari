"""Builds one realistic person from the free MakeHuman (CC0) assets, using the MPFB add-on.

Run through blender/people/build.mjs, which points Blender at a separate MPFB install.
  blender --background --python blender/people/make_person.py -- rhea <out folder> [--preview]
Each person is a set of settings in people.json, so a new one needs no new code.
"""
import gzip
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)
import folds  # noqa: E402
args = sys.argv[sys.argv.index("--") + 1:]
NAME, OUT = args[0], args[1]
LOOK = json.load(open(os.path.join(HERE, "people.json")))[NAME]
DATA = LocationService.get_user_data()


def asset(path):
    full = os.path.join(DATA, path)
    if not os.path.exists(full):
        raise SystemExit(f"Missing asset {full}")
    return full


bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

macro = TargetService.get_default_macro_info_dict()
macro.update({k: v for k, v in LOOK["body"].items() if k != "race"})
macro["race"] = LOOK["body"]["race"]
body = HumanService.create_human(macro_detail_dict=macro)
body.name = NAME
for name, weight in LOOK["face"].items():
    path = TargetService.target_full_path(name)
    if not path:
        raise SystemExit(f"Unknown face setting {name}")
    TargetService.load_target(body, path, weight=weight, name=name)

rig = HumanService.add_builtin_rig(body, "game_engine")
HumanService.set_character_skin(asset(LOOK["skin"]), body, skin_type="GAMEENGINE")
parts = {}
for kind, path in LOOK["parts"].items():
    group = "Clothes" if kind in ("suit", "shoes") else kind.capitalize()
    parts[kind] = HumanService.add_mhclo_asset(asset(path), body, asset_type=group, subdiv_levels=0, material_type="GAMEENGINE")

# ---------------------------------------------------------------- eyelids and eyes that move

def closing_eye(side):
    """How far each point of the body moves when an eye closes, from MakeHuman's own expression."""
    race = max(LOOK["body"]["race"], key=LOOK["body"]["race"].get)
    path = os.path.join(LocationService.get_mpfb_data("targets"), "expression", "units", race, f"eye-{side}-closure.target.gz")
    moves = {}
    for line in gzip.open(path, "rt"):
        if line.strip() and not line.startswith("#"):
            i, x, y, z = line.split()
            # MakeHuman counts in decimetres with y up.
            moves[int(i)] = Vector((float(x), -float(z), float(y))) * 0.1
    return moves


def add_face_bones():
    """A bone for each eyeball and each upper eyelid, turning around the middle of the eye."""
    eyes = parts["eyes"]
    world = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    middles = {}
    for side, s in (("l", 1), ("r", -1)):
        ball = [p for p in world if p.x * s > 0]
        low = Vector([min(p[i] for p in ball) for i in range(3)])
        high = Vector([max(p[i] for p in ball) for i in range(3)])
        middles[side] = (low + high) / 2
        for name in ("eye", "lid"):
            b = rig.data.edit_bones.new(f"{name}_{side}")
            b.head = rig.matrix_world.inverted() @ middles[side]
            b.tail = b.head + Vector((0, -0.02, 0))
            b.parent = rig.data.edit_bones["head"]
    bpy.ops.object.mode_set(mode="OBJECT")
    for side, s in (("l", 1), ("r", -1)):
        eyes.vertex_groups.new(name=f"eye_{side}").add([i for i, p in enumerate(world) if p.x * s > 0], 1, "REPLACE")
    head = eyes.vertex_groups.get("head")
    if head:
        eyes.vertex_groups.remove(head)

    weights = {}
    for side, long in (("l", "left"), ("r", "right")):
        mid = middles[side]
        turns = {}
        keys = body.data.shape_keys
        for i, move in closing_eye(long).items():
            if i >= len(body.data.vertices):
                continue
            a = body.data.vertices[i].co.copy()
            if keys:
                a = sum(((k.data[i].co - keys.reference_key.data[i].co) * k.value for k in keys.key_blocks[1:]), keys.reference_key.data[i].co.copy())
            a, b = a - mid, a + move - mid
            angle = math.atan2(a.z, -a.y) - math.atan2(b.z, -b.y)
            if angle > 0.01 and a.length < 0.045:
                turns[i] = angle
        most = max(turns.values())
        print("LID", side, "closes by", round(most, 3), "radians,", len(turns), "points")
        weights[side] = {i: t / most for i, t in turns.items()}
    return weights


LIDS = add_face_bones()


def add_weights(ob, side, weights):
    lid = ob.vertex_groups.new(name=f"lid_{side}")
    head = ob.vertex_groups.get("head") or ob.vertex_groups.new(name="head")
    for i, w in weights.items():
        lid.add([i], w, "REPLACE")
        head.add([i], 1 - w, "REPLACE")


def basis(ob):
    """Where every point of the finished shape is, whatever settings are still separate."""
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    return [v.co.copy() for v in done.vertices]


for side in LIDS:
    add_weights(body, side, LIDS[side])

# ---------------------------------------------------------------- one clean mesh per part, no helpers

def apply_modifiers(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        if m.type == "ARMATURE":
            continue
        if m.type == "SUBSURF":
            ob.modifiers.remove(m)
        else:
            bpy.ops.object.modifier_apply(modifier=m.name)


TargetService.bake_targets(body)
for part in [body, *parts.values()]:
    apply_modifiers(part)
TALL = max(v.co.z for v in body.data.vertices)


def lids_on_lashes():
    """Lashes move with the nearest part of the eyelid."""
    lashes = parts["eyelashes"]
    for side in LIDS:
        index = body.vertex_groups[f"lid_{side}"].index
        lid = [(v.co, g.weight) for v in body.data.vertices for g in v.groups if g.group == index]
        found = {}
        for v in lashes.data.vertices:
            if (v.co.x > 0) == (side == "l"):
                co, w = min(lid, key=lambda p: (p[0] - v.co).length_squared)
                if (co - v.co).length < 0.012:
                    found[v.index] = w
        # A lash moves as one stiff piece, so it takes the weight at its root.
        add_weights(lashes, side, found)


lids_on_lashes()


def thin(ob, keep):
    bpy.context.view_layer.objects.active = ob
    ob.modifiers.new("Thin", "DECIMATE").ratio = keep
    bpy.ops.object.modifier_apply(modifier="Thin")


# Small things are drawn with fewer triangles, and the feet inside the shoes are not drawn at all.
thin(parts["shoes"], 0.35)
thin(parts["eyes"], 0.5)
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 0.075], context="VERTS")
# Clothes hide the rest of the body, so only the head, neck, hands and wrists are kept.
SHOWN = {"head", "neck_01", "lid_l", "lid_r"} | {f"{f}_0{j}_{s}" for f in ("thumb", "index", "middle", "ring", "pinky") for j in (1, 2, 3) for s in "lr"} | {"hand_l", "hand_r"}
shown = {g.index for g in body.vertex_groups if g.name in SHOWN}
layer = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(sum(w for g, w in v[layer].items() if g in shown) < 0.02 for v in f.verts)], context="FACES")
bm.to_mesh(body.data)
bm.free()


def drop_unseen():
    """Takes out skin that no one can see from any side: inside the mouth and behind the eyes."""
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    bm.from_mesh(body.data)
    trees = [BVHTree.FromBMesh(bm)]
    for part in (parts["eyes"], parts["suit"]):
        other = bmesh.new()
        other.from_mesh(part.data)
        trees.append(BVHTree.FromBMesh(other))
        other.free()
    ways = []
    for i in range(160):
        z = 1 - 2 * (i + 0.5) / 160
        a = i * 2.399963
        ways.append(Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)))
    bm.normal_update()
    seen = set()
    for f in bm.faces:
        start = f.calc_center_median() + f.normal * 0.0004
        if any(w.dot(f.normal) > 0.05 and all(t.ray_cast(start, w)[0] is None for t in trees) for w in ways):
            seen.add(f)
    # Three rings more, so no gap opens between the lips or when an eyelid moves.
    keep = seen
    for _ in range(3):
        keep = {g for f in keep for v in f.verts for g in v.link_faces}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


def thin_hands(keep):
    """Hands come with as many triangles as the head, and are never seen as close."""
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    fingers = {g.index for g in body.vertex_groups if g.name in SHOWN and g.name not in ("head", "neck_01", "lid_l", "lid_r")}
    for v in body.data.vertices:
        v.select = False
    for p in body.data.polygons:
        p.select = all(any(g.group in fingers and g.weight > 0.3 for g in body.data.vertices[i].groups) for i in p.vertices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.decimate(ratio=keep)
    bpy.ops.object.mode_set(mode="OBJECT")


drop_unseen()
thin_hands(0.5)


# ---------------------------------------------------------------- textures and materials

def pixels(image):
    data = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(image.size[1], image.size[0], 4)


def picture(name, data, colour=True):
    data = np.clip(data, 0, 1).astype(np.float32)
    image = bpy.data.images.new(name, data.shape[1], data.shape[0], alpha=True)
    if not colour:
        image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(data.ravel())
    image.pack()
    return image


def first_image(ob):
    for m in ob.data.materials:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image and "norm" not in n.image.name.lower():
                return n.image
    raise SystemExit(f"{ob.name} has no picture")


def tint(data, colour, grey=0.0, gain=1.0):
    """Moves a picture towards one colour. `grey` is how much of the old colour to forget first."""
    out = data.copy()
    level = out[..., :3].mean(-1, keepdims=True)
    out[..., :3] = (out[..., :3] * (1 - grey) + level * grey) * gain * np.array(colour)
    return out


def material(name, image, roughness, normal=None, alpha=False, metal=0.0, bump=1.0, dye=None):
    """`dye` is one colour for the whole of a grey picture. Grey pictures stay free of colour blocks when made small."""
    m = bpy.data.materials.new(f"{NAME}_{name}")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    if dye is None:
        links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    else:
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        links.new(tex.outputs["Color"], mix.inputs[6])
        mix.inputs[7].default_value = (*(np.array(dye) ** 2.2), 1)
        links.new(mix.outputs[2], shader.inputs["Base Color"])
    if alpha:
        links.new(tex.outputs["Alpha"], shader.inputs["Alpha"])
    if normal:
        n = nodes.new("ShaderNodeTexImage")
        n.image = normal
        k = nodes.new("ShaderNodeNormalMap")
        k.inputs["Strength"].default_value = bump
        links.new(n.outputs["Color"], k.inputs["Color"])
        links.new(k.outputs["Normal"], shader.inputs["Normal"])
    return m


def dress(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)
    ob.data.polygons.foreach_set("material_index", [0] * len(ob.data.polygons))


def normal_from(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.concatenate([n * 0.5 + 0.5, np.ones((*height.shape, 1))], -1)


C = LOOK["colours"]
dress(body, material("skin", picture("skin", tint(pixels(first_image(body)), C["skin"])), 0.52))
dress(parts["eyes"], material("eyes", picture("eyes", tint(pixels(first_image(parts["eyes"])), (0.82, 0.9, 0.9), 0.35)), 0.08, alpha=True))


def drop_clear(ob):
    """The clear front of the eye is never drawn in the game, whose own shader makes the wet shine."""
    alpha = pixels(first_image(ob))[..., 3]
    h, w = alpha.shape
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    uv = bm.loops.layers.uv.active
    clear = []
    for f in bm.faces:
        mid = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
        if alpha[int(mid.y % 1 * (h - 1)), int(mid.x % 1 * (w - 1))] < 0.5:
            clear.append(f)
    bmesh.ops.delete(bm, geom=clear, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


drop_clear(parts["eyes"])


def sized(image, w, h):
    image = image.copy()
    image.scale(w, h)
    return pixels(image)


def move_uv(ob, su, sv, du, dv):
    layer = ob.data.uv_layers.active.data
    uv = np.empty(len(layer) * 2, np.float32)
    layer.foreach_get("uv", uv)
    uv = (uv.reshape(-1, 2) % 1.00001) * (su, sv) + (du, dv)
    layer.foreach_set("uv", uv.astype(np.float32).ravel())


# Brows and lashes share one picture.
brow_colour = C.get("brows", C["hair"])
both = np.concatenate([tint(sized(first_image(parts[k]), 512, 512), brow_colour, 1, 1.2) for k in ("eyebrows", "eyelashes")])
fine = material("lashes", picture("lashes", both), 0.7, alpha=True)
for k, up in (("eyebrows", 0), ("eyelashes", 0.5)):
    move_uv(parts[k], 1, 0.5, 0, up)
    dress(parts[k], fine)
if "hair" in parts:
    hair_image = first_image(parts["hair"])
    dress(parts["hair"], material("hair", picture("hair", tint(sized(hair_image, 1024, 1024), C["hair"], 1, LOOK.get("hair_gain", 2.1))), 0.42, alpha=True))

# Shoes and every small hard thing share another: shoes below, then plain colours, then the badge.
SWATCHES = {"leather": (0.055, 0.048, 0.042), "brass": (0.62, 0.52, 0.36), "hat": C.get("hat", (0.1, 0.1, 0.12)), "peak": (0.03, 0.03, 0.035), "button": C.get("buttons", (0.06, 0.05, 0.045)), "band": C.get("band", (0.05, 0.05, 0.06))}
trim = np.ones((1024, 512, 4), np.float32)
trim[:512] = sized(first_image(parts["shoes"]), 512, 512)
for i, colour in enumerate(SWATCHES.values()):
    trim[512:768, i * 64:(i + 1) * 64, :3] = colour
by, bx = np.mgrid[0:256, 0:256] / 128 - 1
far = np.hypot(bx, by)
badge = np.where((far > 0.74)[..., None], (0.8, 0.84, 0.85), (0.1, 0.27, 0.3))
for level in (-0.32, 0.0, 0.32):
    wave = np.abs(by - level - 0.09 * np.sin(bx * 9)) < 0.055
    badge[wave & (far < 0.6)] = (0.86, 0.9, 0.9)
trim[768:, :256, :3] = badge
trim[768:, :256, 3] = 1
trim[..., 3] = 1
TRIM = material("trim", picture("trim", trim), 0.42)
move_uv(parts["shoes"], 1, 0.5, 0, 0)
dress(parts["shoes"], TRIM)


def swatch(name):
    return ((list(SWATCHES).index(name) + 0.5) / 8, 0.625)


def islands(bm):
    seen = set()
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        todo, found = [start], []
        while todo:
            v = todo.pop()
            found.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    todo.append(w)
        yield found


suit = parts["suit"]
weave = sized(first_image(suit), 1024, 1024)
v, u = np.mgrid[0:1024, 0:1024] / 1024
if LOOK.get("outfit") == "jacket":
    red, green, blue = weave[..., 0], weave[..., 1], weave[..., 2]
    jeans = (v < 0.46) & (u < 0.6)
    shirt = (red > green * 1.35) & ~jeans
    areas = ((~(jeans | shirt), C["jacket"], 1, 3.6), (jeans, C["trousers"], 0.8, 1.9), (shirt, C["shirt"], 0.9, 2))
else:
    tie = (u > 0.47) & (u < 0.56) & (v > 0.69) & (v < 0.82)
    button = (u > 0.81) & (v > 0.81)
    shirt = (u > 0.42) & (u < 0.78) & (v > 0.8) & ~tie & ~button
    areas = ((~(tie | button | shirt), C["trousers"], 1, 3.2), (tie, C["tie"], 1, 2.4), (button, C.get("buttons", (0.05, 0.04, 0.035)), 1, 3), (shirt, C["shirt"], 1, 1.12))
old = weave.copy()
for area, colour, grey, gain in areas:
    weave[area] = tint(old, colour, grey, gain)[area]
weave[..., 3] = 1
normals = [n.image for m in suit.data.materials for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "norm" in n.image.name.lower()]
suit_normal = picture("suit_normal", sized(normals[0], 1024, 1024), False)
dress(suit, material("suit", picture("suit", weave), 0.82, suit_normal, bump=0.6))


# ---------------------------------------------------------------- the coat, made from the jacket

def make_coat():
    """The jacket, a little larger, cut off at the waist and joined under a belt to a long skirt."""
    cut = LOOK["coat"]
    waist, hem, wide = cut.get("waist", 0.6225 * TALL), cut["hem"] * TALL, 0.145 * TALL
    coat = suit.copy()
    coat.data = suit.data.copy()
    coat.name = f"{NAME}.coat"
    bpy.context.collection.objects.link(coat)

    def is_jacket(found):
        return len(found) > 1000 and max(v.co.z for v in found) > 1.2

    def is_front_button(found):
        return len(found) < 80 and max(abs(v.co.x) for v in found) < 0.12 and min(v.co.z for v in found) > waist

    bm = bmesh.new()
    bm.from_mesh(suit.data)
    gone = [v for g in islands(bm) if is_jacket(g) or len(g) < 80 for v in g]
    # Nobody sees the trousers under the skirt, and without them no thigh can show through it.
    gone += [v for g in islands(bm) if len(g) > 1000 and not is_jacket(g) for v in g if v.co.z > hem + 0.06]
    bmesh.ops.delete(bm, geom=gone, context="VERTS")
    bm.to_mesh(suit.data)
    bm.free()

    bm = bmesh.new()
    bm.from_mesh(coat.data)
    keep = set()
    for g in list(islands(bm)):
        if is_jacket(g):
            keep.update(g)
        elif is_front_button(g):
            keep.update(g)
            for v in g:
                v.co.y -= 0.022
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    bm.normal_update()
    moved = {}
    for g in list(islands(bm)):
        if len(g) > 1000:
            for v in g:
                moved[v] = v.co + v.normal * (0.012 if abs(v.co.x) < 0.17 else 0.005)
    for v, co in moved.items():
        v.co = co
    uv = bm.loops.layers.uv.active

    # How far out the jacket reaches in each direction, at a few heights.
    steps = 72
    torso = [v.co.copy() for v in moved if abs(v.co.x) < wide and v.co.z < waist + 0.1]

    def reach(z, k):
        a = 2 * math.pi * k / steps
        best = 0.0
        for p in torso:
            if abs(p.z - z) < 0.03:
                off = math.atan2(p.x, -(p.y + 0.02)) - a
                if abs(math.atan2(math.sin(off), math.cos(off))) < 0.12:
                    best = max(best, math.hypot(p.x, p.y + 0.02))
        return best

    def smooth(ring):
        for _ in range(3):
            ring = [(ring[i - 1] + 2 * ring[i] + ring[(i + 1) % steps]) / 4 for i in range(steps)]
        return ring

    top = smooth([max(0.09, reach(waist, k)) for k in range(steps)])
    hips = smooth([max(0.1, reach(0.52 * TALL, k) * 0.97, top[k]) for k in range(steps)])
    deform = bm.verts.layers.deform.active
    groups = {g.name: g.index for g in coat.vertex_groups}

    def loft(rows, seam, thick=0.0):
        """rows: (z, radius for each step). An open seam overlaps at the front, right over left."""
        count = steps + (7 if seam else 0)
        grid = []
        for z, ring in rows:
            line = []
            for i in range(count):
                k = i % steps
                a = 2 * math.pi * i / steps - (0.3 if seam else 0)
                r = ring[int(round(a / (2 * math.pi) * steps)) % steps]
                if seam:
                    r += 0.010 * (i / count)
                v = bm.verts.new((math.sin(a) * r, -math.cos(a) * r - 0.02, z))
                down = min(1, max(0, (waist - z) / (waist - hem)))
                leg = 0.9 * down ** 0.75
                left = 0.5 + 0.5 * math.sin(max(-1, min(1, v.co.x / 0.13)) * math.pi / 2)
                v[deform][groups["pelvis"]] = 1 - leg
                v[deform][groups["thigh_l"]] = leg * left
                v[deform][groups["thigh_r"]] = leg * (1 - left)
                line.append(v)
            grid.append(line)
        faces = []
        for j in range(len(grid) - 1):
            for i in range(count - (1 if seam else 0)):
                n = (i + 1) % count
                f = bm.faces.new((grid[j][i], grid[j + 1][i], grid[j + 1][n], grid[j][n]))
                f.smooth = True
                for l, (a, b) in zip(f.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                    # The skirt lies where the trousers are in the suit's picture. Two metres fill the whole picture.
                    l[uv].uv = (0.98 - (rows[0][0] - rows[b][0]) * 0.49, 0.03 + 0.66 * a / count)
                faces.append(f)
        return faces

    # Cut the jacket below the belt.
    jacket = {f for v in moved for f in v.link_faces}
    near = jacket | {e for f in jacket for e in f.edges} | set(moved)
    bmesh.ops.bisect_plane(bm, geom=list(near), plane_co=(0, 0, waist - 0.012), plane_no=(0, 0, -1), clear_outer=True)
    rows = []
    for j in range(15):
        t = j / 14
        z = waist + 0.01 - (waist + 0.01 - hem) * t
        ring = []
        for k in range(steps):
            a = 2 * math.pi * k / steps
            near = min(1, (waist - z) / max(0.01, waist - 0.52 * TALL)) if z < waist else 0
            r = top[k] + (hips[k] - top[k]) * near + 0.004
            fold = 0.011 * t * math.sin(a * 9 + 0.6) + 0.006 * t * math.sin(a * 17 + 2)
            ring.append(r + cut["flare"] * t ** 1.3 + fold)
        rows.append((z, ring))
    loft(rows, True)
    belt = [(waist + dz, [r + out for r in top]) for dz, out in ((-0.023, 0.004), (-0.021, 0.027), (0.021, 0.027), (0.023, 0.0))]
    belt_faces = loft(belt, False)
    front = top[0] + 0.02 + 0.028
    buckle = bmesh.ops.create_cube(bm, size=1)["verts"]
    for v in buckle:
        v.co = Vector((v.co.x * 0.042 + 0.012, v.co.y * 0.008 - front, v.co.z * 0.05 + waist))
        v[deform][groups["pelvis"]] = 1
    buckle_faces = {f for v in buckle for f in v.link_faces}
    small = [(belt_faces, "leather"), (buckle_faces, "brass")]
    small += [({f for v in g for f in v.link_faces}, "button") for g in islands(bm) if 8 < len(g) < 70]
    bm.normal_update()
    coat.data.materials.clear()
    # Plain for now. The folds and seams are drawn once she stands.
    plain = np.ones((8, 8, 4))
    coat.data.materials.append(material("coat", picture("coat", plain), 0.6))
    coat.data.materials.append(TRIM)
    for f in bm.faces:
        f.material_index = 0
    for faces, name in small:
        for f in faces:
            f.material_index = 1
            for l in f.loops:
                l[uv].uv = swatch(name)
    bm.to_mesh(coat.data)
    bm.free()
    parts["coat"] = coat


if "coat" in LOOK:
    make_coat()


# ---------------------------------------------------------------- hats and the badge

def wool():
    """Hat cloth. The lower half of the picture is the band and the upper half the crown, with knitted ribs for a beanie."""
    size = 256
    y, x = np.mgrid[0:size, 0:size] / size
    knit = LOOK["hat"] == "beanie"
    rib = np.abs(np.sin(np.pi * 8 * x)) ** 0.7 if knit else np.random.default_rng(3).normal(0.5, 0.2, (size, size))
    rib = rib + (0.18 * np.sin(2 * np.pi * (y * 32 + np.abs((x * 8) % 1 - 0.5) * 2)) if knit else 0)
    base = np.where((y < 0.5)[..., None], C["band"], C["hat"])
    rgb = base * (0.72 + 0.4 * rib[..., None])
    data = np.concatenate([rgb, np.ones((size, size, 1))], -1)
    return material("hat", picture("hat", data), 0.95, picture("hat_normal", normal_from(rib, 1.6 if knit else 0.25), False))


def small_part(name, bone, build):
    """Makes one stiff object that follows a single bone. `build` fills it and returns a UV for each face corner."""
    mesh = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(f"{NAME}.{name}", mesh)
    bpy.context.collection.objects.link(ob)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new(body.data.uv_layers.active.name)
    build(bm, uv)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(TRIM)
    if name == "hat":
        mesh.materials.append(wool())
    ob.vertex_groups.new(name=bone).add(range(len(mesh.vertices)), 1, "REPLACE")
    parts[name] = ob


def rings(bm, uv, rows, colours, n=40, cap=True):
    """rows: (z, across, along, centre y, tilt). Joined into a smooth shell."""
    grid = [[bm.verts.new((math.cos(2 * math.pi * i / n) * a, cy + math.sin(2 * math.pi * i / n) * b, z + tilt * math.sin(2 * math.pi * i / n))) for i in range(n)] for z, a, b, cy, tilt in rows]
    for j, colour in enumerate(colours):
        for i in range(n):
            f = bm.faces.new((grid[j][i], grid[j][(i + 1) % n], grid[j + 1][(i + 1) % n], grid[j + 1][i]))
            f.smooth = True
            cloth_part = colour == "hat" or LOOK["hat"] == "beanie"
            f.material_index = 1 if cloth_part else 0
            low, high = (0.52, 0.98) if colour == "hat" else (0.02, 0.48)
            for l, (a, b) in zip(f.loops, ((i, low), (i + 1, low), (i + 1, high), (i, high))):
                l[uv].uv = (a / 4, b) if cloth_part else swatch(colour)
    if cap:
        f = bm.faces.new(grid[-1])
        f.material_index = 1
        for l in f.loops:
            l[uv].uv = (0.5 + l.vert.co.x * 4, 0.75 + l.vert.co.y * 1.5)


def skull(z):
    """Half width, half length and middle of the head at a height, with the hair that is under the hat."""
    points = [v.co for v in body.data.vertices if abs(v.co.z - z) < 0.008 and abs(v.co.x) < 0.12]
    xs, ys = [p.x for p in points], [p.y for p in points]
    return max(xs), (max(ys) - min(ys)) / 2, (max(ys) + min(ys)) / 2


def beanie(bm, uv):
    rows = []
    for up, grow in ((-0.088, 0.013), (-0.086, 0.02), (-0.05, 0.021), (-0.047, 0.014)):
        a, b, c = skull(TALL + up)
        rows.append((TALL + up, a + grow, b + grow, c, -0.012))
    a, b, c = skull(TALL - 0.047)
    for t in (0.35, 0.6, 0.8, 0.93, 0.99):
        k = math.sqrt(1 - t * t)
        rows.append((TALL - 0.047 + 0.078 * t, (a + 0.014) * k, (b + 0.014) * k, c, -0.012 * k))
    rings(bm, uv, rows, ["band"] * 3 + ["hat"] * 5)


def peaked(bm, uv):
    a, b, c = skull(TALL - 0.075)
    a, b = a + 0.016, b + 0.016
    z = TALL - 0.078
    rows = [(z, a, b, c, -0.01), (z + 0.038, a + 0.002, b + 0.002, c, -0.012), (z + 0.066, a + 0.034, b + 0.036, c, -0.022), (z + 0.076, a + 0.036, b + 0.038, c, -0.024), (z + 0.09, a + 0.018, b + 0.02, c, -0.022), (z + 0.096, a * 0.5, b * 0.5, c, -0.012)]
    rings(bm, uv, rows, ["band", "hat", "hat", "hat", "hat"])
    n, inner, outer = 24, [], []
    for i in range(n + 1):
        t = math.pi * (1.14 + 0.72 * i / n)
        reach = 0.052 * math.sin(math.pi * i / n) ** 0.6
        x, y = math.cos(t), math.sin(t)
        inner.append(bm.verts.new((x * a, c + y * b, z + 0.004 - 0.01 * y)))
        outer.append(bm.verts.new((x * (a + reach * 0.5), c + y * (b + reach), z + 0.004 - 0.01 * y - reach * 0.55)))
    for i in range(n):
        f = bm.faces.new((inner[i], inner[i + 1], outer[i + 1], outer[i]))
        f.smooth = True
        for l in f.loops:
            l[uv].uv = swatch("peak")
    star = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.017)["verts"]
    for v in star:
        v.co = Vector((v.co.x, v.co.y * 0.35 + c - b - 0.012, v.co.z * 1.25 + z + 0.036))
    for f in {f for v in star for f in v.link_faces}:
        for l in f.loops:
            l[uv].uv = swatch("brass")


def back_badge(bm, uv):
    """A round patch laid on the back of the coat."""
    coat, size, z0, n = parts["coat"], 0.085, 0.79 * TALL, 14
    grid = []
    for j in range(n + 1):
        line = []
        for i in range(n + 1):
            x, z = (2 * i / n - 1), (2 * j / n - 1)
            # Squares on to a disc.
            dx, dz = x * math.sqrt(1 - z * z / 2), z * math.sqrt(1 - x * x / 2)
            ok, at, _, _ = coat.ray_cast(Vector((dx * size, 1, z0 + dz * size)), Vector((0, -1, 0)))
            v = bm.verts.new((dx * size, (at.y if ok else 0.12) + 0.004, z0 + dz * size))
            line.append((v, (0.25 - dx * 0.24, 0.875 + dz * 0.12)))
        grid.append(line)
    for j in range(n):
        for i in range(n):
            corners = (grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1])
            f = bm.faces.new([c[0] for c in corners])
            f.smooth = True
            for l, c in zip(f.loops, corners):
                l[uv].uv = c[1]


if "hat" in LOOK:
    small_part("hat", "head", {"beanie": beanie, "peaked": peaked}[LOOK["hat"]])
if LOOK.get("badge"):
    bpy.context.view_layer.update()
    small_part("badge", "spine_03", back_badge)


# ---------------------------------------------------------------- one skinned mesh, facing north in the game

everything = [body, *parts.values()]
bones = {b.name for b in rig.data.bones}
layer_name = body.data.uv_layers.active.name
for ob in everything:
    ob.parent = rig
    # Joining keeps pictures in place only when every part calls its layer the same.
    ob.data.uv_layers.active.name = layer_name
    for g in list(ob.vertex_groups):
        if g.name not in bones:
            ob.vertex_groups.remove(g)
bpy.ops.object.select_all(action="DESELECT")
for ob in everything:
    ob.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = body.data.name = f"{NAME}_mesh"
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
rig.name = rig.data.name = NAME


def stand():
    """Arms down, legs together, hands relaxed. The game's movement starts from this pose."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    pose = rig.pose.bones

    def turn(bone, axis, angle):
        bpy.context.view_layer.update()
        b = pose[bone]
        pivot = Matrix.Translation(b.head)
        b.matrix = pivot @ Matrix.Rotation(angle, 4, axis) @ pivot.inverted() @ b.matrix

    def aim(bone, child, target):
        bpy.context.view_layer.update()
        now = (pose[child].head - pose[bone].head).normalized()
        q = now.rotation_difference(Vector(target).normalized())
        turn(bone, q.axis, q.angle)

    for side, s in (("l", 1), ("r", -1)):
        aim(f"upperarm_{side}", f"lowerarm_{side}", (s * 0.2, 0.04, -1))
        aim(f"lowerarm_{side}", f"hand_{side}", (s * 0.07, -0.2, -1))
        aim(f"hand_{side}", f"middle_01_{side}", (s * 0.0, -0.16, -1))
        aim(f"thigh_{side}", f"calf_{side}", (s * 0.03, -0.01, -1))
        aim(f"calf_{side}", f"foot_{side}", (s * 0.02, 0.03, -1))
        bpy.context.view_layer.update()
        down = (pose[f"middle_01_{side}"].head - pose[f"hand_{side}"].head).normalized()
        inward = Vector((-s, 0, 0))

        def along(bone):
            bpy.context.view_layer.update()
            return (pose[bone].tail - pose[bone].head).normalized()

        # A hand at rest: fingers together and curled, a little more towards the smallest one, the thumb beside them.
        for finger, bends in (("index", (0.2, 0.42, 0.26)), ("middle", (0.27, 0.5, 0.3)), ("ring", (0.33, 0.56, 0.32)), ("pinky", (0.38, 0.58, 0.32))):
            first = f"{finger}_01_{side}"
            aim(first, f"{finger}_02_{side}", along(first).lerp(down, 0.6))
            for joint, bend in enumerate(bends, 1):
                name = f"{finger}_0{joint}_{side}"
                turn(name, along(name).cross(inward).normalized(), bend)
        aim(f"thumb_01_{side}", f"thumb_02_{side}", along(f"thumb_01_{side}").lerp(down, 0.42))
        for joint in (2, 3):
            name = f"thumb_0{joint}_{side}"
            aim_at = along(name).lerp(down, 0.3).normalized()
            q = along(name).rotation_difference(aim_at)
            turn(name, q.axis, q.angle)
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = body
    for m in list(body.modifiers):
        if m.type == "ARMATURE":
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    # The feet stay flat, and the soles go back to the ground.
    low = min(v.co.z for v in body.data.vertices)
    body.data.transform(Matrix.Translation((0, 0, -low)))
    rig.data.transform(Matrix.Translation((0, 0, -low)))
    m = body.modifiers.new("Skeleton", "ARMATURE")
    m.object = rig


stand()


# ---------------------------------------------------------------- folds, seams and soft shadows

def bone_at(name):
    return rig.data.bones[name].head_local.copy()


def wear(size, seed):
    """Small even unevenness in the dye. Large patches would look like camouflage."""
    noise = np.random.default_rng(seed).normal(0, 1, (size, size)).astype(np.float32)
    fine, wide = folds.blur(noise, 2), folds.blur(noise, 40)
    return fine / fine.std() * 0.012 + wide / wide.std() * 0.012


def slot(name):
    return [m.name for m in body.data.materials].index(f"{NAME}_{name}")


def relink(name, image, normal=None, bump=1.0, dye=None):
    """Gives a finished material its new pictures."""
    i, old = slot(name), bpy.data.materials[f"{NAME}_{name}"]
    rough = old.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value
    new = material(f"{name}_new", image, rough, normal, bump=bump, dye=dye, alpha=name in ("eyes", "hair", "lashes"))
    body.data.materials[i] = new
    bpy.data.materials.remove(old)
    new.name = f"{NAME}_{name}"


def picture_of(name):
    m = bpy.data.materials[f"{NAME}_{name}"]
    return next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE")


ARMS_OUT = 0.65


def arms_out():
    """Where every point is with the arms held away from the body, and how each point was turned to get there."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    for side, s in (("l", 1), ("r", -1)):
        b = rig.pose.bones[f"upperarm_{side}"]
        pivot = Matrix.Translation(b.head)
        b.matrix = pivot @ Matrix.Rotation(-s * ARMS_OUT, 4, "Y") @ pivot.inverted() @ b.matrix
    bpy.context.view_layer.update()
    places = [v.co.copy() for v in body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices]
    skin = {b.name: b.matrix @ b.bone.matrix_local.inverted() for b in rig.pose.bones}
    names = {g.index: g.name for g in body.vertex_groups}
    turns = []
    for v in body.data.vertices:
        m = Matrix(((0,) * 3,) * 3)
        for g in v.groups:
            if g.weight and names[g.group] in skin:
                m += skin[names[g.group]].to_3x3() * g.weight
        turns.append(m.inverted_safe())
    for b in rig.pose.bones:
        b.matrix_basis.identity()
    bpy.ops.object.mode_set(mode="OBJECT")
    return places, turns


def crease(chosen, hold, darkest=0.4, **settings):
    """Drops one piece of clothing as real cloth. Returns its folds, soft shadows and seams as pictures."""
    places, turns = arms_out()
    home = [v.co.copy() for v in body.data.vertices]
    for v, co in zip(body.data.vertices, places):
        v.co = co
    piece = lambda f, name: f.index in chosen  # noqa: E731
    high, moved = folds.simulate(body, piece, hold, **settings)
    points = {i for p in body.data.polygons if p.index in chosen for i in p.vertices}
    shift = {i: moved(places[i]) for i in points}
    print("FOLDS move the cloth by up to", round(max(v.length for v in shift.values()) * 1000), "mm")
    for i, v in shift.items():
        body.data.vertices[i].co = places[i] + v
    low = folds.copy_part(body, "low", piece)
    folds.unstack(low)
    normal = folds.bake(low, "NORMAL", high=high, hide=[body])
    # Only shade from the cloth itself. That of arms and hands would stay behind when they move.
    shade = folds.bake(low, "AO", high=high, samples=48, hide=[body])[..., 0]
    height, inside, away = folds.seam_height(low)
    for ob in (high, low):
        bpy.data.objects.remove(ob)
    for i, co in enumerate(home):
        body.data.vertices[i].co = co + turns[i] @ shift[i] if i in shift else co
    n = normal * 2 - 1
    bend = n[..., :2] / np.maximum(n[..., 2:], 0.3)
    # Where layers of cloth cross, the picture shows the wrong one. No fold is this steep, so those places are left flat.
    wild = folds.blur((np.abs(bend).max(-1) > 0.95).astype(np.float32), 5) > 0.06
    calm = folds.blur((~wild).astype(np.float32), 3)
    bend *= calm[..., None]
    shade = shade * calm + 0.8 * (1 - calm)
    seams = normal_from(height, 0.55)[..., :3] * 2 - 1
    bend += seams[..., :2] / seams[..., 2:]
    shade = np.where(inside | (away > 0), np.maximum(shade, darkest), 1)
    # Raised edges are rubbed lighter and hollows hold dirt.
    raised = np.clip(folds.blur(shade, 2) - folds.blur(shade, 24), -0.2, 0.2)
    level = shade ** 0.75 * (1 + wear(folds.SIZE, 9) + raised * 0.35)
    level *= 1 - 0.22 * np.clip(1 - folds.blur(height, 1), 0, 1) * inside
    return bend, level, folds.blur(inside.astype(np.float32), 2)[..., None]


def opaque(data):
    if data.ndim == 2:
        data = np.repeat(data[..., None], 3, -1)
    return np.concatenate([data, np.ones((*data.shape[:2], 1))], -1)


def packed(bend):
    n = np.concatenate([bend, np.ones((*bend.shape[:2], 1))], -1)
    return opaque(n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5)


def faces_of(name, test=lambda p: True):
    k = slot(name)
    return {p.index for p in body.data.polygons if p.material_index == k and test(p)}


def crease_coat():
    waist = LOOK["coat"].get("waist", 0.6225 * TALL)
    neck = bone_at("neck_01")
    cuffs = [(bone_at(f"upperarm_{s}"), bone_at(f"hand_{s}"), k) for s, k in (("l", 1), ("r", -1))]
    hands = [a + Matrix.Rotation(-k * ARMS_OUT, 3, "Y") @ (h - a) for a, h, k in cuffs]

    def hold(co, normal):
        belt = 1 - abs(co.z - waist) / 0.05
        collar = 1 - ((co - neck).length - 0.11) / 0.05
        shoulder = (normal.z - 0.35) * 1.6 if co.z > waist + 0.2 else 0
        # The lapels and the front edge keep their pressed shape, and the skirt stays closed.
        front = (0.21 - abs(co.x)) / 0.07 if co.y < 0.02 and co.z > waist else (0.13 - abs(co.x)) / 0.05 if co.y < 0 else 0
        cuff = max(1 - ((co - h).length - 0.055) / 0.04 for h in hands)
        return max(belt, collar, shoulder, front, cuff)

    bend, level, _ = crease(faces_of("coat"), hold)
    relink("coat", picture("coat", opaque(level / 1.1)), picture("coat_normal", packed(bend), False), dye=np.array(C["coat"]) * 1.1)


def crease_suit():
    """Trousers for people in coats. A jacket keeps the folds of its own picture, and only its jeans are dropped."""
    uv = body.data.uv_layers.active.data
    jacket = LOOK.get("outfit") == "jacket"

    def trousers(p):
        u, v = uv[p.loop_start].uv
        return v < 0.46 and u < 0.6 if jacket else u > 0.56 and v < 0.75

    chosen = faces_of("suit", trousers)
    points = [body.data.vertices[i].co.z for f in chosen for i in body.data.polygons[f].vertices]
    top, bottom = max(points), min(points)

    def hold(co, normal):
        return max(1 - (top - co.z) / 0.06, 0.8 - (co.z - bottom) / 0.05)

    bend, level, inside = crease(chosen, hold, darkest=0.85, extra=0.045)
    old = pixels(bpy.data.images["suit_normal"])[..., :3] * 2 - 1
    old = old[..., :2] / np.maximum(old[..., 2:], 0.3)
    if not jacket:
        # Its fine grain is made in the game, so only the larger shapes are kept.
        old = np.stack([folds.blur(old[..., k], 2) for k in (0, 1)], -1)
    bend = bend * inside + old * 0.6
    colour = pixels(picture_of("suit"))[..., :3]
    relink("suit", picture("suit", opaque(colour * (1 + (level[..., None] - 1) * inside))), picture("suit_normal", packed(bend), False))


def soft_shadows():
    """Shade where parts meet: under the chin and collar, in the ears, and under the eyelids."""
    for name, size, colour in (("skin", 2048, (0.55, 0.85, 0.95)), ("eyes", 1024, (0.42, 0.5, 0.5)), ("suit", 1024, (0.6, 0.6, 0.6))):
        me = faces_of(name)
        flat = faces_of("lashes") | (faces_of("hair") if "hair" in parts else set())
        low = folds.copy_part(body, "low", lambda f, _: f.index in me)
        rest = folds.copy_part(body, "rest", lambda f, _: f.index not in me and f.index not in flat)
        folds.unstack(low)
        shade = np.clip(folds.bake(low, "AO", size=size, samples=32, hide=[body])[..., :1], 0.12, 1)
        for ob in (low, rest):
            bpy.data.objects.remove(ob)
        image = pixels(picture_of(name))
        if name == "skin":
            # Hands lie against the coat only while they hang down, so they keep little of its shade.
            v, u = np.mgrid[0:size, 0:size] / size
            hands = (v < 0.2) & (u > 0.34) & (u < 0.77)
            shade[hands] = np.maximum(shade[hands], 0.7)
        if name == "suit":
            # Trousers have their own shade already.
            shade = np.maximum(shade, 0.35)
            v, u = np.mgrid[0:size, 0:size] / size
            shade[(v < 0.46) & (u < 0.6) if LOOK.get("outfit") == "jacket" else v < 0.69] = 1
        image[..., :3] *= folds.blur(shade, 1) ** np.array(colour)
        normal = bpy.data.materials[f"{NAME}_{name}"].node_tree.nodes.get("Normal Map")
        relink(name, picture(name, image), normal and normal.inputs["Color"].links[0].from_node.image)


def drop_socks():
    """The shoes come with socks, which would show through the creased trousers. Only what is near the hem stays."""
    uv = body.data.uv_layers.active.data
    hem = min(body.data.vertices[i].co.z for f in faces_of("suit") for i in body.data.polygons[f].vertices)
    trim = faces_of("trim", lambda p: all(uv[i].uv.y < 0.5 for i in p.loop_indices) and min(body.data.vertices[i].co.z for i in p.vertices) > hem + 0.02)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in trim], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


crease_suit()
drop_socks()
if "coat" in LOOK:
    crease_coat()
soft_shadows()


# ---------------------------------------------------------------- the light version for far away, shadows and mirrors

# How many triangles each part keeps. The outline and the face matter most.
FEW = {"skin": 2080, "eyes": 160, "lashes": 150, "hair": 1800, "suit": 900, "trim": 950, "coat": 1500, "hat": 300}
if LOOK.get("outfit") == "jacket":
    FEW["suit"] = 2600


def thin_shoes(ob, most):
    """Takes triangles only from the shoes, whose part of the picture is the lower half."""
    folds.only(ob)
    uv = ob.data.uv_layers.active.data
    for v in ob.data.vertices:
        v.select = False
    shoes = 0
    for p in ob.data.polygons:
        p.select = all(uv[i].uv.y < 0.5 for i in p.loop_indices)
        shoes += (p.loop_total - 2) * p.select
    others = len(ob.data.loop_triangles) - shoes
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.decimate(ratio=min(1, max(0.25, (most - others) / shoes)))
    bpy.ops.object.mode_set(mode="OBJECT")


def make_light():
    pieces = []
    for i, m in enumerate(body.data.materials):
        name = m.name.split("_", 1)[1]
        piece = folds.copy_part(body, f"light-{name}", lambda f, _, i=i: f.material_index == i)
        piece.data.calc_loop_triangles()
        folds.only(piece)
        if name == "trim":
            # Flat colours lie side by side in this picture, so small things such as the buckle and buttons stay whole.
            thin_shoes(piece, FEW[name])
        else:
            thin(piece, min(1, FEW[name] / len(piece.data.loop_triangles)))
        # Light falls on it as on the full version, so changing between them does not show.
        # Small boxes keep their own, because the nearest corner of a box may belong to another side.
        if name != "trim":
            t = piece.modifiers.new("Normals", "DATA_TRANSFER")
            t.object, t.use_loop_data, t.data_types_loops, t.loop_mapping = body, True, {"CUSTOM_NORMAL"}, "POLYINTERP_NEAREST"
            bpy.ops.object.modifier_apply(modifier=t.name)
        pieces.append(piece)
    bpy.ops.object.select_all(action="DESELECT")
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    light = pieces[0]
    light.name = light.data.name = f"{NAME}_light"
    light.parent = rig
    light.modifiers.new("Skeleton", "ARMATURE").object = rig
    light.data.calc_loop_triangles()
    print("LIGHT", len(light.data.loop_triangles))
    return light


light = make_light()
body.data.calc_loop_triangles()
print("TRIANGLES", len(body.data.loop_triangles), "HEIGHT", round(max(v.co.z for v in body.data.vertices), 3))


def export():
    rig.rotation_mode = "XYZ"
    rig.rotation_euler.z = math.pi
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    body.select_set(True)
    light.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    path = os.path.join(OUT, f"{NAME}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_animations=False,
                              export_image_format="WEBP", export_image_quality=82, export_morph=False, export_skins=True)
    print("GLB", os.path.getsize(path) // 1024, "KB")


def preview():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = 700, 900
    scene.view_settings.view_transform = "AgX"
    world = scene.world or bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.18, 0.21, 0.26, 1)
    for loc, power, size in (((-1.6, -2.2, 2.6), 130, 1.2), ((2.2, -1.2, 1.9), 45, 1.5), ((0.8, 2.2, 2.4), 120, 0.8)):
        lamp = bpy.data.lights.new("l", "AREA")
        lamp.energy, lamp.size = power, size
        o = bpy.data.objects.new("l", lamp)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.3)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(o)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    for far in (False, True):
        light.hide_render, body.hide_render = not far, far
        shoot(scene, cam, far)


def shoot(scene, cam, far):
    for shot, loc, to, lens in (("full", (-1.3, -3.6, 1.3), (0, 0, 0.86), 50), ("face", (-0.35, -1.05, TALL - 0.03), (0, -0.03, TALL - 0.1), 75), ("hand", (-0.55, -0.9, 0.9), (-0.2, -0.05, 0.84), 75), ("back", (1.4, 3.5, 1.4), (0, 0, 0.86), 50)):
        cam.location, cam.data.lens = loc, lens
        cam.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(OUT, f"{NAME}{'-light' if far else ''}-{shot}.png")
        bpy.ops.render.render(write_still=True)


if "--preview" in args:
    preview()
export()
