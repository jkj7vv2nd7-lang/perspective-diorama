import * as THREE from 'three';
import { disposeObjectTree } from './puzzleBuilder';
import type { DeskGimmickType, DummyMaterialKind, Language } from './types';

/** Elastic back-out easing for drawer, book, lamp, hourglass, and music box (Req 232) */
export function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = Math.max(0, Math.min(1, x));
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** Safe tactile vibration helper guarded with try-catch (Req 239) */
export function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Unsupported or blocked
  }
}

export interface StageGimmickSpec {
  gimmicks: DeskGimmickType[];
  initialLampOn: boolean;
  darkFluorescent?: boolean;
  requireLampOff?: boolean;
  nightModeFlashlight?: boolean;
  bonusStarInDrawer?: boolean;
  movableProps?: boolean;
  lampClueText?: { ja: string; en: string };
  drawerMemoText?: { ja: string; en: string };
  bookTheme?: 'forest' | 'starlight';
}

/**
 * Curated 1-2 gimmicks per stage for a tasteful, uncluttered desk experience (Req 221-240).
 */
export const STAGE_GIMMICK_SPECS: Record<number, StageGimmickSpec> = {
  1: {
    gimmicks: ['lamp', 'drawer'],
    initialLampOn: true,
    lampClueText: { ja: '光と影の先に鍵あり', en: 'KEY IN LIGHT & SHADE' },
    drawerMemoText: { ja: '朝の角度：右奥から見よ', en: 'MORNING ANGLE: LOOK RIGHT-BACK' },
  },
  2: {
    gimmicks: ['lamp', 'globe'],
    initialLampOn: true,
    darkFluorescent: true,
    requireLampOff: true,
    lampClueText: { ja: '灯りを消して星を視よ', en: 'DIM THE LAMP TO SEE STARS' },
  },
  3: {
    gimmicks: ['lamp'],
    initialLampOn: true,
    movableProps: true,
    lampClueText: { ja: '影の数字「7」を探せ', en: 'FIND SHADOW NUMERAL 7' },
  },
  4: {
    gimmicks: ['book', 'music_box'],
    initialLampOn: true,
    bookTheme: 'forest',
  },
  5: {
    gimmicks: ['drawer'],
    initialLampOn: true,
    movableProps: true,
    bonusStarInDrawer: true,
    drawerMemoText: { ja: '引き出しの奥に星と紋章', en: 'STAR & CREST INSIDE DRAWER' },
  },
  6: {
    gimmicks: ['hourglass', 'globe'],
    initialLampOn: true,
  },
  7: {
    gimmicks: ['lamp', 'music_box'],
    initialLampOn: true,
    darkFluorescent: true,
    lampClueText: { ja: '暗闇で星屑が輝く', en: 'STARDUST GLOWS IN DARK' },
  },
  8: {
    gimmicks: ['hourglass'],
    initialLampOn: true,
    movableProps: true,
  },
  9: {
    gimmicks: ['lamp', 'drawer'],
    initialLampOn: false,
    nightModeFlashlight: true,
    lampClueText: { ja: '深夜の月光と三日月の鍵', en: 'MIDNIGHT BEAM & CRESCENT KEY' },
    drawerMemoText: { ja: '深夜の書斎：暗闇を照らせ', en: 'MIDNIGHT STUDY: SWEEP YOUR BEAM' },
  },
};

const DEFAULT_GIMMICK_SPEC: StageGimmickSpec = {
  gimmicks: ['lamp', 'globe'],
  initialLampOn: true,
  lampClueText: { ja: '角度を変えて探そう', en: 'SHIFT YOUR PERSPECTIVE' },
};

export function getStageGimmickSpec(stageId: number): StageGimmickSpec {
  return STAGE_GIMMICK_SPECS[stageId] ?? DEFAULT_GIMMICK_SPEC;
}

interface MovablePropEntry {
  id: string;
  root: THREE.Group;
  kind: DummyMaterialKind;
  radius: number;
  initialPos: THREE.Vector3;
  initialRotY: number;
  mats: THREE.MeshStandardMaterial[];
  hoverLevel: number;
}

interface StaticObstacle {
  x: number;
  z: number;
  radius: number;
}

// Fixed corner study props so movable props never clip into them
const STATIC_DESK_OBSTACLES: StaticObstacle[] = [
  { x: -3.15, z: 1.9, radius: 0.62 },  // Books stack
  { x: 3.05, z: -2.1, radius: 0.56 },  // Desk lamp
  { x: 3.05, z: 2.08, radius: 0.44 },  // Inkwell
  { x: -2.9, z: -2.02, radius: 0.42 }, // Pocket watch
  { x: -2.95, z: 0.25, radius: 0.36 }, // Mug
  { x: 3.05, z: -0.15, radius: 0.48 }, // Houseplant
  { x: -2.35, z: 2.22, radius: 0.32 }, // Wooden owl
];

// Soft desk top bounds (desk slab is 7.8 x 6.0 -> [-3.9..3.9] x [-3.0..3.0])
const DESK_BOUND_X = 3.28;
const DESK_BOUND_Z = 2.38;

export interface GimmickCallbacks {
  onLampToggle: (lampOn: boolean, darkFluorescentActive: boolean, silent?: boolean) => void;
  onDrawerToggle: (open: boolean, memoText: string) => void;
  onBookToggle: (open: boolean) => void;
  onMusicBoxTrigger: () => void;
  onHourglassFlip: () => void;
  onGlobeSpin: (isFirstFlick: boolean) => void;
  onPropBump: (kind: DummyMaterialKind, intensity: number) => void;
  onPropDragAudio: (speed: number, dragging: boolean) => void;
  onGlobeAudio: (angularSpeed: number) => void;
  onCursorChange: (cursor: string) => void;
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function collectStdMats(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const out: THREE.MeshStandardMaterial[] = [];
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const m = (obj as THREE.Mesh).material;
    if (!m) return;
    const list = Array.isArray(m) ? m : [m];
    for (const item of list) {
      if (item instanceof THREE.MeshStandardMaterial && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  });
  return out;
}

export class DeskGimmickManager {
  private deskRoot: THREE.Group;
  private gimmickRoot: THREE.Group;
  private lampRef: THREE.Object3D | null;
  private callbacks: GimmickCallbacks;
  private lang: Language = 'ja';

  private spec: StageGimmickSpec = DEFAULT_GIMMICK_SPEC;
  private stageId = 1;

  // Lamp state & clue projection
  private lampOn = true;
  private lampAnimT = 1;
  private lampClueMesh: THREE.Mesh | null = null;
  private lampClueMat: THREE.MeshBasicMaterial | null = null;
  private lampHitMesh: THREE.Mesh | null = null;
  private lampMats: THREE.MeshStandardMaterial[] = [];

  // Drawer state
  private drawerGroup: THREE.Group | null = null;
  private drawerTray: THREE.Group | null = null;
  private drawerOpen = false;
  private drawerAnimProgress = 0; // 0 = closed, 1 = open
  private drawerAnimStart = 0;
  private drawerAnimTarget = 0;
  private drawerAnimElapsed = 1;
  private readonly drawerAnimDuration = 0.42;
  private drawerCloseHapticPending = false;
  private drawerMats: THREE.MeshStandardMaterial[] = [];
  private drawerStarAnchor: THREE.Object3D | null = null;
  private drawerBonusStar: THREE.Group | null = null;

