import * as THREE from 'three';
import { anglesToCameraPosition } from './judgment';
import type { CustomVoxelCell, SilhouetteType, StageConfig, StagePhaseConfig } from './types';

export interface PuzzlePartEntry {
  id: string;
  phaseIndex: number;
  group: THREE.Group;
  standGroup: THREE.Group | null;
  basePos: THREE.Vector3;
  isFloating: boolean;
  breathPhase: number;
  dropDelay: number;
  landed: boolean;
  glowMaterials: THREE.MeshStandardMaterial[];
}

export interface BuiltPuzzleStage {
  root: THREE.Group;
  parts: PuzzlePartEntry[];
  stickyNote: THREE.Group;
  bonusStar: THREE.Group | null;
  updateStickyNoteSilhouette: (silhouette: SilhouetteType) => void;
  setActivePhaseVisibility: (phaseIndex: number) => void;
}

interface DepthMaterialSet {
  brass: THREE.MeshStandardMaterial;
  highlight: THREE.MeshStandardMaterial;
  bronzeBack: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  standWire: THREE.MeshStandardMaterial;
  standBase: THREE.MeshStandardMaterial;
}

function safeCoord(v: number, limit = 8): number {
  if (!Number.isFinite(v)) return 0;
  return THREE.MathUtils.clamp(v, -limit, limit);
}

function createDepthCompensatedMaterials(
  depthOffset: number,
  accentHex = 0x3b8a6c,
  brassBaseHex = 0xd8a84e
): DepthMaterialSet {
  const brightnessFactor = THREE.MathUtils.clamp(1.0 + depthOffset * 0.085, 0.86, 1.16);
  const brassColor = new THREE.Color(brassBaseHex).multiplyScalar(brightnessFactor);
  const hiColor = new THREE.Color(0xf6d884).multiplyScalar(brightnessFactor);
  const accentColor = new THREE.Color(accentHex).multiplyScalar(brightnessFactor);

  return {
    brass: new THREE.MeshStandardMaterial({
      color: brassColor,
      metalness: 0.78,
      roughness: 0.28,
      flatShading: true,
    }),
    highlight: new THREE.MeshStandardMaterial({
      color: hiColor,
      metalness: 0.86,
      roughness: 0.2,
      flatShading: true,
    }),
    bronzeBack: new THREE.MeshStandardMaterial({
      color: 0x3a281c,
      metalness: 0.45,
      roughness: 0.62,
      flatShading: true,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: accentColor,
      metalness: 0.32,
      roughness: 0.25,
      emissive: accentColor.clone().multiplyScalar(0.22),
      emissiveIntensity: 0.45,
      flatShading: true,
    }),
    standWire: new THREE.MeshStandardMaterial({
      color: 0x2a1f18,
      metalness: 0.5,
      roughness: 0.58,
      flatShading: true,
    }),
    standBase: new THREE.MeshStandardMaterial({
      color: 0x332218,
      metalness: 0.35,
      roughness: 0.65,
      flatShading: true,
    }),
  };
}

function addMesh(
  parent: THREE.Group,
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geom, mat);
  m.position.set(safeCoord(x), safeCoord(y), safeCoord(z));
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// =========================================================================
// 1. GOLDEN KEY SEGMENTS (Stage 1 & Stage 5 Phase 1)
// =========================================================================
function buildKeyBow(ornate: boolean, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const cx = -0.74;
  addMesh(g, new THREE.TorusGeometry(0.27, 0.066, 6, 8), m.brass, cx, 0, 0.014, 0, 0, Math.PI / 8);
  addMesh(g, new THREE.TorusGeometry(0.27, 0.052, 5, 8), m.bronzeBack, cx, 0, -0.044, 0, 0, Math.PI / 8);
  const stud = new THREE.OctahedronGeometry(0.05, 0);
  addMesh(g, stud, m.highlight, cx - 0.34, 0, 0.032);
  addMesh(g, stud, m.highlight, cx, 0.3, 0.032);
  addMesh(g, stud, m.highlight, cx, -0.3, 0.032);
  if (ornate) {
    const sub = new THREE.TorusGeometry(0.125, 0.034, 5, 6);
    addMesh(g, sub, m.brass, cx - 0.14, 0.23, 0.012);
    addMesh(g, sub, m.brass, cx - 0.14, -0.23, 0.012);
    addMesh(g, new THREE.OctahedronGeometry(0.085, 0), m.accent, cx, 0, 0.045);
  }
  addMesh(g, new THREE.BoxGeometry(0.14, 0.14, 0.072), m.brass, -0.45, 0, 0.01);
  return g;
}

function buildKeyShaft(ornate: boolean, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  addMesh(g, new THREE.CylinderGeometry(0.056, 0.052, 1.42, 6), m.brass, 0.25, 0, 0.01, 0, 0, Math.PI / 2);
  addMesh(g, new THREE.BoxGeometry(1.36, 0.034, 0.036), m.highlight, 0.25, 0, 0.052);
  addMesh(g, new THREE.BoxGeometry(1.36, 0.084, 0.04), m.bronzeBack, 0.25, 0, -0.042);
  addMesh(g, new THREE.CylinderGeometry(0.092, 0.092, 0.06, 8), m.highlight, -0.34, 0, 0.008, 0, 0, Math.PI / 2);
  addMesh(g, new THREE.CylinderGeometry(0.082, 0.082, 0.05, 8), m.highlight, 0.16, 0, 0.008, 0, 0, Math.PI / 2);
  addMesh(g, new THREE.CylinderGeometry(0.036, 0.058, 0.09, 6), m.highlight, 0.99, 0, 0.008, 0, 0, -Math.PI / 2);
  if (ornate) {
    addMesh(g, new THREE.OctahedronGeometry(0.06, 0), m.accent, -0.08, 0, 0.054);
  }
  return g;
}

function buildKeyBit(ornate: boolean, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const tooth = (x: number, y: number, w: number, h: number) => {
    addMesh(g, new THREE.BoxGeometry(w, h, 0.06), m.brass, x, y, 0.012);
    addMesh(g, new THREE.BoxGeometry(w * 0.72, h * 0.78, 0.026), m.highlight, x, y, 0.045);
    addMesh(g, new THREE.BoxGeometry(w * 0.94, h * 0.94, 0.04), m.bronzeBack, x, y, -0.036);
  };
  tooth(0.68, -0.11, 0.44, 0.13);
  tooth(0.53, -0.26, 0.13, 0.22);
  tooth(0.82, -0.29, 0.14, 0.28);
  tooth(0.68, -0.34, 0.12, 0.09);
  if (ornate) {
    tooth(0.66, 0.13, 0.22, 0.13);
  }
  return g;
}

