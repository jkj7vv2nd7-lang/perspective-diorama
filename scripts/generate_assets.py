#!/usr/bin/env python3
"""Regenerate all desk assets procedurally (no external素材).

Provenance: the wood textures and the eight prop models shipped with the
original ZIP had no recorded origin. This script replaces them with
assets generated entirely here:

* Wood textures: tileable value-noise fBm + growth-ring function drawn
  with numpy/PIL; normal map from the height gradient, roughness map
  from the same grain field.
* Prop models: the primitive layout (sizes, positions, rotations,
  materials) follows scripts/build_props.py and
  scripts/build_extra_props.py (the Blender scripts bundled with the
  original ZIP), re-implemented in pure Python so no Blender install
  is needed. Geometry is rebuilt from primitives; no vertex data is
  copied from the old .glb files.

Usage:  python3 scripts/generate_assets.py
Writes: assets/textures/wood_desk{,_normal,_roughness}.png
        assets/models/*.glb  (8 props)
"""
import json
import math
import os
import struct

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_DIR = os.path.join(ROOT, "assets", "textures")
MODEL_DIR = os.path.join(ROOT, "assets", "models")
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)

# ---------------------------------------------------------------- textures

def tileable_noise(rng, size, cells_x, cells_y):
    """Smooth value noise, periodic in both axes (cells = lattice period)."""
    lattice = rng.random((cells_y, cells_x))
    ys = np.linspace(0, cells_y, size, endpoint=False)
    xs = np.linspace(0, cells_x, size, endpoint=False)
    y0 = np.floor(ys).astype(int) % cells_y
    x0 = np.floor(xs).astype(int) % cells_x
    fy = ys - np.floor(ys)
    fx = xs - np.floor(xs)
    # smoothstep interpolation weights
    sy = fy * fy * (3 - 2 * fy)
    sx = fx * fx * (3 - 2 * fx)
    y1 = (y0 + 1) % cells_y
    x1 = (x0 + 1) % cells_x
    top = lattice[np.ix_(y0, x0)] * (1 - sx) + lattice[np.ix_(y0, x1)] * sx
    bot = lattice[np.ix_(y1, x0)] * (1 - sx) + lattice[np.ix_(y1, x1)] * sx
    return top * (1 - sy[:, None]) + bot * sy[:, None]


def fbm(rng, size, base_x, base_y, octaves=5):
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * tileable_noise(rng, size, base_x << o, base_y << o)
        norm += amp
        amp *= 0.55
    return total / norm