  // Music Box state
  private musicBoxGroup: THREE.Group | null = null;
  private musicBoxKey: THREE.Group | null = null;
  private musicBoxLid: THREE.Group | null = null;
  private musicBoxTimer = 0;
  private readonly musicBoxDuration = 5.2;
  private musicBoxMats: THREE.MeshStandardMaterial[] = [];

  // Interactive Book state
  private bookGroup: THREE.Group | null = null;
  private bookCoverPivot: THREE.Group | null = null;
  private bookIllustBackdrop: THREE.Mesh | null = null;
  private bookIllustMat: THREE.MeshBasicMaterial | null = null;
  private bookOpen = false;
  private bookAnimStart = 0;
  private bookAnimTarget = 0;
  private bookAnimElapsed = 1;
  private readonly bookAnimDuration = 0.48;
  private bookMats: THREE.MeshStandardMaterial[] = [];

  // Hourglass state
  private hourglassGroup: THREE.Group | null = null;
  private hourglassFlipPivot: THREE.Group | null = null;
  private hourglassSandTop: THREE.Mesh | null = null;
  private hourglassSandBot: THREE.Mesh | null = null;
  private hourglassStream: THREE.Mesh | null = null;
  private hourglassFlippedCount = 0;
  private hourglassAnimStart = 0;
  private hourglassAnimTarget = 0;
  private hourglassAnimElapsed = 1;
  private readonly hourglassAnimDuration = 0.46;
  private hourglassSandTimer = 0;
  private readonly hourglassSandDuration = 6.5;
  private hourglassMats: THREE.MeshStandardMaterial[] = [];

  // Antique Globe state
  private globeGroup: THREE.Group | null = null;
  private globeSphere: THREE.Mesh | null = null;
  private globeAngVel = 0;
  private globeMats: THREE.MeshStandardMaterial[] = [];

  // Movable props
  private movableProps: MovablePropEntry[] = [];
  private draggingProp: MovablePropEntry | null = null;
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private dragOffset = new THREE.Vector3();
  private dragPrevPos = new THREE.Vector3();
  private dragSpeedSmooth = 0;
  private dragMovedPx = 0;
  private dragStartClient = { x: 0, y: 0 };
  private dragStartTimeMs = 0;
  private lastBumpTimeMs = 0;

  // Globe or Drawer drag tracking
  private draggingGlobe = false;
  private globeLastClientX = 0;
  private globeDragMovedPx = 0;
  private globeDownTimeMs = 0;
  private draggingDrawer = false;
  private drawerDownClientY = 0;
  private drawerDownTimeMs = 0;
  private drawerDragMovedPx = 0;

  // Hover highlight state
  private hoveredType: DeskGimmickType | 'movable' | null = null;
  private hoveredMovable: MovablePropEntry | null = null;
  private hoverPulseClock = 0;

  private readonly _rayHit = new THREE.Vector3();
  private readonly _hoverColor = new THREE.Color(0xf6c968);

  constructor(
    deskRoot: THREE.Group,
    lampRef: THREE.Object3D | null,
    callbacks: GimmickCallbacks
  ) {
    this.deskRoot = deskRoot;
    this.lampRef = lampRef;
    this.callbacks = callbacks;

    this.gimmickRoot = new THREE.Group();
    this.gimmickRoot.name = 'stage_desk_gimmicks';
    this.deskRoot.add(this.gimmickRoot);

    if (this.lampRef) {
      this.lampMats = collectStdMats(this.lampRef);
    }
  }

  public setLanguage(lang: Language): void {
    this.lang = lang;
    // Refresh lamp clue canvas text if mounted
    if (this.lampClueMesh && this.lampClueMat && this.spec.lampClueText) {
      const oldMap = this.lampClueMat.map;
      this.lampClueMat.map = this.createLampClueTexture(this.spec.lampClueText[lang]);
      this.lampClueMat.needsUpdate = true;
      oldMap?.dispose();
    }
  }

  public mountForStage(stageId: number, bonusStar: THREE.Group | null): void {
    this.clearCurrent();
    this.stageId = stageId;
    this.spec = getStageGimmickSpec(stageId);

    this.lampOn = this.spec.initialLampOn;
    this.lampAnimT = 1;
    this.drawerOpen = false;
    this.drawerAnimProgress = 0;
    this.drawerAnimStart = 0;
    this.drawerAnimTarget = 0;
    this.drawerAnimElapsed = 1;
    this.drawerCloseHapticPending = false;
    this.musicBoxTimer = 0;
    this.bookOpen = false;
    this.bookAnimStart = 0;
    this.bookAnimTarget = 0;
    this.bookAnimElapsed = 1;
    this.hourglassFlippedCount = 0;
    this.hourglassAnimStart = 0;
    this.hourglassAnimTarget = 0;
    this.hourglassAnimElapsed = 1;
    this.hourglassSandTimer = 0;
    this.globeAngVel = 0;

    if (this.spec.gimmicks.includes('lamp')) {
      this.buildLampOverlay();
    }
    if (this.spec.gimmicks.includes('drawer')) {
      this.buildSmallDrawer(bonusStar);
    }
    if (this.spec.gimmicks.includes('music_box')) {
      this.buildMusicBox();
    }
    if (this.spec.gimmicks.includes('book')) {
      this.buildInteractiveBook(this.spec.bookTheme ?? 'forest');
    }
    if (this.spec.gimmicks.includes('hourglass')) {
      this.buildHourglass();
    }
    if (this.spec.gimmicks.includes('globe')) {
      this.buildAntiqueGlobe();
    }
    if (this.spec.movableProps) {
      this.buildMovableProps(stageId);
    }

    this.callbacks.onLampToggle(this.lampOn, this.isDarkFluorescentActive(), true);
  }

  public resetAll(): void {
    // Restore lamp
    this.lampOn = this.spec.initialLampOn;
    this.lampAnimT = 0;
    this.callbacks.onLampToggle(this.lampOn, this.isDarkFluorescentActive(), true);

    // Restore drawer
    if (this.drawerOpen) {
      this.drawerOpen = false;
      this.drawerAnimStart = this.drawerAnimProgress;
      this.drawerAnimTarget = 0;
      this.drawerAnimElapsed = 0;
      this.drawerCloseHapticPending = false;
    }

    // Restore book
    if (this.bookOpen) {
      this.bookOpen = false;
      this.bookAnimStart = 1;
      this.bookAnimTarget = 0;
      this.bookAnimElapsed = 0;
    }

    // Restore music box & hourglass & globe
    this.musicBoxTimer = 0;
    this.hourglassSandTimer = 0;
    this.hourglassFlippedCount = 0;
    this.hourglassAnimStart = this.hourglassFlipPivot?.rotation.z ?? 0;
    this.hourglassAnimTarget = 0;
    this.hourglassAnimElapsed = 0;
    this.globeAngVel = 0;

    // Restore all movable props to initial positions
    for (const p of this.movableProps) {
      p.root.position.copy(p.initialPos);
      p.root.rotation.y = p.initialRotY;
    }
    this.draggingProp = null;
    this.draggingGlobe = false;
    this.dragSpeedSmooth = 0;
    this.callbacks.onPropDragAudio(0, false);
    this.callbacks.onGlobeAudio(0);
  }

  public isLampOn(): boolean {
    return this.lampOn;
  }

  public isDrawerOpen(): boolean {
    return this.drawerOpen;
  }