// =========================================================================
// 2. CONSTELLATION SEGMENTS (Stage 2)
// =========================================================================
function addStarNode(g: THREE.Group, x: number, y: number, r: number, m: DepthMaterialSet): void {
  addMesh(g, new THREE.OctahedronGeometry(r, 0), m.highlight, x, y, 0.02);
  addMesh(g, new THREE.BoxGeometry(r * 2.5, r * 0.36, r * 0.32), m.brass, x, y, 0.01);
  addMesh(g, new THREE.BoxGeometry(r * 0.36, r * 2.5, r * 0.28), m.brass, x, y, 0.016);
  addMesh(g, new THREE.OctahedronGeometry(r * 0.65, 0), m.accent, x, y, 0.052);
  addMesh(g, new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.024, 6), m.bronzeBack, x, y, -0.028, Math.PI / 2, 0, 0);
}

function addStarLine(
  g: THREE.Group,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  m: DepthMaterialSet
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  addMesh(
    g,
    new THREE.CylinderGeometry(0.024, 0.024, len, 6),
    m.brass,
    (x1 + x2) * 0.5,
    (y1 + y2) * 0.5,
    0.006,
    0,
    0,
    angle - Math.PI / 2
  );
  addMesh(
    g,
    new THREE.BoxGeometry(0.032, len * 0.94, 0.02),
    m.bronzeBack,
    (x1 + x2) * 0.5,
    (y1 + y2) * 0.5,
    -0.024,
    0,
    0,
    angle - Math.PI / 2
  );
}

function buildConstellationSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'star_left') {
    addStarNode(g, -0.92, -0.22, 0.13, m);
    addStarLine(g, -0.92, -0.22, -0.45, 0.04, m);
  } else if (seg === 'star_mid_left') {
    addStarNode(g, -0.45, 0.04, 0.11, m);
    addStarLine(g, -0.45, 0.04, 0.05, 0.18, m);
  } else if (seg === 'star_mid_right') {
    addStarNode(g, 0.05, 0.18, 0.125, m);
    addStarLine(g, 0.05, 0.18, 0.52, 0.42, m);
    addStarLine(g, 0.05, 0.18, 0.38, -0.22, m);
  } else {
    addStarNode(g, 0.52, 0.42, 0.115, m);
    addStarNode(g, 0.92, 0.08, 0.14, m);
    addStarNode(g, 0.38, -0.22, 0.11, m);
    addStarLine(g, 0.52, 0.42, 0.92, 0.08, m);
    addStarLine(g, 0.92, 0.08, 0.38, -0.22, m);
  }
  return g;
}

// =========================================================================
// 3. LIGHT & SHADOW "7" (Stage 3)
// =========================================================================
function buildSevenRealSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'seven_serif') {
    addMesh(g, new THREE.BoxGeometry(0.14, 0.32, 0.075), m.brass, -0.54, 0.38, 0.01);
    addMesh(g, new THREE.BoxGeometry(0.1, 0.26, 0.036), m.highlight, -0.54, 0.38, 0.05);
    addMesh(g, new THREE.BoxGeometry(0.13, 0.3, 0.038), m.bronzeBack, -0.54, 0.38, -0.042);
  } else if (seg === 'seven_top') {
    addMesh(g, new THREE.BoxGeometry(1.16, 0.16, 0.085), m.brass, 0.0, 0.52, 0.01);
    addMesh(g, new THREE.BoxGeometry(1.08, 0.11, 0.036), m.highlight, 0.0, 0.52, 0.054);
    addMesh(g, new THREE.BoxGeometry(1.12, 0.14, 0.042), m.bronzeBack, 0.0, 0.52, -0.044);
  } else if (seg === 'seven_cross') {
    addMesh(g, new THREE.BoxGeometry(0.56, 0.11, 0.072), m.brass, 0.12, -0.04, 0.01);
    addMesh(g, new THREE.BoxGeometry(0.48, 0.075, 0.034), m.highlight, 0.12, -0.04, 0.05);
    addMesh(g, new THREE.BoxGeometry(0.52, 0.1, 0.038), m.bronzeBack, 0.12, -0.04, -0.042);
  }
  return g;
}

function projectToDeskPlane(
  camPos: THREE.Vector3,
  pivot: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  u: number,
  v: number,
  deskY = 0.019
): THREE.Vector3 {
  const planePt = pivot.clone().addScaledVector(right, u).addScaledVector(up, v);
  const dir = planePt.sub(camPos);
  const t = (deskY - camPos.y) / Math.min(-0.1, dir.y);
  return camPos.clone().addScaledVector(dir, t);
}

