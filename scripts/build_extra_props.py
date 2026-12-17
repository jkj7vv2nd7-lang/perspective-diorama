import bpy
import math
import os

OUT_DIR = os.path.abspath("assets/models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.6):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def finalize_and_export(objects, filepath):
    min_z = 1e9
    for obj in objects:
        if obj.type != 'MESH':
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        if not obj.data.uv_layers:
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
            bpy.ops.object.mode_set(mode='OBJECT')
        for v in obj.data.vertices:
            wz = (obj.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz

    if min_z < 1e8 and abs(min_z) > 1e-5:
        for obj in objects:
            obj.location.z -= min_z

    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_lights=False,
        export_image_format='AUTO',
        export_image_quality=85,
    )
    print(f"Exported {filepath}")


def build_mug_cup():
    clear_scene()
    objs = []
    mat_ceramic = make_mat("WarmCeramic", (0.52, 0.36, 0.24), 0.05, 0.38)
    mat_rim = make_mat("BrassRim", (0.76, 0.58, 0.26), 0.82, 0.32)
    mat_coffee = make_mat("DarkCoffee", (0.09, 0.05, 0.03), 0.0, 0.18)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.145, depth=0.26, location=(0, 0, 0.13))
    body = bpy.context.active_object
    body.data.materials.append(mat_ceramic)
    objs.append(body)

    bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=6, major_radius=0.142, minor_radius=0.012, location=(0, 0, 0.26))
    rim = bpy.context.active_object
    rim.data.materials.append(mat_rim)
    objs.append(rim)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.128, depth=0.015, location=(0, 0, 0.225))
    coffee = bpy.context.active_object
    coffee.data.materials.append(mat_coffee)
    objs.append(coffee)

    bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=6, major_radius=0.08, minor_radius=0.018, location=(0.155, 0, 0.135))
    handle = bpy.context.active_object
    handle.rotation_euler = (math.pi / 2, 0, 0)
    handle.data.materials.append(mat_ceramic)
    objs.append(handle)

    finalize_and_export(objs, os.path.join(OUT_DIR, "mug_cup.glb"))


def build_houseplant():
    clear_scene()
    objs = []
    mat_pot = make_mat("TerracottaPot", (0.48, 0.26, 0.16), 0.05, 0.72)
    mat_soil = make_mat("DarkSoil", (0.12, 0.08, 0.05), 0.0, 0.92)
    mat_leaf1 = make_mat("SageLeaf", (0.18, 0.36, 0.20), 0.02, 0.62)
    mat_leaf2 = make_mat("OliveLeaf", (0.26, 0.42, 0.22), 0.02, 0.58)

    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.12, radius2=0.165, depth=0.22, location=(0, 0, 0.11))
    pot = bpy.context.active_object
    pot.data.materials.append(mat_pot)
    objs.append(pot)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.175, depth=0.036, location=(0, 0, 0.215))
    lip = bpy.context.active_object
    lip.data.materials.append(mat_pot)
    objs.append(lip)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.145, depth=0.02, location=(0, 0, 0.205))
    soil = bpy.context.active_object
    soil.data.materials.append(mat_soil)
    objs.append(soil)

    # Stylized succulent / fern fronds
    for i in range(7):
        ang = (i / 7.0) * math.tau
        tilt = 0.48 + (i % 2) * 0.24
        h = 0.24 + (i % 3) * 0.06
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.09, location=(math.cos(ang) * 0.09, math.sin(ang) * 0.09, 0.29 + (i % 2) * 0.05))
        leaf = bpy.context.active_object
        leaf.scale = (0.45, 0.85, h / 0.15)
        leaf.rotation_euler = (math.sin(ang) * tilt, -math.cos(ang) * tilt, ang)
        leaf.data.materials.append(mat_leaf1 if i % 2 == 0 else mat_leaf2)
        objs.append(leaf)

    finalize_and_export(objs, os.path.join(OUT_DIR, "houseplant.glb"))


def build_notepad():
    clear_scene()
    objs = []
    mat_cover = make_mat("LeatherBrown", (0.34, 0.21, 0.12), 0.08, 0.65)
    mat_paper = make_mat("WarmPaper", (0.86, 0.80, 0.66), 0.0, 0.85)
    mat_brass = make_mat("BrassClip", (0.78, 0.60, 0.25), 0.85, 0.28)
    mat_pen = make_mat("FountainPen", (0.14, 0.11, 0.10), 0.35, 0.28)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.015))
    board = bpy.context.active_object
    board.scale = (0.44, 0.56, 0.03)
    board.data.materials.append(mat_cover)
    objs.append(board)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.01, 0.04))
    pad = bpy.context.active_object
    pad.scale = (0.38, 0.48, 0.025)
    pad.data.materials.append(mat_paper)
    objs.append(pad)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.24, 0.058))
    clip = bpy.context.active_object
    clip.scale = (0.18, 0.05, 0.022)
    clip.data.materials.append(mat_brass)
    objs.append(clip)

    # Fountain pen resting diagonally on pad
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.016, depth=0.38, location=(0.06, -0.02, 0.072))
    pen = bpy.context.active_object
    pen.rotation_euler = (math.pi / 2, 0, 0.42)
    pen.data.materials.append(mat_pen)
    objs.append(pen)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.015, radius2=0.002, depth=0.06, location=(0.148, -0.195, 0.072))
    nib = bpy.context.active_object
    nib.rotation_euler = (math.pi / 2, 0, 0.42 + math.pi)
    nib.data.materials.append(mat_brass)
    objs.append(nib)

    finalize_and_export(objs, os.path.join(OUT_DIR, "notepad.glb"))


def build_pen_holder():
    clear_scene()
    objs = []
    mat_wood = make_mat("WalnutCup", (0.28, 0.17, 0.10), 0.06, 0.62)
    mat_brass = make_mat("BrassBand", (0.76, 0.58, 0.24), 0.85, 0.30)
    mat_pencil1 = make_mat("PencilOchre", (0.72, 0.52, 0.20), 0.05, 0.55)
    mat_pencil2 = make_mat("PencilBurgundy", (0.42, 0.14, 0.14), 0.12, 0.48)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.11, depth=0.28, location=(0, 0, 0.14))
    cup = bpy.context.active_object
    cup.data.materials.append(mat_wood)
    objs.append(cup)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.116, depth=0.03, location=(0, 0, 0.25))
    band = bpy.context.active_object
    band.data.materials.append(mat_brass)
    objs.append(band)

    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.014, depth=0.38, location=(0.03, 0.02, 0.26))
    p1 = bpy.context.active_object
    p1.rotation_euler = (0.14, 0.18, 0)
    p1.data.materials.append(mat_pencil1)
    objs.append(p1)

    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.015, depth=0.34, location=(-0.03, -0.02, 0.24))
    p2 = bpy.context.active_object
    p2.rotation_euler = (-0.16, -0.14, 0)
    p2.data.materials.append(mat_pencil2)
    objs.append(p2)

    finalize_and_export(objs, os.path.join(OUT_DIR, "pen_holder.glb"))


if __name__ == "__main__":
    build_mug_cup()
    build_houseplant()
    build_notepad()
    build_pen_holder()
