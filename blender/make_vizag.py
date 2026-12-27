"""Builds the Visakhapatnam harbour models from code and exports one GLB file.

Run from the project folder, with Blender 4.4:
  blender --background --python blender/make_vizag.py
Add  -- --preview  to also render a picture of each model into blender/preview (vizag-trawler.png and so on).

Blender's +Y is the front of each model, which becomes -Z (out over the water) in the game. Heights start at
the ground, or at the waterline for boats.

A material's name says how the game draws it: a skin from src/game/world/dockSurfaces.ts and a colour, for
example "wood-8a6a44". src/game/world/vizag.ts reads these names. Everything here is drawn by eye from free photos
of the real harbour. docs/VIZAG.md lists them.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
MODELS = []


def material(name):
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    rgb = [int(name.split("-")[1][i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    m.diffuse_color = (*rgb, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*linear, 1)
    return m


class Build:
    """Collects faces with their materials, then makes one object of them."""

    def __init__(self, name):
        self.name, self.verts, self.faces, self.skins, self.smooth = name, [], [], [], []
        self.at = Matrix()

    def add(self, verts, faces, skin, smooth=False):
        s = len(self.verts)
        self.verts += [self.at @ Vector(v) for v in verts]
        self.faces += [tuple(s + i for i in f) for f in faces]
        self.skins += [skin] * len(faces)
        self.smooth += [smooth] * len(faces)

    def box(self, at, size, skin, turn=(0, 0, 0)):
        x, y, z = (s / 2 for s in size)
        m = Matrix.Translation(at) @ Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        v = [m @ Vector(c) for c in ((-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z))]
        self.add(v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], skin)

    def tube(self, a, b, r, skin, n=7, r2=None, caps=True):
        a, b = Vector(a), Vector(b)
        q = (b - a).to_track_quat("Z", "Y")
        ring = [Vector((math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n), 0)) for i in range(n)]
        v = [a + q @ (p * r) for p in ring] + [b + q @ (p * (r if r2 is None else r2)) for p in ring]
        self.add(v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], skin, True)
        if caps:
            self.add(v, [tuple(reversed(range(n))), tuple(range(n, 2 * n))], skin)

    def beam(self, a, b, w, skin, h=None):
        a, b = Vector(a), Vector(b)
        q = (b - a).to_track_quat("Y", "Z")
        x, z = w / 2, (h or w) / 2
        v = [p + q @ Vector((sx * x, 0, sz * z)) for p in (a, b) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.add(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], skin)

    def line(self, points, r, skin, n=4):
        for a, b in zip(points, points[1:]):
            self.tube(a, b, r, skin, n, caps=False)

    def lathe(self, profile, at, skin, n=12, flat=False):
        v = [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n), at[2] + z) for r, z in profile for i in range(n)]
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(profile) - 1) for i in range(n)]
        self.add(v, f, skin, not flat)

    def blob(self, at, size, skin, n=9, m=5, rough=0.0, seed=0):
        v, f = [], []
        for j in range(m + 1):
            a = math.pi * j / m
            for i in range(n):
                b = 2 * math.pi * i / n
                p = Vector((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), -math.cos(a)))
                p *= 1 + rough * noise.noise(p * 2.1 + Vector((seed, seed * 3, 1)))
                v.append((at[0] + p.x * size[0], at[1] + p.y * size[1], at[2] + p.z * size[2]))
        for j in range(m):
            for i in range(n):
                f.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
        self.add(v, f, skin, True)

    def tyre(self, at, r, skin="dull-141618", turn="X", n=12):
        v, f, m = [], [], 5
        for i in range(n):
            a = 2 * math.pi * i / n
            for k in range(m):
                b = 2 * math.pi * k / m
                d, o = r + 0.34 * r * math.cos(b), 0.34 * r * math.sin(b)
                p = (o, d * math.cos(a), d * math.sin(a)) if turn == "X" else (d * math.cos(a), o, d * math.sin(a))
                v.append((at[0] + p[0], at[1] + p[1], at[2] + p[2]))
        for i in range(n):
            for k in range(m):
                f.append((i * m + k, i * m + (k + 1) % m, ((i + 1) % n) * m + (k + 1) % m, ((i + 1) % n) * m + k))
        self.add(v, f, skin, True)

    def done(self, recalc=True):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        slots = {}
        for p, skin, smooth in zip(me.polygons, self.skins, self.smooth):
            if skin not in slots:
                slots[skin] = len(slots)
                me.materials.append(material(skin))
            p.material_index = slots[skin]
            p.use_smooth = smooth
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(ob)
        if recalc:
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.mesh.normals_make_consistent(inside=False)
            bpy.ops.object.mode_set(mode="OBJECT")
            ob.select_set(False)
        MODELS.append(ob)
        return ob


# ---------------------------------------------------------------- boats

def hull(b, length, edge, bands, inside, deck, steps=22, stem=0.5):
    """A wooden hull. `edge(t)` gives half its width and the height of its side, from stern (0) to bow (1)."""
    def side(t, up):
        wide, high = edge(t)
        flare = 0.9 + up * 0.55 if up < 0 else 0.9 + 0.1 * up ** 1.3
        lean = max(0.0, (t - 0.72) / 0.28) ** 2 * stem * (up - 0.2)
        return wide * flare, -length / 2 + length * t + lean, up * high

    for s in (-1, 1):
        for low, top, skin in bands:
            v, f = [], []
            for i in range(steps + 1):
                for up in (low, (low + top) / 2, top):
                    x, y, z = side(i / steps, up)
                    v.append((s * x, y, z))
            for i in range(steps):
                for j in (0, 1):
                    q = (i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1)
                    f.append(q if s > 0 else q[::-1])
            b.add(v, f, skin, True)
        # The inner side, a cap of wood on the edge, and a rubbing strip.
        v, f = [], []
        for i in range(steps + 1):
            for up in (0.3, 1):
                x, y, z = side(i / steps, up)
                v.append((s * max(0.0, x - 0.07), y, z))
        for i in range(steps):
            q = (i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
            f.append(q if s > 0 else q[::-1])
        b.add(v, f, inside, True)
        for i in range(steps):
            (x1, y1, z1), (x2, y2, z2) = side(i / steps, 1), side((i + 1) / steps, 1)
            b.beam((s * (x1 - 0.03), y1, z1 + 0.02), (s * (x2 - 0.03), y2, z2 + 0.02), 0.15, "wood-8a6a44", 0.07)
    for low, top, skin in bands:
        (x1, y, z1), (x2, _, z2) = side(0, low), side(0, top)
        b.add([(-x1, y, z1), (x1, y, z1), (x2, y, z2), (-x2, y, z2)], [(0, 1, 2, 3)], skin)
    wide, high = edge(0)
    b.add([(-wide, -length / 2 + 0.05, high), (wide, -length / 2 + 0.05, high), (wide, -length / 2 + 0.05, 0.2), (-wide, -length / 2 + 0.05, 0.2)], [(0, 1, 2, 3)], inside)
    v, f = [], []
    for i in range(13):
        x, y, _ = side(i / 12 * 0.95, 0.5)
        z = deck(i / 12)
        v += [(-x, y, z), (x, y, z)]
    b.add(v, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(12)], "wood-6f6350")
    return side


def trawler(name, main, second, foot, cabin, trim, seed):
    """The wooden trawlers of Vizag's inner fishing harbour, 11 m: a high painted bow, a low cabin full of
    windows just behind it, green masts, and nets heaped on every roof."""
    r = random.Random(seed)
    b = Build(name)
    edge = lambda t: (1.78 * (1 - max(0, (t - 0.45) / 0.55) ** 2.4) * (0.86 + 0.14 * min(1, t * 5)) + 0.03, 0.98 + 1.35 * max(0, (t - 0.38) / 0.62) ** 1.7)
    deck = lambda t: edge(t)[1] - 0.55
    side = hull(b, 11, edge, [(-0.6, 0.05, "metal-5a2a20"), (0.05, 0.2, foot), (0.2, 0.68, main), (0.68, 0.74, "metal-e8e2cc"), (0.74, 1, second)], "metal-7f978f", deck, stem=0.95)
    for s in (-1, 1):
        for t in (0.13, 0.32, 0.52, 0.7):
            x, y, z = side(t, 0.62)
            b.tyre((s * (x + 0.1), y, 0.52), 0.25)
            b.tube((s * (x + 0.08), y, 0.72), (s * (x + 0.02), y, edge(t)[1]), 0.013, "dull-8d7c5c", 4, caps=False)
        # Planks show as thin lines on the bow.
        for up in (0.34, 0.5):
            pts = [side(0.05 + i * 0.09, up) for i in range(10)]
            for p, q in zip(pts, pts[1:]):
                b.beam((s * (p[0] + 0.004), p[1], p[2]), (s * (q[0] + 0.004), q[1], q[2]), 0.018, "metal-3a3326", 0.022)
    # Cabin.
    low, sill, head, top = 0.6, 1.75, 2.4, 2.72
    y1, y2, w = 0.35, 3.0, 1.02
    b.box((0, (y1 + y2) / 2, (low + sill) / 2), (2 * w, y2 - y1, sill - low), cabin)
    b.box((0, (y1 + y2) / 2, (head + top) / 2), (2 * w, y2 - y1, top - head), cabin)
    b.box((0, (y1 + y2) / 2, sill - 0.05), (2 * w + 0.05, y2 - y1 + 0.05, 0.09), trim)
    b.box((0, (y1 + y2) / 2, 2.07), (2 * w - 0.12, y2 - y1 - 0.12, head - sill), "glow-1c1a10")
    for x in (-w + 0.05, -0.34, 0.34, w - 0.05):
        for y in (y1 + 0.04, y2 - 0.04):
            b.box((x, y, 2.07), (0.09, 0.09, head - sill), cabin)
    for y in (0.95, 1.6, 2.3):
        for x in (-w + 0.04, w - 0.04):
            b.box((x, y, 2.07), (0.09, 0.1, head - sill), cabin)
    b.box((0, (y1 + y2) / 2 - 0.1, top + 0.04), (2 * w + 0.5, y2 - y1 + 0.9, 0.08), trim)
    b.box((0, (y1 + y2) / 2 - 0.1, top + 0.09), (2 * w + 0.38, y2 - y1 + 0.78, 0.05), "metal-8a9a94")
    b.box((0.45, y1 - 0.02, 1.4), (0.62, 0.05, 1.5), trim)
    # Rails round the roof, with nets, floats, drums and a tarpaulin piled inside them.
    for s in (-1, 1):
        b.beam((s * 1.2, -0.05, top + 0.55), (s * 1.2, 3.2, top + 0.55), 0.05, "metal-56786a")
        for y in (0, 1.05, 2.1, 3.15):
            b.beam((s * 1.2, y, top + 0.1), (s * 1.2, y, top + 0.55), 0.045, "metal-56786a")
    nets = ["dull-2f7566", "dull-37584c", "dull-1f6f86", "dull-4a7a4a", "dull-a8552c"]
    for i in range(5):
        b.blob((r.uniform(-0.6, 0.6), 0.4 + i * 0.58, top + 0.28), (0.62, 0.48, 0.3 + r.random() * 0.22), nets[(i + seed) % 5], 10, 5, 0.5, seed + i)
    b.blob((-0.15, 1.9, top + 0.55), (0.9, 0.62, 0.22), "dull-2a62a8", 10, 4, 0.4, seed + 9)
    for x, y in ((0.85, 0.35), (-0.85, 2.9)):
        b.lathe([(0.001, 0.62), (0.2, 0.62), (0.21, 0.32), (0.2, 0), (0.001, 0)], (x, y, top + 0.12), "paint-2a78b4", 9)
    for i in range(8):
        b.blob((r.uniform(-0.9, 0.9), r.uniform(0.2, 2.9), top + 0.62 + r.random() * 0.12), (0.1, 0.1, 0.1), "dull-d8661f" if i % 3 else "dull-e0c23a", 6, 4)
    # Mast, stays and the gallows over the stern, all in green. Lamps hang where the game puts its light.
    green = "metal-5f7d6a"
    b.tube((0, -2.2, deck(0.3)), (0, -2.2, 6.4), 0.06, green)
    b.beam((-0.6, -2.2, 5.3), (0.6, -2.2, 5.3), 0.05, green)
    b.beam((0, -2.2, 3.4), (0, -4.9, 4.5), 0.07, green)
    for to in ((0, 5.15, edge(0.97)[1] + 0.1), (-1.6, 0.2, 1.05), (1.6, 0.2, 1.05), (-1.4, -4.8, 3.4), (1.4, -4.8, 3.4)):
        b.tube((0, -2.2, 6.2), to, 0.011, "dull-3a4144", 3, caps=False)
    b.lathe([(0.05, 0), (0.065, 0.05), (0.065, 0.14), (0.04, 0.19)], (0, -2.2, 6.16), "glow-ffe2a8", 7)
    b.box((-0.5, -2.2, 5.18), (0.08, 0.08, 0.12), "glow-8d2016")
    b.box((0.5, -2.2, 5.18), (0.08, 0.08, 0.12), "glow-14663a")
    for s in (-1, 1):
        b.tube((s * 1.4, -4.8, 0.6), (s * 1.3, -4.7, 3.45), 0.07, green)
        b.tube((s * 1.4, -3.5, 0.6), (s * 1.3, -4.6, 3.0), 0.05, green)
        b.box((s * 1.52, -4.1, 1.45), (0.09, 1.2, 0.9), "wood-5e4a35", (0, s * 0.12, 0))
    b.tube((-1.35, -4.7, 3.42), (1.35, -4.7, 3.42), 0.075, green)
    for y, z in ((-0.1, 2.95), (-3.5, 3.5)):
        b.box((0, y - 0.1, z + 0.07), (0.26, 0.14, 0.09), "metal-1a1e20")
        b.box((0, y - 0.08, z + 0.02), (0.22, 0.1, 0.05), "glow-ffd79a")
    b.beam((0, -2.2, 3.62), (0, -3.6, 3.6), 0.045, green)
    # Winch, a heap of net on the after deck, ice boxes and baskets.
    b.tube((-0.75, -0.9, 0.95), (0.75, -0.9, 0.95), 0.2, "metal-6d3d22", 11)
    for x in (-0.8, 0, 0.8):
        b.tube((x - 0.03, -0.9, 0.95), (x + 0.03, -0.9, 0.95), 0.32, green, 12)
    for i in range(4):
        b.blob((r.uniform(-0.5, 0.5), -2.0 - i * 0.55, 0.62), (0.66, 0.5, 0.34), nets[(i + 2 + seed) % 5], 10, 5, 0.5, seed + 20 + i)
    for i, c in enumerate(("paint-2f6fa0", "paint-c8462c", "paint-d8d6c8")):
        b.box((-0.95 + i * 0.06, -1.55 - i * 0.66, 0.68), (0.55, 0.6, 0.4), c, (0, 0, r.uniform(-0.15, 0.15)))
    # A garland of marigolds and lime on the stem, as every boat here has.
    x, y, z = side(1, 0.86)
    for i in range(9):
        a = math.pi * (i / 8 - 0.5)
        b.blob((0.24 * math.sin(a), y - 0.06, z - 0.18 * math.cos(a)), (0.045, 0.045, 0.045), "dull-e8901c", 5, 3)
    # A small pennant on the mast.
    b.add([(0, -2.2, 6.7), (0, -2.75, 6.6), (0, -2.2, 6.42)], [(0, 1, 2)], "dull-c8381f")
    b.add([(0.01, -2.2, 6.7), (0.01, -2.75, 6.6), (0.01, -2.2, 6.42)], [(2, 1, 0)], "dull-c8381f")
    b.tube((0, -2.2, 6.4), (0, -2.2, 6.75), 0.015, green, 4, caps=False)
    b.done(False)


def fibre_boat():
    """The long open boats of glass fibre: painted by the copy's colour, with a yellow edge, nets and an outboard engine."""
    b = Build("fibre-boat")
    edge = lambda t: (0.92 * (1 - max(0, (t - 0.4) / 0.6) ** 2.1) * (0.8 + 0.2 * min(1, t * 4)) + 0.02, 0.62 + 0.75 * max(0, (t - 0.35) / 0.65) ** 2)
    hull(b, 8.6, edge, [(-0.5, 0.1, "metal-23343c"), (0.1, 0.66, "paint-ffffff"), (0.66, 1, "metal-d9a21b")], "metal-3f9ab0", lambda t: edge(t)[1] - 0.42, 16, 0.8)
    for y in (-2.9, -1.2, 0.6, 2.2):
        t = (y + 4.3) / 8.6
        b.box((0, y, edge(t)[1] - 0.12), (edge(t)[0] * 1.8, 0.24, 0.05), "metal-3c86a0")
    for i, (y, c) in enumerate(((-2.1, "dull-d06a3a"), (-0.4, "dull-4f8f4a"), (1.4, "dull-c8c4b4"))):
        b.blob((0.05 * (-1) ** i, y, 0.55), (0.55, 0.72, 0.3), c, 10, 5, 0.6, 40 + i)
    b.box((0, -4.35, 0.82), (0.24, 0.3, 0.42), "dull-22384a")
    b.box((0, -4.42, 0.3), (0.1, 0.14, 0.9), "metal-3a4144")
    b.beam((0, -4.2, 0.92), (0.1, -3.6, 1.0), 0.04, "metal-1a1e20")
    b.tube((0.35, -2.6, 0.72), (0.5, 2.9, 1.0), 0.03, "wood-a08a5a", 5)
    b.done(False)