def make_wood_textures(size=1024):
    rng = np.random.default_rng(20261217)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float64) / size

    # Long streaky warp: stretched along x so grain runs the desk length.
    warp = fbm(rng, size, 2, 10, 4)          # 0..1
    warp2 = fbm(rng, size, 4, 28, 4)
    broad = fbm(rng, size, 4, 4, 4)          # large tonal patches
    fine = fbm(rng, size, 32, 256, 3)        # fine fibre streaks

    # Growth rings: phase advances across y, bent by the warp fields.
    phase = yy * 34.0 + (warp - 0.5) * 1.7 + (warp2 - 0.5) * 0.65 + (broad - 0.5) * 2.4
    ring = 0.5 + 0.5 * np.sin(phase * 2 * np.pi)
    ring = ring ** 2.4                        # narrow dark latewood lines

    # A few soft knots: ring phase pulled toward knot centres.
    knots = [(0.22, 0.30), (0.68, 0.62), (0.45, 0.85), (0.86, 0.18)]
    knot_dark = np.zeros_like(xx)
    for kx, ky in knots:
        dx = np.minimum(np.abs(xx - kx), 1 - np.abs(xx - kx)) * 2.6
        dy = np.minimum(np.abs(yy - ky), 1 - np.abs(yy - ky))
        d = np.sqrt(dx * dx + dy * dy)
        knot_dark += np.exp(-(d ** 2) / 0.0016) * 0.26
        knot_dark += np.exp(-(d ** 2) / 0.012) * 0.08 * (0.5 + 0.5 * np.sin(d * 260))

    # Height field (for normal map) and tonal value 0..1.
    height = ring * 0.55 + fine * 0.30 + warp2 * 0.15 - knot_dark * 0.4
    tone = np.clip(
        0.20 + ring * 0.40 + (broad - 0.5) * 0.30 + (fine - 0.5) * 0.20
        + (warp - 0.5) * 0.14 - knot_dark,
        0.0, 1.0,
    )

    # Mahogany palette (dark -> light), warm reddish brown for a night study.
    stops = np.array([
        [0.00, 0x2e, 0x15, 0x08],
        [0.30, 0x54, 0x27, 0x11],
        [0.55, 0x7d, 0x3d, 0x1a],
        [0.78, 0xa5, 0x5c, 0x2a],
        [1.00, 0xc9, 0x86, 0x47],
    ], dtype=np.float64)
    rgb = np.empty((size, size, 3))
    for c in range(3):
        rgb[..., c] = np.interp(tone, stops[:, 0], stops[:, c + 1])
    # Slight per-channel fibre variation so it does not look airbrushed.
    rgb[..., 0] *= 0.97 + fine * 0.06
    rgb[..., 2] *= 0.95 + warp2 * 0.08
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(
        os.path.join(TEX_DIR, "wood_desk.png"), optimize=True)

    # Normal map from height gradient (periodic differences -> tileable).
    strength = 2.2
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nz = np.ones_like(gx)
    inv = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    normal = np.stack([(-gx * inv * 0.5 + 0.5),
                       (gy * inv * 0.5 + 0.5),   # glTF tangent-space, +Y up
                       (nz * inv * 0.5 + 0.5)], axis=-1)
    Image.fromarray((normal * 255).astype(np.uint8)).save(
        os.path.join(TEX_DIR, "wood_desk_normal.png"), optimize=True)

    # Roughness: latewood lines a touch rougher, broad sheen variation.
    rough = np.clip(0.62 + (1 - ring) * 0.16 + (broad - 0.5) * 0.14
                    + (fine - 0.5) * 0.08, 0.35, 0.95)
    Image.fromarray((rough * 255).astype(np.uint8), mode="L").convert("RGB").save(
        os.path.join(TEX_DIR, "wood_desk_roughness.png"), optimize=True)


# ------------------------------------------------------------------- glTF
# Minimal GLB writer. Geometry is built in Blender-style coordinates
# (x right, y back, z up) exactly as the bundled build_*.py scripts lay
# the props out, then converted to glTF Y-up: (x, y, z) -> (x, z, -y).

def rot_matrix(euler):
    rx, ry, rz = euler
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    # Rz @ Ry @ Rx (Blender 'XYZ' euler order)
    return (
        (cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx),
        (sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx),
        (-sy, cy * sx, cy * cx),
    )


class Part:
    def __init__(self, verts, faces, material, location=(0, 0, 0),
                 rotation=(0, 0, 0), scale=(1, 1, 1)):
        r = rot_matrix(rotation)
        self.material = material
        self.verts = []
        for (x, y, z) in verts:
            x, y, z = x * scale[0], y * scale[1], z * scale[2]
            self.verts.append((
                r[0][0] * x + r[0][1] * y + r[0][2] * z + location[0],
                r[1][0] * x + r[1][1] * y + r[1][2] * z + location[1],
                r[2][0] * x + r[2][1] * y + r[2][2] * z + location[2],
            ))
        self.faces = faces


