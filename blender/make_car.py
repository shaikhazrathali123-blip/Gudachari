"""Builds the four-door saloon from code and exports public/assets/models/car.glb.

Run from the project folder:
  blender --background --python blender/make_car.py
Add  -- --preview front back side ...  to also render pictures into blender/preview (car-front.png and so on).

The whole body is one smooth mathematical shape, `skin`. Every panel is a grid laid on that shape, with its edges
turned inwards, so the gaps between the panels are real and the reflections run on from one panel to the next.

Blender's +Y is the front of the car, which becomes -Z (north) in the game. Heights start at the road.
Material names matter: the game picks colours and materials by name.
Models: car, carLight (few triangles), lampCover (over the broken headlight), wheel (outer face towards +X), lightbar, police.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AXLES = (1.36, -1.32)
WHEEL_R = 0.33
ARCH_R = 0.388
bpy.ops.wm.read_factory_settings(use_empty=True)

COLOURS = {
    "paint": (0.025, 0.05, 0.085), "glass": (0.02, 0.03, 0.035), "lens": (0.8, 0.85, 0.9), "redlens": (0.35, 0.005, 0.005), "trim": (0.012, 0.013, 0.014),
    "gap": (0.004, 0.004, 0.004), "chrome": (0.75, 0.77, 0.8), "headlight": (1, 0.95, 0.85), "taillight": (0.9, 0.03, 0.02), "white": (0.8, 0.8, 0.78),
    "yellow": (0.85, 0.6, 0.02), "ink": (0.01, 0.01, 0.012), "seat": (0.05, 0.048, 0.05), "lining": (0.02, 0.022, 0.025), "rubber": (0.014, 0.014, 0.015), "alloy": (0.42, 0.44, 0.46),
    "disc": (0.3, 0.3, 0.31), "blue": (0.02, 0.08, 0.9), "bluelens": (0.01, 0.06, 0.6), "amber": (0.8, 0.25, 0.01),
}
MATS = {}


def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"].inputs
        b["Base Color"].default_value = (*COLOURS[name], 1)
        b["Roughness"].default_value = {"paint": 0.3, "chrome": 0.12, "alloy": 0.3, "disc": 0.3, "glass": 0.03, "lens": 0.03, "redlens": 0.05, "bluelens": 0.05}.get(name, 0.55)
        if name in ("chrome", "alloy", "disc"):
            b["Metallic"].default_value = 1
        if name == "paint":
            b["Metallic"].default_value = 0.3
            b["Coat Weight"].default_value = 1
        if name in ("glass", "lens", "redlens", "bluelens"):
            b["Alpha"].default_value = {"glass": 0.55, "lens": 0.12, "redlens": 0.6, "bluelens": 0.55}[name]
        if name in ("headlight", "taillight", "blue"):
            b["Emission Color"].default_value = (*COLOURS[name], 1)
            b["Emission Strength"].default_value = 0.8
        MATS[name] = m
    return MATS[name]


# ---------------------------------------------------------------- the shape of the body

def curve(points):
    """A smooth line through (x, value) points that never overshoots them. Works on whole arrays."""
    x, y = (np.array(c, float) for c in zip(*sorted(points)))
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.concatenate(([d[0]], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(d[:-1] + d[1:] == 0, 1, d[:-1] + d[1:]), 0), [d[-1]]))
    at = np.linspace(x[0], x[-1], 4000)
    i = np.clip(np.searchsorted(x, at) - 1, 0, len(h) - 1)
    t = (at - x[i]) / h[i]
    v = y[i] * (1 + 2 * t) * (1 - t) ** 2 + y[i + 1] * t * t * (3 - 2 * t) + h[i] * (m[i] * t * (1 - t) ** 2 - m[i + 1] * t * t * (1 - t))
    return lambda q: np.interp(q, at, v)


def smax(a, b, k):
    """The larger of two, with a soft change from one to the other."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k / 4


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


TOP = curve([(-2.4, 0.985), (-2.27, 1.0), (-2.15, 1.022), (-1.7, 1.02), (-1.0, 0.99), (0, 0.965), (0.9, 0.955), (1.2, 0.938), (1.6, 0.885), (1.95, 0.81), (2.15, 0.745), (2.3, 0.68)])
HALF = curve([(-2.4, 0.83), (-2.0, 0.872), (-1.4, 0.9), (-0.5, 0.902), (0.5, 0.902), (1.4, 0.9), (2.0, 0.865), (2.4, 0.81)])
# How far the side stands in, by height above the crease that runs through the door handles.
SIDE = curve([(-0.7, 0.09), (-0.62, 0.05), (-0.565, 0.02), (-0.5, 0.018), (-0.42, 0.03), (-0.27, 0.012), (-0.15, 0.011), (-0.06, 0.019), (-0.02, 0.013), (0, 0.001), (0.02, 0.006),
              (0.07, 0.022), (0.14, 0.052), (0.2, 0.09), (0.4, 0.25)])
NOSE = curve([(0.1, 2.12), (0.17, 2.2), (0.24, 2.245), (0.33, 2.262), (0.44, 2.268), (0.53, 2.262), (0.62, 2.238), (0.7, 2.205), (0.8, 2.15), (1.2, 1.9)])
TAIL = curve([(0.1, 2.12), (0.2, 2.2), (0.3, 2.245), (0.42, 2.268), (0.56, 2.264), (0.63, 2.25), (0.67, 2.225), (0.8, 2.212), (0.92, 2.222), (0.99, 2.24), (1.04, 2.23), (1.4, 2.0)])
ROOF = curve([(1.2, 1.2), (0.6, 1.355), (0.3, 1.405), (0, 1.436), (-0.3, 1.442), (-0.6, 1.43), (-1.0, 1.385), (-1.4, 1.3), (-2, 1.1)])


def crease(y):
    return 0.805 - 0.028 * y


def body(x, y, z):
    ax = np.abs(x)
    side = ax - HALF(y) + SIDE(z - crease(y))
    for a in AXLES:
        r = np.hypot(y - a, z - WHEEL_R)
        side = side - 0.012 * np.exp(-(((r - ARCH_R) / 0.045) ** 2)) * step(0.15, 0.4, z)
    top = z - TOP(y) + 0.062 * (x / 0.9) ** 2 - 0.012 * step(0.5, 0.4, ax - 0.06 * (y - 1.6)) * step(0.95, 1.7, y)
    front = y - NOSE(z) + 0.12 * (ax / 0.8) ** 2.4
    back = -y - TAIL(z) + 0.1 * (ax / 0.8) ** 2.6
    return smax(smax(side, top, 0.085), smax(front, back, 0.1), 0.2)


def cabin(x, y, z):
    ax, up = np.abs(x), np.maximum(z - 0.95, 0)
    side = 0.92 * (ax - (0.825 - 0.33 * up - 0.3 * up * np.abs(up)) + 0.05 * ((y + 0.35) / 1.3) ** 2)
    front = 0.52 * (y - (1.13 - 1.78 * up - 0.25 * up * up) + 0.2 * (ax / 0.7) ** 2)
    back = 0.5 * (-y - (1.78 - 1.62 * up - 0.5 * up * up) + 0.13 * (ax / 0.7) ** 2)
    roof = z - ROOF(y) + 0.05 * (ax / 0.6) ** 2
    # Only the part above the doors counts.
    return np.maximum(smax(smax(side, roof, 0.1), smax(front, back, 0.05), 0.06), 0.88 - z)


def skin(p):
    """Below zero inside the car, above zero outside."""
    x, y, z = p.T
    return -smax(-body(x, y, z), -cabin(x, y, z), 0.035)


def slope(p, e=0.0015):
    g = np.empty_like(p)
    for i in range(3):
        d = np.zeros(3)
        d[i] = e
        g[:, i] = (skin(p + d) - skin(p - d)) / (2 * e)
    return g


def settle(p, lift=0.0, level=False, rounds=14):
    """Moves points onto the body. With level, they keep their height."""
    p = p.copy()
    for _ in range(rounds):
        g = slope(p)
        if level:
            g[:, 2] = 0
        p -= (np.clip(skin(p), -0.08, 0.08) / np.maximum((g * g).sum(1), 0.05))[:, None] * g
    n = slope(p)
    n /= np.linalg.norm(n, axis=1)[:, None]
    return p + n * lift, n


def pts(x, y, z):
    x, y, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float))
    return np.stack([x.ravel(), y.ravel(), z.ravel()], 1)


def ends(way):
    """Distances along the front (1) or back (-1) of the car, from the middle, round the corner and along the side."""
    a = np.linspace(0, math.radians(110), 400)
    base = pts(np.sin(a), way * (1.0 + np.cos(a)), 0.45)
    p, _ = settle(base, level=True, rounds=40)
    s = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))))
    p[0, 0] = 0

    def at(s_, z):
        q = pts(np.interp(s_, s, p[:, 0]), np.interp(s_, s, p[:, 1]), z)
        return settle(q, level=True)[0]

    def at_y(y):
        return np.interp(-way * np.asarray(y, float), -way * p[:, 1], s)
    return at, at_y


nose, nose_y = ends(1)
tail, tail_y = ends(-1)


