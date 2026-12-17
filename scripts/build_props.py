import bpy
import bmesh
import math
import os

OUT_DIR = os.path.abspath("assets/models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.6, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def finalize_and_export(objects, filepath):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]

    # Apply transforms, ensure UVs and flat/smooth shading, ground min_z = 0
    min_z = 1e9
    for obj in objects:
        if obj.type != 'MESH':
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        # Ensure UV map exists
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


def build_books_stack():
    clear_scene()
    objs = []
    mat_red = make_mat("LeatherBurgundy", (0.28, 0.07, 0.08), 0.05, 0.65)
    mat_green = make_mat("LeatherForest", (0.07, 0.19, 0.12), 0.05, 0.68)
    mat_navy = make_mat("LeatherNavy", (0.08, 0.12, 0.24), 0.05, 0.68)
    mat_pages = make_mat("AntiquePages", (0.76, 0.68, 0.52), 0.0, 0.85)
    mat_gold = make_mat("GoldTrim", (0.78, 0.60, 0.24), 0.85, 0.32)

    specs = [
        (0.0, 0.0, 0.07, 0.62, 0.44, 0.14, 0.0, mat_red),
        (0.02, -0.01, 0.20, 0.56, 0.40, 0.12, 0.18, mat_green),
        (-0.02, 0.01, 0.31, 0.48, 0.34, 0.10, -0.14, mat_navy),
    ]
    for idx, (x, y, z, w, d, h, rot, cover_mat) in enumerate(specs):
        # Cover shell
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, z))
        cover = bpy.context.active_object
        cover.scale = (w, d, h)
        cover.rotation_euler = (0, 0, rot)
        cover.data.materials.append(cover_mat)
        objs.append(cover)

        # Recessed page block slightly protruding on 3 sides
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, z))
        pages = bpy.context.active_object
        pages.scale = (w * 0.94, d * 0.94, h * 0.78)
        pages.rotation_euler = (0, 0, rot)
        # Shift slightly away from spine
        pages.location.x += math.cos(rot) * (w * 0.035)
        pages.location.y += math.sin(rot) * (w * 0.035)
        pages.data.materials.append(mat_pages)
        objs.append(pages)

        # Gold spine bands
        for band_off in (-0.32, 0.32):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, z))
            band = bpy.context.active_object
            band.scale = (0.03, d * 0.08, h * 1.03)
            band.rotation_euler = (0, 0, rot)
            bx = -w * 0.495
            by = d * band_off
            band.location.x = x + bx * math.cos(rot) - by * math.sin(rot)
            band.location.y = y + bx * math.sin(rot) + by * math.cos(rot)
            band.data.materials.append(mat_gold)
            objs.append(band)

    finalize_and_export(objs, os.path.join(OUT_DIR, "books_stack.glb"))


def build_inkwell_quill():
    clear_scene()
    objs = []
    mat_glass = make_mat("DarkInkGlass", (0.07, 0.09, 0.14), 0.15, 0.18)
    mat_brass = make_mat("AntiqueBrass", (0.72, 0.54, 0.22), 0.85, 0.32)
    mat_feather = make_mat("CreamQuill", (0.85, 0.78, 0.64), 0.0, 0.72)

    # Octagonal inkwell base
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.14, depth=0.16, location=(0, 0, 0.08))
    bottle = bpy.context.active_object
    bottle.data.materials.append(mat_glass)
    objs.append(bottle)

    # Brass collar
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.075, depth=0.06, location=(0, 0, 0.18))
    collar = bpy.context.active_object
    collar.data.materials.append(mat_brass)
    objs.append(collar)

    # Small brass tray beneath inkwell
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.22, depth=0.025, location=(0, 0, 0.0125))
    tray = bpy.context.active_object
    tray.data.materials.append(mat_brass)
    objs.append(tray)

    # Quill shaft leaning out of inkwell
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.008, radius2=0.016, depth=0.48, location=(0.08, 0.0, 0.36))
    shaft = bpy.context.active_object
    shaft.rotation_euler = (0.0, 0.34, 0.0)
    shaft.data.materials.append(mat_feather)
    objs.append(shaft)

    # Low-poly stylized feather vane
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.14, 0.0, 0.48))
    vane = bpy.context.active_object
    vane.scale = (0.11, 0.014, 0.26)
    vane.rotation_euler = (0.0, 0.34, 0.2)
    vane.data.materials.append(mat_feather)
    objs.append(vane)

    finalize_and_export(objs, os.path.join(OUT_DIR, "inkwell_quill.glb"))