def ship():
    """An offshore supply ship with an orange hull, 48 m. Two of these lie in the real photos."""
    b = Build("ship")
    n, L = 20, 48
    def w(t):
        return 5.6 * (1 - max(0, (t - 0.72) / 0.28) ** 2.2) + 0.05
    def h(t):
        return 3.0 + 3.4 * max(0, min(1, (t - 0.6) / 0.08)) + 0.9 * max(0, (t - 0.8) / 0.2) ** 2
    for s in (-1, 1):
        for low, top, skin in ((-1, 0.4, "metal-23272a"), (0.4, 1, "metal-cc5a26")):
            v, f = [], []
            for i in range(n + 1):
                t = i / n
                for k in (0, 1):
                    z = (low, top)[k] if (low, top)[k] < 0.9 else h(t)
                    v.append((s * w(t), -L / 2 + L * t + max(0, t - 0.75) * z * 1.2, z))
            for i in range(n):
                q = (i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1)
                f.append(q if s > 0 else q[::-1])
            b.add(v, f, skin)
        b.beam((s * 5.5, -23.5, 4.0), (s * 5.5, 5, 4.0), 0.12, "metal-d8d6c8")
        for i in range(8):
            b.beam((s * 5.5, -23 + i * 4, 2.9), (s * 5.5, -23 + i * 4, 4), 0.12, "metal-d8d6c8")
    b.box((0, -L / 2 + 0.05, 1.2), (11.1, 0.1, 3.8), "metal-cc5a26")
    b.box((0, -8, 2.95), (10.9, 31, 0.1), "metal-3f5a4a")
    b.box((0, 14, 6.3), (9, 14, 0.12), "metal-3f5a4a")
    for z, wide, deep, y in ((7.6, 10.2, 9.5, 11.5), (10.1, 9.4, 8, 11.8), (12.4, 8.6, 5.4, 12.4)):
        b.box((0, y, z), (wide, deep, 2.4), "paint-dedcd0")
        b.box((0, y, z + 1.22), (wide + 0.7, deep + 0.7, 0.12), "metal-a8a69a")
        for i in range(6):
            x = (i - 2.5) * wide / 6.4
            for y2 in (y + deep / 2 + 0.03, y - deep / 2 - 0.03):
                b.box((x, y2, z + 0.25), (wide / 9, 0.04, 0.7), "glow-c89a52" if (i + int(z)) % 3 else "glow-1a2226")
        for i in range(4):
            for s in (-1, 1):
                b.box((s * (wide / 2 + 0.03), y + (i - 1.5) * deep / 4.6, z + 0.25), (0.04, deep / 7, 0.7), "glow-c89a52" if (i + int(z)) % 2 else "glow-1a2226")
    b.tube((0, 11, 13.6), (0, 11, 21), 0.22, "metal-d8d6c8")
    for z, w2 in ((16, 3.2), (18, 2.4), (20, 1.4)):
        b.beam((-w2, 11, z), (w2, 11, z), 0.14, "metal-d8d6c8")
    b.box((0, 11.2, 17), (2.6, 0.3, 0.25), "metal-e8e6dc")
    b.lathe([(1.2, 0), (1.05, 4.6)], (-2.9, 7.6, 11), "metal-cc5a26", 10)
    b.lathe([(1.2, 0), (1.05, 4.6)], (2.9, 7.6, 11), "metal-cc5a26", 10)
    b.tube((3.9, -6, 3), (3.9, -6, 9.4), 0.5, "metal-d9a21b", 9)
    b.beam((3.9, -6, 9.2), (1.6, -17, 11.2), 0.7, "metal-d9a21b")
    r = random.Random(4)
    for i in range(7):
        b.box((-2 + (i % 2) * 4, -20 + i * 2.7, 4.2), (2.4, 2.3, 2.4), r.choice(["paint-2f6fa0", "paint-b9b5a4", "paint-8a3a26"]))
    for x, y in ((-5.2, -23), (5.2, -23), (0, 22.6)):
        b.box((x, y, h((y + 24) / 48) + 1.4), (0.3, 0.3, 0.3), "glow-ffe2a8")
    b.done()


