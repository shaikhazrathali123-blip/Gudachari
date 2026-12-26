"""Folds, seams and soft shadows for clothes.

The cloth is made a little too large and dropped with Blender's cloth simulation, so it creases where real cloth does.
The simple mesh follows the big folds. The small ones become a normal map, and hidden corners become an ambient
occlusion map. Everything happens in the pose that the game starts from.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector, kdtree

SIZE = 1024


def copy_part(body, name, keep):
    """A copy of the person with only the faces for which `keep(face, material name)` is true."""
    ob = body.copy()
    ob.data = body.data.copy()
    ob.name = name
    bpy.context.collection.objects.link(ob)
    names = [m.name.split("_", 1)[1] for m in ob.data.materials]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f, names[f.material_index])], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    ob.modifiers.clear()
    ob.parent = None
    return ob


def only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def simulate(body, keep, hold, frames=26, extra=0.04, levels=2):
    """Returns the creased cloth and a function that says how far any point of the simple mesh moved."""
    high = copy_part(body, "high", keep)
    only(high)
    bm = bmesh.new()
    bm.from_mesh(high.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    bm.to_mesh(high.data)
    bm.free()
    high.modifiers.new("Fine", "SUBSURF").levels = levels
    bpy.ops.object.modifier_apply(modifier="Fine")
    rest = [v.co.copy() for v in high.data.vertices]

    # A slightly thinner copy stands in for the body under the cloth.
    inner = high.copy()
    inner.data = high.data.copy()
    bpy.context.collection.objects.link(inner)
    for v, w in zip(inner.data.vertices, high.data.vertices):
        v.co = w.co - w.normal * 0.012
    inner.modifiers.new("Hit", "COLLISION")
    inner.collision.thickness_outer = 0.003
    inner.collision.cloth_friction = 12

    pins = high.vertex_groups.new(name="pins")
    for v in high.data.vertices:
        pins.add([v.index], min(1, max(0, hold(v.co, v.normal))), "REPLACE")
    m = high.modifiers.new("Cloth", "CLOTH")
    s = m.settings
    s.quality = 8
    s.mass = 0.4
    s.tension_stiffness = s.compression_stiffness = 25
    s.shear_stiffness = 12
    s.bending_stiffness = 1.2
    s.tension_damping = s.compression_damping = 15
    s.air_damping = 3
    s.vertex_group_mass = "pins"
    s.shrink_min = s.shrink_max = -extra
    m.collision_settings.use_self_collision = False
    m.collision_settings.distance_min = 0.003
    m.point_cache.frame_end = frames
    for f in range(1, frames + 1):
        bpy.context.scene.frame_set(f)
    done = bpy.data.meshes.new_from_object(high.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    high.modifiers.clear()
    high.data = done
    bpy.data.objects.remove(inner)
    bpy.context.scene.frame_set(1)

    tree = kdtree.KDTree(len(rest))
    for i, co in enumerate(rest):
        tree.insert(co, i)
    tree.balance()

    def moved(co):
        near = tree.find_n(co, 4)
        weights = [1 / (d + 0.002) for _, _, d in near]
        total = Vector((0, 0, 0))
        for (_, i, _), w in zip(near, weights):
            total += (done.vertices[i].co - rest[i]) * w
        return total / sum(weights)

    for p in done.polygons:
        p.use_smooth = True
    return high, moved


def unstack(ob):
    """Left and right often share one place in the picture. Only one of them may be drawn there."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    uv = bm.loops.layers.uv.active
    bm.faces.ensure_lookup_table()
    taken = np.full((256, 256), -1, np.int32)
    seen = set()
    count = 0
    for start in bm.faces:
        if start in seen:
            continue
        seen.add(start)
        todo, found = [start], []
        while todo:
            f = todo.pop()
            found.append(f)
            for l in f.loops:
                for o in l.vert.link_loops:
                    if o.face not in seen and (o[uv].uv - l[uv].uv).length < 1e-4:
                        seen.add(o.face)
                        todo.append(o.face)
        cells = set()
        for f in found:
            mid = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
            cells.add((int(mid.y * 255) % 256, int(mid.x * 255) % 256))
        clash = sum(taken[c] >= 0 for c in cells) > 0.3 * len(cells)
        if clash:
            for f in found:
                for l in f.loops:
                    l[uv].uv.x += 2
        else:
            for c in cells:
                taken[c] = count
        count += 1
    bm.to_mesh(ob.data)
    bm.free()


def bake(low, kind, size=SIZE, high=None, samples=1, reach=0.01, hide=()):
    """Draws one map for `low`. With `high`, what is drawn is the surface of the finer mesh."""
    scene = bpy.context.scene
    engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    if not scene.world:
        scene.world = bpy.data.worlds.new("w")
    scene.world.light_settings.distance = 0.07
    image = bpy.data.images.new("bake", size, size, float_buffer=True, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.generated_color = (0.5, 0.5, 1, 1) if kind == "NORMAL" else (1, 1, 1, 1)
    old = list(low.data.materials)
    m = bpy.data.materials.new("bake")
    m.use_nodes = True
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    m.node_tree.nodes.active = node
    for i in range(len(old)):
        low.data.materials[i] = m
    was = {ob: ob.hide_render for ob in bpy.data.objects}
    for ob in hide:
        ob.hide_render = True
    only(low)
    if high:
        high.select_set(True)
    bpy.ops.object.bake(type=kind, use_selected_to_active=bool(high), cage_extrusion=reach, max_ray_distance=reach * 2.2, margin=6, use_clear=False)
    for ob, hidden in was.items():
        ob.hide_render = hidden
    for i, o in enumerate(old):
        low.data.materials[i] = o
    scene.render.engine = engine
    data = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    bpy.data.materials.remove(m)
    return data.reshape(size, size, 4)[..., :3]


def blur(a, n):
    """A soft blur, by averaging neighbours n times."""
    for _ in range(n):
        for axis in (0, 1):
            a = (np.roll(a, 1, axis) + 2 * a + np.roll(a, -1, axis)) / 4
    return a


def seam_height(ob, size=SIZE):
    """Stitched seams along the edges of every cloth panel, as heights. One picture dot is about 2 mm."""
    mesh = ob.data
    mesh.calc_loop_triangles()
    uv = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * size
    inside = np.zeros((size, size), bool)
    for t in mesh.loop_triangles:
        a, b, c = (uv[i] for i in t.loops)
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        if x0 < 0 or y0 < 0 or x1 > size or y1 > size:
            continue
        y, x = np.mgrid[y0:y1, x0:x1] + 0.5
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-6:
            continue
        s = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        r = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        inside[y0:y1, x0:x1] |= (s >= -0.02) & (r >= -0.02) & (s + r <= 1.02)
    away = np.zeros((size, size), np.float32)
    left = inside.copy()
    for _ in range(9):
        away += left
        left = left & np.roll(left, 1, 0) & np.roll(left, -1, 0) & np.roll(left, 1, 1) & np.roll(left, -1, 1)
    y, x = np.mgrid[0:size, 0:size]
    stitch = np.exp(-((away - 5) / 0.8) ** 2) * (0.55 + 0.45 * np.sign(np.sin((x + y) * 1.3)))
    return blur(np.minimum(away, 3.5) / 3.5 - 0.35 * stitch, 1), inside, away
