import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STAGE_THEMES, type StageThemePalette } from './config';
import { anglesToCameraPosition } from './judgment';
import { buildDeskTrophyMesh, disposeObjectTree } from './puzzleBuilder';
import type { DummyMaterialKind, SilhouetteType, StageThemeId } from './types';

interface InteractiveDummy {
  root: THREE.Object3D;
  materialKind: DummyMaterialKind;
  baseScale: THREE.Vector3;
  baseRotZ: number;
  bounceTime: number;
  bounceStrength: number;
  celebrateDelay: number;
  shimmerMats: THREE.MeshStandardMaterial[];
  lidPivot?: THREE.Group;
  lidOpen?: boolean;
  lidAngle?: number;
}

interface BurstParticle {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  swirlPhase: number;
  buoyancy: number;
}

export interface StudySceneAssets {
  scene: THREE.Scene;
  deskRoot: THREE.Group;
  mainLight: THREE.DirectionalLight;
  lampRoot: THREE.Object3D | null;
  applyTheme: (themeId: StageThemeId, immediate?: boolean) => void;
  setFixedLightPosition: (pos: [number, number, number] | null) => void;
  setLampLightingState: (lampOn: boolean, darkFluorescent: boolean) => void;
  setNightModeState: (active: boolean) => void;
  setFlashlightTarget: (worldPos: THREE.Vector3 | null) => void;
  setRainyDay: (enabled: boolean) => void;
  setGhostDotPosition: (worldPos: THREE.Vector3 | null) => void;
  setExtraDummiesVisible: (visible: boolean) => void;
  setSpotlightMode: (active: boolean) => void;
  setDeskSwapOffset: (yOffset: number) => void;
  setLiteMode: (enabled: boolean) => void;
  setReduceMotion: (enabled: boolean) => void;
  tryInteractDummy: (raycaster: THREE.Raycaster) => DummyMaterialKind | null;
  triggerHintShootingStar: (
    camera: THREE.PerspectiveCamera,
    pivot: THREE.Vector3,
    targetAzDeg: number,
    targetPitchDeg: number,
    targetDist: number
  ) => void;
  spawnClearBurst: (center: THREE.Vector3, luxury?: boolean) => void;
  triggerDeskClearCelebration: () => void;
  syncDeskTrophies: (clearedSilhouettes: SilhouetteType[]) => void;
  syncCompanionState: (clearedCount: number) => void;
  setEndingCelebration: (active: boolean, silhouettes: SilhouetteType[], kaleidoscope?: boolean) => void;
  updateEffects: (
    dt: number,
    camera: THREE.PerspectiveCamera,
    pivot: THREE.Vector3,
    angleDiffDeg: number,
    celebrating: boolean
  ) => void;
  dispose: () => void;
}

function loadTexture(loader: THREE.TextureLoader, url: string, isColor: boolean): Promise<THREE.Texture> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2.5, 2.0);
        if (isColor) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        resolve(tex);
      },
      undefined,
      () => {
        const data = new Uint8Array(isColor ? [122, 82, 54, 255] : [128, 128, 255, 255]);
        const fallback = new THREE.DataTexture(data, 1, 1);
        fallback.needsUpdate = true;
        resolve(fallback);
      }
    );
  });
}

function loadGlb(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        resolve(root);
      },
      undefined,
      () => resolve(null)
    );
  });
}

function makeGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(24, 24, 1, 24, 24, 22);
    g.addColorStop(0, 'rgba(255, 248, 220, 1)');
    g.addColorStop(0.35, 'rgba(255, 220, 140, 0.72)');
    g.addColorStop(1, 'rgba(255, 200, 110, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 48);
  }
  return new THREE.CanvasTexture(c);
}

/** Paint a cozy study window sky pane that reflects the active stage's time-of-day */
function paintWindowCanvas(ctx: CanvasRenderingContext2D, pal: StageThemePalette): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, pal.windowSkyTop);
  grad.addColorStop(1, pal.windowSkyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Moon or Sun glow
  ctx.save();
  ctx.fillStyle = pal.windowAccent;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.28, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.2;
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.28, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Stars at night / twilight
  if (pal.windowStars) {
    ctx.fillStyle = '#fff9e6';
    const starCoords = [
      [34, 38, 2.2], [72, 24, 1.6], [116, 54, 2.0], [164, 34, 1.5],
      [48, 92, 1.8], [94, 78, 1.4], [148, 96, 2.1], [210, 110, 1.6],
      [60, 136, 1.5], [130, 142, 1.8],
    ];
    for (const [sx, sy, sr] of starCoords) {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Soft distant clouds
    ctx.fillStyle = 'rgba(255, 246, 232, 0.24)';
    ctx.beginPath();
    ctx.ellipse(76, 128, 46, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(178, 148, 52, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant pine/city silhouette along sill
  ctx.fillStyle = 'rgba(14, 10, 12, 0.62)';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.76);
  ctx.lineTo(42, h * 0.66);
  ctx.lineTo(78, h * 0.74);
  ctx.lineTo(126, h * 0.62);
  ctx.lineTo(176, h * 0.75);
  ctx.lineTo(220, h * 0.68);
  ctx.lineTo(w, h * 0.76);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

/** Carved wooden miniature owl companion perched on the front-left desk corner */
function buildWoodenOwlCompanion(): {
  root: THREE.Group;
  headGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  crownMesh: THREE.Mesh;
  eyeMat: THREE.MeshStandardMaterial;
} {
  const root = new THREE.Group();
  root.name = 'wooden_owl_companion';

  const woodBodyMat = new THREE.MeshStandardMaterial({
    color: 0x7b5234,
    roughness: 0.72,
    metalness: 0.08,
    flatShading: true,
  });
  const woodBellyMat = new THREE.MeshStandardMaterial({
    color: 0xc9a374,
    roughness: 0.78,
    metalness: 0.05,
    flatShading: true,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6bc5c,
    metalness: 0.85,
    roughness: 0.25,
    flatShading: true,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffe494,
    emissive: 0xd99b26,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  // Pedestal base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.035, 10), woodBodyMat);
  base.position.y = 0.018;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  // Body
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.145, 0.25, 8), woodBodyMat);
  body.position.y = 0.155;
  body.castShadow = true;
  root.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), woodBellyMat);
  belly.position.set(0, 0.14, 0.055);
  belly.scale.set(0.85, 1.05, 0.6);
  root.add(belly);

  // Wings
  const wingGeom = new THREE.BoxGeometry(0.045, 0.17, 0.11);
  const leftWing = new THREE.Mesh(wingGeom, woodBodyMat);
  leftWing.position.set(-0.135, 0.16, 0);
  leftWing.castShadow = true;
  const rightWing = new THREE.Mesh(wingGeom, woodBodyMat);
  rightWing.position.set(0.135, 0.16, 0);
  rightWing.castShadow = true;
  root.add(leftWing, rightWing);

  // Head group (tilts gently as stages are cleared!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.32, 0);
  root.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 7), woodBodyMat);
  head.scale.set(1.05, 0.9, 0.95);
  head.castShadow = true;
  headGroup.add(head);

  // Ear tufts
  const tuftGeom = new THREE.ConeGeometry(0.035, 0.08, 4);
  const tuftL = new THREE.Mesh(tuftGeom, woodBodyMat);
  tuftL.position.set(-0.075, 0.095, 0);
  tuftL.rotation.z = 0.28;
  const tuftR = new THREE.Mesh(tuftGeom, woodBodyMat);
  tuftR.position.set(0.075, 0.095, 0);
  tuftR.rotation.z = -0.28;
  headGroup.add(tuftL, tuftR);

  // Eyes & beak
  const eyeGeom = new THREE.SphereGeometry(0.028, 7, 6);
  const eyeL = new THREE.Mesh(eyeGeom, eyeMat);
  eyeL.position.set(-0.046, 0.015, 0.092);
  const eyeR = new THREE.Mesh(eyeGeom, eyeMat);
  eyeR.position.set(0.046, 0.015, 0.092);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.055, 4), brassMat);
  beak.position.set(0, -0.015, 0.115);
  beak.rotation.x = Math.PI / 2;
  headGroup.add(eyeL, eyeR, beak);

  // Tiny golden crown (unlocked once all main stages are cleared!)
  const crownMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.055, 6), brassMat);
  crownMesh.position.set(0, 0.125, 0);
  crownMesh.visible = false;
  headGroup.add(crownMesh);

  root.position.set(-2.35, 0, 2.22);
  root.rotation.y = 0.58;
  return { root, headGroup, leftWing, rightWing, crownMesh, eyeMat };
}