def side(y, z):
    q, _ = settle(pts(0.93 - 0.42 * np.maximum(0, np.asarray(z, float) - 0.93), y, z), level=True)
    return q


def arch_y(axle, z, way):
    """Where the edge of a wheel arch is at a height. way 1 is the edge towards the front."""
    return AXLES[axle] + way * np.sqrt(np.maximum(0, ARCH_R ** 2 - (np.asarray(z, float) - WHEEL_R) ** 2))


# ---------------------------------------------------------------- making meshes

FINE = 1.0   # Lower for the model with few triangles.
DENSE = 0.6  # How finely panels are divided.
parts = []


def few(n):
    return max(1, round(n * FINE))


def add(verts, faces, material, normals=None, smooth=True, mirror=False, name="part"):
    """A mesh from points and faces. Faces are turned to match the normals when there are any."""
    verts = np.asarray(verts, float)
    for flip in ((1, -1) if mirror else (1,)):
        v = verts * (flip, 1, 1)
        n = None if normals is None else np.asarray(normals) * (flip, 1, 1)
        f = [tuple(q) if flip == 1 else tuple(reversed(q)) for q in faces]
        if n is not None:
            out = []
            for q in f:
                w = np.zeros(3)
                for i in range(1, len(q) - 1):
                    w += np.cross(v[q[i]] - v[q[0]], v[q[i + 1]] - v[q[0]])
                if np.linalg.norm(w) > 1e-10:
                    out.append(q if w @ n[list(q)].sum(0) > 0 else tuple(reversed(q)))
            f = out
        me = bpy.data.meshes.new(name)
        me.from_pydata(v.tolist(), [], f)
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        me.materials.append(mat(material))
        me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
        if n is not None:
            me.normals_split_custom_set_from_vertices(n.tolist())
        parts.append(ob)
    return parts[-1]


def grid(nu, nv):
    return [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1) for i in range(nu) for j in range(nv)]


GAP = 0.0033


def panel(material, place, nu, nv, edges="", lift=0.0, deep=0.018, edge="gap", mirror=True, us=None, vs=None, wide=GAP):
    """One panel. place(u, v) gives points near the body; u and v run from 0 to 1.
    edges names the sides that turn inwards: l and r where u is 0 and 1, b and t where v is 0 and 1."""
    us = np.linspace(0, 1, few(nu * DENSE) + 1) if us is None else np.asarray(us)
    vs = np.linspace(0, 1, few(nv * DENSE) + 1) if vs is None else np.asarray(vs)
    nu, nv = len(us) - 1, len(vs) - 1
    u, v = (a.ravel() for a in np.meshgrid(us, vs, indexing="ij"))
    p, n = settle(place(u, v), lift)
    if mirror:
        # Panels that meet in the middle of the car meet exactly.
        p[np.abs(p[:, 0]) < 1e-3, 0] = 0
    P, N = p.reshape(nu + 1, nv + 1, 3), n.reshape(nu + 1, nv + 1, 3)
    strips = []
    for name, line, inner in (("l", (0, slice(None)), (1, slice(None))), ("r", (nu, slice(None)), (nu - 1, slice(None))),
                              ("b", (slice(None), 0), (slice(None), 1)), ("t", (slice(None), nv), (slice(None), nv - 1))):
        if name not in edges:
            continue
        e, m = P[line].copy(), N[line]
        along = np.gradient(e, axis=0)
        out = np.cross(along, m)
        out /= np.maximum(np.linalg.norm(out, axis=1), 1e-9)[:, None]
        middle = len(e) // 2
        if ((e - P[inner])[middle] @ out[middle]) < 0:
            out = -out
        strips.append((line, e, m, out))
    for line, e, m, out in strips:
        P[line] = P[line] - out * wide
    add(P.reshape(-1, 3), grid(nu, nv), material, N.reshape(-1, 3), mirror=mirror)
    for line, e, m, out in strips:
        k = len(e)
        a, b, c = P[line], P[line] + out * 0.002 - m * 0.0022, e + out * 0.002 - m * deep
        if FINE == 1 and material != edge and material != "trim":
            add(np.stack([a, b], 1).reshape(-1, 3), grid(k - 1, 1), material, np.stack([m, (out + m * 0.4) / 1.077], 1).reshape(-1, 3), mirror=mirror)
        else:
            b = a
        add(np.stack([b, c], 1).reshape(-1, 3), grid(k - 1, 1), edge, np.stack([out, out], 1).reshape(-1, 3), mirror=mirror)
    return P, N


def between(a, b):
    """A patch that fills the room between two lines. Each line is a function from 0..1 to points."""
    return lambda u, v: a(u) * (1 - v)[:, None] + b(u) * v[:, None]


def ends_patch(at, s0, s1, z0, z1):
    """A patch at the front or back, between two distances and two heights. The heights may be functions of the distance."""
    def place(u, v):
        s = mix(s0, s1, u)
        low, high = (z(s) if callable(z) else z for z in (z0, z1))
        return at(s, low + v * (high - low))
    return place


class Rows:
    """The bumpers are rows of patches from the middle of the car to the wheel arch. All of them use the same columns,
    so they meet without cracks. The last column follows the arch."""

    def __init__(self, at, edge, *stops):
        """Each stop is (distance along the bumper, columns before it). The last one is given without a distance."""
        self.at, self.edge = at, edge
        self.fixed = [0.0]
        for s, k in stops[:-1]:
            k = few(k)
            self.fixed += [mix(self.fixed[-1], s, (i + 1) / k) for i in range(k)] if k == 1 else list(np.linspace(self.fixed[-1], s, k + 1)[1:])
        self.last = few(stops[-1])

    def __call__(self, material, z0, z1, nv, edges="", a=0.0, b=None, **more):
        here = [s for s in self.fixed if s >= a - 1e-6 and (b is None or s <= b + 1e-6)]
        n = len(here) - 1
        k = 0 if b is not None else self.last
        columns = np.arange(n + k + 1)

        def place(u, v):
            s = np.interp(u, np.arange(n + 1), here)
            for _ in range(8):
                low, high = (z(s) if callable(z) else np.full_like(s, z) for z in (z0, z1))
                z = low + v * (high - low)
                s = np.where(u > n, mix(here[-1], self.edge(z), (u - n) / max(1, k)), np.interp(u, np.arange(n + 1), here))
            return self.at(s, z)
        panel(material, place, 0, nv, edges, us=columns, **more)


def smooth(ob, angle=40):
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def lathe(profile, material, sides, axis=(1, 0, 0), centre=(0, 0, 0), start=0.0, turn=2 * math.pi, angle=40, mirror=False):
    """Turns (distance along the axis, radius) points round an axis."""
    sides = max(6, few(sides))
    way = Vector(axis).normalized().to_track_quat("X", "Z").to_matrix()
    whole = turn > 6.28
    rows = sides if whole else sides + 1
    v = [way @ Vector((d, r * math.cos(start + turn * i / sides), r * math.sin(start + turn * i / sides))) + Vector(centre) for i in range(rows) for d, r in profile]
    m = len(profile)
    f = [(i * m + j, ((i + 1) % rows) * m + j, ((i + 1) % rows) * m + j + 1, i * m + j + 1) for i in range(sides) for j in range(m - 1)]
    first = len(parts)
    add(v, f, material, mirror=mirror)
    for ob in parts[first:]:
        me = ob.data
        b = bmesh.new()
        b.from_mesh(me)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6)
        bmesh.ops.dissolve_degenerate(b, dist=1e-6, edges=b.edges)
        b.to_mesh(me)
        b.free()
        smooth(ob, angle)
    return parts[-1]


def box(centre, size, material, bevel=0.0, tilt=0.0, turn=0.0, mirror=False, segments=1, narrow=1.0):
    """A box with soft edges. tilt leans it back, turn yaws it, narrow scales the width of its top."""
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    for v in b.verts:
        v.co = Vector((v.co.x * size[0] * (narrow if v.co.z > 0 else 1), v.co.y * size[1], v.co.z * size[2]))
    if bevel and FINE == 1:
        bmesh.ops.bevel(b, geom=b.edges, offset=bevel, segments=segments, profile=0.6, affect="EDGES", clamp_overlap=True)
    b.transform(Matrix.Translation(centre) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X"))
    me = bpy.data.meshes.new("box")
    b.to_mesh(me)
    b.free()
    v, f = [tuple(q.co) for q in me.vertices], [tuple(p.vertices) for p in me.polygons]
    bpy.data.meshes.remove(me)
    first = len(parts)
    add(v, f, material, mirror=mirror)
    for ob in parts[first:]:
        smooth(ob, 50 if bevel else 10)
    return parts[-1]


def rod(points, r, material, n=6, closed=False, mirror=False, flat=1.0):
    """A round bar along a line. The radius is one number or one for each point. flat squeezes it upwards."""
    q = [Vector(p) for p in points]
    radii = r if isinstance(r, (list, tuple)) else [r] * len(q)
    k, verts, across = len(q), [], None
    n = max(3, n)
    for i, p in enumerate(q):
        a, b = q[i - 1] if closed or i else p, q[(i + 1) % k] if closed or i < k - 1 else p
        t = (b - a).normalized()
        across = t.orthogonal() if across is None else across
        across = (across - t * across.dot(t)).normalized()
        up = t.cross(across)
        for j in range(n):
            c = 2 * math.pi * j / n
            d = (across * math.cos(c) + up * math.sin(c)) * radii[i]
            verts.append(p + Vector((d.x, d.y, d.z * flat)))
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) % k * n + (j + 1) % n, (i + 1) % k * n + j) for i in range(k if closed else k - 1) for j in range(n)]
    if not closed:
        f += [tuple(reversed(range(n))), tuple(range((k - 1) * n, k * n))]
    first = len(parts)
    add(verts, f, material, mirror=mirror)
    for ob in parts[first:]:
        smooth(ob, 60)
    return parts[-1]