function buildSevenShadowProp(
  camPos: THREE.Vector3,
  pivot: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'stage3_shadow_seven_prop';

  const pTL = projectToDeskPlane(camPos, pivot, right, up, 0.36, 0.45);
  const pTR = projectToDeskPlane(camPos, pivot, right, up, 0.58, 0.45);
  const pBL = projectToDeskPlane(camPos, pivot, right, up, -0.28, -0.62);
  const pBR = projectToDeskPlane(camPos, pivot, right, up, -0.04, -0.62);

  const verts = new Float32Array([
    pTL.x, pTL.y, pTL.z,
    pBL.x, pBL.y, pBL.z,
    pTR.x, pTR.y, pTR.z,
    pTR.x, pTR.y, pTR.z,
    pBL.x, pBL.y, pBL.z,
    pBR.x, pBR.y, pBR.z,
  ]);
  const shadowGeom = new THREE.BufferGeometry();
  shadowGeom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  shadowGeom.computeVertexNormals();

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0a0705,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
  shadowMesh.renderOrder = 2;
  g.add(shadowMesh);

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x20150d,
    emissive: 0x442d12,
    emissiveIntensity: 0.12,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rimMesh = new THREE.Mesh(shadowGeom, rimMat);
  rimMesh.position.y = 0.004;
  rimMesh.renderOrder = 3;
  g.add(rimMesh);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2e1c, roughness: 0.65, flatShading: true });
  const bookMat1 = new THREE.MeshStandardMaterial({ color: 0x7c2d2a, roughness: 0.6, flatShading: true });
  const bookMat2 = new THREE.MeshStandardMaterial({ color: 0x2c5240, roughness: 0.6, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99a42, metalness: 0.78, roughness: 0.3, flatShading: true });

  const shelfBase = pTR.clone().add(new THREE.Vector3(0.42, -0.019, 0.22));
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(
    THREE.MathUtils.clamp(shelfBase.x, -1.65, 1.65),
    0,
    THREE.MathUtils.clamp(shelfBase.z, -1.35, 1.35)
  );
  addMesh(shelfGroup, new THREE.BoxGeometry(0.56, 0.42, 0.24), woodMat, 0, 0.21, 0);
  addMesh(shelfGroup, new THREE.BoxGeometry(0.11, 0.3, 0.19), bookMat1, -0.14, 0.19, 0.04);
  addMesh(shelfGroup, new THREE.BoxGeometry(0.1, 0.26, 0.19), bookMat2, -0.02, 0.17, 0.04);
  addMesh(shelfGroup, new THREE.CylinderGeometry(0.085, 0.08, 0.24, 8), woodMat, 0.38, 0.12, 0.06);
  addMesh(shelfGroup, new THREE.CylinderGeometry(0.088, 0.088, 0.026, 8), brassMat, 0.38, 0.22, 0.06);
  addMesh(shelfGroup, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), brassMat, 0.4, 0.24, 0.04, 0.15, 0, -0.2);
  g.add(shelfGroup);

  return g;
}

// =========================================================================
// 4. FOREST BUTTERFLY (Stage 4)
// =========================================================================
function buildButterflySegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'butterfly_body') {
    addMesh(g, new THREE.CylinderGeometry(0.048, 0.032, 0.72, 6), m.brass, 0, -0.04, 0.01);
    addMesh(g, new THREE.BoxGeometry(0.056, 0.66, 0.026), m.bronzeBack, 0, -0.04, -0.036);
    addMesh(g, new THREE.OctahedronGeometry(0.065, 0), m.highlight, 0, 0.35, 0.02);
    addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), m.highlight, -0.1, 0.5, 0.02, 0, 0, 0.45);
    addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), m.highlight, 0.1, 0.5, 0.02, 0, 0, -0.45);
  } else if (seg === 'wing_left_upper' || seg === 'wing_right_upper') {
    const s = seg === 'wing_left_upper' ? -1 : 1;
    addMesh(g, new THREE.BoxGeometry(0.62, 0.42, 0.042), m.brass, s * 0.4, 0.22, 0.01, 0, 0, s * 0.28);
    addMesh(g, new THREE.BoxGeometry(0.44, 0.28, 0.044), m.highlight, s * 0.44, 0.25, 0.028, 0, 0, s * 0.28);
    addMesh(g, new THREE.OctahedronGeometry(0.095, 0), m.accent, s * 0.48, 0.28, 0.052);
    addMesh(g, new THREE.BoxGeometry(0.58, 0.38, 0.032), m.bronzeBack, s * 0.4, 0.22, -0.034, 0, 0, s * 0.28);
  } else {
    const s = seg === 'wing_left_lower' ? -1 : 1;
    addMesh(g, new THREE.BoxGeometry(0.46, 0.34, 0.042), m.brass, s * 0.31, -0.22, 0.01, 0, 0, -s * 0.36);
    addMesh(g, new THREE.BoxGeometry(0.3, 0.22, 0.042), m.highlight, s * 0.32, -0.23, 0.026, 0, 0, -s * 0.36);
    addMesh(g, new THREE.BoxGeometry(0.42, 0.3, 0.03), m.bronzeBack, s * 0.31, -0.22, -0.032, 0, 0, -s * 0.36);
    addMesh(g, new THREE.BoxGeometry(0.11, 0.24, 0.038), m.brass, s * 0.42, -0.44, 0.01, 0, 0, -s * 0.22);
    addMesh(g, new THREE.OctahedronGeometry(0.065, 0), m.accent, s * 0.3, -0.24, 0.05);
  }
  return g;
}

// =========================================================================
// 5. TREASURE CHEST EMBLEM (Stage 5 Phase 2)
// =========================================================================
function buildChestEmblemSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'chest_shield') {
    addMesh(g, new THREE.CylinderGeometry(0.42, 0.22, 0.56, 6), m.brass, 0, -0.06, 0.01);
    addMesh(g, new THREE.CylinderGeometry(0.36, 0.18, 0.48, 6), m.bronzeBack, 0, -0.06, -0.038);
    addMesh(g, new THREE.TorusGeometry(0.34, 0.035, 6, 8), m.highlight, 0, 0.02, 0.042);
  } else if (seg === 'chest_crown') {
    addMesh(g, new THREE.BoxGeometry(0.62, 0.12, 0.065), m.brass, 0, 0.36, 0.015);
    addMesh(g, new THREE.BoxGeometry(0.58, 0.1, 0.032), m.bronzeBack, 0, 0.36, -0.038);
    addMesh(g, new THREE.ConeGeometry(0.085, 0.22, 4), m.highlight, -0.22, 0.5, 0.02);
    addMesh(g, new THREE.ConeGeometry(0.1, 0.28, 4), m.highlight, 0, 0.54, 0.02);
    addMesh(g, new THREE.ConeGeometry(0.085, 0.22, 4), m.highlight, 0.22, 0.5, 0.02);
    addMesh(g, new THREE.OctahedronGeometry(0.075, 0), m.accent, 0, 0.37, 0.06);
  } else if (seg === 'chest_keyhole') {
    addMesh(g, new THREE.CylinderGeometry(0.095, 0.095, 0.07, 8), m.bronzeBack, 0, 0.04, 0.06, Math.PI / 2, 0, 0);
    addMesh(g, new THREE.ConeGeometry(0.09, 0.24, 4), m.bronzeBack, 0, -0.1, 0.06);
    addMesh(g, new THREE.TorusGeometry(0.11, 0.026, 6, 8), m.highlight, 0, 0.04, 0.078);
  } else {
    const s = seg === 'chest_flourish_l' ? -1 : 1;
    addMesh(g, new THREE.BoxGeometry(0.36, 0.12, 0.052), m.brass, s * 0.56, 0.14, 0.01, 0, 0, s * 0.32);
    addMesh(g, new THREE.BoxGeometry(0.34, 0.1, 0.028), m.bronzeBack, s * 0.56, 0.14, -0.034, 0, 0, s * 0.32);
    addMesh(g, new THREE.BoxGeometry(0.28, 0.1, 0.048), m.highlight, s * 0.5, -0.06, 0.018, 0, 0, -s * 0.25);
    addMesh(g, new THREE.OctahedronGeometry(0.06, 0), m.accent, s * 0.72, 0.2, 0.038);
  }
  return g;
}