# ---------------------------------------------------------------- the port

def crane(name, fine):
    """The tall ship-to-shore cranes of the container terminal, with their arms raised, 62 m to the tip.
    The legs stand where the game's first cranes had theirs."""
    b = Build(name)
    main, dark, grey = "metal-9c5f3c", "metal-6e4630", "metal-8a9092"
    for x in (-6, 6):
        for y in (-5, 5):
            b.box((x, y, 1), (1.0, 3.2, 0.9), dark)
            b.box((x, y, 17), (1.1, 1.1, 32), main)
            if fine:
                for d in (-1.1, -0.4, 0.4, 1.1):
                    b.tube((x - 0.2, y + d, 0.34), (x + 0.2, y + d, 0.34), 0.32, "metal-1a1e20", 9)
        b.box((x, 0, 9), (0.95, 10, 1.3), main)
        b.beam((x, -5, 9.5), (x, 5, 31), 0.55, main)
        b.box((x, 0, 32.5), (1.1, 13, 1.4), main)
    for y in (-5, 5):
        b.box((0, y, 9), (12, 0.9, 1.3), main)
        b.box((0, y, 32.5), (12, 1.0, 1.4), main)
    # Fixed part of the girder over the quay, engine house and counterweight.
    for x in (-2, 2):
        b.beam((x, -19, 34.4), (x, 7, 34.4), 0.8, main, 1.6)
    for i in range(9):
        b.beam((-2, -19 + i * 3.2, 34.4), (2, -19 + i * 3.2, 34.4), 0.35, dark)
    b.box((0, -11, 37.2), (5, 8.5, 3.8), "paint-c9c5b4")
    b.box((0, -11, 39.2), (5.3, 8.8, 0.2), "metal-5b6163")
    # The tall A over the water side legs.
    for s in (-1, 1):
        b.beam((s * 5.4, 5, 33), (s * 1.6, 3.4, 52), 0.75, main)
        b.beam((s * 5.4, -5, 33), (s * 1.6, 2.6, 51.5), 0.5, main)
        b.beam((s * 1.6, 3.2, 51.5), (s * 2, -18, 35.4), 0.22, grey)
    b.beam((-1.8, 3.2, 52), (1.8, 3.2, 52), 0.8, main)
    b.beam((-3.6, 4.2, 42.5), (3.6, 4.2, 42.5), 0.5, dark)
    # The raised arm: a lattice box, leaning a little over the water.
    foot, tip = Vector((0, 7.4, 34.6)), Vector((0, 13.6, 73))
    n = 16 if fine else 8
    out = Vector((0, 1.9, -0.31))
    at = lambda i, x, o: tuple(foot.lerp(tip, i / n) + Vector((x, 0, 0)) + out * o)
    for x in (-2, 2):
        b.beam(at(0, x, 0), at(n, x, 0), 0.6, main, 0.9)
        b.beam(at(0, x, 1), at(n, x, 1), 0.34, main)
        for i in range(n):
            b.beam(at(i, x, i % 2), at(i + 1, x, 1 - i % 2), 0.2, dark)
    for i in range(n + 1):
        b.beam(at(i, -2, 0), at(i, 2, 0), 0.26, dark)
        if i < n:
            b.beam(at(i, -2 if i % 2 else 2, 0), at(i + 1, 2 if i % 2 else -2, 0), 0.16, dark)
    for x in (-1.6, 1.6):
        b.beam((x, 3.4, 52), at(n * 0.62, x, 0), 0.2, grey)
    # Driver's cab, ropes, stairs, lamps.
    b.box((3.4, 1, 32), (2.2, 2.6, 2.4), "paint-d8d6c8")
    b.box((3.4, 2.34, 32.1), (1.9, 0.06, 1.5), "glow-c89a52")
    for i in range(7 if fine else 0):
        a, c = ((-4, 0.5) if i % 2 else (0.5, -4))
        z = 1.6 + i * 4.3
        for d in (-0.4, 0.4):
            b.beam((7.1 + d, a, z), (7.1 + d, c, z + 4.3), 0.1, grey, 0.22)
        b.beam((7.5, a, z + 1), (7.5, c, z + 5.3), 0.05, grey)
        for k in range(1, 13):
            t = k / 13
            b.box((7.1, a + (c - a) * t, z + 4.3 * t), (0.75, 0.25, 0.04), "metal-5b6163")
    for x, y in ((-4, 5.6), (4, 5.6), (-4, -5.6), (4, -5.6)):
        b.box((x, y, 31.6), (1.2, 0.25, 0.4), "glow-ffc27a")
    b.box((0, 13.6, 73.6), (0.5, 0.5, 0.5), "glow-ff2a14")
    b.box((0, 3.2, 52.8), (0.4, 0.4, 0.4), "glow-ff2a14")
    b.done()