def blob(centre, size, material, n=16, rings=10, power=2.0, mirror=False, cut=None):
    """A ball, or a soft box when power is above 2. cut(x, y, z) may move its points."""
    n, rings = max(6, few(n)), max(4, few(rings))
    e = 2 / power
    bend = lambda c: math.copysign(abs(c) ** e, c)
    v = [(0, 0, -size[2])]
    for i in range(1, rings):
        a = -math.pi / 2 + math.pi * i / rings
        v += [(size[0] * bend(math.cos(a)) * bend(math.cos(b)), size[1] * bend(math.cos(a)) * bend(math.sin(b)), size[2] * bend(math.sin(a)))
              for b in (2 * math.pi * k / n for k in range(n))]
    v.append((0, 0, size[2]))
    last = len(v) - 1
    f = [(0, 1 + (k + 1) % n, 1 + k) for k in range(n)] + [(last, last - n + k, last - n + (k + 1) % n) for k in range(n)]
    f += [(1 + i * n + k, 1 + i * n + (k + 1) % n, 1 + (i + 1) * n + (k + 1) % n, 1 + (i + 1) * n + k) for i in range(rings - 2) for k in range(n)]
    v = [tuple(np.add(centre, cut(*q) if cut else q)) for q in v]
    add(v, f, material, mirror=mirror)
    return parts[-1]


def words(text, height, material, place, mirror=False, squeeze=1.0, round_=2):
    """Letters as flat shapes. place(x, y) puts each point of the drawing on the car and gives (point, normal)."""
    data = bpy.data.curves.new("words", "FONT")
    data.body, data.size, data.align_x, data.align_y = text, height * 1.38, "CENTER", "CENTER"
    data.resolution_u, data.fill_mode, data.offset = round_, "FRONT", height * 0.022
    ob = bpy.data.objects.new("words", data)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    v = np.array([q.co[:] for q in me.vertices])
    f = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    v[:, 1] -= (v[:, 1].max() + v[:, 1].min()) / 2
    p, n = place(v[:, 0] * squeeze, v[:, 1])
    add(p, f, material, n, mirror=mirror)


def flat_words(centre, right, up, lift=0.0):
    c, r, t = (np.array(q, float) for q in (centre, right, up))
    n = np.cross(r, t)
    return lambda x, y: (c + np.outer(x, r) + np.outer(y, t) + n * lift, np.tile(n, (len(x), 1)))


def model(name):
    """Joins everything made since the last model."""
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    ob.select_set(False)
    ob.data.calc_loop_triangles()
    count = {}
    for t in ob.data.loop_triangles:
        key = ob.data.materials[t.material_index].name
        count[key] = count.get(key, 0) + 1
    print(f"MODEL {name}: {sum(count.values())} triangles {count}")
    parts.clear()
    return ob


# ---------------------------------------------------------------- the lines of the car

LAMP_IN, LAMP_OUT = 0.5, 1.06        # Along the front, from the middle.
TAIL_IN, TAIL_OUT = 0.42, 1.0        # Along the back.
FRONT_DOOR, PILLAR = 0.86, -0.27
SILL = 0.235


def tail_high(s):
    return 0.885 - 0.02 * step(0.8, 1.0, s)


def lamp_low(s):
    t = np.clip((s - LAMP_IN) / (LAMP_OUT - LAMP_IN), 0, 1)
    return 0.572 + 0.012 * t + 0.1 * t ** 2.2


def lamp_high(s):
    t = np.clip((s - LAMP_IN) / (LAMP_OUT - LAMP_IN), 0, 1)
    return 0.675 + 0.05 * t


def front_edge(z):
    return nose_y(arch_y(0, z, 1))


def back_edge(z):
    return tail_y(arch_y(1, z, -1))


# Heights at which the seams on top of the bumpers meet the wheel arches.
# Columns of the two lamps, shared with the panels round them.
LAMP_S = [*np.linspace(LAMP_IN, 0.9, 9), 0.98, LAMP_OUT]
TAIL_S = [*np.linspace(TAIL_IN, 0.665, 4), *np.linspace(0.665, TAIL_OUT, 6)[1:]]
SEAM_F, SEAM_B, LID_LOW = 0.6, 0.61, 0.605
SEAM_F_END, SEAM_B_END = float(front_edge(SEAM_F)), float(back_edge(SEAM_B))


def seam_front(s):
    """Top of the bumper: under the lamp, then down to the wheel arch."""
    return np.where(s < LAMP_OUT, lamp_low(s), np.interp(s, [LAMP_OUT, SEAM_F_END], [0.684, SEAM_F]))


def seam_back(s):
    return np.interp(s, [TAIL_OUT, SEAM_B_END], [0.775, SEAM_B])


def path(*stops):
    """A line through named stretches: each is (share of the way, function from 0..1 to points)."""
    marks = np.cumsum([0] + [s[0] for s in stops])

    def at(u):
        out = np.zeros((len(u), 3))
        for i, (_, f) in enumerate(stops):
            on = (u >= marks[i] - 1e-9) & (u <= marks[i + 1] + 1e-9)
            if on.any():
                out[on] = f(np.clip((u[on] - marks[i]) / (marks[i + 1] - marks[i]), 0, 1))
        return out
    at.marks = marks
    return at


def stations(n, *lines):
    """Where to put about n columns, so that every corner of these lines gets one of its own."""
    marks = sorted({round(float(m), 5) for q in lines for m in getattr(q, "marks", (0, 1))})
    out = [0.0]
    for a, b in zip(marks, marks[1:]):
        k = max(1, round((b - a) * n * FINE))
        out += [a + (b - a) * (i + 1) / k for i in range(k)]
    return out


def mix(a, b, t):
    return a + (b - a) * t


WINDOW_FRONT, WINDOW_BACK = 0.86, -1.22
BELT = curve([(1.0, 0.962), (0.3, 0.965), (-0.5, 0.98), (-1.3, 1.004)])
WINDOW = curve([(0.86, 0.968), (0.8, 1.03), (0.62, 1.143), (0.36, 1.278), (0.2, 1.33), (0.0, 1.357), (-0.3, 1.364), (-0.6, 1.345), (-0.85, 1.298), (-1.02, 1.232), (-1.14, 1.14), (-1.22, 1.003)])

# The line between the windscreen, roof and rear window on one side and the painted frame on the other.
RAIL = [(0.715, 1.01, 0.965), (0.655, 0.72, 1.12), (0.592, 0.47, 1.26), (0.552, 0.30, 1.355), (0.545, 0.05, 1.40), (0.542, -0.3, 1.41), (0.535, -0.65, 1.395), (0.52, -0.95, 1.35),
        (0.545, -1.2, 1.24), (0.6, -1.45, 1.12), (0.655, -1.68, 1.025)]
rail_t = [0, 0.13, 0.25, 0.33, 0.42, 0.53, 0.64, 0.74, 0.83, 0.91, 1]
RAIL_AT = [curve(list(zip(rail_t, [p[i] for p in RAIL]))) for i in range(3)]


def rail(t):
    return np.stack([f(t) for f in RAIL_AT], 1)


SCREEN_LOW, SCREEN_TOP, REAR_TOP, REAR_LOW = 0.02, 0.33, 0.74, 0.965


def window_line(t):
    """The top of the side windows, from the front corner to the back one, spread like the rail."""
    y = np.interp(t, [0, 0.13, 0.25, 0.33, 0.42, 0.53, 0.64, 0.74, 0.86, 1], [0.86, 0.66, 0.44, 0.26, 0.02, -0.3, -0.6, -0.86, -1.09, -1.22])
    return y, WINDOW(y)


BONNET_BACK = lambda x: 1.25 - 0.17 * (x / 0.7) ** 2
LID_FRONT = lambda x: -1.85 + 0.1 * (x / 0.7) ** 2
LID_SIDE = 0.665