  public isBookOpen(): boolean {
    return this.bookOpen;
  }

  public hasMovableProps(): boolean {
    return this.movableProps.length > 0;
  }

  public isDarkFluorescentStage(): boolean {
    return Boolean(this.spec.darkFluorescent);
  }

  public isDarkFluorescentActive(): boolean {
    return Boolean(this.spec.darkFluorescent) && !this.lampOn;
  }

  public isNightModeActive(): boolean {
    return Boolean(this.spec.nightModeFlashlight) && !this.lampOn;
  }

  /** Whether stage-specific gimmick clear condition is currently satisfied (Req 237) */
  public isStageGimmickConditionMet(): boolean {
    if (this.spec.requireLampOff && this.lampOn) {
      return false;
    }
    return true;
  }

  /** Extra vertical levitation height (world units) when music box is playing (Req 228) */
  public getMusicBoxLift(): number {
    if (this.musicBoxTimer <= 0) return 0;
    const u = this.musicBoxTimer / this.musicBoxDuration;
    const envelope = Math.sin(Math.min(1, u * 4) * (Math.PI / 2)) * Math.min(1, u * 3);
    return 0.24 * envelope;
  }

  /** Time-scale multiplier for puzzle part float breathing while hourglass sand falls (Req 234) */
  public getHourglassSlowFactor(): number {
    return this.hourglassSandTimer > 0 ? 0.28 : 1.0;
  }

  /** Extra gentle drift amplitude while hourglass is active */
  public getHourglassFloatBoost(): number {
    if (this.hourglassSandTimer <= 0) return 0;
    const u = Math.min(1, this.hourglassSandTimer / 1.2);
    return 0.085 * u;
  }

  // =========================================================================
  // 3D GIMMICK BUILDERS (Warm low-poly wood & brass aesthetic)
  // =========================================================================