export async function createStudyScene(
  onProgress?: (ratio: number) => void
): Promise<StudySceneAssets> {
  const scene = new THREE.Scene();
  const initialPalette = STAGE_THEMES.morning;
  const bgColor = new THREE.Color(initialPalette.bgHex);
  scene.background = bgColor;
  const fog = new THREE.FogExp2(initialPalette.fogHex, initialPalette.fogDensity);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(
    initialPalette.hemiSkyHex,
    initialPalette.hemiGroundHex,
    initialPalette.hemiIntensity
  );
  scene.add(hemiLight);

  const mainLight = new THREE.DirectionalLight(
    initialPalette.mainLightHex,
    initialPalette.mainLightIntensity
  );
  mainLight.position.set(...initialPalette.mainLightPos);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.set(1024, 1024);
  mainLight.shadow.camera.near = 1.0;
  mainLight.shadow.camera.far = 20.0;
  const d = 4.6;
  mainLight.shadow.camera.left = -d;
  mainLight.shadow.camera.right = d;
  mainLight.shadow.camera.top = d;
  mainLight.shadow.camera.bottom = -d;
  mainLight.shadow.bias = -0.0005;
  scene.add(mainLight);

  const clearSpot = new THREE.SpotLight(0xffe7ae, 0, 14, Math.PI / 4.2, 0.65, 1.4);
  clearSpot.position.set(0, 5.2, 0);
  clearSpot.target.position.set(0, 1.05, 0);
  scene.add(clearSpot);
  scene.add(clearSpot.target);

  // Warm study desk lamp point light (gently glows brighter when a puzzle is solved)
  const deskLampGlow = new THREE.PointLight(0xffcf82, 0.55, 5.8, 1.8);
  deskLampGlow.position.set(2.85, 0.85, -1.92);
  scene.add(deskLampGlow);

  // Soft Night Mode flashlight / night-light beam (always visible, toggled via intensity only)
  const flashlightSpot = new THREE.SpotLight(0xffe9be, 0, 14.5, Math.PI / 5.4, 0.78, 1.35);
  flashlightSpot.position.set(0, 3.5, 4.0);
  flashlightSpot.target.position.set(0, 1.1, 0);
  scene.add(flashlightSpot);
  scene.add(flashlightSpot.target);

  const texLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();

  onProgress?.(0.15);

  const [
    woodMap,
    woodNormal,
    woodRoughness,
    booksGlb,
    lampGlb,
    inkGlb,
    watchGlb,
    mugGlb,
    plantGlb,
    notepadGlb,
    penHolderGlb,
  ] = await Promise.all([
    loadTexture(texLoader, 'assets/textures/wood_desk.png', true),
    loadTexture(texLoader, 'assets/textures/wood_desk_normal.png', false),
    loadTexture(texLoader, 'assets/textures/wood_desk_roughness.png', false),
    loadGlb(gltfLoader, 'assets/models/books_stack.glb'),
    loadGlb(gltfLoader, 'assets/models/desk_lamp.glb'),
    loadGlb(gltfLoader, 'assets/models/inkwell_quill.glb'),
    loadGlb(gltfLoader, 'assets/models/pocket_watch.glb'),
    loadGlb(gltfLoader, 'assets/models/mug_cup.glb'),
    loadGlb(gltfLoader, 'assets/models/houseplant.glb'),
    loadGlb(gltfLoader, 'assets/models/notepad.glb'),
    loadGlb(gltfLoader, 'assets/models/pen_holder.glb'),
  ]);

  onProgress?.(0.8);

  const deskRoot = new THREE.Group();
  deskRoot.name = 'study_desk_root';
  scene.add(deskRoot);

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodMap,
    color: new THREE.Color(initialPalette.deskTintHex),
    normalMap: woodNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: woodRoughness,
    roughness: 0.72,
    metalness: 0.06,
  });

  const deskSlab = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.32, 6.0), woodMat);
  deskSlab.position.set(0, -0.16, 0);
  deskSlab.receiveShadow = true;
  deskSlab.castShadow = true;
  deskRoot.add(deskSlab);

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x342116,
    roughness: 0.62,
    metalness: 0.08,
    flatShading: true,
  });
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(7.98, 0.14, 0.12), trimMat);
  trimFront.position.set(0, -0.05, 3.04);
  const trimBack = trimFront.clone();
  trimBack.position.set(0, -0.05, -3.04);
  const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 6.16), trimMat);
  trimLeft.position.set(-3.94, -0.05, 0);
  const trimRight = trimLeft.clone();
  trimRight.position.set(3.94, -0.05, 0);
  deskRoot.add(trimFront, trimBack, trimLeft, trimRight);

  const blotterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialPalette.blotterHex),
    roughness: 0.85,
    metalness: 0.04,
  });
  const blotter = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.014, 3.45), blotterMat);
  blotter.position.set(0, 0.007, 0);
  blotter.receiveShadow = true;
  deskRoot.add(blotter);

  const inlayMat = new THREE.MeshStandardMaterial({
    color: 0xb68b3d,
    metalness: 0.8,
    roughness: 0.34,
  });
  const inlayLong = new THREE.BoxGeometry(3.91, 0.016, 0.03);
  const inlayShort = new THREE.BoxGeometry(0.03, 0.0156, 3.45);
  const in1 = new THREE.Mesh(inlayLong, inlayMat);
  in1.position.set(0, 0.008, 1.74);
  const in2 = in1.clone();
  in2.position.set(0, 0.008, -1.74);
  const in3 = new THREE.Mesh(inlayShort, inlayMat);
  in3.position.set(-1.94, 0.0078, 0);
  const in4 = in3.clone();
  in4.position.set(1.94, 0.0078, 0);
  deskRoot.add(in1, in2, in3, in4);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x100b08,
    roughness: 0.95,
    metalness: 0.0,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.3;
  scene.add(floor);

  // --- Study Window Backdrop (scenery changes with stage time-of-day) ---
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 256;
  winCanvas.height = 192;
  const winCtx = winCanvas.getContext('2d')!;
  paintWindowCanvas(winCtx, initialPalette);
  const winTex = new THREE.CanvasTexture(winCanvas);
  winTex.colorSpace = THREE.SRGBColorSpace;

  const windowGroup = new THREE.Group();
  windowGroup.position.set(0, 2.55, -7.6);
  windowGroup.scale.setScalar(1.35);
  const winPane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.5),
    new THREE.MeshBasicMaterial({ map: winTex, fog: false })
  );
  windowGroup.add(winPane);

  // Subtle Rainy Day window raindrop streaks overlay (lightweight 128x96 canvas)
  const rainCanvas = document.createElement('canvas');
  rainCanvas.width = 128;
  rainCanvas.height = 96;
  const rainCtx = rainCanvas.getContext('2d')!;
  const rainTex = new THREE.CanvasTexture(rainCanvas);
  const rainPane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.56, 2.46),
    new THREE.MeshBasicMaterial({
      map: rainTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
    })
  );
  rainPane.position.z = 0.02;
  rainPane.visible = false;
  windowGroup.add(rainPane);
  const rainDrops = Array.from({ length: 26 }, () => ({
    x: Math.random() * 128,
    y: Math.random() * 96,
    len: 5 + Math.random() * 11,
    speed: 18 + Math.random() * 26,
    alpha: 0.16 + Math.random() * 0.28,
  }));
  let rainRedrawAccum = 0;
  let rainyDayEnabled = false;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x261810, roughness: 0.72, flatShading: true });
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.14, 0.14), frameMat);
  frameTop.position.set(0, 1.28, 0.04);
  const frameBot = frameTop.clone();
  frameBot.position.set(0, -1.28, 0.04);
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.14), frameMat);
  frameL.position.set(-1.86, 0, 0.04);
  const frameR = frameL.clone();
  frameR.position.set(1.86, 0, 0.04);
  const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.08), frameMat);
  mullionV.position.set(0, 0, 0.04);
  const mullionH = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.08), frameMat);
  mullionH.position.set(0, 0.1, 0.04);
  windowGroup.add(frameTop, frameBot, frameL, frameR, mullionV, mullionH);
  scene.add(windowGroup);

  // --- Interactive Dummy Study Props (material-tagged for ASMR tap sounds & clear glow) ---
  const interactiveDummies: InteractiveDummy[] = [];
  const collectShimmerMaterials = (root: THREE.Object3D): THREE.MeshStandardMaterial[] => {
    const mats: THREE.MeshStandardMaterial[] = [];
    const seen = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of list) {
        if (m instanceof THREE.MeshStandardMaterial && !seen.has(m)) {
          seen.add(m);
          mats.push(m);
        }
      }
    });
    return mats;
  };
  const registerDummy = (
    obj: THREE.Object3D | null,
    kind: DummyMaterialKind,
    x: number,
    z: number,
    rotY: number,
    scale: number
  ) => {
    if (!obj) return;
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    obj.scale.setScalar(scale);
    deskRoot.add(obj);
    interactiveDummies.push({
      root: obj,
      materialKind: kind,
      baseScale: obj.scale.clone(),
      baseRotZ: obj.rotation.z,
      bounceTime: 0,
      bounceStrength: 1.0,
      celebrateDelay: 0,
      shimmerMats: collectShimmerMaterials(obj),
    });
  };

  registerDummy(booksGlb, 'wood', -3.15, 1.9, 0.32, 1.08);
  registerDummy(lampGlb, 'metal', 3.05, -2.1, -2.35, 1.04);
  registerDummy(inkGlb, 'ceramic', 3.05, 2.08, -0.6, 0.98);
  registerDummy(watchGlb, 'metal', -2.9, -2.02, 0.5, 1.15);
  if (watchGlb) {
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.062, -0.175);
    const lidMat = new THREE.MeshStandardMaterial({
      color: 0xd9ad54,
      metalness: 0.86,
      roughness: 0.28,
      flatShading: true,
    });
    const lidDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.176, 0.014, 14), lidMat);
    lidDisc.position.set(0, 0.007, 0.175);
    lidDisc.castShadow = true;
    const lidRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.012, 6, 14), lidMat);
    lidRim.rotation.x = Math.PI / 2;
    lidRim.position.set(0, 0.014, 0.175);
    lidPivot.add(lidDisc, lidRim);
    watchGlb.add(lidPivot);
    const watchEntry = interactiveDummies.find((d) => d.root === watchGlb);
    if (watchEntry) {
      watchEntry.lidPivot = lidPivot;
      watchEntry.lidOpen = false;
      watchEntry.lidAngle = 0;
      watchEntry.shimmerMats.push(lidMat);
    }
  }
  registerDummy(mugGlb, 'ceramic', -2.95, 0.25, 0.85, 1.02);
  registerDummy(plantGlb, 'ceramic', 3.05, -0.15, -0.4, 1.05);
  registerDummy(notepadGlb, 'wood', -1.65, 2.28, 0.14, 1.05);
  registerDummy(penHolderGlb, 'wood', 1.65, -2.28, -0.5, 1.02);

  // Carved Wooden Owl Companion (front-left corner)
  const owl = buildWoodenOwlCompanion();
  deskRoot.add(owl.root);
  interactiveDummies.push({
    root: owl.root,
    materialKind: 'wood',
    baseScale: owl.root.scale.clone(),
    baseRotZ: 0,
    bounceTime: 0,
    bounceStrength: 1.0,
    celebrateDelay: 0,
    shimmerMats: [],
  });

  // Extra decoy trinkets (Secret stages)
  const extraDummyGroup = new THREE.Group();
  extraDummyGroup.visible = false;
  const decoyBrassMat = new THREE.MeshStandardMaterial({
    color: 0xc29342,
    metalness: 0.72,
    roughness: 0.36,
    flatShading: true,
  });
  const decoyDarkMat = new THREE.MeshStandardMaterial({
    color: 0x453022,
    metalness: 0.35,
    roughness: 0.58,
    flatShading: true,
  });
  const decoyCoords: [number, number, number][] = [
    [-2.25, 0.12, -1.45],
    [2.25, 0.12, 1.15],
    [-2.18, 0.12, 1.18],
    [2.15, 0.12, -1.25],
    [0.0, 0.12, -2.35],
    [0.25, 0.12, 2.32],
    [-1.1, 0.12, -2.28],
    [1.25, 0.12, 2.25],
  ];
  decoyCoords.forEach(([x, y, z], i) => {
    const g = new THREE.Group();
    const m = i % 2 === 0 ? decoyBrassMat : decoyDarkMat;
    const shape =
      i % 3 === 0
        ? new THREE.OctahedronGeometry(0.11, 0)
        : i % 3 === 1
          ? new THREE.TorusGeometry(0.11, 0.03, 5, 8)
          : new THREE.CylinderGeometry(0.05, 0.08, 0.2, 6);
    const mesh = new THREE.Mesh(shape, m);
    mesh.position.y = y;
    mesh.castShadow = true;
    g.add(mesh);
    g.position.set(x, 0, z);
    extraDummyGroup.add(g);
    interactiveDummies.push({
      root: g,
      materialKind: i % 2 === 0 ? 'metal' : 'wood',
      baseScale: g.scale.clone(),
      baseRotZ: 0,
      bounceTime: 0,
      bounceStrength: 1.0,
      celebrateDelay: 0,
      shimmerMats: [],
    });
  });
  deskRoot.add(extraDummyGroup);

  const trophiesGroup = new THREE.Group();
  trophiesGroup.name = 'desk_trophies';
  deskRoot.add(trophiesGroup);

  const endingGroup = new THREE.Group();
  endingGroup.name = 'ending_celebration_symbols';
  endingGroup.visible = false;
  scene.add(endingGroup);
  let endingActive = false;
  let kaleidoscopeMode = false;
  let endingTime = 0;

  // --- Particle System 1: Ambient Study Dust Motes ---
  const glowTex = makeGlowSpriteTexture();
  const dustCount = 42;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 6.8;
    dustPositions[i * 3 + 1] = 0.3 + Math.random() * 2.5;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 5.2;
    dustPhases[i] = Math.random() * Math.PI * 2;
  }
  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xf7d89c,
    size: 0.075,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeom, dustMat);
  scene.add(dustPoints);

  // --- Particle System 2: Hot & Cold Fireflies ---
  const fireflyCount = 24;
  const ffPositions = new Float32Array(fireflyCount * 3);
  const ffAngles = new Float32Array(fireflyCount);
  const ffRadii = new Float32Array(fireflyCount);
  const ffHeights = new Float32Array(fireflyCount);
  for (let i = 0; i < fireflyCount; i++) {
    ffAngles[i] = (i / fireflyCount) * Math.PI * 2 + Math.random() * 0.4;
    ffRadii[i] = 1.6 + Math.random() * 1.4;
    ffHeights[i] = 0.5 + Math.random() * 1.45;
    ffPositions[i * 3] = Math.cos(ffAngles[i]) * ffRadii[i];
    ffPositions[i * 3 + 1] = ffHeights[i];
    ffPositions[i * 3 + 2] = Math.sin(ffAngles[i]) * ffRadii[i];
  }
  const ffGeom = new THREE.BufferGeometry();
  ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPositions, 3));
  const ffMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0x9ec0d8,
    size: 0.09,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fireflyPoints = new THREE.Points(ffGeom, ffMat);
  scene.add(fireflyPoints);
  const smoothedCamOffset = new THREE.Vector3();
  const _camRel = new THREE.Vector3(); // Pre-allocated to avoid GC churn

  // --- Particle System 3: Luxurious Clear Golden Burst & Rising Stardust ---
  const burstCap = 160;
  const burstPool: BurstParticle[] = Array.from({ length: burstCap }, () => ({
    active: false,
    age: 0,
    life: 1,
    pos: new THREE.Vector3(0, -10, 0),
    vel: new THREE.Vector3(),
    swirlPhase: 0,
    buoyancy: 0,
  }));
  let burstCursor = 0;
  const burstPositions = new Float32Array(burstCap * 3);
  const burstColors = new Float32Array(burstCap * 3);
  const sparkPalette = [
    new THREE.Color(0xfff6d2), // Champagne ivory
    new THREE.Color(0xffe494), // Bright gold
    new THREE.Color(0xffc966), // Warm burnished amber
  ];
  for (let i = 0; i < burstCap; i++) {
    burstPositions[i * 3 + 1] = -20;
    const c = sparkPalette[i % sparkPalette.length];
    burstColors[i * 3] = c.r;
    burstColors[i * 3 + 1] = c.g;
    burstColors[i * 3 + 2] = c.b;
  }
  const burstGeom = new THREE.BufferGeometry();
  burstGeom.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
  burstGeom.setAttribute('color', new THREE.BufferAttribute(burstColors, 3));
  const burstMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xffffff,
    vertexColors: true,
    size: 0.22,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const burstPoints = new THREE.Points(burstGeom, burstMat);
  scene.add(burstPoints);

  // Expanding double golden brass halo rings on snap/clear
  const clearHaloGeom = new THREE.RingGeometry(0.42, 0.51, 44);
  const clearHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffeaa8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const clearHaloMesh = new THREE.Mesh(clearHaloGeom, clearHaloMat);
  clearHaloMesh.visible = false;
  scene.add(clearHaloMesh);

  const clearHaloGeom2 = new THREE.RingGeometry(0.36, 0.41, 44);
  const clearHaloMat2 = new THREE.MeshBasicMaterial({
    color: 0xfff5d4,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const clearHaloMesh2 = new THREE.Mesh(clearHaloGeom2, clearHaloMat2);
  clearHaloMesh2.visible = false;
  scene.add(clearHaloMesh2);

  let clearHaloTime = -1;
  const clearHaloDuration = 1.35;
  let clearSurgeTimer = 0;

  // Personal Best Ghost: faint golden light dot dancing around the desk
  const ghostGroup = new THREE.Group();
  ghostGroup.visible = false;
  const ghostSpriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffe28a,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ghostSprite = new THREE.Sprite(ghostSpriteMat);
  ghostSprite.scale.set(0.34, 0.34, 1);
  const ghostCoreGeom = new THREE.SphereGeometry(0.036, 10, 8);
  const ghostCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff4c8,
    transparent: true,
    opacity: 0.85,
  });
  const ghostCore = new THREE.Mesh(ghostCoreGeom, ghostCoreMat);
  ghostGroup.add(ghostSprite, ghostCore);
  scene.add(ghostGroup);

  // Desk props clear celebration shimmer timer
  let deskCelebrateTimer = 0;
  const deskCelebrateDuration = 2.6;

  // --- Particle System 4: Hint Shooting Star Trail ---
  const trailLen = 18;
  const trailPositions = new Float32Array(trailLen * 3);
  const trailGeom = new THREE.BufferGeometry();
  trailGeom.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trailMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xfff0b8,
    size: 0.22,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const trailPoints = new THREE.Points(trailGeom, trailMat);
  trailPoints.visible = false;
  scene.add(trailPoints);

  let hintTrailActive = false;
  let hintTrailTime = 0;
  const hintTrailDuration = 1.5;
  const hintStartPos = new THREE.Vector3();
  const hintMidPos = new THREE.Vector3();
  const hintEndPos = new THREE.Vector3();

  let targetPalette: StageThemePalette = initialPalette;
  let spotlightActive = false;
  let liteMode = false;
  let reduceMotion = false;
  let dustTime = 0;
  let ffTime = 0;
  let owlClearedCount = 0;

  const targetBgColor = new THREE.Color(initialPalette.bgHex);
  const targetHemiSky = new THREE.Color(initialPalette.hemiSkyHex);
  const targetHemiGround = new THREE.Color(initialPalette.hemiGroundHex);
  const targetMainColor = new THREE.Color(initialPalette.mainLightHex);
  const targetMainPos = new THREE.Vector3(...initialPalette.mainLightPos);
  const targetDeskTint = new THREE.Color(initialPalette.deskTintHex);
  const targetBlotterColor = new THREE.Color(initialPalette.blotterHex);

  let fixedLightPos: [number, number, number] | null = null;
  let lampOnState = true;
  let darkFluorescentState = false;
  let nightModeActive = false;
  let flashlightCustomTarget: THREE.Vector3 | null = null;
  const smoothedFlashTarget = new THREE.Vector3(0, 1.1, 0);

  const setLampLightingState = (lampOn: boolean, darkFluorescent: boolean) => {
    lampOnState = lampOn;
    darkFluorescentState = darkFluorescent;
  };

  const setNightModeState = (active: boolean) => {
    nightModeActive = active;
  };

  const setFlashlightTarget = (worldPos: THREE.Vector3 | null) => {
    if (worldPos) {
      if (!flashlightCustomTarget) flashlightCustomTarget = worldPos.clone();
      else flashlightCustomTarget.copy(worldPos);
    } else {
      flashlightCustomTarget = null;
    }
  };

  const setRainyDay = (enabled: boolean) => {
    rainyDayEnabled = enabled;
    rainPane.visible = enabled;
    if (enabled) {
      rainRedrawAccum = 1; // Force immediate paint
    }
  };

  const setGhostDotPosition = (worldPos: THREE.Vector3 | null) => {
    if (!worldPos) {
      ghostGroup.visible = false;
      return;
    }
    ghostGroup.visible = true;
    ghostGroup.position.copy(worldPos);
  };

  const setFixedLightPosition = (pos: [number, number, number] | null) => {
    fixedLightPos = pos ? [pos[0], pos[1], pos[2]] : null;
    if (fixedLightPos) {
      targetMainPos.set(...fixedLightPos);
      mainLight.position.copy(targetMainPos);
    } else {
      targetMainPos.set(...targetPalette.mainLightPos);
    }
  };

  const applyTheme = (themeId: StageThemeId, immediate = false) => {
    targetPalette = STAGE_THEMES[themeId] ?? STAGE_THEMES.morning;
    targetBgColor.setHex(targetPalette.bgHex);
    targetHemiSky.setHex(targetPalette.hemiSkyHex);
    targetHemiGround.setHex(targetPalette.hemiGroundHex);
    targetMainColor.setHex(targetPalette.mainLightHex);
    if (fixedLightPos) {
      targetMainPos.set(...fixedLightPos);
    } else {
      targetMainPos.set(...targetPalette.mainLightPos);
    }
    targetDeskTint.setHex(targetPalette.deskTintHex);
    targetBlotterColor.setHex(targetPalette.blotterHex);

    paintWindowCanvas(winCtx, targetPalette);
    winTex.needsUpdate = true;

    if (immediate) {
      bgColor.copy(targetBgColor);
      fog.color.copy(targetBgColor);
      fog.density = targetPalette.fogDensity;
      hemiLight.color.copy(targetHemiSky);
      hemiLight.groundColor.copy(targetHemiGround);
      hemiLight.intensity = targetPalette.hemiIntensity;
      mainLight.color.copy(targetMainColor);
      mainLight.intensity = targetPalette.mainLightIntensity;
      mainLight.position.copy(targetMainPos);
      woodMat.color.copy(targetDeskTint);
      blotterMat.color.copy(targetBlotterColor);
    }
  };

  const syncParticleRanges = () => {
    const activeDust = reduceMotion ? 4 : liteMode ? 18 : dustCount;
    const activeFf = reduceMotion ? 6 : liteMode ? 12 : fireflyCount;
    dustGeom.setDrawRange(0, activeDust);
    ffGeom.setDrawRange(0, activeFf);
  };

  const setLiteMode = (enabled: boolean) => {
    liteMode = enabled;
    syncParticleRanges();
    const sz = enabled ? 512 : 1024;
    if (mainLight.shadow.mapSize.width !== sz) {
      mainLight.shadow.mapSize.set(sz, sz);
      if (mainLight.shadow.map) {
        mainLight.shadow.map.dispose();
        mainLight.shadow.map = null;
      }
    }
  };

  const setReduceMotion = (enabled: boolean) => {
    reduceMotion = enabled;
    syncParticleRanges();
  };

  const tryInteractDummy = (raycaster: THREE.Raycaster): DummyMaterialKind | null => {
    for (const dProp of interactiveDummies) {
      if (!dProp.root.visible) continue;
      if (dProp.root.parent && !dProp.root.parent.visible) continue;
      const hits = raycaster.intersectObject(dProp.root, true);
      if (hits.length > 0) {
        dProp.bounceTime = 0.45;
        dProp.bounceStrength = 1.0;
        dProp.celebrateDelay = 0;
        if (dProp.lidPivot) {
          dProp.lidOpen = !dProp.lidOpen;
        }
        return dProp.materialKind;
      }
    }
    return null;
  };

  const triggerHintShootingStar = (
    camera: THREE.PerspectiveCamera,
    pivot: THREE.Vector3,
    targetAzDeg: number,
    targetPitchDeg: number,
    targetDist: number
  ) => {
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const solPos = anglesToCameraPosition(targetAzDeg, targetPitchDeg, targetDist, pivot);

    const toSol = solPos.clone().sub(pivot).normalize();
    const toCur = camera.position.clone().sub(pivot).normalize();

    hintStartPos.copy(pivot).addScaledVector(toCur, 2.2).addScaledVector(camUp, 0.35).addScaledVector(camRight, 0.5);
    hintEndPos.copy(pivot).addScaledVector(toSol, 2.4).add(new THREE.Vector3(0, 0.4, 0));
    hintMidPos.copy(hintStartPos).lerp(hintEndPos, 0.5).add(new THREE.Vector3(0, 0.95, 0));

    hintTrailActive = true;
    hintTrailTime = 0;
    trailPoints.visible = true;
  };

  const spawnClearBurst = (center: THREE.Vector3, luxury = true) => {
    const count = liteMode ? (luxury ? 42 : 24) : luxury ? 92 : 52;
    for (let i = 0; i < count; i++) {
      const p = burstPool[burstCursor];
      burstCursor = (burstCursor + 1) % burstCap;
      p.active = true;
      p.age = 0;
      const layer = i % 3; // 0: rising stardust ember, 1: radial golden burst, 2: sparkling shimmer ring
      p.life =
        layer === 0
          ? 2.2 + Math.random() * 1.5
          : layer === 1
            ? 1.35 + Math.random() * 0.95
            : 1.0 + Math.random() * 0.7;
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.36;
      const rad =
        layer === 0
          ? 0.22 + Math.random() * 1.15
          : layer === 1
            ? 0.08 + Math.random() * 0.45
            : 0.35 + Math.random() * 0.55;
      p.pos.set(
        center.x + Math.cos(ang) * rad,
        center.y + (Math.random() - 0.5) * (layer === 2 ? 0.32 : 0.72),
        center.z + Math.sin(ang) * rad
      );
      const radialSpeed =
        layer === 0
          ? 0.16 + Math.random() * 0.24
          : layer === 1
            ? 0.55 + Math.random() * 0.75
            : 0.82 + Math.random() * 0.55;
      p.vel.set(
        Math.cos(ang) * radialSpeed,
        layer === 0
          ? 0.62 + Math.random() * 0.65
          : layer === 1
            ? 0.32 + Math.random() * 0.58
            : 0.12 + Math.random() * 0.38,
        Math.sin(ang) * radialSpeed
      );
      p.swirlPhase = Math.random() * Math.PI * 2;
      p.buoyancy = layer === 0 ? 0.28 : layer === 1 ? 0.09 : 0.04;
    }

    // Trigger expanding double golden brass halo rings at the puzzle center
    clearHaloMesh.position.copy(center);
    clearHaloMesh.scale.setScalar(0.32);
    clearHaloMesh.visible = true;
    clearHaloMat.opacity = 0.88;

    clearHaloMesh2.position.copy(center);
    clearHaloMesh2.scale.setScalar(0.24);
    clearHaloMesh2.visible = true;
    clearHaloMat2.opacity = 0.76;

    clearHaloTime = 0;
    if (luxury) {
      clearSurgeTimer = 1.1;
    }
  };

  const triggerDeskClearCelebration = () => {
    deskCelebrateTimer = deskCelebrateDuration;
    let order = 0;
    for (const dProp of interactiveDummies) {
      if (!dProp.root.visible) continue;
      if (dProp.root.parent && !dProp.root.parent.visible) continue;
      // Staggered gentle celebratory hop across desk props (soft, cozy miniature cheer)
      dProp.celebrateDelay = 0.06 + order * 0.075;
      dProp.bounceStrength = 0.46;
      order++;
    }
  };

  const syncDeskTrophies = (clearedSilhouettes: SilhouetteType[]) => {
    while (trophiesGroup.children.length > 0) {
      const child = trophiesGroup.children[0];
      trophiesGroup.remove(child);
      disposeObjectTree(child);
    }
    clearedSilhouettes.forEach((sil, idx) => {
      const trophy = buildDeskTrophyMesh(sil);
      const x = -1.75 + idx * 0.44;
      trophy.position.set(x, 0, -2.32);
      trophiesGroup.add(trophy);
    });
  };

  const syncCompanionState = (clearedCount: number) => {
    owlClearedCount = clearedCount;
    // Owl gradually perks up, spreads wings slightly, glows brighter, and earns a golden crown at 5+
    owl.headGroup.rotation.z = clearedCount === 0 ? 0.14 : clearedCount % 2 === 1 ? -0.1 : 0.06;
    owl.headGroup.rotation.y = Math.min(0.35, clearedCount * 0.06);
    const wingLift = Math.min(0.32, clearedCount * 0.055);
    owl.leftWing.rotation.z = wingLift;
    owl.rightWing.rotation.z = -wingLift;
    owl.eyeMat.emissiveIntensity = 0.28 + Math.min(0.85, clearedCount * 0.14);
    owl.crownMesh.visible = clearedCount >= 5;
  };

  const setEndingCelebration = (active: boolean, silhouettes: SilhouetteType[], kaleidoscope = false) => {
    endingActive = active;
    kaleidoscopeMode = kaleidoscope;
    endingTime = 0;
    while (endingGroup.children.length > 0) {
      const child = endingGroup.children[0];
      endingGroup.remove(child);
      disposeObjectTree(child);
    }
    if (active) {
      // Secret Letter Wax Seal Crest Ring
      const crestRingMat = new THREE.MeshStandardMaterial({
        color: 0xe6be60,
        emissive: 0x6e4710,
        emissiveIntensity: 0.45,
        metalness: 0.85,
        roughness: 0.22,
        flatShading: true,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(kaleidoscope ? 1.45 : 1.05, 0.045, 8, 24), crestRingMat);
      ring.position.set(0, 1.25, 0);
      ring.userData.isCrestRing = true;
      endingGroup.add(ring);

      const copies = kaleidoscope ? 2 : 1;
      for (let c = 0; c < copies; c++) {
        silhouettes.forEach((sil, i) => {
          const sym = buildDeskTrophyMesh(sil);
          sym.scale.setScalar(kaleidoscope ? 1.45 : 1.6);
          sym.userData.orbitIdx = i;
          sym.userData.orbitTotal = Math.max(1, silhouettes.length);
          sym.userData.orbitLayer = c;
          endingGroup.add(sym);
        });
      }
    }
    endingGroup.visible = active;
  };

  const coldColor = new THREE.Color(0x95b6d4);
  const warmColor = new THREE.Color(0xffe596);
  const tempColor = new THREE.Color();
  const propGlowColor = new THREE.Color(0xd99b38);

  const updateEffects = (
    dt: number,
    camera: THREE.PerspectiveCamera,
    pivot: THREE.Vector3,
    angleDiffDeg: number,
    celebrating: boolean
  ) => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const lerpRate = 1 - Math.exp(-3.5 * safeDt);

    bgColor.lerp(targetBgColor, lerpRate);
    fog.color.copy(bgColor);
    fog.density = THREE.MathUtils.lerp(fog.density, targetPalette.fogDensity, lerpRate);
    hemiLight.color.lerp(targetHemiSky, lerpRate);
    hemiLight.groundColor.lerp(targetHemiGround, lerpRate);
    mainLight.color.lerp(targetMainColor, lerpRate);
    mainLight.position.lerp(targetMainPos, lerpRate);
    woodMat.color.lerp(targetDeskTint, lerpRate);
    blotterMat.color.lerp(targetBlotterColor, lerpRate);

    const isNightBeam = nightModeActive && !celebrating && !endingActive;
    const lampDimHemi = isNightBeam ? 0.24 : !lampOnState ? (darkFluorescentState ? 0.34 : 0.72) : 1.0;
    const lampDimMain = isNightBeam ? 0.14 : !lampOnState ? (darkFluorescentState ? 0.24 : 0.65) : 1.0;
    const dimScale = spotlightActive && !endingActive ? 0.42 : endingActive ? 1.15 : 1.0;
    hemiLight.intensity = THREE.MathUtils.lerp(
      hemiLight.intensity,
      targetPalette.hemiIntensity * dimScale * lampDimHemi,
      lerpRate
    );
    mainLight.intensity = THREE.MathUtils.lerp(
      mainLight.intensity,
      targetPalette.mainLightIntensity * dimScale * lampDimMain,
      lerpRate
    );

    // Night Mode soft flashlight / night-light beam following camera/pointer
    const targetFlashIntensity = isNightBeam ? 22.0 : 0.0;
    flashlightSpot.intensity = THREE.MathUtils.lerp(flashlightSpot.intensity, targetFlashIntensity, lerpRate * 1.8);
    if (flashlightSpot.intensity > 0.05) {
      flashlightSpot.position.copy(camera.position);
      const aimGoal = flashlightCustomTarget ?? pivot;
      smoothedFlashTarget.lerp(aimGoal, 1 - Math.exp(-12 * safeDt));
      flashlightSpot.target.position.copy(smoothedFlashTarget);
      flashlightSpot.target.updateMatrixWorld();
    }

    // Luxurious snap-in clear spotlight surge
    if (clearSurgeTimer > 0) {
      clearSurgeTimer = Math.max(0, clearSurgeTimer - safeDt);
    }
    const surgeBoost = Math.sin((clearSurgeTimer / 1.1) * Math.PI) * 18.0;
    const targetSpot = (spotlightActive ? 24.0 : endingActive ? 16.0 : 0.0) + surgeBoost;
    clearSpot.intensity = THREE.MathUtils.lerp(clearSpot.intensity, targetSpot, lerpRate * 1.65);

    // Desk clear celebration shimmer & warm desk lamp glow
    if (deskCelebrateTimer > 0) {
      deskCelebrateTimer = Math.max(0, deskCelebrateTimer - safeDt);
    }
    const celebrateNorm = deskCelebrateTimer / deskCelebrateDuration;
    const celebrateGlow = Math.sin(celebrateNorm * Math.PI); // Smooth bell curve 0 -> 1 -> 0
    const baseLampGlow = lampOnState ? (celebrating ? 1.85 : 1.15) : celebrating ? 1.1 : 0.03;
    const targetLampGlow = celebrating
      ? baseLampGlow + Math.sin(dustTime * 3.2) * 0.24 + celebrateGlow * 1.15
      : baseLampGlow + celebrateGlow * 1.05;
    deskLampGlow.intensity = THREE.MathUtils.lerp(deskLampGlow.intensity, targetLampGlow, lerpRate * 1.6);

    // Subtle Rainy Day raindrops gliding down the study window pane (~15fps update)
    if (rainyDayEnabled && !reduceMotion) {
      rainRedrawAccum += safeDt;
      if (rainRedrawAccum >= 0.065) {
        const step = rainRedrawAccum;
        rainRedrawAccum = 0;
        rainCtx.clearRect(0, 0, 128, 96);
        rainCtx.lineCap = 'round';
        for (const drop of rainDrops) {
          drop.y += drop.speed * step;
          drop.x -= drop.speed * step * 0.12;
          if (drop.y > 104) {
            drop.y = -drop.len;
            drop.x = Math.random() * 136;
          }
          if (drop.x < -8) drop.x = 132;
          rainCtx.strokeStyle = `rgba(215, 232, 255, ${drop.alpha.toFixed(2)})`;
          rainCtx.lineWidth = 1.25;
          rainCtx.beginPath();
          rainCtx.moveTo(drop.x, drop.y);
          rainCtx.lineTo(drop.x + drop.len * 0.14, drop.y - drop.len);
          rainCtx.stroke();
        }
        rainTex.needsUpdate = true;
      }
    }

    // Gentle pulse on Personal Best Ghost golden dot
    if (ghostGroup.visible) {
      const pulse = 0.88 + Math.sin(dustTime * 5.2) * 0.16;
      ghostSprite.scale.set(0.34 * pulse, 0.34 * pulse, 1);
      ghostSpriteMat.opacity = 0.56 + Math.sin(dustTime * 4.4) * 0.18;
    }

    // Subtle owl breathing idle & cheerful nod during clear
    if (owlClearedCount > 0 || celebrating) {
      owl.headGroup.rotation.x = Math.sin(dustTime * (celebrating ? 3.2 : 1.3)) * (celebrating ? 0.1 : 0.05);
    }

    for (const dProp of interactiveDummies) {
      if (dProp.celebrateDelay > 0) {
        dProp.celebrateDelay = Math.max(0, dProp.celebrateDelay - safeDt);
        if (dProp.celebrateDelay <= 0) {
          dProp.bounceTime = 0.48;
        }
      }
      if (dProp.shimmerMats.length > 0) {
        const emIntensity =
          celebrating
            ? 0.08 + celebrateGlow * 0.24 + Math.sin(dustTime * 2.4) * 0.03
            : celebrateGlow * 0.22;
        for (const m of dProp.shimmerMats) {
          m.emissive.copy(propGlowColor);
          m.emissiveIntensity = Math.max(0, emIntensity);
        }
      }
      if (dProp.lidPivot) {
        const targetLid = dProp.lidOpen ? -1.85 : 0;
        const curLid = dProp.lidAngle ?? 0;
        const nextLid = THREE.MathUtils.lerp(curLid, targetLid, 1 - Math.exp(-10 * safeDt));
        dProp.lidAngle = nextLid;
        dProp.lidPivot.rotation.x = nextLid;
      }
      if (dProp.bounceTime > 0) {
        dProp.bounceTime = Math.max(0, dProp.bounceTime - safeDt);
        const p = 1 - dProp.bounceTime / 0.45;
        const decay = Math.exp(-4.5 * p);
        const osc = Math.sin(p * Math.PI * 3.5) * decay * dProp.bounceStrength;
        const sy = 1 + osc * 0.22;
        const sxz = 1 - osc * 0.12;
        dProp.root.scale.set(
          dProp.baseScale.x * sxz,
          dProp.baseScale.y * sy,
          dProp.baseScale.z * sxz
        );
        dProp.root.rotation.z = dProp.baseRotZ + Math.sin(p * Math.PI * 2.5) * decay * 0.09 * dProp.bounceStrength;
        if (dProp.bounceTime <= 0.001) {
          dProp.root.scale.copy(dProp.baseScale);
          dProp.root.rotation.z = dProp.baseRotZ;
        }
      }
    }

    const particleSpeedScale = reduceMotion ? 0.22 : 1.0;
    dustTime += safeDt * (celebrating ? 1.8 : 0.65) * particleSpeedScale;
    const activeDust = reduceMotion ? 4 : liteMode ? 18 : dustCount;
    const dAttr = dustGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < activeDust; i++) {
      const y = dAttr.getY(i) + safeDt * (celebrating ? 0.24 : 0.042) * particleSpeedScale;
      const x = dAttr.getX(i) + Math.sin(dustTime + dustPhases[i]) * safeDt * 0.055 * particleSpeedScale;
      dAttr.setX(i, x);
      dAttr.setY(i, y > 2.85 ? 0.28 : y);
    }
    dAttr.needsUpdate = true;
    dustMat.opacity = reduceMotion ? 0.24 : celebrating ? 0.76 : 0.44;

    const warmth = THREE.MathUtils.clamp(1 - angleDiffDeg / 30, 0, 1);
    const orbitSpeed = THREE.MathUtils.lerp(0.65, 0.14, warmth) * particleSpeedScale;
    ffTime += safeDt * orbitSpeed;

    _camRel.copy(camera.position).sub(pivot).multiplyScalar(0.14 * warmth);
    smoothedCamOffset.lerp(_camRel, 1 - Math.exp(-2.8 * safeDt));

    const activeFf = reduceMotion ? 6 : liteMode ? 12 : fireflyCount;
    const fAttr = ffGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < activeFf; i++) {
      const a = ffAngles[i] + ffTime * (i % 2 === 0 ? 1 : -0.75);
      const rad = THREE.MathUtils.lerp(ffRadii[i] * 1.15, ffRadii[i] * 0.62, warmth);
      const bx = Math.cos(a) * rad + smoothedCamOffset.x;
      const bz = Math.sin(a) * rad + smoothedCamOffset.z;
      const by = ffHeights[i] + Math.sin(ffTime * 2.2 + i) * 0.14;
      fAttr.setXYZ(i, bx, by, bz);
    }
    fAttr.needsUpdate = true;

    tempColor.copy(coldColor).lerp(warmColor, warmth);
    ffMat.color.copy(tempColor);
    ffMat.size = THREE.MathUtils.lerp(0.075, 0.17, warmth);
    ffMat.opacity = THREE.MathUtils.lerp(0.22, 0.88, warmth);

    let anyBurst = false;
    const bAttr = burstGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < burstCap; i++) {
      const p = burstPool[i];
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        bAttr.setXYZ(i, 0, -20, 0);
        continue;
      }
      anyBurst = true;
      p.vel.y += p.buoyancy * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);
      p.pos.x += Math.sin(p.age * 4.0 + p.swirlPhase) * safeDt * 0.16;
      p.pos.z += Math.cos(p.age * 3.6 + p.swirlPhase) * safeDt * 0.16;
      p.vel.multiplyScalar(Math.exp(-1.05 * safeDt));
      bAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    }
    if (anyBurst) {
      bAttr.needsUpdate = true;
      burstMat.opacity = 0.82 + 0.16 * Math.sin(dustTime * 9.5);
    }

    // Expanding double golden brass halo rings billboarded toward camera
    if (clearHaloTime >= 0) {
      clearHaloTime += safeDt;
      const u = clearHaloTime / clearHaloDuration;
      if (u >= 1) {
        clearHaloTime = -1;
        clearHaloMesh.visible = false;
        clearHaloMesh2.visible = false;
      } else {
        const ease1 = 1 - Math.pow(1 - u, 3);
        clearHaloMesh.quaternion.copy(camera.quaternion);
        clearHaloMesh.scale.setScalar(0.42 + ease1 * 3.5);
        clearHaloMat.opacity = Math.max(0, (1 - u) * (1 - u) * 0.86);

        const u2 = THREE.MathUtils.clamp((clearHaloTime - 0.12) / (clearHaloDuration - 0.12), 0, 1);
        const ease2 = 1 - Math.pow(1 - u2, 2.6);
        clearHaloMesh2.quaternion.copy(camera.quaternion);
        clearHaloMesh2.scale.setScalar(0.28 + ease2 * 2.65);
        clearHaloMat2.opacity = u2 > 0 ? Math.max(0, (1 - u2) * (1 - u2) * 0.72) : 0;
      }
    }

    if (hintTrailActive) {
      hintTrailTime += safeDt;
      const progress = hintTrailTime / hintTrailDuration;
      if (progress >= 1) {
        hintTrailActive = false;
        trailPoints.visible = false;
      } else {
        const tAttr = trailGeom.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < trailLen; i++) {
          const u = THREE.MathUtils.clamp(progress - i * 0.025, 0, 1);
          const inv = 1 - u;
          const x = inv * inv * hintStartPos.x + 2 * inv * u * hintMidPos.x + u * u * hintEndPos.x;
          const y = inv * inv * hintStartPos.y + 2 * inv * u * hintMidPos.y + u * u * hintEndPos.y;
          const z = inv * inv * hintStartPos.z + 2 * inv * u * hintMidPos.z + u * u * hintEndPos.z;
          tAttr.setXYZ(i, x, y, z);
        }
        tAttr.needsUpdate = true;
        const fade = progress < 0.15 ? progress / 0.15 : progress > 0.72 ? (1 - progress) / 0.28 : 1;
        trailMat.opacity = Math.max(0, fade * 0.95);
      }
    }

    if (endingActive) {
      endingTime += safeDt;
      endingGroup.children.forEach((child) => {
        if (child.userData.isCrestRing) {
          child.rotation.z = endingTime * (kaleidoscopeMode ? 0.85 : 0.35);
          child.rotation.x = Math.sin(endingTime * 0.6) * (kaleidoscopeMode ? 0.55 : 0.22);
          return;
        }
        const idx = (child.userData.orbitIdx as number) ?? 0;
        const tot = (child.userData.orbitTotal as number) ?? 5;
        const layer = (child.userData.orbitLayer as number) ?? 0;
        const dir = layer === 0 ? 1 : -1;
        const rad = kaleidoscopeMode ? (layer === 0 ? 1.25 : 2.15) : 1.75;
        const ang = (idx / tot) * Math.PI * 2 + endingTime * 0.48 * dir;
        child.position.set(
          Math.cos(ang) * rad,
          1.22 + Math.sin(endingTime * 1.5 + idx + layer) * (kaleidoscopeMode ? 0.34 : 0.16),
          Math.sin(ang) * rad
        );
        child.rotation.y = -ang + endingTime * 0.75 * dir;
        if (kaleidoscopeMode) {
          child.rotation.z = endingTime * 0.5 * dir;
        }
      });
    }
  };

  onProgress?.(1.0);

  return {
    scene,
    deskRoot,
    mainLight,
    lampRoot: lampGlb,
    applyTheme,
    setFixedLightPosition,
    setLampLightingState,
    setNightModeState,
    setFlashlightTarget,
    setRainyDay,
    setGhostDotPosition,
    setExtraDummiesVisible: (visible: boolean) => {
      extraDummyGroup.visible = visible;
    },
    setSpotlightMode: (active: boolean) => {
      spotlightActive = active;
    },
    setDeskSwapOffset: (yOffset: number) => {
      deskRoot.position.y = yOffset;
    },
    setLiteMode,
    setReduceMotion,
    tryInteractDummy,
    triggerHintShootingStar,
    spawnClearBurst,
    triggerDeskClearCelebration,
    syncDeskTrophies,
    syncCompanionState,
    setEndingCelebration,
    updateEffects,
    dispose: () => {
      disposeObjectTree(deskRoot);
      disposeObjectTree(windowGroup);
      disposeObjectTree(endingGroup);
      floor.geometry.dispose();
      floorMat.dispose();
      woodMap.dispose();
      woodNormal.dispose();
      woodRoughness.dispose();
      winTex.dispose();
      rainTex.dispose();
      glowTex.dispose();
      dustGeom.dispose();
      dustMat.dispose();
      ffGeom.dispose();
      ffMat.dispose();
      burstGeom.dispose();
      burstMat.dispose();
      clearHaloGeom.dispose();
      clearHaloMat.dispose();
      clearHaloGeom2.dispose();
      clearHaloMat2.dispose();
      ghostSpriteMat.dispose();
      ghostCoreGeom.dispose();
      ghostCoreMat.dispose();
      trailGeom.dispose();
      trailMat.dispose();
    },
  };
}