// =========================================================================
// 6. POCKET WATCH (Stage 6)
// =========================================================================
function buildPocketWatchSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'watch_bezel') {
    addMesh(g, new THREE.TorusGeometry(0.56, 0.075, 8, 16), m.brass, 0, -0.05, 0.01);
    addMesh(g, new THREE.TorusGeometry(0.56, 0.058, 6, 16), m.bronzeBack, 0, -0.05, -0.048);
    addMesh(g, new THREE.TorusGeometry(0.47, 0.025, 6, 16), m.highlight, 0, -0.05, 0.048);
  } else if (seg === 'watch_crown') {
    addMesh(g, new THREE.CylinderGeometry(0.068, 0.078, 0.16, 8), m.brass, 0, 0.58, 0.01);
    addMesh(g, new THREE.CylinderGeometry(0.095, 0.095, 0.06, 10), m.highlight, 0, 0.67, 0.018);
    addMesh(g, new THREE.TorusGeometry(0.16, 0.032, 6, 12), m.highlight, 0, 0.76, 0.01);
    addMesh(g, new THREE.TorusGeometry(0.15, 0.022, 5, 12), m.bronzeBack, 0, 0.76, -0.028);
  } else if (seg === 'watch_hands') {
    addMesh(g, new THREE.OctahedronGeometry(0.068, 0), m.accent, 0, -0.05, 0.06);
    addMesh(g, new THREE.BoxGeometry(0.28, 0.052, 0.034), m.highlight, -0.11, 0.04, 0.045, 0, 0, -0.58);
    addMesh(g, new THREE.BoxGeometry(0.38, 0.042, 0.03), m.highlight, 0.14, 0.08, 0.052, 0, 0, 0.52);
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.024, 8), m.bronzeBack, 0, -0.05, -0.025, Math.PI / 2, 0, 0);
  } else if (seg === 'watch_gears') {
    addMesh(g, new THREE.TorusGeometry(0.22, 0.032, 6, 10), m.brass, -0.12, -0.16, 0.008);
    addMesh(g, new THREE.TorusGeometry(0.21, 0.024, 5, 10), m.bronzeBack, -0.12, -0.16, -0.032);
    addMesh(g, new THREE.TorusGeometry(0.15, 0.028, 6, 8), m.highlight, 0.16, -0.22, 0.014);
    addMesh(g, new THREE.BoxGeometry(0.38, 0.032, 0.028), m.brass, -0.12, -0.16, 0.004);
    addMesh(g, new THREE.BoxGeometry(0.032, 0.38, 0.024), m.brass, -0.12, -0.16, 0.012);
  } else {
    const positions: [number, number][] = [
      [0, 0.36],
      [0.41, -0.05],
      [0, -0.46],
      [-0.41, -0.05],
    ];
    for (const [tx, ty] of positions) {
      addMesh(g, new THREE.OctahedronGeometry(0.052, 0), m.highlight, tx, ty, 0.03);
      addMesh(g, new THREE.BoxGeometry(0.06, 0.06, 0.02), m.bronzeBack, tx, ty, -0.022);
    }
    addMesh(g, new THREE.OctahedronGeometry(0.062, 0), m.brass, 0, -0.66, 0.01);
  }
  return g;
}

// =========================================================================
// 7. STARDUST SECRET SEAL (Secret Stage 7)
// =========================================================================
function buildStardustSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'stardust_core') {
    addMesh(g, new THREE.OctahedronGeometry(0.11, 0), m.accent, 0.14, 0.06, 0.036);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.042, 0.032), m.highlight, 0.14, 0.06, 0.016);
    addMesh(g, new THREE.BoxGeometry(0.042, 0.36, 0.028), m.highlight, 0.14, 0.06, 0.022);
    addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.022, 6), m.bronzeBack, 0.14, 0.06, -0.028, Math.PI / 2, 0, 0);
  } else if (seg === 'stardust_arc_a') {
    addMesh(g, new THREE.TorusGeometry(0.36, 0.046, 6, 10, Math.PI * 0.72), m.brass, -0.08, 0.04, 0.01, 0, 0, Math.PI * 0.58);
    addMesh(g, new THREE.TorusGeometry(0.36, 0.034, 5, 10, Math.PI * 0.72), m.bronzeBack, -0.08, 0.04, -0.036, 0, 0, Math.PI * 0.58);
  } else if (seg === 'stardust_arc_b') {
    addMesh(g, new THREE.TorusGeometry(0.36, 0.046, 6, 10, Math.PI * 0.72), m.highlight, -0.08, 0.04, 0.015, 0, 0, Math.PI * 1.15);
    addMesh(g, new THREE.TorusGeometry(0.36, 0.034, 5, 10, Math.PI * 0.72), m.bronzeBack, -0.08, 0.04, -0.034, 0, 0, Math.PI * 1.15);
  } else if (seg === 'stardust_ray_a') {
    addMesh(g, new THREE.OctahedronGeometry(0.065, 0), m.highlight, 0.42, 0.32, 0.024);
    addMesh(g, new THREE.OctahedronGeometry(0.055, 0), m.accent, 0.46, -0.26, 0.024);
    addMesh(g, new THREE.BoxGeometry(0.07, 0.07, 0.022), m.bronzeBack, 0.42, 0.32, -0.026);
  } else if (seg === 'stardust_ray_b') {
    addMesh(g, new THREE.OctahedronGeometry(0.06, 0), m.highlight, -0.44, 0.38, 0.024);
    addMesh(g, new THREE.OctahedronGeometry(0.055, 0), m.highlight, -0.4, -0.34, 0.024);
    addMesh(g, new THREE.BoxGeometry(0.07, 0.07, 0.022), m.bronzeBack, -0.44, 0.38, -0.026);
  } else {
    addMesh(g, new THREE.TorusGeometry(0.56, 0.024, 6, 16), m.brass, 0, 0.02, 0.008);
    addMesh(g, new THREE.TorusGeometry(0.56, 0.02, 5, 16), m.bronzeBack, 0, 0.02, -0.028);
  }
  return g;
}