def build_desk_lamp():
    clear_scene()
    objs = []
    mat_brass = make_mat("AntiqueBrass", (0.74, 0.56, 0.24), 0.85, 0.30)
    mat_dark_brass = make_mat("AgedBronze", (0.36, 0.26, 0.12), 0.78, 0.45)
    mat_shade = make_mat("EmeraldShade", (0.07, 0.32, 0.18), 0.1, 0.35, emission=(0.12, 0.45, 0.22), emission_strength=0.45)
    mat_bulb = make_mat("WarmBulb", (1.0, 0.88, 0.62), 0.0, 0.2, emission=(1.0, 0.82, 0.48), emission_strength=2.2)

    # Tiered round base
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.26, depth=0.05, location=(0, 0, 0.025))
    base1 = bpy.context.active_object
    base1.data.materials.append(mat_dark_brass)
    objs.append(base1)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.18, depth=0.04, location=(0, 0, 0.065))
    base2 = bpy.context.active_object
    base2.data.materials.append(mat_brass)
    objs.append(base2)

    # Stem
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.032, depth=0.64, location=(0, 0, 0.38))
    stem = bpy.context.active_object
    stem.data.materials.append(mat_brass)
    objs.append(stem)

    # Angled upper arm
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.024, depth=0.28, location=(0.09, 0, 0.73))
    arm = bpy.context.active_object
    arm.rotation_euler = (0, 0.68, 0)
    arm.data.materials.append(mat_brass)
    objs.append(arm)

    # Banker's shade (low-poly faceted half-cylinder / trapezoid)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.17, depth=0.34, location=(0.20, 0, 0.76))
    shade = bpy.context.active_object
    shade.rotation_euler = (math.pi / 2, 0, 0)
    shade.scale = (1.0, 0.72, 1.0)
    shade.data.materials.append(mat_shade)
    objs.append(shade)

    # Warm bulb glow underneath shade
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.07, location=(0.20, 0, 0.69))
    bulb = bpy.context.active_object
    bulb.data.materials.append(mat_bulb)
    objs.append(bulb)

    finalize_and_export(objs, os.path.join(OUT_DIR, "desk_lamp.glb"))


def build_pocket_watch():
    clear_scene()
    objs = []
    mat_brass = make_mat("AntiqueBrass", (0.76, 0.58, 0.25), 0.88, 0.28)
    mat_face = make_mat("ClockFace", (0.88, 0.83, 0.70), 0.0, 0.55)
    mat_hand = make_mat("ClockHand", (0.12, 0.09, 0.07), 0.4, 0.4)

    # Watch casing lying flat on desk
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.18, depth=0.055, location=(0, 0, 0.0275))
    case = bpy.context.active_object
    case.data.materials.append(mat_brass)
    objs.append(case)

    # Dial face
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.15, depth=0.01, location=(0, 0, 0.056))
    face = bpy.context.active_object
    face.data.materials.append(mat_face)
    objs.append(face)

    # Crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.032, depth=0.05, location=(0, 0.20, 0.03))
    crown = bpy.context.active_object
    crown.rotation_euler = (math.pi / 2, 0, 0)
    crown.data.materials.append(mat_brass)
    objs.append(crown)

    # Hour & minute hands
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.035, 0.02, 0.064))
    h1 = bpy.context.active_object
    h1.scale = (0.09, 0.014, 0.006)
    h1.rotation_euler = (0, 0, 0.45)
    h1.data.materials.append(mat_hand)
    objs.append(h1)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.02, 0.045, 0.066))
    h2 = bpy.context.active_object
    h2.scale = (0.12, 0.010, 0.006)
    h2.rotation_euler = (0, 0, 1.95)
    h2.data.materials.append(mat_hand)
    objs.append(h2)

    finalize_and_export(objs, os.path.join(OUT_DIR, "pocket_watch.glb"))


if __name__ == "__main__":
    build_books_stack()
    build_inkwell_quill()
    build_desk_lamp()
    build_pocket_watch()
