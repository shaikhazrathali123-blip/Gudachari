"""Builds every Mission 1 model from code and exports one GLB file.

Run from the project folder:
  blender --background --python blender/make_models.py
Add  -- --preview  to also render a picture of each model into blender/preview.

Blender's +Y is the front of each model, which becomes -Z (north) in the game.
Parts of people have their origin at the joint they turn around.
Material names matter: the game picks the colours by name.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
random.seed(9)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
PREVIEW_COLOURS = {
    "paint": (0.05, 0.08, 0.13), "glass": (0.02, 0.03, 0.04), "trim": (0.03, 0.03, 0.03), "chrome": (0.6, 0.6, 0.6),
    "headlight": (1, 0.95, 0.8), "taillight": (0.6, 0.02, 0.02), "rubber": (0.02, 0.02, 0.02), "coat": (0.2, 0.2, 0.25),
    "trousers": (0.05, 0.05, 0.06), "skin": (0.6, 0.4, 0.3), "hair": (0.08, 0.05, 0.03), "boots": (0.03, 0.02, 0.02),
    "scrape": (0.35, 0.09, 0.07), "steel": (0.4, 0.42, 0.44), "wall": (0.35, 0.3, 0.27), "roof": (0.15, 0.16, 0.17),
    "hull": (0.1, 0.2, 0.3), "cabin": (0.7, 0.7, 0.65), "rust": (0.35, 0.16, 0.08), "white": (0.8, 0.8, 0.8),
}


def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*PREVIEW_COLOURS.get(name, (0.5, 0.5, 0.5)), 1)
        bsdf.inputs["Roughness"].default_value = 0.4
        MATS[name] = m
    return MATS[name]


def mesh(name, verts, faces, material, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat(material))
    for p in me.polygons:
        p.use_smooth = smooth
    recalc(ob)
    return ob


def recalc(ob):
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)


def loft(name, rings, material, n=16, power=2.0):
    """Closed tube through ellipses given as (z, radius x, radius y, centre x, centre y)."""
    verts, faces = [], []
    for z, rx, ry, cx, cy in rings:
        for i in range(n):
            a = 2 * math.pi * i / n
            c, s = math.cos(a), math.sin(a)
            e = 2 / power
            verts.append((cx + rx * math.copysign(abs(c) ** e, c), cy + ry * math.copysign(abs(s) ** e, s), z))
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    faces.append(tuple(range(n)))
    faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return mesh(name, verts, faces, material)


def smooth_rings(rings, steps=3):
    """Catmull-Rom between rings, for soft shapes from few numbers."""
    out = []
    for i in range(len(rings) - 1):
        p = [rings[max(i - 1, 0)], rings[i], rings[i + 1], rings[min(i + 2, len(rings) - 1)]]
        for k in range(steps):
            t = k / steps
            out.append(tuple(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                for a, b, c, d in zip(*p)))
    out.append(tuple(rings[-1]))
    return out


def ball(name, centre, r, material, n=12, rings=8):
    rr = [(centre[2] - r[2] * math.cos(math.pi * i / rings), max(1e-3, r[0] * math.sin(math.pi * i / rings)),
           max(1e-3, r[1] * math.sin(math.pi * i / rings)), centre[0], centre[1]) for i in range(rings + 1)]
    return loft(name, rr, material, n)


def box(name, centre, size, material, bevel=0.0, rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = mesh(name, v, f, material, smooth=False)
    ob.location, ob.rotation_euler = centre, rot
    if bevel:
        m = ob.modifiers.new("b", "BEVEL")
        m.width, m.segments = bevel, 2
        apply(ob)
    return ob


def tube(name, a, b, r, material, n=8):
    a, b = Vector(a), Vector(b)
    ob = loft(name, [(0, r, r, 0, 0), ((b - a).length, r, r, 0, 0)], material, n)
    ob.location = a
    ob.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    return ob


def wheel_shape(name, r, w, material, n=28, inset=0.0):
    """Cylinder lying along X with rounded shoulders."""
    prof = [(-w / 2, r * 0.6), (-w / 2, r * 0.93), (-w * 0.38, r), (w * 0.38, r), (w / 2, r * 0.93), (w / 2, r * 0.6)]
    v, f = [], []
    for x, rr in prof:
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append((x + inset, rr * math.cos(a), rr * math.sin(a)))
    for k in range(len(prof) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    f += [tuple(range(n)), tuple(range((len(prof) - 1) * n, len(prof) * n))]
    return mesh(name, v, f, material)


def apply(ob):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob.select_set(False)


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.select_set(False)
    ob.name = ob.data.name = name
    return ob


def sweep(name, pts, r, material, n=6, closed=False):
    """Round tube along a path. The radius can be one number or one for each point."""
    pts = [Vector(p) for p in pts]
    radii = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    count, verts, faces, side = len(pts), [], [], None
    for i, p in enumerate(pts):
        a = pts[i - 1] if closed or i else p
        b = pts[(i + 1) % count] if closed or i < count - 1 else p
        t = (b - a).normalized()
        if side is None:
            side = t.orthogonal()
        side = (side - t * side.dot(t)).normalized()
        up = t.cross(side)
        for k in range(n):
            q = 2 * math.pi * k / n
            verts.append(p + (side * math.cos(q) + up * math.sin(q)) * radii[i])
    for i in range(count if closed else count - 1):
        for k in range(n):
            a, b, c = i * n, (i + 1) % count * n, (k + 1) % n
            faces.append((a + k, a + c, b + c, b + k))
    if not closed:
        faces += [tuple(range(n)), tuple(range((count - 1) * n, count * n))]
    return mesh(name, verts, faces, material)


def hit(ob, origin, direction):
    ok, at, _, _ = ob.ray_cast(Vector(origin), Vector(direction))
    return at if ok else None


def patch(name, on, place, lift, material, nu=8, nv=4):
    """Cloth or skin laid on the front of a shape. place(u, v) gives x and z. The border tucks in."""
    bpy.context.view_layer.update()
    verts, faces, last = [], [], 0.08
    for i in range(nu + 1):
        for j in range(nv + 1):
            x, z = place(i / nu, j / nv)
            at = hit(on, (x, 1, z), (0, -1, 0))
            last = at.y if at else last
            verts.append((x, last + (-0.002 if i in (0, nu) or j in (0, nv) else lift), z))
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j
            faces.append((a, a + 1, a + nv + 2, a + nv + 1))
    ob = mesh(name, verts, faces, material)
    if sum(q.normal.y for q in ob.data.polygons) < 0:
        ob.data.flip_normals()
    return ob


def shape(ob, move):
    """Moves every vertex with move(x, y, z)."""
    for v in ob.data.vertices:
        v.co = move(*v.co)
    ob.data.update()
    return ob


def folds(ob, amount, count, top, bottom, phase=0.0):
    """Soft vertical folds that grow from top to bottom."""
    def move(x, y, z):
        t = min(1, max(0, (top - z) / (top - bottom)))
        k = 1 + amount * t * math.cos(count * math.atan2(y, x) + phase)
        return (x * k, y * k, z)
    return shape(ob, move)


MODELS = []


def model(name, parts):
    MODELS.append(join(name, parts))


# ---------------------------------------------------------------- people

# x, z, width, height, push: what turns an egg into a face.
FACE = [(0, 0.732, 0.0065, 0.02, 0.010), (0, 0.704, 0.0085, 0.009, 0.019), (0.011, 0.700, 0.005, 0.006, 0.008), (0.030, 0.745, 0.014, 0.010, -0.009),
        (0.028, 0.765, 0.018, 0.006, 0.004), (0.046, 0.715, 0.014, 0.013, 0.004), (0, 0.671, 0.018, 0.009, 0.005), (0, 0.652, 0.016, 0.005, -0.004),
        (0, 0.630, 0.017, 0.010, 0.008), (0.048, 0.648, 0.012, 0.014, 0.003)]


def head_shape():
    rings = smooth_rings([
        (0.605, 0.022, 0.026, 0, 0.055), (0.625, 0.045, 0.05, 0, 0.038), (0.665, 0.062, 0.074, 0, 0.022), (0.71, 0.071, 0.087, 0, 0.012),
        (0.76, 0.076, 0.094, 0, 0.004), (0.81, 0.076, 0.096, 0, 0), (0.855, 0.062, 0.08, 0, -0.004), (0.885, 0.028, 0.036, 0, -0.006)], 5)
    # Close rings only where the face is.
    rings = [r for i, r in enumerate(rings) if 0.645 < r[0] < 0.772 or i % 3 == 0 or i == len(rings) - 1]
    n, verts, faces = 28, [], []
    for z, rx, ry, cx, cy in rings:
        for i in range(n):
            u = 2 * i / n - 1
            a = math.pi * u * (0.42 + 0.58 * u * u)  # Closer together at the front.
            x, y = cx + rx * math.sin(a), cy + ry * math.cos(a)
            if math.cos(a) > 0:
                for fx, fz, w, h, push in FACE:
                    for sx in ((fx, -fx) if fx else (0,)):
                        y += push * math.exp(-(((x - sx) / w) ** 2 + ((z - fz) / h) ** 2) / 1.4)
            verts.append((x, y, z))
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return mesh("head", verts, faces, "skin")


def person():
    torso = smooth_rings([
        (-0.31, 0.225, 0.185, 0, 0), (-0.12, 0.195, 0.155, 0, 0), (0.05, 0.165, 0.122, 0, 0), (0.2, 0.182, 0.13, 0, 0.004),
        (0.34, 0.205, 0.13, 0, 0), (0.43, 0.212, 0.112, 0, -0.006), (0.485, 0.165, 0.095, 0, -0.01), (0.535, 0.092, 0.078, 0, -0.012), (0.565, 0.06, 0.06, 0, -0.01)], 2)
    body = folds(loft("torso", torso, "coat", 24, 2.3), 0.04, 6, 0.0, -0.31)
    parts = [
        body,
        loft("collar", [(0.49, 0.105, 0.09, 0, -0.012), (0.575, 0.083, 0.088, 0, -0.012), (0.595, 0.088, 0.093, 0, -0.012),
                        (0.565, 0.066, 0.07, 0, -0.012)], "coat", 22),
        loft("belt", [(0.02, 0.172, 0.13, 0, 0), (0.025, 0.179, 0.137, 0, 0), (0.065, 0.179, 0.137, 0, 0), (0.07, 0.172, 0.13, 0, 0)],
             "boots", 20, 2.3),
        sweep("buckle", [(-0.026, 0.141, 0.02), (0.026, 0.141, 0.02), (0.026, 0.141, 0.07), (-0.026, 0.141, 0.07)], 0.004, "chrome", 5, True),
        patch("shirt", body, lambda u, v: ((v * 2 - 1) * (0.004 + 0.05 * u), 0.27 + 0.235 * u), 0.003, "white", 6, 4),
        patch("tie", body, lambda u, v: ((v * 2 - 1) * (0.012 - 0.003 * u), 0.27 + 0.235 * u), 0.007, "boots", 6, 2),
        patch("front", body, lambda u, v: (0.014 + (v * 2 - 1) * 0.016, -0.3 + 0.58 * u), 0.005, "coat", 12, 2),
        sweep("hem", [(0.226 * math.cos(q * math.pi / 12) * (1 + 0.04 * math.cos(6 * q * math.pi / 12)),
                       0.186 * math.sin(q * math.pi / 12) * (1 + 0.04 * math.cos(6 * q * math.pi / 12)), -0.306) for q in range(24)], 0.006, "coat", 4, True),
        loft("neck", [(0.5, 0.052, 0.055, 0, -0.01), (0.65, 0.05, 0.055, 0, 0.0)], "skin", 12),
    ]
    for s in (-1, 1):
        def lapel(u, v, s=s):
            inner = 0.004 + 0.05 * u
            wide = 0.012 + 0.055 * min(1, u / 0.62) if u < 0.7 else 0.05 - 0.05 * (u - 0.7)
            return (s * (inner + wide * v), 0.27 + 0.235 * u - 0.012 * v)
        parts.append(patch("lapel", body, lapel, 0.010, "coat", 10, 4))
        parts.append(patch("flap", body, lambda u, v, s=s: (s * (0.065 + 0.085 * u), -0.055 - 0.05 * v - 0.012 * u), 0.010, "coat", 6, 3))
        for z in (0.19, 0.1, -0.03):
            x = 0.014 + s * 0.042
            at = hit(body, (x, 1, z), (0, -1, 0))
            parts.append(ball("button", (x, at.y + 0.002, z), (0.0085, 0.005, 0.0085), "boots", 6, 3))
        parts.append(box("tab", (s * 0.142, -0.008, 0.503), (0.095, 0.045, 0.012), "coat", 0, (0, s * 0.62, 0)))
    head = head_shape()
    parts.append(head)

    def mouth(z, h):
        return lambda u, v: ((u * 2 - 1) * 0.022, z + 0.0015 * abs(u * 2 - 1) + h * (v - 0.5) * (1.05 - (u * 2 - 1) ** 2))
    parts.append(patch("lipU", head, mouth(0.6715, 0.009), 0.0022, "scrape", 10, 3))
    parts.append(patch("lipL", head, mouth(0.6640, 0.010), 0.003, "scrape", 10, 3))
    for s in (-1, 1):
        parts.append(ball("ear", (s * 0.076, -0.008, 0.728), (0.007, 0.015, 0.025), "skin", 8, 4))
        parts.append(sweep("helix", [(s * (0.079 + 0.004 * math.sin(q)), -0.008 - 0.017 * math.sin(q), 0.728 + 0.027 * math.cos(q))
                                     for q in (k * math.pi / 7 - 0.6 for k in range(9))], 0.0038, "skin", 5))
        y = hit(head, (s * 0.030, 1, 0.745), (0, -1, 0)).y
        parts.append(ball("eye", (s * 0.030, y - 0.0025, 0.745), (0.0135, 0.0075, 0.0065), "white", 10, 4))
        parts.append(ball("iris", (s * 0.030, y + 0.0038, 0.745), (0.0052, 0.0022, 0.0054), "boots", 8, 3))
        for up, r in ((1, 0.0032), (-1, 0.002)):
            parts.append(sweep("lid", [(s * 0.030 + 0.0145 * math.cos(q), y + 0.004 * math.sin(q) - 0.0005, 0.745 + up * 0.0068 * math.sin(q))
                                       for q in (k * math.pi / 4 for k in range(5))], r, "skin", 4))
        parts.append(patch("brow", head, lambda u, v, s=s: (s * (0.012 + 0.036 * u), 0.7635 + 0.005 * math.sin(u * 2.4) + (v - 0.5) * 0.009 * (1.1 - u * 0.8)),
                           0.0035, "hair", 7, 2))
    model("upper", parts)

    cap = [(0.735, 0.07, 0.06, 0, -0.04), (0.755, 0.082, 0.085, 0, -0.022), (0.79, 0.086, 0.1, 0, -0.008), (0.84, 0.081, 0.099, 0, -0.004),
           (0.885, 0.058, 0.073, 0, -0.008), (0.905, 0.022, 0.03, 0, -0.01)]

    def fringe():
        """Locks swept from a side parting over the forehead."""
        locks = []
        for i in range(7):
            x = -0.066 + i * 0.022
            front = math.sqrt(max(0.05, 1 - (x / 0.088) ** 2))
            locks.append(sweep("lock", [(x * 0.55 - 0.012, 0.035 * front, 0.893), (x * 0.85 - 0.004, 0.075 * front, 0.875), (x, 0.097 * front, 0.842),
                                        (x + 0.008, 0.1 * front, 0.812 + 0.004 * (i % 3))], [0.011, 0.017, 0.0155, 0.004], "hair", 5))
        for s in (-1, 1):
            locks.append(sweep("side", [(s * 0.074, 0.02, 0.8), (s * 0.078, 0.022, 0.755), (s * 0.074, 0.022, 0.715)], [0.012, 0.009, 0.002], "hair", 5))
        return join("fringe", locks)

    def strands(rings):
        return folds(loft("h", smooth_rings(rings, 2), "hair", 28), 0.018, 7, 0.9, 0.8)
    model("hair-short", [strands(cap), fringe()])
    model("hair-tied", [strands(cap), fringe(), ball("bun", (0, -0.125, 0.79), (0.038, 0.035, 0.038), "hair")])
    bob = [(0.625, 0.06, 0.035, 0, -0.062), (0.66, 0.084, 0.055, 0, -0.045), (0.73, 0.09, 0.07, 0, -0.035)] + cap[1:]
    model("hair-bob", [strands(bob), fringe()])
    beanie = [(0.775, 0.086, 0.104, 0, -0.002), (0.782, 0.091, 0.109, 0, -0.002), (0.812, 0.091, 0.109, 0, -0.002), (0.818, 0.086, 0.103, 0, -0.002),
              (0.87, 0.075, 0.092, 0, -0.006), (0.915, 0.03, 0.04, 0, -0.012)]
    model("hair-beanie", [loft("h", beanie, "hair", 20),
                          loft("beard", smooth_rings([(0.592, 0.03, 0.03, 0, 0.055), (0.625, 0.056, 0.058, 0, 0.038), (0.665, 0.067, 0.07, 0, 0.02),
                                                      (0.695, 0.073, 0.05, 0, 0.0)]), "white", 16)])
    model("hair-cap", [loft("band", [(0.785, 0.083, 0.102, 0, -0.002), (0.83, 0.084, 0.103, 0, -0.002)], "hair", 20),
                       loft("top", [(0.828, 0.084, 0.103, 0, 0), (0.852, 0.115, 0.13, 0, 0.004), (0.872, 0.11, 0.125, 0, 0.004), (0.882, 0.05, 0.06, 0, 0)],
                            "hair", 22),
                       box("peak", (0, 0.12, 0.787), (0.13, 0.07, 0.008), "boots", 0.003, (-0.35, 0, 0)),
                       box("badge", (0, 0.108, 0.812), (0.024, 0.008, 0.026), "chrome", 0.003)])

    arm = smooth_rings([(0.056, 0.012, 0.016, -0.0, 0), (0.046, 0.034, 0.04, 0, 0), (0.018, 0.053, 0.06, 0, 0), (-0.03, 0.058, 0.064, 0, 0), (-0.1, 0.056, 0.06, 0, 0), (-0.27, 0.048, 0.052, 0, 0.004),
                        (-0.42, 0.045, 0.05, 0, 0.014), (-0.5, 0.05, 0.053, 0, 0.022)], 2)
    palm = smooth_rings([(-0.48, 0.021, 0.026, 0, 0.022), (-0.52, 0.018, 0.034, 0, 0.026), (-0.56, 0.0165, 0.04, 0, 0.03), (-0.588, 0.011, 0.036, 0, 0.032)], 1)
    sleeve = shape(loft("a", arm, "coat", 14),
                   lambda x, y, z: (x * (1 + 0.035 * math.sin(z * 75) * math.exp(-((z + 0.25) / 0.07) ** 2)),
                                    y * (1 + 0.05 * math.sin(z * 75 + x * 20) * math.exp(-((z + 0.25) / 0.07) ** 2)), z))
    parts = [sleeve, loft("h", palm, "skin", 12),
             loft("cuff", [(-0.44, 0.047, 0.052, 0, 0.016), (-0.445, 0.053, 0.057, 0, 0.017), (-0.502, 0.055, 0.058, 0, 0.022), (-0.505, 0.046, 0.05, 0, 0.022)], "coat", 14),
             sweep("thumb", [(0, 0.045, -0.515), (0, 0.07, -0.545), (0, 0.08, -0.575), (0, 0.08, -0.6)], [0.014, 0.0125, 0.0105, 0.006], "skin", 5)]
    for i, length in enumerate((0.066, 0.078, 0.083, 0.074)):
        y = 0.004 + i * 0.0185
        parts.append(sweep("finger", [(0, y, -0.572), (0, y + 0.001, -0.59 - length * 0.35), (0, y + 0.004, -0.588 - length * 0.75), (0, y + 0.007, -0.588 - length)],
                           [0.0098, 0.0092, 0.0084, 0.0045], "skin", 5))
    model("arm", parts)

    def crease(ob):
        """Pressed line down the front and back of the leg, and folds at the knee and ankle."""
        def move(x, y, z):
            y += math.copysign(0.009 * math.exp(-(x / 0.012) ** 2), y)
            k = 1 + 0.022 * math.sin(z * 85 + x * 25) * (math.exp(-((z + 0.42) / 0.07) ** 2) + math.exp(-((z + 0.3) / 0.07) ** 2))
            return (x * k, y * k, z)
        return shape(ob, move)
    model("thigh", [crease(loft("t", smooth_rings([(0.05, 0.07, 0.075, 0, 0), (-0.05, 0.092, 0.095, 0, 0), (-0.25, 0.076, 0.082, 0, 0.004),
                                                   (-0.45, 0.06, 0.066, 0, 0.004)], 3), "trousers", 16))])
    laces = [sweep("lace", [(-0.02, 0.078 + i * 0.02, -0.362 - i * 0.008), (0, 0.082 + i * 0.02, -0.354 - i * 0.008), (0.02, 0.078 + i * 0.02, -0.362 - i * 0.008)], 0.0028, "trim", 4)
             for i in range(3)]
    model("shin", [crease(loft("s", smooth_rings([(0.03, 0.06, 0.064, 0, 0.004), (-0.12, 0.062, 0.068, 0, -0.008), (-0.36, 0.057, 0.066, 0, 0)], 4), "trousers", 16)),
                   loft("ankle", [(-0.28, 0.05, 0.056, 0, 0), (-0.41, 0.047, 0.062, 0, 0.004)], "boots", 10),
                   loft("sole", [(-0.43, 0.049, 0.137, 0, 0.062), (-0.428, 0.052, 0.141, 0, 0.062), (-0.411, 0.052, 0.141, 0, 0.062), (-0.409, 0.047, 0.136, 0, 0.062)],
                        "rubber", 14, 2.5),
                   box("heel", (0, -0.045, -0.421), (0.092, 0.06, 0.018), "rubber"),
                   loft("foot", smooth_rings([(-0.412, 0.047, 0.135, 0, 0.062), (-0.392, 0.047, 0.13, 0, 0.058), (-0.37, 0.042, 0.098, 0, 0.034),
                                              (-0.345, 0.041, 0.064, 0, 0.01), (-0.31, 0.044, 0.056, 0, 0.002)], 1), "boots", 16, 2.3), *laces])


# ---------------------------------------------------------------- the victim's hand, for the inspect screen

def victim_hand():
    parts = [box("palm", (0, 0, 0), (0.085, 0.09, 0.028), "skin", 0.013), tube("wrist", (0, -0.03, 0), (0, -0.1, 0), 0.026, "skin", 14)]
    cuff = loft("cuff", [(0, 0.036, 0.03, 0, 0), (0.1, 0.044, 0.036, 0, 0)], "coat", 20)
    cuff.rotation_euler, cuff.location = (math.pi / 2, 0, 0), (0, -0.07, 0)
    scrapes = []
    for i, length in enumerate((0.066, 0.076, 0.07, 0.054)):
        x = -0.032 + i * 0.0213
        mid = (x, 0.045 + length * 0.55, 0.003)
        tip = (x, 0.045 + length * 0.95, -0.022)
        parts += [tube("f", (x, 0.03, 0.002), mid, 0.0098, "skin", 10), tube("f2", mid, tip, 0.0088, "skin", 10),
                  ball("k", (x, 0.043, 0.006), (0.0105, 0.012, 0.0085), "skin"), ball("j", mid, (0.0102, 0.0102, 0.0102), "skin"),
                  ball("t", tip, (0.0088, 0.0088, 0.0088), "skin")]
        # Dry scrapes on the back of each knuckle.
        for _ in range(3):
            scrapes.append(ball("s", (x + random.uniform(-0.004, 0.004), 0.043 + random.uniform(-0.007, 0.007), 0.0132),
                                (random.uniform(0.002, 0.0035), random.uniform(0.003, 0.006), 0.0018), "scrape", 7, 4))
    parts += [tube("th", (-0.036, -0.025, -0.002), (-0.066, 0.012, -0.006), 0.0115, "skin", 10), ball("tj", (-0.066, 0.012, -0.006), (0.0115,) * 3, "skin"),
              tube("th2", (-0.066, 0.012, -0.006), (-0.07, 0.042, -0.012), 0.0102, "skin", 10), ball("tt", (-0.07, 0.042, -0.012), (0.0102,) * 3, "skin")]
    # Melt the separate pieces into one skin.
    skin = join("skin", parts)
    for kind, settings in (("REMESH", {"mode": "VOXEL", "voxel_size": 0.0026, "use_smooth_shade": True}),
                           ("SMOOTH", {"factor": 0.5, "iterations": 7}), ("DECIMATE", {"ratio": 0.3})):
        m = skin.modifiers.new(kind, kind)
        for key, value in settings.items():
            setattr(m, key, value)
        apply(skin)
    model("hand", [skin, cuff, *scrapes])


# ---------------------------------------------------------------- saloon car, 4.5 m long

def lerp_table(table, y):
    for (y0, v0), (y1, v1) in zip(table, table[1:]):
        if y <= y1:
            t = (y - y0) / (y1 - y0)
            t = t * t * (3 - 2 * t)
            return v0 + (v1 - v0) * t
    return table[-1][1]


def shell(name, stations, material):
    """Skin over cross sections. Each station is (y, [(x, z), ...]) for one half; it is mirrored."""
    verts, faces = [], []
    n = len(stations[0][1]) * 2
    for y, half in stations:
        pts = [(x, y, z) for x, z in half] + [(-x, y, z) for x, z in reversed(half)]
        verts += pts
    for r in range(len(stations) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    faces += [tuple(range(n)), tuple(range((len(stations) - 1) * n, len(stations) * n))]
    return mesh(name, verts, faces, material)


AXLES = (1.36, -1.32)
WHEEL_R = 0.33


def car():
    top = [(-2.26, 0.62), (-2.2, 0.86), (-2.0, 0.95), (-1.35, 0.97), (0.75, 0.95), (1.15, 0.92), (1.9, 0.8), (2.15, 0.68), (2.26, 0.5)]
    half = [(-2.26, 0.76), (-2.1, 0.84), (-1.4, 0.89), (0.2, 0.9), (1.4, 0.88), (2.05, 0.82), (2.26, 0.68)]
    stations = []
    steps = 64
    for i in range(steps + 1):
        y = -2.26 + 4.52 * i / steps
        h, w = lerp_table(top, y), lerp_table(half, y)
        low = 0.2 + 0.1 * max(0, abs(y) - 1.9) / 0.36
        mid = low + (h - low) * 0.55
        stations.append((y, [(w * 0.8, low), (w * 0.955, low + 0.03), (w * 0.985, low + 0.12), (w, mid), (w * 0.995, mid + 0.04), (w * 0.965, h - 0.075),
                             (w * 0.925, h - 0.028), (w * 0.84, h - 0.004), (w * 0.45, h + 0.012), (0.0, h + 0.016)]))
    body = shell("body", stations, "paint")
    body.data.materials.append(mat("trim"))
    for axle in AXLES:
        for side in (-1, 1):
            cut = wheel_shape("cut", 0.395, 0.6, "trim", 32, side * 0.86)
            cut.location = (0, axle, WHEEL_R)
            m = body.modifiers.new("arch", "BOOLEAN")
            m.object, m.operation, m.solver = cut, "DIFFERENCE", "EXACT"
            apply(body)
            bpy.data.objects.remove(cut)
    parts = [body]

    roof = [(-1.62, 0.95), (-1.0, 1.33), (-0.6, 1.415), (0.0, 1.43), (0.35, 1.38), (1.08, 0.94)]
    cabin = []
    steps = 54
    for i in range(steps + 1):
        y = -1.62 + 2.7 * i / steps
        # Straight screens, soft roof.
        h = next(a + (b - a) * (y - y0) / (y1 - y0) for (y0, a), (y1, b) in zip(roof, roof[1:]) if y <= y1 + 1e-6)
        base = lerp_table(half, y) * 0.93
        t = (h - 0.9) / 0.53
        cabin.append((y, [(base, 0.88), (base - 0.02, 0.93), (base - 0.13 * t - 0.02, 0.93 + (h - 0.93) * 0.5), (base - 0.235 * t - 0.02, h - 0.055 * t),
                          (base - 0.29 * t - 0.02, h - 0.014 * t), (base * 0.45, h + 0.012 * t), (0.0, h + 0.016 * t)]))
    glasshouse = shell("cabin", cabin, "paint")
    glasshouse.data.materials.append(mat("glass"))
    for p in glasshouse.data.polygons:
        c = p.center
        slope = abs(p.normal.z)
        side_window = abs(p.normal.x) > 0.6 and c.z > 0.93 and -1.12 < c.y < 0.62 and not -0.31 < c.y < -0.2
        rear = -1.55 < c.y < -1.02 and abs(p.normal.x) < 0.55 and abs(c.x) < 0.6
        front = 0.42 < c.y < 1.02 and abs(p.normal.x) < 0.55 and abs(c.x) < 0.62
        if side_window or ((rear or front) and slope > 0.2):
            p.material_index = 1
    parts.append(glasshouse)

    for side in (-1, 1):
        parts += [
            box("lamp", (side * 0.6, 2.17, 0.62), (0.32, 0.1, 0.12), "headlight", 0.025, (-0.35, 0, -side * 0.22)),
            box("tail", (side * 0.62, -2.21, 0.74), (0.3, 0.07, 0.11), "taillight", 0.02, (0.12, 0, side * 0.2)),
            box("mirror", (side * 0.97, 0.62, 0.99), (0.17, 0.09, 0.11), "paint", 0.03),
            box("sill", (side * 0.86, 0.02, 0.23), (0.07, 1.95, 0.09), "trim", 0.02),
            box("handle1", (side * 0.905, 0.02, 0.79), (0.02, 0.17, 0.025), "chrome", 0.006),
            box("handle2", (side * 0.905, -0.92, 0.79), (0.02, 0.17, 0.025), "chrome", 0.006),
        ]
    parts += [
        box("grille", (0, 2.235, 0.57), (0.74, 0.06, 0.15), "trim", 0.02), box("grilleBar", (0, 2.262, 0.57), (0.7, 0.02, 0.018), "chrome", 0.005),
        box("bumperF", (0, 2.2, 0.33), (1.52, 0.14, 0.17), "trim", 0.05), box("bumperR", (0, -2.21, 0.36), (1.56, 0.14, 0.2), "trim", 0.05),
        box("plateF", (0, 2.275, 0.38), (0.5, 0.012, 0.11), "white", 0.004), box("plateR", (0, -2.262, 0.68), (0.5, 0.012, 0.11), "white", 0.004),
        box("floor", (0, 0, 0.3), (1.35, 3.9, 0.14), "trim"),
    ]
    bpy.context.view_layer.update()

    def along(points, axis, r, material, on=body):
        """A thin line that follows the bodywork."""
        found = []
        for q in points:
            origin, way = ((q[0], q[1], 3), (0, 0, -1)) if axis == "z" else ((math.copysign(3, q[0]), q[1], q[2]), (-math.copysign(1, q[0]), 0, 0))
            at = hit(on, origin, way)
            if at:
                found.append(at)
        return sweep("line", found, r, material, 4)

    # Bonnet and boot lids.
    parts.append(along([(-0.72 + 1.44 * i / 10, 1.98, 0) for i in range(11)], "z", 0.006, "trim"))
    parts.append(along([(-0.7 + 1.4 * i / 10, -2.02, 0) for i in range(11)], "z", 0.006, "trim"))
    for side in (-1, 1):
        parts.append(along([(side * (0.74 - 0.02 * i / 8), 1.12 + 0.86 * i / 8, 0) for i in range(9)], "z", 0.006, "trim"))
        parts.append(along([(side * 0.36, 1.2 + 0.7 * i / 6, 0) for i in range(7)], "z", 0.01, "paint"))
        # Door edges, front to back, and the trim line along the side.
        for y in (0.72, -0.25, -1.02):
            low = 0.28 if y > -1 else 0.72
            parts.append(along([(side, y, low + (0.9 - low) * i / 8) for i in range(9)], "x", 0.006, "trim"))
        parts.append(along([(side, 0.85 - 1.65 * i / 10, 0.55) for i in range(11)], "x", 0.014, "trim"))
        parts.append(along([(side, 1.0 - 2.4 * i / 16, 0.945) for i in range(17)], "x", 0.009, "chrome", glasshouse))
        for axle in AXLES:
            lip = []
            for k in range(17):
                q = math.pi * (k / 16 * 1.12 - 0.06)
                y, z = axle + 0.405 * math.cos(q), WHEEL_R + 0.405 * math.sin(q)
                lip.append((side * (lerp_table(half, y) * 0.99), y, z))
            parts.append(sweep("arch", lip, 0.02, "paint", 6))
        parts += [
            tube("mirrorArm", (side * 0.84, 0.64, 0.95), (side * 0.95, 0.62, 0.98), 0.018, "trim", 6),
            box("mirrorGlass", (side * 0.975, 0.573, 0.99), (0.135, 0.006, 0.08), "chrome", 0.002),
            sweep("lampRim", [(side * 0.6 + 0.165 * math.cos(q), 2.215 - side * math.cos(q) * 0.036, 0.62 + 0.066 * math.sin(q))
                              for q in (2 * math.pi * k / 16 for k in range(16))], 0.009, "chrome", 5, True),
            box("fog", (side * 0.58, 2.265, 0.36), (0.16, 0.02, 0.055), "headlight", 0.008),
            box("reverse", (side * 0.41, -2.255, 0.74), (0.09, 0.03, 0.09), "white", 0.008),
            tube("exhaust", (side * 0.5, -2.05, 0.23), (side * 0.5, -2.33, 0.23), 0.036, "chrome", 12),
            tube("exhaustIn", (side * 0.5, -2.3, 0.23), (side * 0.5, -2.333, 0.23), 0.027, "rubber", 10),
            sweep("wiper", [(side * 0.5 - 0.08, 1.07, 0.965), (side * 0.36 - 0.08, 0.88, 1.085), (side * 0.1 - 0.08, 0.79, 1.14)], [0.011, 0.008, 0.005], "trim", 5),
            box("seat", (side * 0.36, -0.12, 1.02), (0.46, 0.12, 0.4), "trousers", 0.04, (0.15, 0, 0)),
            box("headrest", (side * 0.36, -0.17, 1.26), (0.24, 0.08, 0.13), "trousers", 0.03),
            box("bumperTrim", (side * 0.35, 2.272, 0.4), (0.68, 0.012, 0.014), "chrome"),
        ]
    parts += [box("bench", (0, -0.98, 1.0), (1.1, 0.14, 0.3), "trousers", 0.04, (0.2, 0, 0)), box("dash", (0, 0.72, 0.985), (1.3, 0.24, 0.07), "trim", 0.02),
              sweep("steering", [(-0.36 + 0.17 * math.cos(q), 0.42 + 0.06 * math.sin(q), 1.04 + 0.15 * math.sin(q)) for q in (2 * math.pi * k / 16 for k in range(16))],
                    0.012, "rubber", 5, True), box("bumperTrimR", (0, -2.284, 0.42), (1.4, 0.012, 0.016), "chrome"),
              tube("aerial", (0.62, -1.75, 0.95), (0.66, -1.95, 1.6), 0.005, "chrome", 4)]
    parts += [box("slat", (-0.33 + i * 0.066, 2.264, 0.57), (0.012, 0.014, 0.13), "chrome") for i in range(11)]
    for i in range(7):
        if i != 3:
            parts += [box("letter", (-0.19 + i * 0.063, 2.283, 0.38), (0.034, 0.004, 0.065), "trim"), box("letterR", (-0.19 + i * 0.063, -2.27, 0.68), (0.034, 0.004, 0.065), "trim")]
    model("car", parts)
    # Blocks of tread stand on a slightly smaller tyre, so the wheel keeps its size.
    rim = [wheel_shape("tyre", WHEEL_R - 0.006, 0.215, "rubber")]
    for k in range(26):
        a = 2 * math.pi * k / 26
        r = WHEEL_R - 0.006
        rim.append(box("tread", ((0.04 if k % 2 else -0.04), -r * math.sin(a), r * math.cos(a)), (0.075, 0.05, 0.011), "rubber", 0.0, (a, 0, 0)))
    for side in (-1, 1):
        rim.append(sweep("rim", [(side * 0.108, 0.2 * math.cos(q), 0.2 * math.sin(q)) for q in (2 * math.pi * k / 22 for k in range(22))], 0.014, "chrome", 4, True))
        for k in range(8):
            a = 2 * math.pi * k / 8
            rim.append(box("spoke", (side * 0.112, -0.115 * math.sin(a), 0.115 * math.cos(a)), (0.016, 0.03, 0.17), "chrome", 0.0, (a, 0, 0)))
        rim.append(ball("hub", (side * 0.112, 0, 0), (0.016, 0.045, 0.045), "chrome", 10, 4))
    model("wheel", rim)


# ---------------------------------------------------------------- harbour kit

def harbour():
    # Shipping container, 6.1 m, long side along Y.
    verts, faces = [], []
    length, w, h, depth, pitch = 6.06, 1.2, 2.59, 0.035, 0.28
    n = int(length / pitch)
    for side in (-1, 1):
        prof = []
        for i in range(n):
            y = -length / 2 + i * length / n
            prof += [(side * w, y), (side * w, y + pitch * 0.4), (side * (w - depth), y + pitch * 0.5), (side * (w - depth), y + pitch * 0.9)]
        prof.append((side * w, length / 2))
        s = len(verts)
        for x, y in prof:
            verts += [(x, y, 0.12), (x, y, h - 0.1)]
        for i in range(len(prof) - 1):
            faces.append((s + 2 * i, s + 2 * i + 2, s + 2 * i + 3, s + 2 * i + 1))
    parts = [mesh("sides", verts, faces, "paint", smooth=False), box("core", (0, 0, h / 2), (2 * w - 0.1, length - 0.06, h - 0.12), "paint")]
    for sx in (-1, 1):
        parts += [box("rail", (sx * w, 0, 0.08), (0.08, length, 0.16), "paint", 0.01), box("railT", (sx * w, 0, h - 0.05), (0.08, length, 0.1), "paint", 0.01)]
        for sy in (-1, 1):
            parts.append(box("post", (sx * (w - 0.02), sy * (length / 2 - 0.03), h / 2), (0.12, 0.12, h), "paint", 0.01))
        for bar in (0.35, 0.8):
            parts.append(tube("lock", (sx * bar, length / 2 + 0.02, 0.15), (sx * bar, length / 2 + 0.02, h - 0.12), 0.02, "steel"))
    model("container", parts)

    # Warehouse gable, 20 x 12 x 7 m, front towards +Y.
    parts = [box("walls", (0, 0, 2.6), (20, 12, 5.2), "wall")]
    parts.append(mesh("gable", [(-10, -6, 5.2), (10, -6, 5.2), (-10, 6, 5.2), (10, 6, 5.2), (-10, 0, 7.4), (10, 0, 7.4)],
                      [(0, 2, 4), (1, 5, 3), (0, 1, 3, 2), (0, 4, 5, 1), (2, 3, 5, 4)], "wall", smooth=False))
    for s in (-1, 1):
        parts.append(box("roof", (0, s * 3.05, 6.38), (20.8, 6.75, 0.14), "roof", 0.0, (-s * math.atan(2.2 / 6), 0, 0)))
        for i in range(21):
            parts.append(box("rib", (-10.2 + i * 1.02, s * 3.05, 6.47), (0.07, 6.7, 0.09), "roof", 0.0, (-s * math.atan(2.2 / 6), 0, 0)))
    for x in (-6, 0, 6):
        parts += [box("door", (x, 6.02, 1.8), (3.4, 0.12, 3.6), "steel"), box("frame", (x, 6.05, 3.72), (3.9, 0.22, 0.2), "roof")]
        parts += [box("slat", (x, 6.1, 0.3 + i * 0.3), (3.4, 0.03, 0.04), "roof") for i in range(12)]
    for x in (-3, 3, -9, 9):
        parts += [box("win", (x, 6.02, 3.6), (1.3, 0.08, 1.0), "glass"), box("sill", (x, 6.1, 3.06), (1.5, 0.2, 0.08), "roof")]
        parts.append(box("pier", (x, 6.03, 1.5), (0.35, 0.1, 3.0), "wall"))
    for s in (-1, 1):
        parts.append(tube("pipe", (s * 9.8, 6.1, 0), (s * 9.8, 6.1, 5.2), 0.07, "steel"))
    model("warehouse", parts)

    # Quay crane, 34 m, boom towards +Y.
    parts = []
    for x in (-6, 6):
        for y in (-5, 5):
            parts.append(box("leg", (x, y, 11), (0.9, 0.9, 22), "rust"))
        parts += [box("beam", (x, 0, 8), (0.7, 10, 0.8), "rust"), tube("brace", (x, -5, 8), (x, 5, 21), 0.25, "rust")]
    parts += [box("top", (s, 0, 22), (0.9, 12, 1), "rust") for s in (-6, 6)] + [box("cross", (0, y, 21.5), (12, 0.8, 0.9), "rust") for y in (-5, 5)]
    for x in (-1.6, 1.6):
        parts += [box("boom", (x, 9, 23.4), (0.5, 44, 1.1), "rust"), tube("stay", (x * 0.4, -3, 34), (x, 28, 24), 0.12, "steel"),
                  tube("stay2", (x * 0.4, -3, 34), (x, 13, 24), 0.12, "steel"), tube("stay3", (x * 0.4, -3, 34), (x, -12, 24), 0.12, "steel"),
                  tube("mast", (x * 2, -3, 22), (x * 0.4, -3, 34), 0.3, "rust")]
    parts += [box("tie", (0, -12 + i * 4.2, 23.4), (3.2, 0.25, 0.5), "rust") for i in range(11)]
    parts += [box("house", (0, -9, 25), (3.6, 5, 2.6), "cabin"), box("cab", (0, 14, 21.8), (2, 2.4, 2.2), "glass")]
    model("crane", parts)

    # Small trawler, 11 m, bow towards +Y. Its waterline is at 0.
    st = []
    for i in range(25):
        t = i / 24
        y = -5.5 + 11 * t
        w = 1.75 * (1 - max(0, (t - 0.45) / 0.55) ** 2.2) * (0.86 + 0.14 * min(1, t * 5)) + 0.04
        deck = 0.85 + 1.0 * max(0, (t - 0.35) / 0.65) ** 2
        st.append((y, [(0.02, -0.7), (w * 0.45, -0.6), (w * 0.86, -0.1), (w * 0.97, deck * 0.5), (w, deck), (w * 0.93, deck), (w * 0.91, deck - 0.38), (0, deck - 0.36)]))
    parts = [shell("hull", st, "hull"), box("house", (0, -1.7, 1.55), (1.9, 2.5, 2.1), "cabin", 0.06), box("roofy", (0, -1.7, 2.66), (2.2, 2.9, 0.12), "hull", 0.03),
             box("glassF", (0, -0.43, 1.95), (1.6, 0.06, 0.6), "glass"), box("glassS", (0, -1.7, 1.95), (1.94, 1.8, 0.6), "glass"),
             tube("mast", (0, -2.2, 2.6), (0, -2.2, 6.2), 0.06, "steel"), tube("boom", (0, -2.2, 3), (0, 2.6, 4.6), 0.05, "steel"),
             tube("gallowsL", (-1.2, -4.7, 0.5), (-1.2, -4.7, 2.8), 0.07, "rust"), tube("gallowsR", (1.2, -4.7, 0.5), (1.2, -4.7, 2.8), 0.07, "rust"),
             tube("gallowsT", (-1.2, -4.7, 2.8), (1.2, -4.7, 2.8), 0.07, "rust"), wheel_shape("winch", 0.34, 1.1, "rust", 16)]
    parts[-1].location = (0, 0.6, 0.95)
    for i in range(4):
        parts.append(box("crate", (-0.6 + 0.62 * (i % 3), 1.9 + 0.5 * (i // 3), 0.78 + 0.05 * i), (0.55, 0.42, 0.3), "cabin", 0.02))
    model("boat", parts)

    # Street lamp, 7 m, arm towards +Y.
    model("lamp", [loft("post", [(0, 0.13, 0.13, 0, 0), (0.7, 0.13, 0.13, 0, 0), (0.75, 0.075, 0.075, 0, 0), (6.8, 0.05, 0.05, 0, 0)], "steel", 10),
                   tube("arm", (0, 0, 6.75), (0, 1.5, 7.05), 0.04, "steel"), box("head", (0, 1.75, 7.05), (0.26, 0.7, 0.13), "steel", 0.03),
                   box("bulb", (0, 1.8, 6.975), (0.18, 0.5, 0.03), "headlight")])
    model("bollard", [loft("b", [(0, 0.17, 0.17, 0, 0), (0.08, 0.17, 0.17, 0, 0), (0.12, 0.11, 0.11, 0, 0), (0.5, 0.11, 0.11, 0, 0), (0.56, 0.19, 0.19, 0, 0),
                                 (0.66, 0.19, 0.19, 0, 0), (0.72, 0.1, 0.1, 0, 0)], "steel", 14)])
    # Tide gauge hut, 2.6 m wide, door towards +Y.
    model("hut", [box("w", (0, 0, 1.25), (2.6, 2.2, 2.5), "cabin", 0.02), box("r", (0, 0, 2.56), (3, 2.6, 0.12), "roof", 0.02), box("d", (0.5, 1.11, 1.05), (0.9, 0.05, 2.05), "hull", 0.01),
                  box("win", (-0.6, 1.11, 1.5), (0.8, 0.04, 0.7), "glass"), tube("pole", (-1.1, -0.9, 2.5), (-1.1, -0.9, 5.2), 0.03, "steel"),
                  box("vane", (-1.1, -0.75, 5.1), (0.03, 0.5, 0.15), "steel")])


person()
victim_hand()
car()
harbour()

# Spread the models out only for the preview; every model is exported at the origin.
if "--preview" in sys.argv:
    out = os.path.join(ROOT, "blender", "preview")
    os.makedirs(out, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = True
    scene.display.shading.show_shadows = True
    for m in MATS.values():
        m.diffuse_color = (*PREVIEW_COLOURS.get(m.name, (0.5, 0.5, 0.5)), 1)
    scene.render.resolution_x, scene.render.resolution_y = 640, 420
    camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.clip_end = 500

    def shoot(name, obs, direction, zoom=1.0):
        for ob in MODELS:
            ob.hide_render = ob not in obs
        pts = [ob.matrix_world @ Vector(c) for ob in obs for c in ob.bound_box]
        lo, hi = Vector(map(min, zip(*pts))), Vector(map(max, zip(*pts)))
        mid, size = (lo + hi) / 2, (hi - lo).length
        d = Vector(direction).normalized()
        camera.location = mid + d * size * 1.25 / zoom
        camera.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)

    by = {o.name: o for o in MODELS}
    copies = []

    def put(name, at):
        c = by[name].copy()
        c.location = at
        bpy.context.collection.objects.link(c)
        MODELS.append(c)
        copies.append(c)
        return c

    people = []
    for i, hair in enumerate(("hair-tied", "hair-bob", "hair-beanie", "hair-cap")):
        x = i * 0.8
        people += [put("upper", (x, 0, 0.86)), put(hair, (x, 0, 0.86)), put("arm", (x - 0.225, 0, 1.3)), put("arm", (x + 0.225, 0, 1.3))]
        for s in (-0.1, 0.1):
            people += [put("thigh", (x + s, 0, 0.86)), put("shin", (x + s, 0, 0.43))]
    shoot("people", people, (0.5, 2, 0.25), 1.3)
    shoot("faces", [p for p in people if "upper" in p.name or "hair" in p.name], (0.4, 2, 0.15), 1.5)
    shoot("person", people[:8], (0.7, 2, 0.2), 0.85)
    shoot("face", people[:2], (0.55, 2, 0.1), 1.6)
    camera.data.lens = 160
    camera.location = Vector((0.45, 1.9, 1.66))
    camera.rotation_euler = (Vector((0, 0, 1.6)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.render.render(write_still=True)
    camera.data.lens = 50
    wheels = [put("wheel", (s * 0.78, a, WHEEL_R)) for s in (-1, 1) for a in AXLES]
    shoot("car-front", [by["car"], *wheels], (1.4, 1.6, 0.6), 0.95)
    shoot("car-back", [by["car"], *wheels], (-1.3, -1.8, 0.5), 0.95)
    for name in ("hand", "container", "warehouse", "crane", "boat", "hut"):
        shoot(name, [by[name]], (1.2, 1.4, 0.9), 1.3)
    for c in copies:
        MODELS.remove(c)
        bpy.data.objects.remove(c)

bpy.ops.object.select_all(action="DESELECT")
total = 0
for ob in MODELS:
    ob.hide_render = False
    ob.select_set(True)
    ob.data.calc_loop_triangles()
    total += len(ob.data.loop_triangles)
    print(f"MODEL {ob.name}: {len(ob.data.loop_triangles)} triangles")
path = os.path.join(ROOT, "public", "assets", "models", "harbour.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False, export_yup=True)
print(f"TOTAL {total} triangles, {os.path.getsize(path) // 1024} KB")
