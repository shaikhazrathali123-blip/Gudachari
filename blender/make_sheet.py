"""The covered body on the pier: a sheet dropped over a lying person with a cloth simulation.

Run from the project folder:
  blender --background --python blender/make_sheet.py -- [--preview]
Uses public/assets/models/people/officer.glb for the shape underneath. Only his shoes and trouser ends are kept.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public/assets/models/people/officer.glb"))
scene = bpy.context.scene
bpy.context.view_layer.update()

# One plain mesh of the person as they stand, lying down with the head to +Y (north in the game).
deps = bpy.context.evaluated_depsgraph_get()
parts = [o for o in scene.objects if o.type == "MESH" and any(m.name.startswith("officer") for m in o.data.materials if m)]
lie = Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
copies = []
for o in parts:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    me.transform(o.matrix_world)
    copies.append(bpy.data.objects.new("part", me))
for o in list(scene.objects):
    bpy.data.objects.remove(o)
for o in copies:
    scene.collection.objects.link(o)
    o.select_set(True)
bpy.context.view_layer.objects.active = copies[0]
if len(copies) > 1:
    bpy.ops.object.join()
person = bpy.context.view_layer.objects.active
person.name = "person"
names = [m.name for m in person.data.materials]
print("MATERIALS", names)


def keep(ob, wanted):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bad = [f for f in bm.faces if not wanted(names[f.material_index], f.calc_center_median().z)]
    bmesh.ops.delete(bm, geom=bad, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()


keep(person, lambda n, z: "hat" not in n and "hair" not in n and "lashes" not in n and not ("trim" in n and z > 1.2))
legs = person.copy()
legs.data = person.data.copy()
legs.name = "legs"
scene.collection.objects.link(legs)
keep(legs, lambda n, z: ("trim" in n and z < 0.3) or ("suit" in n and z < 0.5))
for o in (person, legs):
    o.data.transform(lie)
low = min(v.co.z for v in person.data.vertices)
ys = [v.co.y for v in person.data.vertices]
for o in (person, legs):
    o.data.transform(Matrix.Translation((0, -(max(ys) + min(ys)) / 2, -low + 0.01)))

person.modifiers.new("c", "COLLISION")
person.collision.thickness_outer = 0.012
person.collision.cloth_friction = 30
bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0, 0))
floor = bpy.context.object
floor.modifiers.new("c", "COLLISION")
floor.collision.thickness_outer = 0.006
floor.collision.cloth_friction = 60

NX, NY, W, L = 88, 120, 1.42, 1.98
verts = [((i / NX - 0.5) * W, 0.13 + (j / NY - 0.5) * L, 0.5 + 0.012 * math.sin(i * 0.31 + j * 0.17)) for j in range(NY + 1) for i in range(NX + 1)]
faces = [(j * (NX + 1) + i, j * (NX + 1) + i + 1, (j + 1) * (NX + 1) + i + 1, (j + 1) * (NX + 1) + i) for j in range(NY) for i in range(NX)]
me = bpy.data.meshes.new("sheet")
me.from_pydata(verts, [], faces)
uv = me.uv_layers.new(name="UVMap")
for l in me.loops:
    x, y, _ = verts[l.vertex_index]
    uv.data[l.index].uv = (x + W / 2, y + L / 2)
sheet = bpy.data.objects.new("sheet", me)
scene.collection.objects.link(sheet)
sheet.rotation_euler.z = 0.05
cloth = sheet.modifiers.new("cloth", "CLOTH")
s = cloth.settings
s.quality = 8
s.mass = 0.45
s.tension_stiffness = s.compression_stiffness = 18
s.shear_stiffness = 6
s.bending_stiffness = 0.12
s.tension_damping = s.compression_damping = 12
s.air_damping = 2
cloth.collision_settings.collision_quality = 4
cloth.collision_settings.distance_min = 0.006
cloth.collision_settings.use_self_collision = True
cloth.collision_settings.self_distance_min = 0.006
END = 70
scene.frame_end = END
cloth.point_cache.frame_end = END
for f in range(1, END + 1):
    scene.frame_set(f)
deps = bpy.context.evaluated_depsgraph_get()
final = bpy.data.meshes.new_from_object(sheet.evaluated_get(deps))
final.transform(sheet.matrix_world)
sheet.modifiers.clear()
sheet.data = final
sheet.matrix_world = Matrix()
for o in (person, floor):
    bpy.data.objects.remove(o)
bpy.context.view_layer.objects.active = sheet
sheet.modifiers.new("s", "SMOOTH").iterations = 2
sheet.modifiers.new("d", "DECIMATE").ratio = 0.42
for m in list(sheet.modifiers):
    bpy.ops.object.modifier_apply(modifier=m.name)
for p in sheet.data.polygons:
    p.use_smooth = True
cloth_mat = bpy.data.materials.new("sheet")
cloth_mat.use_nodes = True
cloth_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.7, 0.72, 0.74, 1)
cloth_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
sheet.data.materials.clear()
sheet.data.materials.append(cloth_mat)
for v in sheet.data.vertices:
    v.co.z = max(v.co.z, 0.004)
print("SHEET", [round(c, 2) for c in sheet.dimensions], len(sheet.data.polygons), "LEGS", [round(c, 2) for c in legs.dimensions], len(legs.data.polygons))

# The shoes need only a small part of the constable's pictures, so those are made small.
for image in bpy.data.images:
    if image.size[0] > 256:
        image.scale(256, 256 * image.size[1] // image.size[0])
bpy.ops.object.select_all(action="SELECT")
out = os.path.join(ROOT, "public/assets/models/covered-body.glb")
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format="GLB", export_image_format="WEBP", export_animations=False, export_skins=False)
print("KB", os.path.getsize(out) // 1024)

if "--preview" in sys.argv:
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, -0.002))
    ground = bpy.data.materials.new("g")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.05, 0.045, 0.04, 1)
    bpy.context.object.data.materials.append(ground)
    bpy.ops.object.light_add(type="AREA", location=(-2.5, 1.5, 2.2))
    lamp = bpy.context.object
    lamp.data.energy, lamp.data.size = 160, 0.8
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add(location=(1.7, -2.3, 1.7))
    cam = bpy.context.object
    cam.rotation_euler = (-cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.1, 0.12, 0.16, 1)
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    scene.render.filepath = os.path.join(ROOT, "blender/preview/covered-body.png")
    bpy.ops.render.render(write_still=True)