def on_top(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    return pts(x, y, TOP(y) - 0.062 * (x / 0.9) ** 2)


def bonnet_side(t):
    """From the outer end of the headlight to the windscreen."""
    a = nose(np.full(1, 0.9), lamp_high(0.9))[0]
    y = mix(a[1], BONNET_BACK(0.735), t)
    x = a[0] + (0.735 - a[0]) * np.minimum(1, t * 1.6) ** 0.8
    k = np.minimum(1, 8 * t)[:, None]
    return a * (1 - k) + on_top(x, y) * k


def panels():
    """Everything painted, and the glass."""
    # Front bumper, in rows from the ground up, with holes for the grille, the intake and the vents.
    row = Rows(nose, front_edge, (0.475, 5), (LAMP_IN, 1), (0.58, 1), (0.8, 3), (LAMP_OUT, 4), 4)
    low, high, mid = 0.225, 0.262, 0.372
    row("trim", 0.165, low, 1, "t", deep=0.01)
    row("paint", low, high, 1, "b")
    row("paint", high, mid, 3, "l", LAMP_IN, 0.58, deep=0.05, edge="trim")
    row("paint", high, mid, 3, "l", 0.8, deep=0.04, edge="trim")
    row("paint", mid, 0.44, 3)
    row("paint", 0.44, 0.535, 4)
    row("paint", 0.535, seam_front, 3, "tl", 0.475, deep=0.03)
    panel("paint", ends_patch(nose, 0.475, LAMP_IN, 0.572, 0.675), 1, 4, "lt", edge="trim", deep=0.03)
    # Bonnet and wings.
    front = lambda t: nose(0.9 * t, lamp_high(0.9 * t))
    back = lambda t: on_top(0.735 * t, BONNET_BACK(0.735 * t))

    def bonnet(u, v):
        p = over_top(front(u), back(u), v)
        # Its outer edge follows the wing.
        return p + (bonnet_side(v) - over_top(front(np.ones_like(u)), back(np.ones_like(u)), v)) * (u ** 5)[:, None]
    panel("paint", bonnet, 0, 0, "brt", us=[s / 0.9 for s in (0, 0.12, 0.24, 0.36, 0.475, *LAMP_S[0:9])] if FINE == 1 else [0, 0.27, 0.53, 0.8, 1], vs=np.linspace(0, 1, few(14) + 1) ** 1.25)
    def round_arch(axle, a, b):
        return lambda t: side(AXLES[axle] + ARCH_R * np.cos(mix(a, b, t)), WHEEL_R + ARCH_R * np.sin(mix(a, b, t)))

    def seam(at, f, a, b):
        return lambda t: at(mix(a, b, t), f(mix(a, b, t)))

    def line(*corners):
        """Straight from point to point."""
        q = np.array(corners)
        return lambda t: np.stack([np.interp(t, np.linspace(0, 1, len(q)), q[:, i]) for i in range(3)], 1)

    posts = [0, 0.19, 0.38, 0.5867, 0.7933, 1]  # Where the posts beside the windows have their edges.
    foot_f = line(rail(np.zeros(1))[0], side(*window_line(np.zeros(1)))[0])
    lower = path((0.12, seam(nose, seam_front, LAMP_OUT, SEAM_F_END)), (0.62, round_arch(0, math.asin((SEAM_F - WHEEL_R) / ARCH_R), math.pi)),
                 (0.1, lambda t: side(np.full_like(t, AXLES[0] - ARCH_R), mix(WHEEL_R, SILL, t))), (0.16, lambda t: side(mix(AXLES[0] - ARCH_R, FRONT_DOOR, t), np.full_like(t, SILL))))
    upper = path((0.06, seam(nose, lamp_high, LAMP_OUT, 0.9)), (0.74, bonnet_side), (0.08, line(bonnet_side(np.ones(1))[0], foot_f(np.zeros(1))[0])), (0.12, foot_f))
    panel("paint", creased(lower, upper), 0, 0, "ltr", us=[t for t in stations(32, lower, upper) if t < 0.87] + [1 - 0.12 * t for t in reversed(posts)], vs=WING_ROWS if FINE == 1 else [0, 0.5, 0.6, 1])
    # Doors.

    def door(y0, y1, edge=None):
        """v counts up from the sill to split (1), the crease (2) and the window (3). The rear edge may be a curve."""
        def place(u, v):
            y = mix(y0, y1, u)
            z = np.where(v < 1, mix(SILL, split, v), np.where(v < 2, mix(split, crease(y), v - 1), mix(crease(y), BELT(y), v - 2)))
            return side(y if edge is None else mix(y0, edge(z), u), z)
        return place

    split = 0.64
    row = [0, 0.12, 0.27, 0.45, 0.7, *(1 + 2 * np.array(WING_ROWS))] if FINE == 1 else [0, 0.4, 1, 2, 2.2, 3]

    def back_line(z):
        """The rear edge of the rear door: round the wheel arch, then leaning back to the window."""
        z = np.asarray(z, float)
        low = AXLES[1] + np.sqrt(np.maximum(0, (ARCH_R + 0.05) ** 2 - (np.minimum(z, 0.6) - WHEEL_R) ** 2))
        return low + (WINDOW_BACK - low) * step(0.42, 1.03, z) ** 0.9

    panel("paint", door(FRONT_DOOR, PILLAR), 18, 0, "lrbt", vs=row, deep=0.02)
    panel("paint", door(PILLAR, WINDOW_BACK, back_line), 17, 0, "lrbt", vs=row, deep=0.02)
    # Sills, black at the bottom.
    y0, y1 = AXLES[0] - ARCH_R, AXLES[1] + ARCH_R
    panel("paint", lambda u, v: side(mix(y0, y1, u), mix(0.185, SILL, v)), 16, 2, "t")
    panel("trim", lambda u, v: side(mix(y0, y1, u), mix(0.15, 0.185, v)), 10, 1)
    # Rear wings, up to the rear window and round to the lamps. The part ahead of the wheel arch is laid separately.
    panel("paint", lambda u, v: side(mix(back_line(mix(SILL, split, v)), arch_y(1, mix(SILL, split, v), 1), u), mix(SILL, split, v)), 4, 0, "l", vs=row[:row.index(1) + 1], deep=0.02)
    lower = path((0.62, round_arch(1, math.asin((split - WHEEL_R) / ARCH_R), math.pi - math.asin((SEAM_B - WHEEL_R) / ARCH_R))),
                 (0.27, seam(tail, seam_back, SEAM_B_END, TAIL_OUT)), (0.11, lambda t: tail(np.full_like(t, TAIL_OUT), mix(0.775, tail_high(TAIL_OUT), t))))
    corner = rail(np.ones(1))[0]
    upper = path((0.45, line(side(*window_line(np.ones(1)))[0], corner)), (0.06, line(corner, lid_side(np.zeros(1))[0])), (0.49, lambda t: lid_side(0.7 * t)))
    rear = creased(lower, upper)

    def quarter(u, v):
        # Its front edge follows the rear door.
        z = np.interp(v, [0, 0.5, 1], [split, crease(WINDOW_BACK), BELT(WINDOW_BACK)])
        blend = np.maximum(0, 1 - u / 0.2)[:, None] ** 2
        return rear(u, v) + (side(back_line(z), z) - rear(np.zeros_like(u), v)) * blend
    rows = WING_ROWS if FINE == 1 else [0, 0.5, 0.6, 1]
    panel("paint", quarter, 0, 0, "l", us=[0.45 * t for t in posts] + [t for t in stations(32, lower, upper) if t > 0.451], vs=rows)
    # The corner over the lamp.
    top_line = path((0.5, lambda t: tail(np.full_like(t, LID_SIDE), mix(tail_high(LID_SIDE), 0.985, t))), (0.5, lambda t: lid_side(1 - 0.3 * t)))

    def above(u, v):
        p = bowed(rear(np.ones_like(u), v), top_line(v), u)
        s = mix(TAIL_OUT, LID_SIDE, u)
        # Its lower edge follows the lamp.
        return p + (tail(s, tail_high(s)) - bowed(rear(np.ones_like(u), np.zeros_like(v)), top_line(np.zeros_like(v)), u)) * ((1 - v) ** 3)[:, None]
    panel("paint", above, 0, 0, "b", us=np.linspace(0, 1, few(5) + 1), vs=rows)
    # Boot lid: the deck, then its back in three strips round the lamps.
    panel("paint", lambda u, v: over_top(on_top(LID_SIDE * u, LID_FRONT(LID_SIDE * u)), tail(LID_SIDE * u, np.full_like(u, 0.985)), v), 14, 14, "br")
    row = Rows(tail, back_edge, (TAIL_IN, 5), (LID_SIDE, 3), (TAIL_OUT, 5), 5)
    row("paint", 0.985, 0.885, 5, "r", b=LID_SIDE)
    row("paint", 0.885, 0.775, 4, "r", b=TAIL_IN, deep=0.03)
    row("paint", 0.775, LID_LOW, 5, "rb", b=LID_SIDE)
    # Rear bumper.
    row("paint", LID_LOW, seam_back, 6, "tl", LID_SIDE)
    row("paint", 0.52, LID_LOW, 2, "t", b=LID_SIDE)
    row("paint", 0.52, LID_LOW, 2, "", LID_SIDE)
    row("paint", 0.36, 0.52, 5)
    row("trim", 0.17, 0.36, 3, "t", deep=0.01)
    # Roof, with its edge in a groove, then the frame round the doors.
    panel("paint", lambda u, v: roof_at(u, v), 14, 20, "r", deep=0.012)
    window = lambda t: side(*window_line(t))
    third = lambda t: window(t) * 0.62 + rail(t) * 0.38
    panel("paint", between(third, rail), 44, 0, "t" if FINE == 1 else "", deep=0.014, vs=[0, 1 / 3, 2 / 3, 1])
    panel("trim", between(window, third), 44, 0, "bt" if FINE == 1 else "", deep=0.012, vs=[0, 0.5, 1])
    glass()


WING_ROWS = [0, 0.13, 0.27, 0.39, 0.46, 0.5, 0.525, 0.58, 0.7, 0.85, 1]


def creased(lower, upper):
    """A wing: from its lower edge to the crease along the side of the car, then on to its upper edge."""
    def place(u, v):
        a, b = lower(u), upper(u)
        y = (a[:, 1] + b[:, 1]) / 2
        z = np.clip(crease(y), a[:, 2] + 0.35 * (b[:, 2] - a[:, 2]), a[:, 2] + 0.8 * (b[:, 2] - a[:, 2]))
        c = side(y, z)
        w = np.where(v < 0.5, v * 2, v * 2 - 1)
        return np.where((v < 0.5)[:, None], a * (1 - w)[:, None] + c * w[:, None], bowed(c, b, w))
    return place


def bowed(a, b, v):
    """Between two points, swung outwards so that the line keeps clear of the inside of the car."""
    v = v[:, None]
    p = a * (1 - v) + b * v
    far = np.linalg.norm(b - a, axis=1)[:, None]
    away = p - np.array([0, 0, 0.55])
    away[:, 1] = 0
    away /= np.maximum(np.linalg.norm(away, axis=1), 1e-6)[:, None]
    return p + away * far * 0.35 * v * (1 - v)


def lid_side(t):
    """The outer edge of the boot lid, from front to back."""
    x = np.full_like(t, LID_SIDE)
    return over_top(on_top(x, LID_FRONT(x)), tail(x, np.full_like(t, 0.985)), t)


def over_top(a, b, v):
    """From the front of a lid to its back, following the height of the bodywork."""
    p = a * (1 - v)[:, None] + b * v[:, None]
    h = on_top(p[:, 0], p[:, 1])
    k = np.minimum(1, 6 * v * (1 - v))[:, None]
    return p * (1 - k) + h * k


def roof_at(u, v):
    t = mix(SCREEN_TOP, REAR_TOP, v)
    e = rail(t)
    x = e[:, 0] * u
    bow = (1 - u * u) * np.where(v < 0.5, 0.2, 0.13) * (e[:, 0] / 0.7) ** 2
    y = e[:, 1] + np.where(v < 0.5, bow, -bow) * np.abs(1 - 2 * v) ** 3
    return pts(x, y, ROOF(y) - 0.05 * (x / 0.6) ** 2)


def screen(t0, t1, inset):
    """Windscreen or rear window: from the bottom to the top, and out to the rail."""
    way = 1 if t0 < t1 else -1

    def place(u, v):
        e = rail(mix(t0, t1, v))
        x = (e[:, 0] - inset) * u
        bow = (1 - u * u) * (0.2 if way > 0 else 0.13) * (e[:, 0] / 0.7) ** 2
        return pts(x, e[:, 1] + way * bow, e[:, 2])
    return place


def glass():
    n = lambda k: np.linspace(0.05, 0.95, few(k) + 1)
    frame = lambda k: np.concatenate(([0], n(k), [1]))
    for place in (screen(SCREEN_LOW, SCREEN_TOP, 0.004), screen(REAR_LOW, REAR_TOP, 0.004)):
        us, vs = np.concatenate((np.linspace(0, 0.955, few(12) + 1), [1])), frame(8)
        banded(place, us, vs, "r", "bt")
    for y0, y1 in ((WINDOW_FRONT, PILLAR + 0.045), (PILLAR - 0.045, WINDOW_BACK)):
        place = lambda u, v, a=y0, b=y1: side(mix(a, b, u), mix(BELT(mix(a, b, u)) + 0.004, WINDOW(mix(a, b, u)), v))
        panel("glass", place, 14, 6, "", lift=-0.006)
    panel("trim", lambda u, v: side(mix(PILLAR + 0.045, PILLAR - 0.045, u), mix(BELT(PILLAR), WINDOW(PILLAR), v)), 2, 6, "lr", deep=0.015)
    panel("trim", lambda u, v: side(np.full_like(u, -0.98) - 0.03 * u - 0.05 * (0.5 - v), mix(BELT(-0.98), WINDOW(-0.99), v)), 1, 6, "", lift=-0.003)


def banded(place, us, vs, sides, ends_):
    """A window with the black printed band round its edge."""
    keep = {"glass": [], "trim": []}
    u, v = (a.ravel() for a in np.meshgrid(us, vs, indexing="ij"))
    p, n = settle(place(u, v), -0.003)
    p[np.abs(p[:, 0]) < 1e-3, 0] = 0
    nu, nv = len(us) - 1, len(vs) - 1
    for i, f in enumerate(grid(nu, nv)):
        a, b = divmod(i, nv)
        keep["trim" if a == nu - 1 or b in (0, nv - 1) else "glass"].append(f)
    for name, f in keep.items():
        used = sorted({i for q in f for i in q})
        at = {k: i for i, k in enumerate(used)}
        add(p[used], [tuple(at[i] for i in q) for q in f], name, n[used], mirror=True)


# ---------------------------------------------------------------- lamps and fittings

def bowl(at, way, r, inside="headlight", mirror=True):
    """A round reflector with a glass ball in it."""
    lathe([(0.0, r), (-0.006, r * 0.98), (-0.02, r * 0.86), (-0.038, r * 0.55), (-0.044, 0.0001)], "chrome", 14, way, at, mirror=mirror)
    back = Vector(at) - Vector(way).normalized() * 0.03
    lathe([(0.0, r * 0.46), (0.012, r * 0.4), (0.02, r * 0.24), (0.023, 0.0001)], inside, 10, way, back, mirror=mirror)


def lamp_patch(lift_in=0.0):
    return ends_patch(nose, LAMP_IN + lift_in, LAMP_OUT, lamp_low, lamp_high)


def tail_patch(s0=TAIL_IN, s1=TAIL_OUT, z0=0.775, z1=0.885):
    return ends_patch(tail, s0, s1, z0, lambda s: tail_high(s) + z1 - 0.885)


def lamps():
    if FINE < 1:
        panel("chrome", lamp_patch(), 20, 2)
        panel("headlight", ends_patch(nose, 0.55, 0.78, 0.6, 0.655), 8, 1, "", lift=0.003)
        panel("taillight", tail_patch(), 20, 2)
        return
    # The headlight: a dark box, two round lamps, a bright line under them, and a clear cover.
    panel("lens", lamp_patch(), 0, 4, "lrbt", us=(np.array(LAMP_S) - LAMP_IN) / (LAMP_OUT - LAMP_IN), deep=0.004, edge="trim")
    panel("trim", lamp_patch(), 18, 4, "", lift=-0.052)
    for v, w in ((0, "b"), (1, "t")):
        e, _ = settle(lamp_patch()(np.linspace(0, 1, 19), np.full(19, float(v))))
        i, m = settle(lamp_patch()(np.linspace(0, 1, 19), np.full(19, float(v))), -0.054)
        add(np.stack([e, i], 1).reshape(-1, 3), grid(18, 1), "trim", np.tile((0, 0, 1 if v == 0 else -1), (38, 1)), mirror=True)
    for s, r, z in ((0.6, 0.04, 0.63), (0.725, 0.036, 0.638)):
        p, n = settle(nose(np.array([s]), np.array([z])), -0.012)
        bowl(p[0], (n[0][0] * 0.4, 1, 0.0), r)
    s = np.linspace(LAMP_IN + 0.03, LAMP_OUT - 0.05, 11)
    line, _ = settle(nose(s, lamp_low(s) + 0.013), -0.012)
    rod(line, 0.0045, "headlight", 4, mirror=True)
    p, n = settle(nose(np.linspace(0.8, 0.95, 5), lamp_high(np.linspace(0.8, 0.95, 5)) - 0.028), -0.03)
    rod(p, 0.011, "amber", 5, mirror=True)
    # The tail lamp: red cover, two bright bars and a clear part for reversing.
    panel("redlens", tail_patch(TAIL_S[1]), 0, 4, "rbt", us=(np.array(TAIL_S[1:]) - TAIL_S[1]) / (TAIL_OUT - TAIL_S[1]), deep=0.004, edge="trim")
    panel("lens", tail_patch(TAIL_IN, TAIL_S[1]), 2, 4, "lbt", deep=0.004, edge="trim")
    panel("trim", tail_patch(), 18, 3, "", lift=-0.035)
    panel("chrome", tail_patch(TAIL_IN + 0.01, TAIL_S[1] - 0.008, 0.79, 0.872), 3, 2, "", lift=-0.02)
    for z in (0.797, 0.853):
        s = np.linspace(0.525, TAIL_OUT - 0.03, 9)
        line, _ = settle(tail(s, np.full(9, z) - 0.01 * step(0.8, 1.0, s) * (z > 0.82)), -0.012)
        rod(line, 0.0085, "taillight", 4, mirror=True)
    for s in (0.6, 0.67, 0.74):
        p, n = settle(tail(np.array([s]), np.array([0.825])), -0.014)
        lathe([(0, 0.014), (0.006, 0.0001)], "taillight", 8, n[0], p[0], mirror=True)


def front_openings():
    """Grille, lower intake and side vents, set back in the bumper."""
    def back(s0, s1, z0, z1, lift):
        panel("gap", ends_patch(nose, s0, s1, z0, z1), 8, 1, "", lift=lift)

    def frame(s0, s1, z0, z1, r, material, lift=0.0):
        top = np.linspace(s0, s1, few(8) + 1)
        a, _ = settle(nose(top, np.full(len(top), z0)), lift)
        b, _ = settle(nose(top, np.full(len(top), z1)), lift)
        rod(a, r, material, 4, mirror=True)
        rod(b, r, material, 4, mirror=True)
        if FINE == 1:
            rod([a[-1], b[-1]], r, material, 5, mirror=True)
    # The openings have walls, so they look deep from the side.
    def walls(s0, s1, z0, z1, lift):
        s = np.linspace(s0, s1, few(8) + 1)
        for z, up in ((z0, 1), (z1, -1)):
            e, _ = settle(nose(s, np.full(len(s), z)))
            i, _ = settle(nose(s, np.full(len(s), z)), lift)
            add(np.stack([e, i], 1).reshape(-1, 3), grid(len(s) - 1, 1), "trim", np.tile((0, 0, up), (2 * len(s), 1)), mirror=True)
    for hole in ((0, 0.475, 0.535, 0.675, -0.05), (0, 0.5, 0.262, 0.372, -0.06), (0.58, 0.8, 0.262, 0.372, -0.04)):
        back(*hole)
        walls(*hole)
    bars = np.linspace(0, 0.468, few(6) + 1)
    for z in (np.linspace(0.556, 0.655, 6) if FINE == 1 else (0.58, 0.63)):
        p, _ = settle(nose(bars, np.full(len(bars), z)), -0.012)
        rod(p, 0.0055, "chrome" if FINE == 1 else "trim", 3, mirror=True)
    frame(0, 0.472, 0.539, 0.671, 0.006, "chrome", 0.001)
    if FINE < 1:
        return
    for z in (0.29, 0.317, 0.344):
        p, _ = settle(nose(np.linspace(0, 0.495, 6), np.full(6, z)), -0.02)
        rod(p, 0.005, "trim", 3, mirror=True)
    for s in np.linspace(0.06, 0.44, 6):
        p, _ = settle(nose(np.full(2, s), np.array([0.262, 0.372])), -0.025)
        rod(p, 0.004, "trim", 3, mirror=True)
    # Fog lamps.
    p, n = settle(nose(np.array([0.69]), np.array([0.318])), -0.012)
    bowl(p[0], (n[0][0] * 0.5, 1, 0), 0.034, "lens")
    p, _ = settle(nose(np.linspace(0.6, 0.78, 6), np.full(6, 0.276)), -0.004)
    rod(p, 0.004, "chrome", 4, mirror=True)


def plates():
    for at, way, sign, text in ((nose, 1, "white", "DK09 RVN"), (tail, -1, "yellow", "DK09 RVN")):
        z = 0.455 if way > 0 else 0.832
        y = float(at(np.array([0.0]), np.array([z]))[0][1]) + way * 0.007
        box((0, y, z), (0.52, 0.012, 0.112), sign, 0.003)
        if FINE == 1:
            box((0, y - way * 0.004, z), (0.535, 0.012, 0.127), "trim", 0.003)
            words(text, 0.072, "ink", flat_words((0, y + way * 0.0065, z), (-way, 0, 0), (0, 0, 1), 0.0006), squeeze=0.94)
    # The handle over the rear plate, with its two small lamps.
    y = float(tail(np.array([0.0]), np.array([0.9]))[0][1])
    box((0, y - 0.004, 0.9), (0.6, 0.022, 0.018), "chrome", 0.004)


def fittings():
    # Chrome line round the side windows.
    y = np.linspace(WINDOW_FRONT, WINDOW_BACK, few(12) + 1)
    p, _ = settle(side(y, BELT(y)), 0.002)
    rod(p, 0.006, "chrome", 3, mirror=True)
    t = np.linspace(0, 1, few(24) + 1)
    p, _ = settle(side(*window_line(t)), 0.001)
    rod(p, 0.0045, "chrome", 3, mirror=True)
    # Door handles: a hollow in the door with a bar across it.
    for y in (-0.13, -1.0):
        z = float(crease(y)) + 0.002
        if FINE == 1:
            panel("gap", lambda u, v: side(y + 0.05 * (0.5 - u) * np.sqrt(np.maximum(0.02, 1 - (2 * v - 1) ** 2)) * 1.7 + 0.01, z + 0.036 * (v - 0.5)), 6, 6, "", lift=0.0012)
        p, _ = settle(side(np.linspace(y - 0.085, y + 0.105, 7), np.full(7, z)), 0.012)
        p[0], p[-1] = settle(p[[0, -1]], 0.002)[0]
        rod(p, [0.009, 0.012, 0.0115, 0.011, 0.0115, 0.012, 0.009], "paint" if FINE == 1 else "chrome", 6 if FINE == 1 else 4, mirror=True, flat=1.1)
    # Mirrors on a foot at the corner of the window.
    m = (0.975, 0.665, 1.015)
    shape = lambda x, y, z: (x, y * (1 if y > 0 else 0.55), z * (1 - 0.22 * max(0, x) / 0.105) + 0.012 * x / 0.1)
    blob(m, (0.105, 0.075, 0.065), "paint", 12, 7, 3.0, True, shape)
    if FINE == 1:
        blob((m[0], m[1] - 0.036, m[2]), (0.088, 0.008, 0.051), "chrome", 12, 4, 3.4, True, lambda x, y, z: (x, y, z * (1 - 0.22 * max(0, x) / 0.105) + 0.012 * x / 0.1))
        rod([(0.785, 0.71, 0.965), (0.86, 0.69, 0.968), (0.93, 0.675, 0.975)], [0.03, 0.022, 0.026], "trim", 8, mirror=True, flat=0.6)
        blob((1.045, 0.715, 1.008), (0.03, 0.022, 0.008), "amber", 6, 4, 2, True)
    else:
        rod([(0.785, 0.71, 0.965), (0.93, 0.675, 0.975)], 0.02, "trim", 4, mirror=True)
    # Exhausts.
    lathe([(0.0, 0.036), (0.004, 0.039), (0.0, 0.042), (-0.12, 0.042)], "chrome", 14, (0, -1, 0), (0.52, -2.262, 0.235), mirror=True)
    lathe([(-0.02, 0.0001), (-0.02, 0.037)], "gap", 12, (0, -1, 0), (0.52, -2.262, 0.235), mirror=True)
    # Black cover under the wipers.
    panel("trim", lambda u, v: on_top(0.735 * u, BONNET_BACK(0.735 * u) + 0.012) * (1 - v)[:, None] + screen(SCREEN_LOW, SCREEN_TOP, 0.0)(u, np.zeros_like(v)) * v[:, None], 12, 5, lift=-0.005)
    if FINE < 1:
        return
    for x0, x1, z1 in ((0.5, -0.12, 0.13), (-0.12, -0.6, 0.11)):
        foot = Vector((x0 * 0.9, 1.18 - 0.17 * (x0 / 0.7) ** 2, 0.955))
        blade = []
        for i in range(9):
            t = i / 8
            x = mix(x0, x1, t)
            z = 0.985 + z1 * t * 0.35
            blade.append((x, 1.13 - 1.78 * (z - 0.95) - 0.2 * (x / 0.7) ** 2, z))
        q, _ = settle(np.array(blade), 0.006)
        rod(q, 0.0055, "rubber", 4)
        q2, _ = settle(np.array(blade), 0.017)
        rod([foot, *q2[2:6]], [0.012, 0.009, 0.007, 0.006, 0.005], "trim", 6)
        lathe([(0, 0.016), (0.012, 0.014), (0.016, 0.0001)], "trim", 10, (0, 0.3, 1), foot)
    # Washer jets, fuel flap and a small fin on the roof.
    for s in (0.22, 0.42):
        box((s, 1.24 - 0.2 * (s / 0.7) ** 2, 0.951), (0.03, 0.02, 0.008), "trim", 0.003, mirror=True)
    for r, material in ((0.076, "gap"), (0.0725, "paint")):
        a = np.linspace(0, 2 * math.pi, 24, endpoint=False)
        ring, n = settle(side(np.append(-1.5 + r * np.cos(a), -1.5), np.append(0.86 + r * 0.9 * np.sin(a), 0.86)), 0.0012 if material == "gap" else 0.002)
        add(ring, [(i, (i + 1) % 24, 24) for i in range(24)], material, n)
    blob((0, -0.98, 1.395), (0.026, 0.085, 0.045), "paint", 8, 6, 2, False, lambda x, y, z: (x * (1 - 0.6 * max(0, z) / 0.045), y - 0.5 * max(0, z), z))
    # Parking sensors.
    for s in (0.3, 0.74):
        for at, z in ((nose, 0.415), (tail, 0.5)):
            p, n = settle(at(np.array([s]), np.array([z])), 0.0015)
            lathe([(0, 0.011), (0.001, 0.0001)], "gap", 7, n[0], p[0], mirror=True)


def underside():
    """Dark floor, and a lining in each wheel arch."""
    box((0, 0, 0.205), (1.36, 4.2, 0.07), "gap")
    for axle in AXLES:
        a = np.linspace(math.radians(-14), math.radians(194), few(22) + 1)
        y, z = axle + ARCH_R * np.cos(a), WHEEL_R + ARCH_R * np.sin(a)
        e = side(y, z)
        n = np.stack([np.zeros_like(a), -np.cos(a), -np.sin(a)], 1)
        k = len(a)
        lip = e - np.array([0.022, 0, 0])
        add(np.stack([e, lip], 1).reshape(-1, 3), grid(k - 1, 1), "paint", np.repeat(n + (0.5, 0, 0), 2, 0) / 1.12, mirror=True)
        far = np.stack([np.full(k, 0.5), axle + (ARCH_R + 0.02) * np.cos(a), WHEEL_R + (ARCH_R + 0.02) * np.sin(a)], 1)
        near = far.copy()
        near[:, 0] = lip[:, 0]
        add(np.stack([lip, near, far], 1).reshape(-1, 3), grid(k - 1, 2), "gap", np.repeat(n, 3, 0), mirror=True)
        add(np.concatenate((far, [(0.5, axle, WHEEL_R)])), [(i, i + 1, k) for i in range(k - 1)], "gap", np.tile((1.0, 0, 0), (k + 1, 1)), mirror=True)


def interior():
    if FINE < 1:
        box((0, -0.2, 0.62), (1.5, 2.6, 0.5), "lining")
        box((0.37, -0.3, 0.95), (0.46, 0.12, 0.5), "seat", tilt=0.22, mirror=True)
        box((0, -1.2, 0.95), (1.2, 0.14, 0.26), "seat", tilt=0.3)
        box((0, 0.78, 0.86), (1.42, 0.4, 0.16), "lining")
        return
    # Inside faces of the doors, the roof and the floor.
    lining = lambda v: np.interp(v, [0, 0.86, 1], [0.3, 0.9, 0.955])
    panel("lining", lambda u, v: side(mix(0.95, -1.35, u), lining(v)), 12, 5, "", lift=-0.05)
    panel("lining", lambda u, v: roof_at(u, mix(0.02, 0.98, v)), 8, 10, "", lift=-0.022)
    panel("lining", between(lambda t: side(*window_line(t)), rail), 26, 1, "", lift=-0.022)
    box((0, -0.2, 0.3), (1.56, 2.5, 0.03), "lining")
    for y in (0.3, -0.75):
        rod([(0.79, y, 0.72), (0.77, y - 0.12, 0.72), (0.77, y - 0.32, 0.72), (0.79, y - 0.42, 0.72)], 0.024, "trim", 6, mirror=True)
    # Dashboard: a long soft shape with a hood over the dials, a screen and air vents.
    blob((0, 0.83, 0.83), (0.76, 0.3, 0.125), "lining", 16, 8, 3.4)
    blob((-0.37, 0.62, 0.915), (0.19, 0.12, 0.05), "trim", 10, 6, 2.8)
    box((0, 0.56, 0.9), (0.24, 0.02, 0.13), "trim", 0.008, tilt=-0.2)
    for x in (-0.66, -0.17, 0.17, 0.66):
        box((x, 0.545, 0.84), (0.11, 0.02, 0.055), "chrome", tilt=-0.1)
        box((x, 0.537, 0.84), (0.098, 0.02, 0.043), "gap", tilt=-0.1)
    # Steering wheel and column.
    lean = Matrix.Translation((-0.37, 0.43, 0.86)) @ Matrix.Rotation(-0.42, 4, "X")
    wheel_at = lambda r, a, y=0.0: lean @ Vector((r * math.cos(a), y, r * math.sin(a)))
    rod([wheel_at(0.185, 2 * math.pi * k / 18) for k in range(18)], 0.0145, "trim", 5, True)
    for a in (0, math.pi, -math.pi / 2):
        rod([wheel_at(0.04, a, 0.02), wheel_at(0.11, a, 0.02), wheel_at(0.18, a)], [0.024, 0.014, 0.012], "trim", 4)
    blob(tuple(lean @ Vector((0, 0.02, 0))), (0.065, 0.03, 0.055), "trim", 8, 6, 2.6)
    rod([wheel_at(0, 0, 0.03), (-0.37, 0.68, 0.76)], 0.035, "trim", 8)
    # Seats, with side bolsters and head rests.
    box((0.37, 0.02, 0.47), (0.5, 0.52, 0.16), "seat", 0.055, 0.08, mirror=True, segments=2)
    box((0.37, -0.32, 0.78), (0.46, 0.13, 0.6), "seat", 0.05, 0.24, mirror=True, segments=2, narrow=0.86)
    for x in (0.155, 0.585):
        box((x, -0.265, 0.74), (0.08, 0.13, 0.46), "seat", 0.03, 0.24, mirror=True)
    box((0.37, -0.425, 1.15), (0.25, 0.095, 0.16), "seat", 0.04, 0.12, mirror=True, segments=2)
    for x in (0.32, 0.42):
        rod([(x, -0.405, 1.0), (x, -0.42, 1.12)], 0.006, "chrome", 3, mirror=True)
    box((0, -0.93, 0.5), (1.28, 0.5, 0.18), "seat", 0.06, 0.08, segments=2)
    box((0, -1.24, 0.79), (1.28, 0.14, 0.54), "seat", 0.05, 0.32, segments=2, narrow=0.92)
    box((0.38, -1.34, 1.08), (0.24, 0.08, 0.12), "seat", 0.03, 0.2, mirror=True)
    box((0, -1.54, 0.985), (1.3, 0.46, 0.03), "lining", 0.01)
    # Middle console, gear lever, belts and the inside mirror.
    box((0, 0.1, 0.5), (0.2, 0.95, 0.24), "lining", 0.04, segments=2)
    rod([(0, 0.33, 0.6), (0, 0.29, 0.72)], [0.012, 0.022], "trim", 8)
    rod([(0.745, -0.31, 1.13), (0.7, -0.31, 0.95), (0.66, -0.28, 0.6)], 0.012, "ink", 4, mirror=True, flat=1)
    box((0, 0.44, 1.285), (0.23, 0.025, 0.065), "trim", 0.012, tilt=0.2)
    rod([(0, 0.45, 1.29), (0, 0.44, 1.35)], 0.009, "trim", 5)


def wheel():
    """An alloy wheel with five split spokes. Its outer face is towards +X, 11 cm from the middle."""
    r = WHEEL_R
    lathe([(-0.108, 0.226), (-0.108, 0.29), (-0.082, 0.326), (-0.04, r), (-0.037, 0.321), (-0.028, 0.321), (-0.025, r), (0.034, r),
           (0.037, 0.321), (0.046, 0.321), (0.049, r), (0.076, 0.328), (0.097, 0.318), (0.108, 0.292), (0.108, 0.25), (0.102, 0.226)], "rubber", 36, angle=35)
    # Rim: outer lip, then the barrel behind the spokes.
    lathe([(0.1, 0.2285), (0.107, 0.228), (0.108, 0.219), (0.1, 0.21), (0.07, 0.205), (-0.02, 0.195)], "alloy", 32, angle=50)
    lathe([(-0.02, 0.195), (-0.1, 0.2), (-0.1, 0.226)], "gap", 20)
    # Brake disc and its middle.
    lathe([(0.012, 0.0001), (0.012, 0.075), (0.0, 0.08), (0.0, 0.16), (-0.022, 0.16), (-0.022, 0.05)], "disc", 20)
    # Spokes: five pairs, thick at the middle, curving out to the rim.
    for k in range(5):
        for split in (-1, 1):
            a = 2 * math.pi * k / 5
            verts = []
            for i in range(6):
                t = i / 5
                rr = mix(0.035, 0.213, t)
                off = split * mix(0.013, 0.034, t ** 1.3)
                half = mix(0.0145, 0.0095, t)
                face = 0.082 + 0.018 * math.sin(math.pi * min(1, t * 0.9)) - 0.004 * t
                for w, d in ((-half, face - 0.045), (-half, face - 0.006), (-half * 0.6, face), (half * 0.6, face), (half, face - 0.006), (half, face - 0.045)):
                    y, z = off + w, rr
                    verts.append((d, y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)))
            f = [(i * 6 + j, i * 6 + j + 1, (i + 1) * 6 + j + 1, (i + 1) * 6 + j) for i in range(5) for j in range(5)]
            smooth(add(verts, f, "alloy", spoke_normals(verts, f, a)), 30)
    lathe([(0.03, 0.062), (0.084, 0.058), (0.09, 0.05), (0.09, 0.03), (0.096, 0.027), (0.097, 0.0001)], "alloy", 20, angle=30)
    for k in range(5):
        a = 2 * math.pi * (k + 0.5) / 5
        lathe([(0.08, 0.008), (0.094, 0.0075), (0.094, 0.0001)], "chrome", 6, centre=(0, -0.041 * math.sin(a), 0.041 * math.cos(a)))