// =========================================================================
// 8. LUNAR HOURGLASS (Extra Post-Clear High-Difficulty Secret Stage 8)
// =========================================================================
function buildHourglassSegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'hg_cap_top') {
    addMesh(g, new THREE.BoxGeometry(0.86, 0.09, 0.08), m.brass, 0, 0.58, 0.01);
    addMesh(g, new THREE.BoxGeometry(0.76, 0.055, 0.036), m.highlight, 0, 0.62, 0.044);
    addMesh(g, new THREE.BoxGeometry(0.82, 0.078, 0.034), m.bronzeBack, 0, 0.58, -0.044);
    addMesh(g, new THREE.OctahedronGeometry(0.065, 0), m.accent, 0, 0.72, 0.024);
  } else if (seg === 'hg_cap_bot') {
    addMesh(g, new THREE.BoxGeometry(0.86, 0.09, 0.08), m.brass, 0, -0.58, 0.01);
    addMesh(g, new THREE.BoxGeometry(0.76, 0.055, 0.036), m.highlight, 0, -0.62, 0.044);
    addMesh(g, new THREE.BoxGeometry(0.82, 0.078, 0.034), m.bronzeBack, 0, -0.58, -0.044);
  } else if (seg === 'hg_bulb_top') {
    addMesh(g, new THREE.ConeGeometry(0.34, 0.48, 6), m.brass, 0, 0.28, 0.01, Math.PI, 0, 0);
    addMesh(g, new THREE.TorusGeometry(0.32, 0.024, 6, 12), m.highlight, 0, 0.5, 0.024);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.26, 0.024), m.bronzeBack, 0, 0.34, -0.045);
  } else if (seg === 'hg_bulb_bot') {
    addMesh(g, new THREE.ConeGeometry(0.34, 0.48, 6), m.brass, 0, -0.28, 0.01);
    addMesh(g, new THREE.TorusGeometry(0.32, 0.024, 6, 12), m.highlight, 0, -0.5, 0.024);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.26, 0.024), m.bronzeBack, 0, -0.34, -0.045);
  } else if (seg === 'hg_sand_stream') {
    addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), m.accent, 0, 0.0, 0.045);
    addMesh(g, new THREE.OctahedronGeometry(0.09, 0), m.accent, 0, 0.0, 0.058);
    addMesh(g, new THREE.ConeGeometry(0.2, 0.16, 6), m.highlight, 0, -0.42, 0.04);
  } else {
    // Side brass pillars + crescent accents
    addMesh(g, new THREE.CylinderGeometry(0.026, 0.026, 1.12, 6), m.highlight, -0.37, 0, 0.012);
    addMesh(g, new THREE.CylinderGeometry(0.026, 0.026, 1.12, 6), m.highlight, 0.37, 0, 0.012);
    addMesh(g, new THREE.BoxGeometry(0.03, 1.06, 0.02), m.bronzeBack, -0.37, 0, -0.028);
    addMesh(g, new THREE.BoxGeometry(0.03, 1.06, 0.02), m.bronzeBack, 0.37, 0, -0.028);
    addMesh(g, new THREE.TorusGeometry(0.14, 0.02, 5, 10, Math.PI * 1.1), m.accent, -0.46, 0, 0.024, 0, 0, Math.PI * 0.45);
    addMesh(g, new THREE.TorusGeometry(0.14, 0.02, 5, 10, Math.PI * 1.1), m.accent, 0.46, 0, 0.024, 0, 0, -Math.PI * 0.55);
  }
  return g;
}

// =========================================================================
// 9. CRESCENT KEY (Late-Night Study Night Mode Secret Stage 9)
// =========================================================================
function buildCrescentKeySegment(seg: string, m: DepthMaterialSet): THREE.Group {
  const g = new THREE.Group();
  if (seg === 'ck_crescent_bow') {
    const cx = -0.68;
    // Outer crescent moon arc
    addMesh(g, new THREE.TorusGeometry(0.32, 0.068, 7, 14, Math.PI * 1.38), m.brass, cx, 0, 0.014, 0, 0, Math.PI * 0.31);
    addMesh(g, new THREE.TorusGeometry(0.32, 0.052, 5, 14, Math.PI * 1.38), m.bronzeBack, cx, 0, -0.042, 0, 0, Math.PI * 0.31);
    addMesh(g, new THREE.TorusGeometry(0.28, 0.028, 6, 12, Math.PI * 1.24), m.highlight, cx, 0, 0.044, 0, 0, Math.PI * 0.38);
    // Pointed crescent tips
    addMesh(g, new THREE.ConeGeometry(0.052, 0.14, 5), m.highlight, cx + 0.19, 0.25, 0.02, 0, 0, -0.65);
    addMesh(g, new THREE.ConeGeometry(0.052, 0.14, 5), m.highlight, cx + 0.19, -0.25, 0.02, 0, 0, 0.65 + Math.PI);
  } else if (seg === 'ck_star_jewel') {
    const cx = -0.58;
    addMesh(g, new THREE.OctahedronGeometry(0.11, 0), m.accent, cx, 0, 0.045);
    addMesh(g, new THREE.BoxGeometry(0.32, 0.036, 0.03), m.highlight, cx, 0, 0.022);
    addMesh(g, new THREE.BoxGeometry(0.036, 0.32, 0.03), m.highlight, cx, 0, 0.026);
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.025, 6), m.bronzeBack, cx, 0, -0.028, Math.PI / 2, 0, 0);
  } else if (seg === 'ck_shaft') {
    addMesh(g, new THREE.CylinderGeometry(0.05, 0.046, 1.32, 8), m.brass, 0.24, 0, 0.01, 0, 0, Math.PI / 2);
    addMesh(g, new THREE.BoxGeometry(1.26, 0.03, 0.034), m.highlight, 0.24, 0, 0.048);
    addMesh(g, new THREE.BoxGeometry(1.26, 0.072, 0.038), m.bronzeBack, 0.24, 0, -0.04);
    addMesh(g, new THREE.CylinderGeometry(0.032, 0.054, 0.095, 6), m.highlight, 0.94, 0, 0.01, 0, 0, -Math.PI / 2);
  } else if (seg === 'ck_collar') {
    addMesh(g, new THREE.CylinderGeometry(0.105, 0.105, 0.07, 8), m.highlight, -0.34, 0, 0.012, 0, 0, Math.PI / 2);
    addMesh(g, new THREE.CylinderGeometry(0.085, 0.085, 0.055, 8), m.brass, -0.22, 0, 0.012, 0, 0, Math.PI / 2);
    addMesh(g, new THREE.OctahedronGeometry(0.068, 0), m.accent, -0.28, 0.11, 0.036);
    addMesh(g, new THREE.OctahedronGeometry(0.068, 0), m.accent, -0.28, -0.11, 0.036);
  } else {
    // Crescent-notched ornate key bit
    addMesh(g, new THREE.BoxGeometry(0.42, 0.12, 0.058), m.brass, 0.64, -0.11, 0.012);
    addMesh(g, new THREE.BoxGeometry(0.36, 0.08, 0.026), m.highlight, 0.64, -0.11, 0.044);
    addMesh(g, new THREE.BoxGeometry(0.4, 0.11, 0.036), m.bronzeBack, 0.64, -0.11, -0.036);
    addMesh(g, new THREE.BoxGeometry(0.12, 0.26, 0.058), m.brass, 0.5, -0.27, 0.012);
    addMesh(g, new THREE.BoxGeometry(0.13, 0.3, 0.058), m.brass, 0.78, -0.29, 0.012);
    addMesh(g, new THREE.OctahedronGeometry(0.065, 0), m.accent, 0.64, -0.32, 0.044);
  }
  return g;
}