def yard_crane():
    """The rubber-tyred cranes that stack containers behind the quay."""
    b = Build("yard-crane")
    c = "metal-c08a2a"
    for x in (-11, 11):
        for y in (-3.6, 3.6):
            b.box((x, y, 9.5), (0.7, 0.7, 16.6), c)
            b.tube((x - 0.35, y, 0.8), (x + 0.35, y, 0.8), 0.8, "dull-141618", 10)
        b.box((x, 0, 1.7), (0.9, 9, 0.9), c)
    for y in (-3.6, 3.6):
        b.box((0, y, 18.2), (24.5, 0.8, 1.3), c)
    b.box((-3, 0, 19.2), (4, 7.6, 1.2), "metal-7d8284")
    b.box((0.4, 0, 16.4), (1.8, 1.8, 2), "paint-d8d6c8")
    for x in (-8, 0, 8):
        b.box((x, 3.9, 17.4), (0.9, 0.2, 0.3), "glow-ffc27a")
    b.done()


def storage():
    """Refinery and oil jetty: white tanks with stairs round them, a flare and a striped chimney."""
    b = Build("tank")
    b.lathe([(9, 0), (9, 10.6), (8.6, 10.9), (4, 11.8), (0.01, 12.1)], (0, 0, 0), "plaster-c9c6b8", 28)
    b.lathe([(9.06, 9.4), (9.06, 10.1)], (0, 0, 0), "metal-3a6f86", 28)
    for i in range(26):
        a = i * 0.075 + 0.4
        b.box((9.45 * math.cos(a), 9.45 * math.sin(a), 0.4 + i * 0.4), (0.9, 0.7, 0.06), "metal-7d8284", (0, 0, a))
    for i in range(24):
        a, c = 2 * math.pi * i / 24, 2 * math.pi * (i + 1) / 24
        b.beam((8.8 * math.cos(a), 8.8 * math.sin(a), 11.8), (8.8 * math.cos(c), 8.8 * math.sin(c), 11.8), 0.07, "metal-8a9092")
        b.beam((8.8 * math.cos(a), 8.8 * math.sin(a), 10.7), (8.8 * math.cos(a), 8.8 * math.sin(a), 11.8), 0.06, "metal-8a9092")
    b.done()

    b = Build("chimney")
    for i in range(9):
        z1, z2 = i * 5.4, (i + 1) * 5.4
        r1, r2 = 2.0 - z1 * 0.021, 2.0 - z2 * 0.021
        b.lathe([(r1, z1), (r2, z2)], (0, 0, 0), "plaster-b9b4a6" if i % 2 == 0 or i < 4 else "plaster-a83a26", 14)
    b.lathe([(1.0, 48.6), (0.8, 48.6), (0.8, 46)], (0, 0, 0), "metal-23272a", 14)
    for a in (0, math.pi):
        b.box((1.15 * math.cos(a), 1.15 * math.sin(a), 48.3), (0.35, 0.35, 0.35), "glow-ff2a14")
    b.done()

    b = Build("flare")
    for i in range(3):
        a = 2 * math.pi * i / 3
        p = lambda z: (1.6 * (1 - z / 60) * math.cos(a), 1.6 * (1 - z / 60) * math.sin(a), z)
        c = 2 * math.pi * (i + 1) / 3
        q = lambda z: (1.6 * (1 - z / 60) * math.cos(c), 1.6 * (1 - z / 60) * math.sin(c), z)
        b.beam(p(0), p(42), 0.16, "metal-7d8284")
        for k in range(11):
            b.beam(p(k * 3.8), q(k * 3.8 + 3.8), 0.07, "metal-7d8284")
            b.beam(p(k * 3.8), q(k * 3.8), 0.07, "metal-7d8284")
    b.tube((0, 0, 0), (0, 0, 44), 0.28, "metal-5b6163")
    for i, (r1, z, tall) in enumerate(((0.8, 45.2, 1.5), (0.55, 46.8, 1.6), (0.3, 48.2, 1.3))):
        b.blob((0.35 * i, 0, z), (r1, r1, tall), "glow-ff8a2a" if i else "glow-ffc25a", 8, 6, 0.35, i)
    b.done()

    # An overhead water tank of concrete, as every Indian town has.
    b = Build("water-tower")
    for i in range(8):
        a, c = 2 * math.pi * i / 8, 2 * math.pi * (i + 1) / 8
        b.beam((3.6 * math.cos(a), 3.6 * math.sin(a), 0), (3.6 * math.cos(a), 3.6 * math.sin(a), 16), 0.5, "plaster-b4ae9c")
        for z in (5, 10.5):
            b.beam((3.6 * math.cos(a), 3.6 * math.sin(a), z), (3.6 * math.cos(c), 3.6 * math.sin(c), z), 0.4, "plaster-b4ae9c")
    b.lathe([(0.5, 15.8), (4.2, 16), (6.2, 18.4), (6.2, 22.6), (6.5, 22.7), (6.5, 23), (3.4, 24.6), (0.9, 25.1), (0.9, 25.8), (0.01, 26)], (0, 0, 0), "plaster-c4bda8", 24)
    b.lathe([(6.26, 19.2), (6.26, 20.6)], (0, 0, 0), "metal-3a78a0", 24)
    b.tube((0, 0, 0), (0, 0, 16), 0.7, "plaster-b4ae9c", 10)
    b.done()