def spoke_normals(verts, faces, a):
    """Only used to turn the faces of a spoke outwards."""
    v = np.array(verts)
    out = []
    for i, p in enumerate(v):
        c = v[i // 6 * 6: i // 6 * 6 + 6].mean(0) - (0.03, 0, 0)
        d = p - c
        out.append(d / np.linalg.norm(d))
    return np.array(out)


def lightbar():
    """A low light bar across the roof."""
    top = float(ROOF(0.0))
    z = top + 0.058
    rod([(0.5, 0, top - 0.035), (0.5, 0, z - 0.03)], 0.028, "trim", 8, mirror=True)
    y = 0.0
    box((0, y, z - 0.028), (1.2, 0.27, 0.022), "trim", 0.009, segments=2)
    # Each half: two blue covers with lamps inside, and a clear one near the middle.
    for x0, x1, material in ((0.16, 0.36, "bluelens"), (0.375, 0.6, "bluelens")):
        blob(((x0 + x1) / 2, y, z + 0.018), ((x1 - x0) / 2, 0.132, 0.044), material, 16, 6, 4.5, True)
        for px in np.linspace(x0 + 0.045, x1 - 0.045, 3):
            for way in (-1, 1):
                box((px, y + way * 0.068, z + 0.015), (0.048, 0.026, 0.036), "blue", 0.005, mirror=True)
                box((px, y + way * 0.05, z + 0.014), (0.058, 0.02, 0.046), "chrome", mirror=True)
    box((0, y, z + 0.016), (0.3, 0.25, 0.074), "white", 0.018, segments=2)
    for way in (-1, 1):
        words("POLICE", 0.042, "ink", flat_words((0, y + way * 0.1252, z + 0.018), (-way, 0, 0), (0, 0, 1), 0.0008))


def police():
    """Lettering and aerials for the police cars. The blue and yellow blocks are worked out in the game."""
    left = np.array((-1, 1, 1))
    words("POLICE", 0.125, "ink", lambda a, b: settle(side(0.28 + a, 0.4 + b), 0.007), squeeze=1.25, round_=3)
    words("POLICE", 0.125, "ink", lambda a, b: [q * left for q in settle(side(0.28 - a, 0.4 + b), 0.007)], squeeze=1.25, round_=3)
    words("POLICE", 0.17, "ink", lambda a, b: settle(on_top(-a, 1.66 - b), 0.003), squeeze=1.15, round_=3)
    words("POLICE", 0.08, "ink", lambda a, b: settle(tail(np.abs(a), 0.69 + b) * np.stack([np.sign(a), np.ones_like(a), np.ones_like(a)], 1), 0.006), squeeze=1.15, round_=3)
    words("K27", 0.36, "ink", lambda a, b: settle(pts(a, -0.58 + b, ROOF(-0.58 + b)), 0.003), round_=3)
    for x, y, h in ((0.3, -0.72, 0.42), (-0.3, -0.72, 0.3)):
        p = settle(pts(x, y, 1.42))[0][0]
        lathe([(0, 0.022), (0.012, 0.018), (0.03, 0.008), (0.034, 0.0001)], "trim", 10, (0, 0, 1), p)
        rod([p, p + (0, -0.02, h * 0.5), p + (0, -0.05, h)], [0.004, 0.003, 0.002], "trim", 5)


def saloon():
    panels()
    lamps()
    front_openings()
    plates()
    fittings()
    underside()
    interior()


saloon()
models = [model("car")]
panel("trim", lamp_patch(), 14, 3, "", lift=0.004, mirror=False)
models.append(model("lampCover"))
wheel()
models.append(model("wheel"))
lightbar()
models.append(model("lightbar"))
police()
models.append(model("police"))
FINE = 0.36
saloon()
models.append(model("carLight"))


# ---------------------------------------------------------------- pictures

VIEWS = {
    "front": ((3.6, 4.6, 1.5), (0, 0.1, 0.62), 50), "back": ((-3.5, -4.7, 1.7), (0, -0.1, 0.65), 50), "side": ((9, 0, 1.0), (0, 0, 0.68), 62), "nose": ((1.5, 3.9, 0.95), (0.35, 2.0, 0.6), 60),
    "lamp": ((1.3, 3.2, 0.95), (0.68, 2.1, 0.6), 85), "tail": ((-1.5, -3.7, 1.15), (-0.4, -2.1, 0.75), 60), "high": ((3.2, 3.4, 3.4), (0, 0.1, 0.7), 50), "cabin": ((2.4, 1.0, 1.55), (0, 0, 0.95), 45),
    "wheel": ((2.2, 2.2, 0.6), (0.8, 1.36, 0.4), 75), "rear-top": ((-2.2, -3.2, 2.2), (-0.35, -1.7, 0.95), 60), "light": ((3.6, 4.6, 1.5), (0, 0.1, 0.62), 50), "police": ((3.4, 4.6, 1.9), (0, 0.1, 0.72), 48), "police-back": ((-4.2, -4.4, 2.2), (0, -0.1, 0.75), 50),
}


def livery():
    """The game's police markings, for the pictures. Keep in step with BLOCKS in src/game/vehicles/materials.ts."""
    m = mat("paint").copy()
    painted = m.node_tree.nodes.new("ShaderNodeAttribute")
    painted.attribute_name = "livery"
    shader = m.node_tree.nodes["Principled BSDF"].inputs
    m.node_tree.links.new(painted.outputs["Color"], shader["Base Color"])
    shader["Metallic"].default_value = 0
    return m


def pictures(names):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 40, True
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 12
    scene.render.resolution_x, scene.render.resolution_y = 960, 600
    scene.view_settings.view_transform = "AgX"
    world = scene.world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    ramp, split, coord = nodes.new("ShaderNodeValToRGB"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeTexCoord")
    links.new(coord.outputs["Generated"], split.inputs[0])
    links.new(split.outputs[2], ramp.inputs[0])
    links.new(ramp.outputs[0], nodes["Background"].inputs[0])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.75, 0.62, 0.52, 1), (0.32, 0.4, 0.5, 1)
    ramp.color_ramp.elements[1].position = 0.5
    nodes["Background"].inputs[1].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=60)
    floor = bpy.context.object
    floor.data.materials.append(bpy.data.materials.new("floor"))
    floor.data.materials[0].use_nodes = True
    b = floor.data.materials[0].node_tree.nodes["Principled BSDF"].inputs
    b["Base Color"].default_value, b["Roughness"].default_value = (0.05, 0.05, 0.055, 1), 0.25
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 2.0, 0.2
    sun.rotation_euler = (0.8, 0.3, 0.6)
    scene.collection.objects.link(sun)
    camera = scene.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(camera)
    by = {m.name: m for m in models}
    wheels = []
    for x in (-0.78, 0.78):
        for y in AXLES:
            w = by["wheel"].copy()
            w.location, w.rotation_euler = (x, y, WHEEL_R), (0, 0, 0 if x > 0 else math.pi)
            scene.collection.objects.link(w)
            wheels.append(w)
    plain = by["car"].data
    slot = list(plain.materials).index(mat("paint"))
    paint_livery(plain)
    blocks = livery()
    for name in names:
        cop = name.startswith("police")
        shown = {by["carLight"] if name == "light" else by["car"], *wheels, *((by["lightbar"], by["police"]) if cop else ())}
        for m in models:
            m.hide_render = m not in shown
        plain.materials[slot] = blocks if cop else mat("paint")
        at, aim, lens = VIEWS[name]
        camera.location, camera.data.lens = at, lens
        camera.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(ROOT, "blender", "preview", f"car-{name}.png")
        bpy.ops.render.render(write_still=True)