// =========================================================================
// 10. CUSTOM VOXEL / IMAGE LAYER BUILDER (Set 8)
// =========================================================================
function buildCustomLayerSegment(
  layerIdx: number,
  cells: CustomVoxelCell[],
  m: DepthMaterialSet
): THREE.Group {
  const g = new THREE.Group();
  const layerCells = cells.filter((c) => c.layer === layerIdx);
  const cubeSize = cells.length > 90 ? 0.095 : 0.125;
  const geom = new THREE.BoxGeometry(cubeSize, cubeSize, 0.044);
  const backGeom = new THREE.BoxGeometry(cubeSize * 0.92, cubeSize * 0.92, 0.024);

  layerCells.forEach((cell, i) => {
    const mat = i % 5 === 0 ? m.accent : i % 2 === 0 ? m.brass : m.highlight;
    const cx = safeCoord(cell.x, 1.4);
    const cy = safeCoord(cell.y, 1.1);
    addMesh(g, geom, mat, cx, cy, 0.014);
    addMesh(g, backGeom, m.bronzeBack, cx, cy, -0.024);
  });
  return g;
}

function buildSegmentByName(
  segment: string,
  mats: DepthMaterialSet,
  customCells?: CustomVoxelCell[]
): THREE.Group {
  if (segment.startsWith('custom_layer_') && customCells) {
    const idx = Number(segment.replace('custom_layer_', '')) || 0;
    return buildCustomLayerSegment(idx, customCells, mats);
  }
  switch (segment) {
    case 'bow':
      return buildKeyBow(false, mats);
    case 'shaft':
      return buildKeyShaft(false, mats);
    case 'bit':
      return buildKeyBit(false, mats);
    case 'ornate_bow':
      return buildKeyBow(true, mats);
    case 'ornate_shaft':
      return buildKeyShaft(true, mats);
    case 'ornate_bit':
      return buildKeyBit(true, mats);
    case 'star_left':
    case 'star_mid_left':
    case 'star_mid_right':
    case 'star_right':
      return buildConstellationSegment(segment, mats);
    case 'seven_serif':
    case 'seven_top':
    case 'seven_cross':
      return buildSevenRealSegment(segment, mats);
    case 'butterfly_body':
    case 'wing_left_upper':
    case 'wing_right_upper':
    case 'wing_left_lower':
    case 'wing_right_lower':
      return buildButterflySegment(segment, mats);
    case 'chest_shield':
    case 'chest_crown':
    case 'chest_keyhole':
    case 'chest_flourish_l':
    case 'chest_flourish_r':
      return buildChestEmblemSegment(segment, mats);
    case 'watch_bezel':
    case 'watch_crown':
    case 'watch_hands':
    case 'watch_gears':
    case 'watch_ticks':
      return buildPocketWatchSegment(segment, mats);
    case 'hg_cap_top':
    case 'hg_cap_bot':
    case 'hg_bulb_top':
    case 'hg_bulb_bot':
    case 'hg_sand_stream':
    case 'hg_pillars':
      return buildHourglassSegment(segment, mats);
    case 'ck_crescent_bow':
    case 'ck_star_jewel':
    case 'ck_shaft':
    case 'ck_collar':
    case 'ck_bit':
      return buildCrescentKeySegment(segment, mats);
    default:
      return buildStardustSegment(segment, mats);
  }
}