def gateway():
    """The gateway of the fishing harbour: a carved beam on heavy pillars, a row of small shrines along the top,
    a round medallion, and a stone boat at each side. The real one also has a pillar in the middle of the road."""
    b = Build("gateway")
    stone, shade, deep = "plaster-d8cba4", "plaster-b8a87c", "plaster-94845c"
    for s in (-1, 1):
        x = s * 8.3
        for z, w, h in ((0.3, 2.5, 0.6), (0.75, 2.2, 0.3), (1.05, 2.0, 0.3)):
            b.box((x, 0, z), (w, w, h), shade if z > 0.5 and z < 1 else stone)
        b.box((x, 0, 3.4), (1.35, 1.35, 4.4), stone)
        for z in (1.7, 3.1, 4.5):
            b.box((x, 0, z), (1.6, 1.6, 0.16), shade)
        for t in (0, math.pi / 2, math.pi, -math.pi / 2):
            m = Matrix.Rotation(t, 4, "Z") @ Vector((0, 0.7, 0))
            b.box((x + m.x, m.y, 2.4), (0.8 if abs(m.y) > 0.1 else 0.06, 0.06 if abs(m.y) > 0.1 else 0.8, 0.9), deep)
        for z, w in ((5.6, 1.7), (5.8, 2.1), (6.02, 2.6), (6.24, 3.1)):
            b.box((x, 0, z), (w, w * 0.72, 0.2), shade if int(z * 10) % 4 else stone)
        # Lower side shrine with a boat on its roof.
        y0 = s * 11.4
        for sx in (-0.9, 0.9):
            b.box((y0 + sx, 0, 1.7), (0.5, 0.9, 3.4), stone)
        b.box((y0, 0, 3.55), (2.9, 1.7, 0.3), shade)
        b.box((y0, 0, 3.8), (3.3, 2.0, 0.2), stone)
        for sy in (-1, 1):
            v, f = [], []
            for i in range(9):
                t = i / 8 * 2 - 1
                z = 4.35 + 0.75 * t * t
                v += [(y0 + t * 1.5, sy * 0.42 * (1 - t * t), z), (y0 + t * 1.2, 0, 3.92)]
            b.add(v, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(8)], stone)
        b.add([(y0 - 0.1, 0, 4.4), (y0 + 1.0, 0, 4.7), (y0 - 0.1, 0, 6.5)], [(0, 1, 2)], stone)
        b.add([(y0 - 0.1, 0.02, 4.4), (y0 - 0.1, 0.02, 6.5), (y0 + 1.0, 0.02, 4.7)], [(0, 1, 2)], stone)
    # The beam, in stepped courses that stick out more and more.
    for z, d, h, c in ((6.55, 1.5, 0.42, stone), (6.9, 1.75, 0.28, shade), (7.3, 1.45, 0.52, stone), (7.68, 1.9, 0.24, shade), (7.9, 2.2, 0.2, stone)):
        b.box((0, 0, z), (19.6 + d * 0.8, d, h), c)
    for i in range(34):
        for s in (-1, 1):
            b.box((-9.4 + i * 0.57, s * 0.76, 7.3), (0.3, 0.08, 0.34), deep)
    # Small shrines along the top, each with a rounded roof and a pot.
    for i in range(13):
        x = -9 + i * 1.5
        if abs(x) < 1.4:
            continue
        b.box((x, 0, 8.32), (1.0, 1.0, 0.64), stone)
        b.box((x, 0, 8.68), (1.24, 1.24, 0.12), shade)
        for s in (-1, 1):
            b.box((x, s * 0.52, 8.3), (0.4, 0.06, 0.42), deep)
        b.lathe([(0.5, 0), (0.56, 0.16), (0.44, 0.36), (0.18, 0.48), (0.1, 0.56), (0.15, 0.66), (0.01, 0.84)], (x, 0, 8.74), stone, 10)
    b.box((0, 0, 8.9), (3.0, 1.3, 1.8), stone)
    b.box((0, 0, 9.88), (3.4, 1.6, 0.2), shade)
    b.lathe([(1.2, 0), (1.3, 0.3), (0.95, 0.75), (0.35, 1.0), (0.2, 1.15), (0.28, 1.3), (0.01, 1.62)], (0, 0, 9.98), stone, 14)
    for s in (-1, 1):
        n = 20
        ring = [(0.82 * math.cos(2 * math.pi * i / n), s * 0.68, 8.95 + 0.82 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        b.add(ring, [tuple(range(n)) if s < 0 else tuple(reversed(range(n)))], "metal-23506a")
        # A fish on the medallion.
        b.add([(-0.5, s * 0.7, 8.95), (-0.05, s * 0.7, 9.2), (0.35, s * 0.7, 8.95), (0.62, s * 0.7, 9.17), (0.62, s * 0.7, 8.73), (0.35, s * 0.7, 8.94), (-0.05, s * 0.7, 8.7)],
              [(0, 1, 2, 6), (2, 3, 4)], "glow-b8a878")
    # Floodlights at the foot of each pillar.
    for s in (-1, 1):
        for y in (-1.6, 1.6):
            b.box((s * 7.2, y, 0.25), (0.4, 0.25, 0.3), "glow-e8f0ff")
    b.done()


def lorry():
    """An Indian ten-wheeler: a painted cab with a crown board, and high wooden sides in the copy's colour."""
    b = Build("lorry")
    cab, trim = "metal-d8801c", "metal-e8d8a0"
    b.box((0, 0, 0.92), (0.95, 8.4, 0.24), "metal-23272a")
    for y in (3.0, -1.5, -2.75):
        for s in (-1, 1):
            b.tube((s * 0.72, y, 0.52), (s * 1.12, y, 0.52), 0.52, "dull-141618", 12)
            b.tube((s * 1.0, y, 0.52), (s * 1.14, y, 0.52), 0.24, "metal-a83a26", 10)
    b.box((0, 3.4, 1.4), (2.3, 1.7, 1.0), cab)
    b.box((0, 3.32, 2.75), (2.26, 1.5, 0.32), cab)
    b.box((0, 3.32, 2.24), (2.12, 1.42, 0.7), "glow-10161a")
    for x in (-1.08, 0, 1.08):
        b.box((x, 4.03, 2.24), (0.1, 0.1, 0.72), cab)
    for s in (-1, 1):
        b.box((s * 1.08, 2.64, 2.24), (0.1, 0.12, 0.72), cab)
        b.box((s * 0.82, 4.28, 1.3), (0.3, 0.05, 0.22), "glow-3a3424")
        b.box((s * 1.36, 3.95, 2.3), (0.2, 0.06, 0.42), "metal-1a1e20")
        b.box((s * 1.17, 3.35, 1.42), (0.03, 1.2, 0.5), "metal-1f6a4a")
        b.box((s * 1.19, 3.35, 1.42), (0.02, 0.5, 0.24), trim)
    b.box((0, 4.28, 1.55), (1.2, 0.05, 0.42), "metal-1a1e20")
    b.box((0, 4.34, 0.82), (2.4, 0.18, 0.28), "metal-d9c21b")
    for i in range(6):
        b.box((-1 + i * 0.4, 4.44, 0.82), (0.2, 0.02, 0.28), "metal-1a1e20")
    # Crown board over the windscreen, with painted diamonds, and tassels under it.
    b.box((0, 3.95, 3.12), (2.5, 0.12, 0.5), "metal-a82a1e")
    for i in range(7):
        b.box((-1.02 + i * 0.34, 4.02, 3.12), (0.2, 0.03, 0.2), "metal-e8c23a" if i % 2 else "metal-2a8a5a", (0, math.pi / 4, 0))
    for i in range(9):
        b.box((-1 + i * 0.25, 4.08, 2.72), (0.05, 0.03, 0.22), "dull-151515")
    # Wooden body.
    b.box((0, -1.05, 1.12), (2.4, 6.3, 0.16), "wood-6f5a40")
    for s in (-1, 1):
        for i in range(5):
            b.box((s * 1.19, -1.05, 1.38 + i * 0.36), (0.05, 6.3, 0.32), "paint-ffffff")
        for i in range(8):
            b.box((s * 1.24, -4.1 + i * 0.87, 2.1), (0.07, 0.1, 1.85), "metal-a83a26")
        b.box((s * 1.25, -1.05, 3.0), (0.05, 6.3, 0.09), trim)
    for y in (2.08, -4.18):
        b.box((0, y, 2.05), (2.36, 0.06, 1.75), "paint-ffffff")
        b.box((0, y - 0.04 if y < 0 else y + 0.04, 2.05), (2.2, 0.03, 0.14), trim)
    b.blob((0, -1.1, 2.9), (1.1, 3.0, 0.5), "dull-2a5a8a", 12, 5, 0.25, 5)
    for s in (-1, 1):
        b.box((s * 0.95, -4.24, 0.98), (0.22, 0.05, 0.14), "glow-5a0c08")
    b.done()


# ---------------------------------------------------------------- the land

def palm():
    b = Build("palm")
    r = random.Random(3)
    pts = [Vector((0.9 * (i / 9) ** 2, 0.25 * math.sin(i / 3), 8.6 * i / 9)) for i in range(10)]
    for i in range(9):
        b.tube(pts[i], pts[i + 1], 0.2 - 0.011 * i, "wood-6a5c48", 7, 0.19 - 0.011 * i, caps=False)
    top = pts[-1]
    for i in range(20):
        a = i * 2.39996
        lift = 0.95 - 1.6 * (i / 19)
        long = 3.1 + r.random() * 0.8
        d = Vector((math.cos(a), math.sin(a), 0))
        across = Vector((-d.y, d.x, 0))
        spine = [top + d * long * t * (0.94 if lift > 0 else 0.86) + Vector((0, 0, lift * long * 0.55 * t - 1.9 * t * t)) for t in (0, 0.25, 0.5, 0.75, 1)]
        wide = [0.05, 0.34, 0.4, 0.28, 0.02]
        for s in (-1, 1):
            v = []
            for p, w in zip(spine, wide):
                v += [p, p + across * s * w + Vector((0, 0, -0.8 * w))]
            f = [(k * 2, k * 2 + 1, k * 2 + 3, k * 2 + 2) for k in range(4)]
            b.add(v, f, ["dull-3f5a2c", "dull-4c6a30", "dull-6a6a34"][i % 3])
            b.add(v, [q[::-1] for q in f], ["dull-34492a", "dull-3d5528", "dull-57562c"][i % 3])
    for i in range(6):
        b.blob((top.x + 0.25 * math.cos(i), top.y + 0.25 * math.sin(i), top.z - 0.28), (0.14, 0.14, 0.17), "dull-6b7a30", 6, 4)
    b.done(False)


def headland():
    """Dolphin's Nose with its lighthouse, as seen from the harbour mouth. Its places are the game's own: x is x, and
    y is minus z. The game moves it along with the player, so it looks as far away and as large as the real hill."""
    b = Build("headland")
    a0, a1, far = math.radians(43), math.radians(121), 415
    n, m, H = 150, 22, 66

    def height(t, s):
        # The nose: a steep round front, a long back, and a small dip in the middle.
        nose = 1 - max(0, 1 - t / 0.3) ** 2.3
        top = H * nose * (1 + 0.035 * math.sin(t * 9 + 1) - 0.09 * max(0, t - 0.55) + 0.02 * math.sin(t * 23))
        return top * (1 - (1 - s) ** 2.0) ** 0.8

    v, f, skins = [], [], []
    for i in range(n + 1):
        t = i / n
        a = a0 + (a1 - a0) * t
        for j in range(m + 1):
            s = j / m
            # The near shore bulges towards the harbour behind the nose.
            d = far - 30 * math.sin(min(1, t * 1.5) * math.pi / 2) + 74 * s
            x, y = math.sin(a) * d, math.cos(a) * d
            z = height(t, s)
            bump = noise.noise(Vector((x, y, 0)) * 0.11) * 3.4 + noise.noise(Vector((x, y, 7)) * 0.34) * 1.9
            v.append((x, y, -3.4 + z + bump * min(1, z / 8)))
    for i in range(n):
        for j in range(m):
            f.append((i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1))
    # Bare red rock at the foot, scrub above, darker trees in the folds.
    greens = ["land-3f4a34", "land-414c35", "land-3d4833", "land-444d37"]
    for q in f:
        c = sum((Vector(v[k]) for k in q), Vector()) / 4
        k = noise.noise(c * 0.05) + 0.5 * noise.noise(c * 0.21)
        skins.append("land-6e4630" if c.z < 1.6 + 2.2 * noise.noise(c * 0.09) else greens[int((k + 1) * 9) % 4])
    for q, skin in zip(f, skins):
        b.faces.append(q)
        b.skins.append(skin)
        b.smooth.append(True)
    b.verts = [Vector(p) for p in v]

    # The lighthouse: a square tower, white below and black above, with a gallery and a red dome.
    t = 0.2
    a = a0 + (a1 - a0) * t
    d = far - 30 * math.sin(min(1, t * 1.5) * math.pi / 2) + 74 * 0.62
    spot = Vector((math.sin(a) * d, math.cos(a) * d, height(t, 0.62) - 5.5))
    b.at = Matrix.Translation(spot) @ Matrix.Rotation(-a + 0.35, 4, "Z")
    b.box((0, 0, 3.0), (7.4, 6.4, 6.0), "land-e4e2da")
    b.box((0, 0, 6.2), (8, 7, 0.4), "land-b8b6ae")
    b.box((0, 0, 8.2), (5.0, 5.0, 4), "land-e4e2da")
    b.box((0, 0, 12.4), (4.7, 4.7, 4.6), "land-14171a")
    b.box((0, 0, 14.9), (6.2, 6.2, 0.4), "land-e4e2da")
    b.lathe([(1.7, 15.1), (1.7, 17.2)], (0, 0, 0), "lamp-ffdf9a", 10)
    b.lathe([(2.0, 17.2), (1.6, 18.3), (0.5, 19.0), (0.01, 19.8)], (0, 0, 0), "land-a02a1c", 10)
    b.box((8.5, 0, 2.2), (6, 5, 4.4), "land-d0cec4")
    b.at = Matrix()
    print("LIGHTHOUSE lamp at x %.1f y %.1f z %.1f" % (spot.x, spot.z + 16.2, -spot.y))
    # A few masts of the radio station further along the top.
    for t, tall in ((0.47, 17), (0.53, 23), (0.6, 14)):
        a = a0 + (a1 - a0) * t
        d = far - 30 * math.sin(min(1, t * 1.5) * math.pi / 2) + 74 * 0.7
        z = height(t, 0.7) - 6
        p = Vector((math.sin(a) * d, math.cos(a) * d, z))
        b.beam(p, p + Vector((0, 0, tall)), 0.6, "land-8a8c8a")
        b.box(p + Vector((0, 0, tall)), (0.9, 0.9, 0.9), "lamp-ff3a20")
    # Lamps of the road and jetty along its foot.
    for i in range(26):
        t = 0.2 + i * 0.031
        a = a0 + (a1 - a0) * t
        d = far - 30 * math.sin(min(1, t * 1.5) * math.pi / 2) + 2
        b.box((math.sin(a) * d, math.cos(a) * d, 3.0 + (i % 3) * 0.6), (0.9, 0.9, 0.9), "lamp-ffb45a")
    b.done(False)
    # Faces of the land must look towards the harbour.
    me = MODELS[-1].data
    up = sum(1 if p.normal.z > 0 else -1 for p in list(me.polygons)[:n * m])
    if up < 0:
        me.flip_normals()


def ross_hill():
    """The little hill behind the port with a church, a mosque and a temple side by side."""
    b = Build("ross-hill")
    n, m = 40, 12
    v, f = [], []
    for j in range(m + 1):
        s = j / m
        for i in range(n):
            a = 2 * math.pi * i / n
            rr = 46 * (1 - s) + 9 * s
            x, y = 1.35 * rr * math.cos(a), rr * math.sin(a)
            z = 24 * (1 - (1 - s) ** 1.6)
            v.append((x, y, z + (1.6 * noise.noise(Vector((x, y, 3)) * 0.16) + 1.1 * noise.noise(Vector((x, y, 5)) * 0.42)) * math.sin(s * math.pi)))
    for j in range(m):
        for i in range(n):
            f.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    b.add(v, f, "dull-3c472b", True)
    b.add([v[m * n + i] for i in range(n)], [tuple(range(n))], "dull-5c4a34")
    white, cream = "plaster-e2dfd4", "plaster-d8c27c"
    # Church.
    b.box((-13, 0, 26.6), (5.4, 10, 5.4), white)
    b.add([(-16, 5.3, 29.2), (-10, 5.3, 29.2), (-13, 5.3, 32.4), (-16, -5.3, 29.2), (-10, -5.3, 29.2), (-13, -5.3, 32.4)], [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2)], "plaster-8a8c8a")
    b.box((-13, 5.4, 34), (0.3, 0.3, 3), white)
    b.box((-13, 5.4, 34.5), (1.5, 0.3, 0.3), white)
    # Mosque with two minarets and a green dome.
    b.box((0, 0, 26.2), (8, 7, 4.6), white)
    b.lathe([(2.6, 0), (2.9, 0.9), (2.2, 2.5), (0.7, 3.5), (0.01, 4.2)], (0, 0, 28.5), "plaster-3f8a5c", 14)
    for x in (-4, 4):
        b.lathe([(0.6, 0), (0.5, 7.5), (0.85, 7.7), (0.85, 8), (0.4, 8.2), (0.45, 9), (0.01, 10)], (x, 3.4, 24), white, 8)
    # Temple tower in five shrinking storeys.
    for i in range(5):
        w = 5.4 - i * 0.85
        b.box((13, 0, 25.2 + i * 1.85), (w, w * 0.8, 1.6), cream)
        b.box((13, 0, 26.1 + i * 1.85), (w + 0.5, w * 0.8 + 0.5, 0.25), "plaster-b89a4c")
    b.lathe([(0.8, 0), (0.95, 0.5), (0.5, 1.2), (0.2, 1.5), (0.01, 2.2)], (13, 0, 34.3), cream, 10)
    for x, y, z in ((-13, 5.6, 27.5), (0, 3.9, 27.5), (13, 2.9, 26)):
        b.box((x, y, z), (1.3, 0.1, 1.6), "glow-ffc27a")
    b.done(False)


trawler("trawler-a", "metal-d9a21b", "metal-2a6fb0", "metal-1f5fa8", "metal-e0ae22", "metal-2a6fb0", 1)
trawler("trawler-b", "metal-d29a1c", "metal-2f8a62", "metal-23507a", "metal-d8b43a", "metal-2f8a62", 2)
trawler("trawler-c", "metal-2f7fb4", "metal-d9a21b", "metal-a83a26", "metal-dcaa24", "metal-a8402a", 3)
fibre_boat()
ship()
crane("quay-crane", True)
crane("quay-crane-far", False)
yard_crane()
storage()
gateway()
lorry()
palm()
headland()
ross_hill()

if "--preview" in sys.argv:
    out = os.path.join(ROOT, "blender", "preview")
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = True
    scene.display.shading.show_shadows = True
    scene.render.resolution_x, scene.render.resolution_y = 640, 420
    scene.render.film_transparent = False
    scene.world = bpy.data.worlds.new("sky")
    scene.world.color = (0.35, 0.4, 0.45)
    camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.clip_end = 3000
    for ob in MODELS:
        for other in MODELS:
            other.hide_render = other is not ob
        pts = [Vector(c) for c in ob.bound_box]
        lo, hi = Vector(map(min, zip(*pts))), Vector(map(max, zip(*pts)))
        mid, size = (lo + hi) / 2, (hi - lo).length
        d = Vector((-0.9, -0.62, 0.05) if ob.name == "headland" else (1.2, 1.4, 0.55)).normalized()
        camera.location = mid + d * size * (0.95 if ob.name == "headland" else 1.5)
        camera.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, f"vizag-{ob.name}.png")
        bpy.ops.render.render(write_still=True)

bpy.ops.object.select_all(action="DESELECT")
total = 0
for ob in MODELS:
    ob.hide_render = False
    ob.select_set(True)
    ob.data.calc_loop_triangles()
    total += len(ob.data.loop_triangles)
    print(f"MODEL {ob.name}: {len(ob.data.loop_triangles)} triangles")
path = os.path.join(ROOT, "public", "assets", "models", "vizag.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False, export_yup=True)
print(f"TOTAL {total} triangles, {os.path.getsize(path) // 1024} KB")