  private createLampClueTexture(text: string): THREE.CanvasTexture {
    return makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255, 224, 140, 0.14)';
      ctx.fillRect(16, 20, w - 32, h - 40);
      ctx.strokeStyle = 'rgba(255, 218, 128, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(20, 24, w - 40, h - 48);
      ctx.fillStyle = '#ffeab0';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2);
    });
  }

  private buildLampOverlay(): void {
    // Subtle glowing hidden clue etched onto the blotter near the lamp shadow
    const clueStr = this.spec.lampClueText?.[this.lang] ?? 'PERSPECTIVE';
    const tex = this.createLampClueTexture(clueStr);
    this.lampClueMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lampClueMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.38), this.lampClueMat);
    this.lampClueMesh.rotation.x = -Math.PI / 2;
    this.lampClueMesh.rotation.z = -0.32;
    this.lampClueMesh.position.set(1.35, 0.024, -1.15);
    this.gimmickRoot.add(this.lampClueMesh);

    // Invisible forgiving tap collider around the existing desk_lamp.glb
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.lampHitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.35, 8), hitMat);
    this.lampHitMesh.position.set(3.05, 0.65, -2.1);
    this.gimmickRoot.add(this.lampHitMesh);
  }

  private buildSmallDrawer(bonusStar: THREE.Group | null): void {
    const root = new THREE.Group();
    root.name = 'gimmick_small_drawer';
    // Tucked cleanly underneath the front-right desk trim (avoiding trim & surface Z-fighting)
    root.position.set(1.75, -0.18, 2.94);

    const woodDark = new THREE.MeshStandardMaterial({
      color: 0x4b2f1d,
      roughness: 0.68,
      metalness: 0.06,
      flatShading: true,
    });
    const woodInner = new THREE.MeshStandardMaterial({
      color: 0x6c462c,
      roughness: 0.74,
      metalness: 0.05,
      flatShading: true,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe3b856,
      metalness: 0.85,
      roughness: 0.26,
      flatShading: true,
    });

    // Outer casing lip mounted under front desk trim
    const casing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.56), woodDark);
    casing.position.set(0, -0.04, -0.18);
    casing.castShadow = true;
    casing.receiveShadow = true;
    root.add(casing);

    // Sliding drawer tray
    const tray = new THREE.Group();
    const frontFace = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.17, 0.06), woodInner);
    frontFace.position.set(0, -0.04, 0.14);
    frontFace.castShadow = true;
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.036, 0.62), woodInner);
    bottom.position.set(0, -0.105, -0.19);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.62), woodInner);
    sideL.position.set(-0.5, -0.045, -0.19);
    const sideR = sideL.clone();
    sideR.position.x = 0.5;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.05), woodInner);
    backWall.position.set(0, -0.045, -0.48);

    // Brass pull handle
    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), brassMat);
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, -0.04, 0.21);
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.06, 6), brassMat);
    postL.rotation.x = Math.PI / 2;
    postL.position.set(-0.11, -0.04, 0.18);
    const postR = postL.clone();
    postR.position.x = 0.11;

    // Parchment hint memo resting inside drawer
    const memoTex = makeCanvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#f2e2be';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9c7846';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#3b2615';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('MEMO', w / 2, 54);
      ctx.fillStyle = '#6c4928';
      ctx.fillRect(36, 78, w - 72, 4);
      ctx.fillRect(52, 102, w - 104, 4);
      ctx.fillRect(44, 124, w - 88, 4);
    });
    const memoMat = new THREE.MeshStandardMaterial({
      map: memoTex,
      roughness: 0.88,
      metalness: 0.02,
    });
    const memoCard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.30), memoMat);
    memoCard.position.set(-0.18, -0.078, -0.14);
    memoCard.rotation.y = 0.16;

    // Tiny brass key/charm inside drawer
    const charm = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 5, 8), brassMat);
    charm.rotation.x = Math.PI / 2;
    charm.position.set(0.24, -0.072, -0.14);

    tray.add(frontFace, bottom, sideL, sideR, backWall, handleBar, postL, postR, memoCard, charm);

    // Optional anchor if this stage hides the bonus star inside the drawer (Req 237)
    const starAnchor = new THREE.Object3D();
    starAnchor.position.set(0.22, 0.06, -0.12);
    tray.add(starAnchor);
    this.drawerStarAnchor = starAnchor;

    if (this.spec.bonusStarInDrawer && bonusStar) {
      // Reparent bonus star into the drawer tray so it emerges when opened!
      bonusStar.parent?.remove(bonusStar);
      bonusStar.position.set(0.22, 0.09, -0.12);
      bonusStar.userData.baseY = 0.09;
      tray.add(bonusStar);
      this.drawerBonusStar = bonusStar;
    }

    root.add(tray);
    this.gimmickRoot.add(root);
    this.drawerGroup = root;
    this.drawerTray = tray;
    this.drawerMats = collectStdMats(tray);
  }

  private buildMusicBox(): void {
    const root = new THREE.Group();
    root.name = 'gimmick_music_box';
    root.position.set(2.25, 0, 1.32);
    root.rotation.y = -0.45;

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3620,
      roughness: 0.58,
      metalness: 0.08,
      flatShading: true,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe6be5c,
      metalness: 0.88,
      roughness: 0.24,
      flatShading: true,
    });
    const velvetMat = new THREE.MeshStandardMaterial({
      color: 0x6b1d28,
      roughness: 0.9,
      metalness: 0.02,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.34), woodMat);
    box.position.y = 0.1;
    box.castShadow = true;
    box.receiveShadow = true;
    root.add(box);

    const interior = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.26), velvetMat);
    interior.position.y = 0.205;
    root.add(interior);

    // Brass music cylinder
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 10), brassMat);
    cyl.rotation.z = Math.PI / 2;
    cyl.position.set(0, 0.23, 0);
    root.add(cyl);

    // Hinged lid
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.2, -0.17);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.34), woodMat);
    lid.position.set(0, 0.018, 0.17);
    lid.castShadow = true;
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), brassMat);
    emblem.position.set(0, 0.042, 0.17);
    lidPivot.add(lid, emblem);
    root.add(lidPivot);

    // Wind-up key on the right side
    const keyPivot = new THREE.Group();
    keyPivot.position.set(0.26, 0.1, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 6), brassMat);
    stem.rotation.z = Math.PI / 2;
    const wing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 5, 8), brassMat);
    wing.position.set(0.06, 0, 0);
    wing.rotation.y = Math.PI / 2;
    keyPivot.add(stem, wing);
    root.add(keyPivot);

    this.gimmickRoot.add(root);
    this.musicBoxGroup = root;
    this.musicBoxKey = keyPivot;
    this.musicBoxLid = lidPivot;
    this.musicBoxMats = collectStdMats(root);
  }

  private buildInteractiveBook(theme: 'forest' | 'starlight'): void {
    const root = new THREE.Group();
    root.name = 'gimmick_book';
    root.position.set(-2.05, 0, 1.38);
    root.rotation.y = 0.52;

    const coverMat = new THREE.MeshStandardMaterial({
      color: theme === 'forest' ? 0x2a4534 : 0x26284a,
      roughness: 0.72,
      metalness: 0.1,
      flatShading: true,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe3b856,
      metalness: 0.82,
      roughness: 0.28,
      flatShading: true,
    });

    const pageTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f3e5c3';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c29b58';
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      // Illustrated forest & butterfly flora motif
      ctx.fillStyle = theme === 'forest' ? '#3f6e4e' : '#314378';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.52, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6d884';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.52, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6f4c28';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(40, h - 38);
      ctx.lineTo(w - 40, h - 38);
      ctx.stroke();
    });
    const pageMat = new THREE.MeshStandardMaterial({
      map: pageTex,
      roughness: 0.85,
      metalness: 0.02,
    });

    // Base bottom half & pages
    const baseCover = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.72), coverMat);
    baseCover.position.y = 0.015;
    baseCover.castShadow = true;
    baseCover.receiveShadow = true;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.075, 0.66), pageMat);
    pages.position.set(0.01, 0.065, 0);
    root.add(baseCover, pages);

    // Hinged top cover on the left spine
    const coverPivot = new THREE.Group();
    coverPivot.position.set(-0.26, 0.105, 0);
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.028, 0.72), coverMat);
    topCover.position.set(0.26, 0.014, 0);
    topCover.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.006, 0.44), goldMat);
    trim.position.set(0.26, 0.031, 0);
    coverPivot.add(topCover, trim);
    root.add(coverPivot);

    // Ethereal pop-up illustrated backdrop that rises & fades in when the book opens (Req 229)
    const illustTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, 118);
      g.addColorStop(0, 'rgba(255, 226, 152, 0.75)');
      g.addColorStop(0.55, 'rgba(124, 184, 140, 0.35)');
      g.addColorStop(1, 'rgba(40, 70, 56, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Botanical arch lines connecting with the butterfly illusion
      ctx.strokeStyle = 'rgba(255, 232, 165, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.62, 74, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.62, 52, Math.PI * 1.08, -Math.PI * 0.08);
      ctx.stroke();
    });
    this.bookIllustMat = new THREE.MeshBasicMaterial({
      map: illustTex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bookIllustBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), this.bookIllustMat);
    this.bookIllustBackdrop.position.set(0.05, 0.56, 0);
    this.bookIllustBackdrop.rotation.y = 0.35;
    root.add(this.bookIllustBackdrop);

    this.gimmickRoot.add(root);
    this.bookGroup = root;
    this.bookCoverPivot = coverPivot;
    this.bookMats = collectStdMats(root);
  }

  private buildHourglass(): void {
    const root = new THREE.Group();
    root.name = 'gimmick_hourglass';
    root.position.set(2.15, 0, 1.18);

    const flipPivot = new THREE.Group();
    flipPivot.position.y = 0.34;
    root.add(flipPivot);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xdcb252,
      metalness: 0.86,
      roughness: 0.25,
      flatShading: true,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdff4ff,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.1,
    });
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf76,
      emissive: 0x996d22,
      emissiveIntensity: 0.25,
      roughness: 0.65,
      flatShading: true,
    });

    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.036, 10), brassMat);
    capTop.position.y = 0.32;
    capTop.castShadow = true;
    const capBot = capTop.clone();
    capBot.position.y = -0.32;
    flipPivot.add(capTop, capBot);

    // 3 brass pillars
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.62, 6), brassMat);
      pil.position.set(Math.cos(ang) * 0.145, 0, Math.sin(ang) * 0.145);
      pil.castShadow = true;
      flipPivot.add(pil);
    }

    // Glass cones
    const bulbTop = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.29, 10), glassMat);
    bulbTop.position.y = 0.15;
    bulbTop.rotation.x = Math.PI;
    const bulbBot = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.29, 10), glassMat);
    bulbBot.position.y = -0.15;
    flipPivot.add(bulbTop, bulbBot);

    // Animated sand cones + falling stream
    this.hourglassSandTop = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.19, 8), sandMat);
    this.hourglassSandTop.position.y = 0.11;
    this.hourglassSandTop.rotation.x = Math.PI;
    this.hourglassSandBot = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.2, 8), sandMat);
    this.hourglassSandBot.position.y = -0.21;
    this.hourglassStream = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 5), sandMat);
    this.hourglassStream.position.y = -0.06;
    this.hourglassStream.visible = false;
    flipPivot.add(this.hourglassSandTop, this.hourglassSandBot, this.hourglassStream);

    this.gimmickRoot.add(root);
    this.hourglassGroup = root;
    this.hourglassFlipPivot = flipPivot;
    this.hourglassMats = collectStdMats(root);
  }

  private buildAntiqueGlobe(): void {
    const root = new THREE.Group();
    root.name = 'gimmick_globe';
    root.position.set(-2.12, 0, -1.55);

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x4e311d,
      roughness: 0.64,
      metalness: 0.08,
      flatShading: true,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xdcb150,
      metalness: 0.85,
      roughness: 0.26,
      flatShading: true,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.06, 12), woodMat);
    base.position.y = 0.03;
    base.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.048, 0.16, 8), brassMat);
    stem.position.y = 0.13;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 6, 18, Math.PI * 1.15), brassMat);
    arc.position.y = 0.48;
    arc.rotation.z = -Math.PI * 0.58;
    root.add(base, stem, arc);

    const globeTex = makeCanvasTexture(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#33596b';
      ctx.fillRect(0, 0, w, h);
      // Warm parchment antique continents
      ctx.fillStyle = '#c8a66e';
      ctx.beginPath();
      ctx.ellipse(58, 46, 26, 18, 0.3, 0, Math.PI * 2);
      ctx.ellipse(145, 58, 36, 22, -0.2, 0, Math.PI * 2);
      ctx.ellipse(215, 74, 22, 16, 0.4, 0, Math.PI * 2);
      ctx.ellipse(88, 92, 18, 12, 0.1, 0, Math.PI * 2);
      ctx.fill();
      // Subtle latitude / longitude grid
      ctx.strokeStyle = 'rgba(244, 212, 135, 0.32)';
      ctx.lineWidth = 1.5;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 24; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    });
    const globeMat = new THREE.MeshStandardMaterial({
      map: globeTex,
      roughness: 0.52,
      metalness: 0.08,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), globeMat);
    sphere.position.y = 0.48;
    sphere.rotation.z = 0.36; // Classic axial tilt
    sphere.castShadow = true;
    root.add(sphere);

    this.gimmickRoot.add(root);
    this.globeGroup = root;
    this.globeSphere = sphere;
    this.globeMats = collectStdMats(root);
  }

  private buildMovableProps(stageId: number): void {
    const configs: Array<{
      id: string;
      kind: DummyMaterialKind;
      x: number;
      z: number;
      rotY: number;
      radius: number;
      shape: 'block_tower' | 'pen_cup' | 'brass_weight';
    }> =
      stageId === 3
        ? [
            { id: 'mv_block_1', kind: 'wood', x: -0.78, z: 0.92, rotY: 0.25, radius: 0.32, shape: 'block_tower' },
            { id: 'mv_pencup', kind: 'wood', x: 0.72, z: 1.05, rotY: -0.4, radius: 0.30, shape: 'pen_cup' },
            { id: 'mv_weight', kind: 'metal', x: -0.18, z: 1.38, rotY: 0.1, radius: 0.26, shape: 'brass_weight' },
          ]
        : [
            { id: 'mv_block_a', kind: 'wood', x: 0.88, z: 0.88, rotY: 0.4, radius: 0.32, shape: 'block_tower' },
            { id: 'mv_pencup_a', kind: 'wood', x: -0.82, z: 0.96, rotY: -0.2, radius: 0.30, shape: 'pen_cup' },
          ];

    for (const cfg of configs) {
      const g = new THREE.Group();
      g.name = cfg.id;
      g.position.set(cfg.x, 0, cfg.z);
      g.rotation.y = cfg.rotY;

      if (cfg.shape === 'block_tower') {
        const w1 = new THREE.MeshStandardMaterial({ color: 0x8f5d38, roughness: 0.72, flatShading: true });
        const w2 = new THREE.MeshStandardMaterial({ color: 0xb58052, roughness: 0.74, flatShading: true });
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.36), w1);
        b1.position.y = 0.18;
        b1.castShadow = true;
        b1.receiveShadow = true;
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.30), w2);
        b2.position.set(0.02, 0.50, -0.02);
        b2.rotation.y = 0.22;
        b2.castShadow = true;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.22, 4), w1);
        cap.position.set(0.02, 0.75, -0.02);
        cap.rotation.y = Math.PI / 4;
        cap.castShadow = true;
        g.add(b1, b2, cap);
      } else if (cfg.shape === 'pen_cup') {
        const cupMat = new THREE.MeshStandardMaterial({ color: 0x593a25, roughness: 0.68, flatShading: true });
        const penMat = new THREE.MeshStandardMaterial({ color: 0xdcb150, metalness: 0.8, roughness: 0.3, flatShading: true });
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.44, 8), cupMat);
        cup.position.y = 0.22;
        cup.castShadow = true;
        cup.receiveShadow = true;
        const pen1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.62, 6), penMat);
        pen1.position.set(0.04, 0.42, 0.02);
        pen1.rotation.z = -0.18;
        const pen2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 6), cupMat);
        pen2.position.set(-0.05, 0.40, -0.03);
        pen2.rotation.z = 0.15;
        g.add(cup, pen1, pen2);
      } else {
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xd4a446,
          metalness: 0.84,
          roughness: 0.28,
          flatShading: true,
        });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.14, 10), brassMat);
        base.position.y = 0.07;
        base.castShadow = true;
        const knob = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), brassMat);
        knob.position.y = 0.22;
        knob.castShadow = true;
        g.add(base, knob);
      }

      this.gimmickRoot.add(g);
      this.movableProps.push({
        id: cfg.id,
        root: g,
        kind: cfg.kind,
        radius: cfg.radius,
        initialPos: new THREE.Vector3(cfg.x, 0, cfg.z),
        initialRotY: cfg.rotY,
        mats: collectStdMats(g),
        hoverLevel: 0,
      });
    }
  }

  // =========================================================================
  // POINTER INTERCEPTION (Movable props drag, Globe flick, Hover highlight)
  // =========================================================================

  public tryPointerDown(raycaster: THREE.Raycaster, clientX: number, clientY: number): boolean {
    // 1. Check movable props first for direct tactile dragging
    for (const p of this.movableProps) {
      if (raycaster.intersectObject(p.root, true).length > 0) {
        this.draggingProp = p;
        this.dragMovedPx = 0;
        this.dragStartClient = { x: clientX, y: clientY };
        this.dragStartTimeMs = performance.now();
        this.dragPrevPos.copy(p.root.position);
        if (raycaster.ray.intersectPlane(this.dragPlane, this._rayHit)) {
          this.dragOffset.copy(p.root.position).sub(this._rayHit);
        } else {
          this.dragOffset.set(0, 0, 0);
        }
        this.callbacks.onPropBump(p.kind, 0.45);
        this.callbacks.onCursorChange('grabbing');
        return true;
      }
    }

    // 2. Check antique globe for flick/spin dragging
    if (this.globeGroup && raycaster.intersectObject(this.globeGroup, true).length > 0) {
      this.draggingGlobe = true;
      this.globeLastClientX = clientX;
      this.globeDragMovedPx = 0;
      this.globeDownTimeMs = performance.now();
      this.callbacks.onCursorChange('grabbing');
      return true;
    }

    // 3. Check small drawer for both tap and drag pull/push (Req 222)
    // Allow taps directly on the bonus star inside an open drawer to pass through to handleCanvasTap
    if (
      this.drawerOpen &&
      this.drawerBonusStar &&
      this.drawerBonusStar.visible &&
      raycaster.intersectObject(this.drawerBonusStar, true).length > 0
    ) {
      return false;
    }
    if (this.drawerGroup && raycaster.intersectObject(this.drawerGroup, true).length > 0) {
      this.draggingDrawer = true;
      this.drawerDownClientY = clientY;
      this.drawerDownTimeMs = performance.now();
      this.drawerDragMovedPx = 0;
      this.callbacks.onCursorChange('grabbing');
      return true;
    }

    return false;
  }

  public handlePointerMove(raycaster: THREE.Raycaster, clientX: number, clientY: number, dtSec: number): void {
    if (this.draggingProp) {
      this.dragMovedPx = Math.hypot(clientX - this.dragStartClient.x, clientY - this.dragStartClient.y);
      if (raycaster.ray.intersectPlane(this.dragPlane, this._rayHit)) {
        const targetX = this._rayHit.x + this.dragOffset.x;
        const targetZ = this._rayHit.z + this.dragOffset.z;

        const prevX = this.draggingProp.root.position.x;
        const prevZ = this.draggingProp.root.position.z;

        // Soft invisible desk boundary clamp (Req 226)
        const clampedX = THREE.MathUtils.clamp(targetX, -DESK_BOUND_X, DESK_BOUND_X);
        const clampedZ = THREE.MathUtils.clamp(targetZ, -DESK_BOUND_Z, DESK_BOUND_Z);
        const hitWall = Math.abs(targetX - clampedX) > 0.02 || Math.abs(targetZ - clampedZ) > 0.02;

        this.draggingProp.root.position.x = clampedX;
        this.draggingProp.root.position.z = clampedZ;

        // Resolve circle-circle collisions so props never overlap (Req 227)
        const bumped = this.resolveMovableCollisions(this.draggingProp);

        const stepDist = Math.hypot(
          this.draggingProp.root.position.x - prevX,
          this.draggingProp.root.position.z - prevZ
        );
        const instSpeed = stepDist / Math.max(0.008, dtSec);
        this.dragSpeedSmooth = THREE.MathUtils.lerp(this.dragSpeedSmooth, instSpeed, 0.35);
        this.callbacks.onPropDragAudio(this.dragSpeedSmooth, true);

        const nowMs = performance.now();
        if ((bumped || hitWall) && nowMs - this.lastBumpTimeMs > 180) {
          this.lastBumpTimeMs = nowMs;
          this.callbacks.onPropBump(this.draggingProp.kind, 0.65);
          triggerHaptic(10);
        }
      }
      return;
    }

    if (this.draggingGlobe) {
      const dx = clientX - this.globeLastClientX;
      this.globeLastClientX = clientX;
      this.globeDragMovedPx += Math.abs(dx);
      if (Math.abs(dx) > 0.5) {
        this.globeAngVel = THREE.MathUtils.clamp(this.globeAngVel + dx * 0.24, -18, 18);
      }
      return;
    }

    if (this.draggingDrawer) {
      const dy = clientY - this.drawerDownClientY;
      this.drawerDragMovedPx = Math.max(this.drawerDragMovedPx, Math.abs(dy));
      if (dy > 22 && !this.drawerOpen) {
        this.toggleDrawer();
        this.draggingDrawer = false;
        this.callbacks.onCursorChange('grab');
      } else if (dy < -22 && this.drawerOpen) {
        this.toggleDrawer();
        this.draggingDrawer = false;
        this.callbacks.onCursorChange('grab');
      }
    }
  }

  public handlePointerUp(): void {
    if (this.draggingProp) {
      const elapsed = performance.now() - this.dragStartTimeMs;
      if (this.dragMovedPx <= 5 && elapsed <= 200) {
        this.callbacks.onPropBump(this.draggingProp.kind, 0.7);
      }
      this.draggingProp = null;
      this.dragSpeedSmooth = 0;
      this.callbacks.onPropDragAudio(0, false);
      this.callbacks.onCursorChange('grab');
    }

    if (this.draggingGlobe) {
      const elapsed = performance.now() - this.globeDownTimeMs;
      if (this.globeDragMovedPx <= 5 && elapsed <= 200) {
        // Short tap gives the globe a gentle playful spin
        this.globeAngVel = this.globeAngVel >= 0 ? Math.max(this.globeAngVel, 7.5) : Math.min(this.globeAngVel, -7.5);
      }
      this.callbacks.onGlobeSpin(Math.abs(this.globeAngVel) > 1.5);
      this.draggingGlobe = false;
      this.callbacks.onCursorChange('grab');
    }

    if (this.draggingDrawer) {
      const elapsed = performance.now() - this.drawerDownTimeMs;
      if (this.drawerDragMovedPx <= 5 && elapsed <= 200) {
        this.toggleDrawer();
      }
      this.draggingDrawer = false;
      this.callbacks.onCursorChange('grab');
    }
  }

  public updateHover(raycaster: THREE.Raycaster): void {
    this.hoveredType = null;
    this.hoveredMovable = null;

    for (const p of this.movableProps) {
      if (raycaster.intersectObject(p.root, true).length > 0) {
        this.hoveredType = 'movable';
        this.hoveredMovable = p;
        this.callbacks.onCursorChange('grab');
        return;
      }
    }
    if (this.drawerGroup && raycaster.intersectObject(this.drawerGroup, true).length > 0) {
      this.hoveredType = 'drawer';
      this.callbacks.onCursorChange('pointer');
      return;
    }
    if (this.bookGroup && raycaster.intersectObject(this.bookGroup, true).length > 0) {
      this.hoveredType = 'book';
      this.callbacks.onCursorChange('pointer');
      return;
    }
    if (this.musicBoxGroup && raycaster.intersectObject(this.musicBoxGroup, true).length > 0) {
      this.hoveredType = 'music_box';
      this.callbacks.onCursorChange('pointer');
      return;
    }
    if (this.hourglassGroup && raycaster.intersectObject(this.hourglassGroup, true).length > 0) {
      this.hoveredType = 'hourglass';
      this.callbacks.onCursorChange('pointer');
      return;
    }
    if (this.globeGroup && raycaster.intersectObject(this.globeGroup, true).length > 0) {
      this.hoveredType = 'globe';
      this.callbacks.onCursorChange('pointer');
      return;
    }
    if (this.spec.gimmicks.includes('lamp')) {
      const hitLamp =
        (this.lampHitMesh && raycaster.intersectObject(this.lampHitMesh, false).length > 0) ||
        (this.lampRef && raycaster.intersectObject(this.lampRef, true).length > 0);
      if (hitLamp) {
        this.hoveredType = 'lamp';
        this.callbacks.onCursorChange('pointer');
        return;
      }
    }
    this.callbacks.onCursorChange('grab');
  }

  /** Called on confirmed short tap (<= 200ms && <= 5px) */
  public tryHandleTap(raycaster: THREE.Raycaster): boolean {
    if (this.drawerGroup && raycaster.intersectObject(this.drawerGroup, true).length > 0) {
      this.toggleDrawer();
      return true;
    }
    if (this.bookGroup && raycaster.intersectObject(this.bookGroup, true).length > 0) {
      this.toggleBook();
      return true;
    }
    if (this.musicBoxGroup && raycaster.intersectObject(this.musicBoxGroup, true).length > 0) {
      this.triggerMusicBox();
      return true;
    }
    if (this.hourglassGroup && raycaster.intersectObject(this.hourglassGroup, true).length > 0) {
      this.flipHourglass();
      return true;
    }
    if (this.globeGroup && raycaster.intersectObject(this.globeGroup, true).length > 0) {
      this.globeAngVel = Math.max(8.5, Math.abs(this.globeAngVel) + 4.5);
      this.callbacks.onGlobeSpin(true);
      return true;
    }
    if (this.spec.gimmicks.includes('lamp')) {
      const hitLamp =
        (this.lampHitMesh && raycaster.intersectObject(this.lampHitMesh, false).length > 0) ||
        (this.lampRef && raycaster.intersectObject(this.lampRef, true).length > 0);
      if (hitLamp) {
        this.toggleLamp();
        return true;
      }
    }
    return false;
  }

  // =========================================================================
  // GIMMICK ACTIONS (Also callable from window.game for QA / playtest)
  // =========================================================================

  public toggleLamp(): void {
    this.lampOn = !this.lampOn;
    this.lampAnimT = 0;
    triggerHaptic(12);
    this.callbacks.onLampToggle(this.lampOn, this.isDarkFluorescentActive());
  }

  public toggleDrawer(): void {
    if (!this.drawerGroup) return;
    this.drawerOpen = !this.drawerOpen;
    this.drawerAnimStart = this.drawerAnimProgress;
    this.drawerAnimTarget = this.drawerOpen ? 1 : 0;
    this.drawerAnimElapsed = 0;
    this.drawerCloseHapticPending = !this.drawerOpen;
    if (this.drawerOpen) {
      triggerHaptic(10);
    }
    const memo = this.spec.drawerMemoText?.[this.lang] ?? '';
    this.callbacks.onDrawerToggle(this.drawerOpen, memo);
  }

  public toggleBook(): void {
    if (!this.bookGroup) return;
    this.bookOpen = !this.bookOpen;
    const cur = this.bookCoverPivot ? Math.abs(this.bookCoverPivot.rotation.z) / 2.65 : 0;
    this.bookAnimStart = THREE.MathUtils.clamp(cur, 0, 1);
    this.bookAnimTarget = this.bookOpen ? 1 : 0;
    this.bookAnimElapsed = 0;
    triggerHaptic(this.bookOpen ? 10 : 14);
    this.callbacks.onBookToggle(this.bookOpen);
  }

  public triggerMusicBox(): void {
    if (!this.musicBoxGroup) return;
    this.musicBoxTimer = this.musicBoxDuration;
    triggerHaptic(12);
    this.callbacks.onMusicBoxTrigger();
  }

  public flipHourglass(): void {
    if (!this.hourglassGroup || !this.hourglassFlipPivot) return;
    this.hourglassFlippedCount += 1;
    this.hourglassAnimStart = this.hourglassFlipPivot.rotation.z;
    this.hourglassAnimTarget = this.hourglassFlippedCount * Math.PI;
    this.hourglassAnimElapsed = 0;
    this.hourglassSandTimer = this.hourglassSandDuration;
    triggerHaptic(15);
    this.callbacks.onHourglassFlip();
  }

  public triggerGimmickByType(type: DeskGimmickType): void {
    switch (type) {
      case 'lamp':
        this.toggleLamp();
        break;
      case 'drawer':
        this.toggleDrawer();
        break;
      case 'book':
        this.toggleBook();
        break;
      case 'music_box':
        this.triggerMusicBox();
        break;
      case 'hourglass':
        this.flipHourglass();
        break;
      case 'globe':
        this.globeAngVel = 9.5;
        this.callbacks.onGlobeSpin(true);
        break;
    }
  }

  // =========================================================================
  // COLLISION RESOLUTION (Req 226 & 227)
  // =========================================================================

  private resolveMovableCollisions(active: MovablePropEntry): boolean {
    let anyCollision = false;
    for (let iter = 0; iter < 3; iter++) {
      // 1. Movable vs movable push-out
      for (let i = 0; i < this.movableProps.length; i++) {
        for (let j = i + 1; j < this.movableProps.length; j++) {
          const a = this.movableProps[i];
          const b = this.movableProps[j];
          const dx = b.root.position.x - a.root.position.x;
          const dz = b.root.position.z - a.root.position.z;
          const dist = Math.hypot(dx, dz);
          const minDist = a.radius + b.radius;
          if (dist < minDist) {
            anyCollision = true;
            const nx = dist > 1e-4 ? dx / dist : 1;
            const nz = dist > 1e-4 ? dz / dist : 0;
            const overlap = minDist - dist;
            if (a === active) {
              b.root.position.x = THREE.MathUtils.clamp(b.root.position.x + nx * overlap * 0.65, -DESK_BOUND_X, DESK_BOUND_X);
              b.root.position.z = THREE.MathUtils.clamp(b.root.position.z + nz * overlap * 0.65, -DESK_BOUND_Z, DESK_BOUND_Z);
              a.root.position.x = THREE.MathUtils.clamp(a.root.position.x - nx * overlap * 0.35, -DESK_BOUND_X, DESK_BOUND_X);
              a.root.position.z = THREE.MathUtils.clamp(a.root.position.z - nz * overlap * 0.35, -DESK_BOUND_Z, DESK_BOUND_Z);
            } else if (b === active) {
              a.root.position.x = THREE.MathUtils.clamp(a.root.position.x - nx * overlap * 0.65, -DESK_BOUND_X, DESK_BOUND_X);
              a.root.position.z = THREE.MathUtils.clamp(a.root.position.z - nz * overlap * 0.65, -DESK_BOUND_Z, DESK_BOUND_Z);
              b.root.position.x = THREE.MathUtils.clamp(b.root.position.x + nx * overlap * 0.35, -DESK_BOUND_X, DESK_BOUND_X);
              b.root.position.z = THREE.MathUtils.clamp(b.root.position.z + nz * overlap * 0.35, -DESK_BOUND_Z, DESK_BOUND_Z);
            } else {
              a.root.position.x -= nx * overlap * 0.5;
              a.root.position.z -= nz * overlap * 0.5;
              b.root.position.x += nx * overlap * 0.5;
              b.root.position.z += nz * overlap * 0.5;
            }
          }
        }
      }

      // 2. Movable vs static desk corner props
      for (const p of this.movableProps) {
        for (const obs of STATIC_DESK_OBSTACLES) {
          const dx = p.root.position.x - obs.x;
          const dz = p.root.position.z - obs.z;
          const dist = Math.hypot(dx, dz);
          const minDist = p.radius + obs.radius;
          if (dist < minDist) {
            anyCollision = true;
            const nx = dist > 1e-4 ? dx / dist : 1;
            const nz = dist > 1e-4 ? dz / dist : 0;
            const overlap = minDist - dist;
            p.root.position.x = THREE.MathUtils.clamp(p.root.position.x + nx * overlap, -DESK_BOUND_X, DESK_BOUND_X);
            p.root.position.z = THREE.MathUtils.clamp(p.root.position.z + nz * overlap, -DESK_BOUND_Z, DESK_BOUND_Z);
          }
        }
      }
    }
    return anyCollision;
  }

  // =========================================================================
  // PER-FRAME ANIMATION UPDATE (easeOutBack + Hover Glow + Audio)
  // =========================================================================

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.hoverPulseClock += safeDt;

    // 1. Lamp subtle elastic bob on toggle & clue visibility
    if (this.lampRef && this.lampAnimT < 1) {
      this.lampAnimT = Math.min(1, this.lampAnimT + safeDt / 0.32);
      const bob = Math.sin(easeOutBack(this.lampAnimT) * Math.PI) * 0.045;
      this.lampRef.scale.set(1.04 * (1 - bob * 0.5), 1.04 * (1 + bob), 1.04 * (1 - bob * 0.5));
      if (this.lampAnimT >= 1) {
        this.lampRef.scale.setScalar(1.04);
      }
    }
    if (this.lampClueMat) {
      // Show clue text on desk when lamp is toggled OFF (or subtly when ON in non-dark stage)
      const targetOp = this.spec.darkFluorescent
        ? this.lampOn
          ? 0.22
          : 0.78
        : this.lampOn
          ? 0.35
          : 0.08;
      this.lampClueMat.opacity = THREE.MathUtils.lerp(
        this.lampClueMat.opacity,
        targetOp,
        1 - Math.exp(-5 * safeDt)
      );
    }

    // 2. Small Drawer slide with easeOutBack + close haptic
    if (this.drawerTray && this.drawerAnimElapsed < this.drawerAnimDuration) {
      this.drawerAnimElapsed = Math.min(this.drawerAnimDuration, this.drawerAnimElapsed + safeDt);
      const u = this.drawerAnimElapsed / this.drawerAnimDuration;
      const eased = easeOutBack(u);
      this.drawerAnimProgress = THREE.MathUtils.lerp(this.drawerAnimStart, this.drawerAnimTarget, eased);
      this.drawerTray.position.z = this.drawerAnimProgress * 0.58;
      if (u >= 1 && this.drawerCloseHapticPending) {
        this.drawerCloseHapticPending = false;
        triggerHaptic(18);
      }
    }

    // 3. Book open/close with easeOutBack + illustrated backdrop fade
    if (this.bookCoverPivot) {
      if (this.bookAnimElapsed < this.bookAnimDuration) {
        this.bookAnimElapsed = Math.min(this.bookAnimDuration, this.bookAnimElapsed + safeDt);
        const u = this.bookAnimElapsed / this.bookAnimDuration;
        const eased = easeOutBack(u);
        const val = THREE.MathUtils.lerp(this.bookAnimStart, this.bookAnimTarget, eased);
        this.bookCoverPivot.rotation.z = val * 2.65;
      }
      if (this.bookIllustMat && this.bookIllustBackdrop) {
        const targetOp = this.bookOpen ? 0.76 : 0.0;
        this.bookIllustMat.opacity = THREE.MathUtils.lerp(
          this.bookIllustMat.opacity,
          targetOp,
          1 - Math.exp(-5 * safeDt)
        );
        this.bookIllustBackdrop.lookAt(camera.position);
      }
    }

    // 4. Music Box wind-up spin & lid open
    if (this.musicBoxGroup) {
      if (this.musicBoxTimer > 0) {
        this.musicBoxTimer = Math.max(0, this.musicBoxTimer - safeDt);
        if (this.musicBoxKey) {
          this.musicBoxKey.rotation.x += safeDt * 6.2;
        }
      }
      if (this.musicBoxLid) {
        const targetLid = this.musicBoxTimer > 0 ? -1.42 : 0;
        this.musicBoxLid.rotation.x = THREE.MathUtils.lerp(
          this.musicBoxLid.rotation.x,
          targetLid,
          1 - Math.exp(-8 * safeDt)
        );
      }
    }

    // 5. Hourglass flip with easeOutBack & falling sand
    if (this.hourglassFlipPivot) {
      if (this.hourglassAnimElapsed < this.hourglassAnimDuration) {
        this.hourglassAnimElapsed = Math.min(this.hourglassAnimDuration, this.hourglassAnimElapsed + safeDt);
        const u = this.hourglassAnimElapsed / this.hourglassAnimDuration;
        const eased = easeOutBack(u);
        this.hourglassFlipPivot.rotation.z = THREE.MathUtils.lerp(
          this.hourglassAnimStart,
          this.hourglassAnimTarget,
          eased
        );
      }
      if (this.hourglassSandTimer > 0) {
        this.hourglassSandTimer = Math.max(0, this.hourglassSandTimer - safeDt);
        const rem = this.hourglassSandTimer / this.hourglassSandDuration;
        const isOdd = this.hourglassFlippedCount % 2 === 1;
        const topMesh = isOdd ? this.hourglassSandBot : this.hourglassSandTop;
        const botMesh = isOdd ? this.hourglassSandTop : this.hourglassSandBot;
        if (topMesh) topMesh.scale.setScalar(0.25 + rem * 0.75);
        if (botMesh) botMesh.scale.setScalar(0.25 + (1 - rem) * 0.75);
        if (this.hourglassStream) this.hourglassStream.visible = rem > 0.04;
      } else if (this.hourglassStream) {
        this.hourglassStream.visible = false;
      }
    }

    // 6. Antique Globe spin inertia & wind whoosh audio
    if (this.globeSphere) {
      if (Math.abs(this.globeAngVel) > 0.02) {
        this.globeSphere.rotation.y += this.globeAngVel * safeDt;
        this.globeAngVel *= Math.exp(-1.35 * safeDt);
        if (Math.abs(this.globeAngVel) < 0.03) this.globeAngVel = 0;
      }
      this.callbacks.onGlobeAudio(this.globeAngVel);
    }

    // 7. Decay prop friction audio when idle
    if (!this.draggingProp && this.dragSpeedSmooth > 0.001) {
      this.dragSpeedSmooth *= Math.exp(-12 * safeDt);
      this.callbacks.onPropDragAudio(0, false);
    }

    // 8. Hover / interactable subtle glow highlight (Req 231)
    const pulse = 0.28 + 0.08 * Math.sin(this.hoverPulseClock * 4.5);
    const applyGlow = (mats: THREE.MeshStandardMaterial[], active: boolean, idleHint = false) => {
      const target = active ? pulse : idleHint ? 0.045 : 0;
      for (const m of mats) {
        m.emissive.copy(this._hoverColor);
        m.emissiveIntensity = THREE.MathUtils.lerp(m.emissiveIntensity, target, 1 - Math.exp(-10 * safeDt));
      }
    };

    if (this.spec.gimmicks.includes('lamp')) {
      applyGlow(this.lampMats, this.hoveredType === 'lamp', this.spec.requireLampOff && this.lampOn);
    }
    if (this.drawerMats.length > 0) {
      applyGlow(this.drawerMats, this.hoveredType === 'drawer', !this.drawerOpen);
    }
    if (this.musicBoxMats.length > 0) {
      applyGlow(this.musicBoxMats, this.hoveredType === 'music_box' || this.musicBoxTimer > 0, false);
    }
    if (this.bookMats.length > 0) {
      applyGlow(this.bookMats, this.hoveredType === 'book', !this.bookOpen);
    }
    if (this.hourglassMats.length > 0) {
      applyGlow(this.hourglassMats, this.hoveredType === 'hourglass' || this.hourglassSandTimer > 0, false);
    }
    if (this.globeMats.length > 0) {
      applyGlow(this.globeMats, this.hoveredType === 'globe', false);
    }
    for (const p of this.movableProps) {
      applyGlow(p.mats, this.hoveredMovable === p || this.draggingProp === p, false);
    }
  }

  private clearCurrent(): void {
    while (this.gimmickRoot.children.length > 0) {
      const child = this.gimmickRoot.children[0];
      this.gimmickRoot.remove(child);
      disposeObjectTree(child);
    }
    this.lampClueMesh = null;
    this.lampClueMat = null;
    this.lampHitMesh = null;
    this.drawerGroup = null;
    this.drawerTray = null;
    this.drawerMats = [];
    this.drawerStarAnchor = null;
    this.drawerBonusStar = null;
    this.musicBoxGroup = null;
    this.musicBoxKey = null;
    this.musicBoxLid = null;
    this.musicBoxMats = [];
    this.bookGroup = null;
    this.bookCoverPivot = null;
    this.bookIllustBackdrop = null;
    this.bookIllustMat = null;
    this.bookMats = [];
    this.hourglassGroup = null;
    this.hourglassFlipPivot = null;
    this.hourglassSandTop = null;
    this.hourglassSandBot = null;
    this.hourglassStream = null;
    this.hourglassMats = [];
    this.globeGroup = null;
    this.globeSphere = null;
    this.globeMats = [];
    this.movableProps = [];
    this.draggingProp = null;
    this.draggingGlobe = false;
    this.draggingDrawer = false;
    this.hoveredType = null;
    this.hoveredMovable = null;
    this.callbacks.onPropDragAudio(0, false);
    this.callbacks.onGlobeAudio(0);
  }

  public dispose(): void {
    this.clearCurrent();
    this.deskRoot.remove(this.gimmickRoot);
  }
}