def cube():
    v = [(-.5, -.5, -.5), (.5, -.5, -.5), (.5, .5, -.5), (-.5, .5, -.5),
         (-.5, -.5, .5), (.5, -.5, .5), (.5, .5, .5), (-.5, .5, .5)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
         (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def cylinder(vertices, radius, depth):
    return cone(vertices, radius, radius, depth)


def cone(vertices, radius1, radius2, depth):
    """Blender cone/cylinder: radius1 at bottom (-z), radius2 at top."""
    v, f = [], []
    for i in range(vertices):
        a = 2 * math.pi * i / vertices
        v.append((radius1 * math.cos(a), radius1 * math.sin(a), -depth / 2))
    for i in range(vertices):
        a = 2 * math.pi * i / vertices
        v.append((radius2 * math.cos(a), radius2 * math.sin(a), depth / 2))
    for i in range(vertices):
        j = (i + 1) % vertices
        f.append((i, j, vertices + j, vertices + i))
    f.append(tuple(reversed(range(vertices))))                 # bottom cap
    f.append(tuple(range(vertices, 2 * vertices)))             # top cap
    return v, f


def torus(major_segments, minor_segments, major_radius, minor_radius):
    v, f = [], []
    for i in range(major_segments):
        a = 2 * math.pi * i / major_segments
        for j in range(minor_segments):
            b = 2 * math.pi * j / minor_segments
            r = major_radius + minor_radius * math.cos(b)
            v.append((r * math.cos(a), r * math.sin(a),
                      minor_radius * math.sin(b)))
    for i in range(major_segments):
        for j in range(minor_segments):
            i2, j2 = (i + 1) % major_segments, (j + 1) % minor_segments
            f.append((i * minor_segments + j, i2 * minor_segments + j,
                      i2 * minor_segments + j2, i * minor_segments + j2))
    return v, f


def ico_sphere(subdivisions, radius):
    t = (1 + math.sqrt(5)) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0),
         (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
         (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
         (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]

    def norm(p):
        n = math.sqrt(sum(c * c for c in p))
        return tuple(c / n for c in p)

    v = [norm(p) for p in v]
    for _ in range(subdivisions):
        cache, new_f = {}, []

        def mid(a, b):
            key = (min(a, b), max(a, b))
            if key not in cache:
                cache[key] = len(v)
                v.append(norm(tuple((v[a][i] + v[b][i]) / 2 for i in range(3))))
            return cache[key]

        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            new_f += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = new_f
    return [tuple(c * radius for c in p) for p in v], f


def mat(name, color, metallic=0.0, roughness=0.6, emission=None,
        emission_strength=0.0):
    return dict(name=name, color=color, metallic=metallic,
                roughness=roughness, emission=emission,
                emission_strength=emission_strength)


def write_glb(path, parts):
    # Ground the prop: lowest point sits at z = 0 (as the Blender
    # finalize_and_export did), then convert to glTF Y-up.
    min_z = min(v[2] for p in parts for v in p.verts)
    materials, mat_index = [], {}
    for p in parts:
        if p.material["name"] not in mat_index:
            mat_index[p.material["name"]] = len(materials)
            materials.append(p.material)

    bin_chunks, buffer_views, accessors, meshes, nodes = [], [], [], [], []
    offset = 0

    def add_buffer(data, target):
        nonlocal offset
        pad = (-len(data)) % 4
        bin_chunks.append(data + b"\0" * pad)
        buffer_views.append(dict(buffer=0, byteOffset=offset,
                                 byteLength=len(data), target=target))
        offset += len(data) + pad
        return len(buffer_views) - 1

    for p in parts:
        positions, normals = [], []
        for face in p.faces:
            pts = [(p.verts[i][0], p.verts[i][2] - min_z, -p.verts[i][1])
                   for i in face]
            for k in range(1, len(pts) - 1):
                tri = (pts[0], pts[k], pts[k + 1])
                ux, uy, uz = (tri[1][i] - tri[0][i] for i in range(3))
                vx, vy, vz = (tri[2][i] - tri[0][i] for i in range(3))
                nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                n = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                for pt in tri:
                    positions.extend(pt)
                    normals.extend((nx / n, ny / n, nz / n))
        pos_view = add_buffer(struct.pack("<%df" % len(positions), *positions), 34962)
        nor_view = add_buffer(struct.pack("<%df" % len(normals), *normals), 34962)
        count = len(positions) // 3
        xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
        accessors.append(dict(bufferView=pos_view, componentType=5126,
                              count=count, type="VEC3",
                              min=[min(xs), min(ys), min(zs)],
                              max=[max(xs), max(ys), max(zs)]))
        accessors.append(dict(bufferView=nor_view, componentType=5126,
                              count=count, type="VEC3"))
        meshes.append(dict(primitives=[dict(
            attributes=dict(POSITION=len(accessors) - 2,
                            NORMAL=len(accessors) - 1),
            material=mat_index[p.material["name"]])]))
        nodes.append(dict(mesh=len(meshes) - 1))

    gltf_materials = []
    uses_emissive_strength = False
    for m in materials:
        gm = dict(name=m["name"], pbrMetallicRoughness=dict(
            baseColorFactor=[*m["color"], 1.0],
            metallicFactor=m["metallic"], roughnessFactor=m["roughness"]))
        if m["emission"] and m["emission_strength"] > 0:
            gm["emissiveFactor"] = list(m["emission"])
            if m["emission_strength"] != 1.0:
                gm["extensions"] = {"KHR_materials_emissive_strength":
                                    {"emissiveStrength": m["emission_strength"]}}
                uses_emissive_strength = True
        gltf_materials.append(gm)

    gltf = dict(
        asset=dict(version="2.0",
                   generator="perspective-diorama scripts/generate_assets.py"),
        scene=0,
        scenes=[dict(nodes=list(range(len(nodes))))],
        nodes=nodes, meshes=meshes, materials=gltf_materials,
        accessors=accessors, bufferViews=buffer_views,
        buffers=[dict(byteLength=offset)],
    )
    if uses_emissive_strength:
        gltf["extensionsUsed"] = ["KHR_materials_emissive_strength"]
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * ((-len(json_bytes)) % 4)
    bin_bytes = b"".join(bin_chunks)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2,
                             12 + 8 + len(json_bytes) + 8 + len(bin_bytes)))
        fh.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        fh.write(bin_bytes)
    print("wrote", os.path.relpath(path, ROOT))


# ------------------------------------------------------------- prop layout
# Dimensions/positions/materials mirror scripts/build_props.py and
# scripts/build_extra_props.py (bundled Blender scripts).

def books_stack():
    red = mat("LeatherBurgundy", (0.28, 0.07, 0.08), 0.05, 0.65)
    green = mat("LeatherForest", (0.07, 0.19, 0.12), 0.05, 0.68)
    navy = mat("LeatherNavy", (0.08, 0.12, 0.24), 0.05, 0.68)
    pages_m = mat("AntiquePages", (0.76, 0.68, 0.52), 0.0, 0.85)
    gold = mat("GoldTrim", (0.78, 0.60, 0.24), 0.85, 0.32)
    parts = []
    specs = [
        (0.0, 0.0, 0.07, 0.62, 0.44, 0.14, 0.0, red),
        (0.02, -0.01, 0.20, 0.56, 0.40, 0.12, 0.18, green),
        (-0.02, 0.01, 0.31, 0.48, 0.34, 0.10, -0.14, navy),
    ]
    for x, y, z, w, d, h, rot, cover_m in specs:
        parts.append(Part(*cube(), cover_m, (x, y, z), (0, 0, rot), (w, d, h)))
        px = x + math.cos(rot) * (w * 0.035)
        py = y + math.sin(rot) * (w * 0.035)
        parts.append(Part(*cube(), pages_m, (px, py, z), (0, 0, rot),
                          (w * 0.94, d * 0.94, h * 0.78)))
        for band_off in (-0.32, 0.32):
            bx, by = -w * 0.495, d * band_off
            parts.append(Part(
                *cube(), gold,
                (x + bx * math.cos(rot) - by * math.sin(rot),
                 y + bx * math.sin(rot) + by * math.cos(rot), z),
                (0, 0, rot), (0.03, d * 0.08, h * 1.03)))
    return parts


def inkwell_quill():
    glass = mat("DarkInkGlass", (0.07, 0.09, 0.14), 0.15, 0.18)
    brass = mat("AntiqueBrass", (0.72, 0.54, 0.22), 0.85, 0.32)
    feather = mat("CreamQuill", (0.85, 0.78, 0.64), 0.0, 0.72)
    return [
        Part(*cylinder(8, 0.14, 0.16), glass, (0, 0, 0.08)),
        Part(*cylinder(10, 0.075, 0.06), brass, (0, 0, 0.18)),
        Part(*cylinder(12, 0.22, 0.025), brass, (0, 0, 0.0125)),
        Part(*cone(6, 0.008, 0.016, 0.48), feather, (0.08, 0, 0.36),
             (0, 0.34, 0)),
        Part(*cube(), feather, (0.14, 0, 0.48), (0, 0.34, 0.2),
             (0.11, 0.014, 0.26)),
    ]


def desk_lamp():
    brass = mat("AntiqueBrass", (0.74, 0.56, 0.24), 0.85, 0.30)
    dark = mat("AgedBronze", (0.36, 0.26, 0.12), 0.78, 0.45)
    shade = mat("EmeraldShade", (0.07, 0.32, 0.18), 0.1, 0.35,
                emission=(0.12, 0.45, 0.22), emission_strength=0.45)
    bulb = mat("WarmBulb", (1.0, 0.88, 0.62), 0.0, 0.2,
               emission=(1.0, 0.82, 0.48), emission_strength=2.2)
    return [
        Part(*cylinder(12, 0.26, 0.05), dark, (0, 0, 0.025)),
        Part(*cylinder(12, 0.18, 0.04), brass, (0, 0, 0.065)),
        Part(*cylinder(8, 0.032, 0.64), brass, (0, 0, 0.38)),
        Part(*cylinder(8, 0.024, 0.28), brass, (0.09, 0, 0.73), (0, 0.68, 0)),
        Part(*cylinder(6, 0.17, 0.34), shade, (0.20, 0, 0.76),
             (math.pi / 2, 0, 0), (1.0, 0.72, 1.0)),
        Part(*ico_sphere(1, 0.07), bulb, (0.20, 0, 0.69)),
    ]


def pocket_watch():
    brass = mat("AntiqueBrass", (0.76, 0.58, 0.25), 0.88, 0.28)
    face = mat("ClockFace", (0.88, 0.83, 0.70), 0.0, 0.55)
    hand = mat("ClockHand", (0.12, 0.09, 0.07), 0.4, 0.4)
    return [
        Part(*cylinder(14, 0.18, 0.055), brass, (0, 0, 0.0275)),
        Part(*cylinder(14, 0.15, 0.01), face, (0, 0, 0.056)),
        Part(*cylinder(8, 0.032, 0.05), brass, (0, 0.20, 0.03),
             (math.pi / 2, 0, 0)),
        Part(*cube(), hand, (0.035, 0.02, 0.064), (0, 0, 0.45),
             (0.09, 0.014, 0.006)),
        Part(*cube(), hand, (-0.02, 0.045, 0.066), (0, 0, 1.95),
             (0.12, 0.010, 0.006)),
    ]


def mug_cup():
    ceramic = mat("WarmCeramic", (0.52, 0.36, 0.24), 0.05, 0.38)
    rim = mat("BrassRim", (0.76, 0.58, 0.26), 0.82, 0.32)
    coffee = mat("DarkCoffee", (0.09, 0.05, 0.03), 0.0, 0.18)
    return [
        Part(*cylinder(12, 0.145, 0.26), ceramic, (0, 0, 0.13)),
        Part(*torus(14, 6, 0.142, 0.012), rim, (0, 0, 0.26)),
        Part(*cylinder(12, 0.128, 0.015), coffee, (0, 0, 0.225)),
        Part(*torus(12, 6, 0.08, 0.018), ceramic, (0.155, 0, 0.135),
             (math.pi / 2, 0, 0)),
    ]


def houseplant():
    pot = mat("TerracottaPot", (0.48, 0.26, 0.16), 0.05, 0.72)
    soil = mat("DarkSoil", (0.12, 0.08, 0.05), 0.0, 0.92)
    leaf1 = mat("SageLeaf", (0.18, 0.36, 0.20), 0.02, 0.62)
    leaf2 = mat("OliveLeaf", (0.26, 0.42, 0.22), 0.02, 0.58)
    parts = [
        Part(*cone(10, 0.12, 0.165, 0.22), pot, (0, 0, 0.11)),
        Part(*cylinder(10, 0.175, 0.036), pot, (0, 0, 0.215)),
        Part(*cylinder(10, 0.145, 0.02), soil, (0, 0, 0.205)),
    ]
    for i in range(7):
        ang = (i / 7.0) * math.tau
        tilt = 0.48 + (i % 2) * 0.24
        h = 0.24 + (i % 3) * 0.06
        parts.append(Part(
            *ico_sphere(1, 0.09), leaf1 if i % 2 == 0 else leaf2,
            (math.cos(ang) * 0.09, math.sin(ang) * 0.09,
             0.29 + (i % 2) * 0.05),
            (math.sin(ang) * tilt, -math.cos(ang) * tilt, ang),
            (0.45, 0.85, h / 0.15)))
    return parts


def notepad():
    cover = mat("LeatherBrown", (0.34, 0.21, 0.12), 0.08, 0.65)
    paper = mat("WarmPaper", (0.86, 0.80, 0.66), 0.0, 0.85)
    brass = mat("BrassClip", (0.78, 0.60, 0.25), 0.85, 0.28)
    pen = mat("FountainPen", (0.14, 0.11, 0.10), 0.35, 0.28)
    return [
        Part(*cube(), cover, (0, 0, 0.015), (0, 0, 0), (0.44, 0.56, 0.03)),
        Part(*cube(), paper, (0, -0.01, 0.04), (0, 0, 0), (0.38, 0.48, 0.025)),
        Part(*cube(), brass, (0, 0.24, 0.058), (0, 0, 0), (0.18, 0.05, 0.022)),
        Part(*cylinder(8, 0.016, 0.38), pen, (0.06, -0.02, 0.072),
             (math.pi / 2, 0, 0.42)),
        Part(*cone(6, 0.015, 0.002, 0.06), brass, (0.148, -0.195, 0.072),
             (math.pi / 2, 0, 0.42 + math.pi)),
    ]


def pen_holder():
    wood = mat("WalnutCup", (0.28, 0.17, 0.10), 0.06, 0.62)
    brass = mat("BrassBand", (0.76, 0.58, 0.24), 0.85, 0.30)
    pencil1 = mat("PencilOchre", (0.72, 0.52, 0.20), 0.05, 0.55)
    pencil2 = mat("PencilBurgundy", (0.42, 0.14, 0.14), 0.12, 0.48)
    return [
        Part(*cylinder(8, 0.11, 0.28), wood, (0, 0, 0.14)),
        Part(*cylinder(8, 0.116, 0.03), brass, (0, 0, 0.25)),
        Part(*cylinder(6, 0.014, 0.38), pencil1, (0.03, 0.02, 0.26),
             (0.14, 0.18, 0)),
        Part(*cylinder(6, 0.015, 0.34), pencil2, (-0.03, -0.02, 0.24),
             (-0.16, -0.14, 0)),
    ]


PROPS = {
    "books_stack": books_stack,
    "desk_lamp": desk_lamp,
    "inkwell_quill": inkwell_quill,
    "pocket_watch": pocket_watch,
    "mug_cup": mug_cup,
    "houseplant": houseplant,
    "notepad": notepad,
    "pen_holder": pen_holder,
}

if __name__ == "__main__":
    make_wood_textures()
    for name, builder in PROPS.items():
        write_glb(os.path.join(MODEL_DIR, name + ".glb"), builder())