// =========================================================================
// STICKY NOTE SILHOUETTE HINT ON THE DESK
// =========================================================================
function drawSilhouetteOnCanvas(ctx: CanvasRenderingContext2D, type: SilhouetteType): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  ctx.fillStyle = '#f3e5c3';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(130, 98, 60, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.52);
  ctx.fillStyle = 'rgba(72, 50, 32, 0.34)';
  ctx.strokeStyle = 'rgba(72, 50, 32, 0.42)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'key') {
    ctx.beginPath();
    ctx.arc(-44, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(66, 0);
    ctx.moveTo(34, 0);
    ctx.lineTo(34, 24);
    ctx.moveTo(54, 0);
    ctx.lineTo(54, 28);
    ctx.stroke();
  } else if (type === 'constellation') {
    const pts: [number, number][] = [
      [-62, 18],
      [-28, -2],
      [6, -12],
      [38, -32],
      [64, -6],
      [26, 20],
    ];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.stroke();
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'seven') {
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-42, -26);
    ctx.lineTo(-42, -46);
    ctx.lineTo(44, -46);
    ctx.lineTo(-14, 52);
    ctx.moveTo(-12, 2);
    ctx.lineTo(28, 2);
    ctx.stroke();
  } else if (type === 'butterfly') {
    ctx.beginPath();
    ctx.ellipse(-34, -18, 30, 22, -0.3, 0, Math.PI * 2);
    ctx.ellipse(34, -18, 30, 22, 0.3, 0, Math.PI * 2);
    ctx.ellipse(-26, 22, 20, 16, 0.35, 0, Math.PI * 2);
    ctx.ellipse(26, 22, 20, 16, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-5, -36, 10, 72);
  } else if (type === 'chest_emblem') {
    ctx.beginPath();
    ctx.moveTo(-36, -34);
    ctx.lineTo(36, -34);
    ctx.lineTo(32, 12);
    ctx.lineTo(0, 44);
    ctx.lineTo(-32, 12);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-26, -42);
    ctx.lineTo(-18, -62);
    ctx.lineTo(0, -48);
    ctx.lineTo(18, -62);
    ctx.lineTo(26, -42);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'pocket_watch') {
    ctx.beginPath();
    ctx.arc(0, 8, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -48, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-18, -8);
    ctx.moveTo(0, 8);
    ctx.lineTo(22, -12);
    ctx.stroke();
  } else if (type === 'hourglass') {
    ctx.beginPath();
    ctx.moveTo(-36, -48);
    ctx.lineTo(36, -48);
    ctx.lineTo(0, 0);
    ctx.lineTo(36, 48);
    ctx.lineTo(-36, 48);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.stroke();
  } else if (type === 'crescent_key') {
    ctx.beginPath();
    ctx.arc(-42, 0, 24, 0.35 * Math.PI, 1.65 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(64, 0);
    ctx.moveTo(32, 0);
    ctx.lineTo(32, 22);
    ctx.moveTo(52, 0);
    ctx.lineTo(52, 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-34, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'custom') {
    ctx.font = 'bold 64px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 4);
  } else {
    ctx.beginPath();
    ctx.arc(-6, 0, 36, 0.55 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

function createStickyNote(initialSilhouette: SilhouetteType): {
  group: THREE.Group;
  updateSilhouette: (s: SilhouetteType) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  drawSilhouetteOnCanvas(ctx, initialSilhouette);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  group.name = 'sticky_note_hint';

  const noteMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const noteMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.62), noteMat);
  noteMesh.receiveShadow = true;
  noteMesh.castShadow = true;
  group.add(noteMesh);

  const tackMat = new THREE.MeshStandardMaterial({ color: 0xd9aa4e, metalness: 0.85, roughness: 0.25 });
  const tack = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.018, 8), tackMat);
  tack.position.set(0, 0.014, -0.22);
  group.add(tack);

  group.position.set(1.52, 0.022, 1.48);
  group.rotation.y = -0.24;

  const updateSilhouette = (s: SilhouetteType) => {
    drawSilhouetteOnCanvas(ctx, s);
    tex.needsUpdate = true;
  };

  return { group, updateSilhouette };
}

/** Tiny hidden bonus star placed in a desk blind spot */
function createHiddenBonusStar(pos: [number, number, number]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hidden_bonus_star';
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffe484,
    emissive: 0xd99b26,
    emissiveIntensity: 0.72,
    metalness: 0.9,
    roughness: 0.18,
    flatShading: true,
  });
  const m1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), mat);
  const m2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), mat);
  m2.rotation.y = Math.PI / 4;
  m2.rotation.z = Math.PI / 4;
  // Invisible tap collider ~2x the visible star, so phone taps land reliably.
  const hitArea = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
  );
  hitArea.name = 'bonus_star_hit_area';
  g.add(m1, m2, hitArea);
  g.position.set(safeCoord(pos[0], 3.5), safeCoord(pos[1], 2.5), safeCoord(pos[2], 2.8));
  g.userData.baseY = g.position.y;
  return g;
}

// =========================================================================
// MAIN STAGE BUILDER
// =========================================================================
export function buildPuzzleStage(stage: StageConfig, bonusStarAlreadyFound = false): BuiltPuzzleStage {
  const root = new THREE.Group();
  root.name = `stage_${stage.id}_${stage.archetype}`;

  const pivot = new THREE.Vector3(0, safeCoord(stage.pivotY, 3), 0);
  const parts: PuzzlePartEntry[] = [];

  const accentByArchetype: Record<string, number> = {
    golden_key: 0x3a8b68,
    constellation: 0x6ba6ff,
    shadow_seven: 0xd97d3a,
    butterfly: 0x4ca87a,
    key_and_chest: 0xc9423a,
    pocket_watch: 0x45809e,
    stardust_secret: 0x9b7aff,
    lunar_hourglass: 0x76c2ff,
    crescent_key: 0x8ec5ff,
    custom_voxel: 0xe2984e,
  };
  const accentHex = accentByArchetype[stage.archetype] ?? 0x3a8b68;

  stage.phases.forEach((phase: StagePhaseConfig, phaseIdx: number) => {
    const targetCamPos = anglesToCameraPosition(
      phase.targetAzimuthDeg,
      phase.targetPitchDeg,
      phase.targetDistance,
      pivot
    );
    const forward = new THREE.Vector3().subVectors(pivot, targetCamPos).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const basisMat = new THREE.Matrix4().makeBasis(right, up, forward.clone().negate());
    const partQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);

    phase.parts.forEach((spec, idx) => {
      if (spec.segment === 'seven_shadow') {
        const shadowProp = buildSevenShadowProp(targetCamPos, pivot, right, up);
        root.add(shadowProp);
        const glowMats: THREE.MeshStandardMaterial[] = [];
        shadowProp.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial) {
            glowMats.push(mesh.material);
          }
        });
        parts.push({
          id: spec.id,
          phaseIndex: phaseIdx,
          group: shadowProp,
          standGroup: null,
          basePos: shadowProp.position.clone(),
          isFloating: false,
          breathPhase: idx * 1.1,
          dropDelay: idx * 0.11,
          landed: false,
          glowMaterials: glowMats,
        });
        return;
      }

      const mats = createDepthCompensatedMaterials(spec.depthOffset, accentHex);
      const scale = THREE.MathUtils.clamp((phase.targetDistance + spec.depthOffset) / phase.targetDistance, 0.4, 1.8);
      const origin = pivot.clone().addScaledVector(forward, safeCoord(spec.depthOffset, 2.5));

      const segGroup = buildSegmentByName(spec.segment, mats, stage.customSpec?.cells);
      segGroup.name = `part_p${phaseIdx}_${spec.id}`;
      segGroup.position.copy(origin);
      segGroup.quaternion.copy(partQuat);
      segGroup.scale.setScalar(scale);

      if (phaseIdx > 0) {
        segGroup.visible = false;
      }
      root.add(segGroup);

      let standGroup: THREE.Group | null = null;
      segGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(segGroup);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        const bottomY = box.min.y;

        if (bottomY > 0.04 && bottomY < 4.0) {
          standGroup = new THREE.Group();
          const wireH = bottomY;
          const wire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.011, 0.013, wireH, 6),
            mats.standWire
          );
          wire.position.set(center.x, wireH * 0.5, center.z);
          wire.castShadow = true;
          standGroup.add(wire);

          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.095, 0.115, 0.022, 10),
            mats.standBase
          );
          base.position.set(center.x, 0.011, center.z);
          base.castShadow = true;
          base.receiveShadow = true;
          standGroup.add(base);

          if (phaseIdx > 0) {
            standGroup.visible = false;
          }
          root.add(standGroup);
        }
      }

      parts.push({
        id: spec.id,
        phaseIndex: phaseIdx,
        group: segGroup,
        standGroup,
        basePos: origin.clone(),
        isFloating: spec.floating !== false,
        breathPhase: idx * 1.25,
        dropDelay: idx * 0.11,
        landed: false,
        glowMaterials: [mats.brass, mats.highlight, mats.accent],
      });
    });
  });

  const sticky = createStickyNote(stage.phases[0].silhouetteType);
  root.add(sticky.group);

  let bonusStar: THREE.Group | null = null;
  if (stage.bonusStarPos && !bonusStarAlreadyFound) {
    bonusStar = createHiddenBonusStar(stage.bonusStarPos);
    root.add(bonusStar);
  }

  const setActivePhaseVisibility = (activePhaseIdx: number) => {
    for (const p of parts) {
      const show = p.phaseIndex === activePhaseIdx;
      p.group.visible = show;
      if (p.standGroup) p.standGroup.visible = show;
    }
    const phase = stage.phases[activePhaseIdx];
    if (phase) {
      sticky.updateSilhouette(phase.silhouetteType);
    }
  };

  return {
    root,
    parts,
    stickyNote: sticky.group,
    bonusStar,
    updateStickyNoteSilhouette: sticky.updateSilhouette,
    setActivePhaseVisibility,
  };
}