def paint_livery(me):
    """The same sum as in the game, but only as fine as the mesh, so its edges are rough here."""
    colour = me.color_attributes.new("livery", "FLOAT_COLOR", "POINT")
    for v, c in zip(me.vertices, colour.data):
        x, y, z = v.co
        c.color = (0.75, 0.77, 0.78, 1)
        if abs(x) > 0.74 and 0.52 < z < 0.88:
            c.color = (0.01, 0.06, 0.45, 1) if (math.floor((y + 0.27) / 0.375) + (z > 0.7)) % 2 else (0.8, 0.75, 0.02, 1)


bpy.ops.object.select_all(action="DESELECT")
for ob in models:
    ob.select_set(True)
FILE = os.path.join(ROOT, "public", "assets", "models", "car.glb")
bpy.ops.export_scene.gltf(filepath=FILE, export_format="GLB", use_selection=True, export_texcoords=False, export_yup=True)
print("LAMPS", nose(np.array([0.66]), np.array([0.634]))[0], tail(np.array([0.7]), np.array([0.825]))[0], "BAR", float(ROOF(0.0)) + 0.076)
print(f"FILE {os.path.getsize(FILE) // 1024} KB")
if "--preview" in sys.argv:
    pictures(sys.argv[sys.argv.index("--preview") + 1:] or list(VIEWS))