// =========================================================================
// MINIATURE DESK TROPHIES
// =========================================================================
export function buildDeskTrophyMesh(silhouette: SilhouetteType): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x302016, roughness: 0.6, metalness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe8be5e,
    metalness: 0.85,
    roughness: 0.24,
    emissive: 0x4f350c,
    emissiveIntensity: 0.35,
    flatShading: true,
  });

  addMesh(g, new THREE.CylinderGeometry(0.11, 0.13, 0.036, 10), baseMat, 0, 0.018, 0);

  if (silhouette === 'key') {
    addMesh(g, new THREE.TorusGeometry(0.055, 0.016, 5, 8), goldMat, -0.05, 0.11, 0);
    addMesh(g, new THREE.BoxGeometry(0.14, 0.022, 0.022), goldMat, 0.04, 0.11, 0);
    addMesh(g, new THREE.BoxGeometry(0.03, 0.045, 0.022), goldMat, 0.09, 0.08, 0);
  } else if (silhouette === 'constellation' || silhouette === 'stardust') {
    addMesh(g, new THREE.OctahedronGeometry(0.072, 0), goldMat, 0, 0.12, 0);
  } else if (silhouette === 'seven') {
    addMesh(g, new THREE.BoxGeometry(0.12, 0.026, 0.024), goldMat, 0, 0.17, 0);
    addMesh(g, new THREE.BoxGeometry(0.028, 0.14, 0.024), goldMat, 0.01, 0.1, 0, 0, 0, -0.35);
  } else if (silhouette === 'butterfly') {
    addMesh(g, new THREE.BoxGeometry(0.07, 0.08, 0.02), goldMat, -0.045, 0.12, 0, 0, 0, 0.25);
    addMesh(g, new THREE.BoxGeometry(0.07, 0.08, 0.02), goldMat, 0.045, 0.12, 0, 0, 0, -0.25);
  } else if (silhouette === 'pocket_watch') {
    addMesh(g, new THREE.TorusGeometry(0.068, 0.018, 6, 10), goldMat, 0, 0.12, 0);
    addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), goldMat, 0, 0.2, 0);
  } else if (silhouette === 'hourglass') {
    addMesh(g, new THREE.ConeGeometry(0.055, 0.08, 6), goldMat, 0, 0.16, 0, Math.PI, 0, 0);
    addMesh(g, new THREE.ConeGeometry(0.055, 0.08, 6), goldMat, 0, 0.08, 0);
  } else if (silhouette === 'crescent_key') {
    addMesh(g, new THREE.TorusGeometry(0.058, 0.016, 5, 10, Math.PI * 1.35), goldMat, -0.05, 0.11, 0, 0, 0, Math.PI * 0.3);
    addMesh(g, new THREE.BoxGeometry(0.14, 0.02, 0.02), goldMat, 0.04, 0.11, 0);
    addMesh(g, new THREE.BoxGeometry(0.028, 0.042, 0.02), goldMat, 0.09, 0.08, 0);
  } else {
    addMesh(g, new THREE.CylinderGeometry(0.068, 0.035, 0.11, 6), goldMat, 0, 0.11, 0);
  }
  return g;
}

export function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeoms.has(mesh.geometry)) {
      mesh.geometry.dispose();
      disposedGeoms.add(mesh.geometry);
    }
    if (mesh.material) {
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of matList) {
        if (disposedMats.has(mat)) continue;
        disposedMats.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        const maps = [
          std.map,
          std.normalMap,
          std.roughnessMap,
          std.metalnessMap,
          std.emissiveMap,
          std.aoMap,
          std.alphaMap,
          std.bumpMap,
          std.lightMap,
        ];
        for (const tex of maps) {
          if (tex && !disposedTex.has(tex)) {
            tex.dispose();
            disposedTex.add(tex);
          }
        }
        mat.dispose();
      }
    }
  });
}
