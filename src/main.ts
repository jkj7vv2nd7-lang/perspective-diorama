/**
 * ============================================================================
 * PERSPECTIVE DIORAMA — 木の上の鍵パズル (Final Integrated Build)
 * ============================================================================
 * Controls: Drag / Swipe / WASD / Arrow Keys to Orbit 360°,
 *           Pinch / Wheel / +/- to Zoom (Secret Stages),
 *           Tap Props for ASMR audio, R: Reset View, Shift+D: Debug, H: Hint,
 *           L: Loupe, C: Clean Mode, Esc: Close Modal / Exit Inspection,
 *           Ctrl+Shift+Q: QA Menu (when QA_MENU_ENABLED).
 */

import * as THREE from 'three';
import { AudioManager } from './audio';
import { OrbitCameraController, shortestAngleDiffDeg } from './cameraController';
import {
  ACHIEVEMENTS,
  getRealtimeThemeForHour,
  LIGHTING_OVERRIDE_DEFS,
  PRESET_SHAPE_LABELS,
  QA_MENU_ENABLED,
  STAGE_THEMES,
  STAR_THRESHOLDS,
} from './config';
import {
  buildCustomShareUrl,
  buildDailyStageConfig,
  buildImageCustomSpecFromCanvas,
  buildPresetCustomSpec,
  buildTextCustomSpec,
  customSpecToStageConfig,
  decodeSeedCode,
  encodeSeedCode,
  getTodayDateString,
  sanitizeClearNote,
  sanitizeCreatorName,
  sanitizeCustomText,
} from './customPuzzle';
import { DeskGimmickManager } from './deskGimmicks';
import { getI18nDictionaries, t, type I18nKey } from './i18n';
import { anglesToCameraPosition, evaluateAnamorphicAlignment, HOLD_CONFIRM_SECONDS } from './judgment';
import {
  createFreshSave,
  deleteWorkshopItem,
  isCoarsePointer,
  loadSaveData,
  loadWorkshopItems,
  persistSaveData,
  registerAutoSave,
  resetSaveData,
  runStorageSelfTest,
  saveLanguagePreference,
  upsertWorkshopItem,
} from './platform';
import {
  buildPuzzleStage,
  disposeObjectTree,
  type BuiltPuzzleStage,
} from './puzzleBuilder';
import { generateQrSvg } from './qrcode';
import { createStudyScene, type StudySceneAssets } from './scene';
import { getMainStages, STAGES } from './stages';
import type {
  AchievementId,
  CustomPuzzleSpec,
  DeskGimmickType,
  GameHandle,
  GameStateSnapshot,
  GhostSample,
  JudgmentResult,
  Language,
  LightingOverride,
  PresetShapeId,
  SaveData,
  ScreenMode,
  SelfCheckReport,
  SilhouetteType,
  StageConfig,
  StagePhaseConfig,
  StageState,
  StageThemeId,
  WorkshopItem,
} from './types';

function byId<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

class AnamorphicDeskGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private controller: OrbitCameraController;
  private audio: AudioManager;
  private timer: THREE.Timer;
  private studyAssets: StudySceneAssets | null = null;
  private gimmicks: DeskGimmickManager | null = null;
  private loupeCanvas: HTMLCanvasElement | null = null;
  private loupeCtx: CanvasRenderingContext2D | null = null;
  private loupeActive = false;
  private loupePos = { x: 0, y: 0 };
  private lastPropMoveMs = 0;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private saveData: SaveData = createFreshSave();
  private unsubscribeAutoSave: (() => void) | null = null;

  // Active stage state (either from STAGES[] or a transient custom/daily stage)
  private currentStageIndex = 0;
  private activeStageOverride: StageConfig | null = null;
  private currentPhaseIndex = 0;
  private builtStage: BuiltPuzzleStage | null = null;

  // Game & Stage State Machine
  private screen: ScreenMode = 'title';
  private stageState: StageState = 'PLAYING';
  private paused = false;
  private disposed = false;
  private contextLost = false;
  private ready = false;
  private nextButtonLocked = false;
  private endingActive = false;
  // True while the crest modal was opened from Stage 6 clear: closing it (not via
  // the kaleidoscope button) proceeds to the first secret stage.
  private crestPendingSecret = false;

  // New Feature States (Aha Replay, Reveal Slideshow, Chill Mode, Auto-Time, Stage 1 Hint, Ghost)
  private ahaReplayActive = false;
  private ahaReplayRestoreTimeout: number | null = null;
  private revealSlideshowActive = false;
  private chillMode = false;
  private chillFrameAccum = 0;
  private realtimeHourCheckAccum = 0;
  private lastRealtimeHour = -1;
  private stage1MoveTimer = 0;
  private stage1GentleHintShown = false;
  private stage1GentleHintTimer = 0;
  private currentGhostSamples: GhostSample[] = [];
  private ghostSampleAccum = 0;
  private readonly _ghostPos = new THREE.Vector3();
  private readonly _flashPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
  private readonly _flashHit = new THREE.Vector3();

  // Custom Studio & RTA & Collection states
  private createModeTab: 'text' | 'preset' | 'image' | 'workshop' = 'text';
  private settingsTab: 'controls' | 'audio' | 'system' = 'controls';
  private selectedPreset: PresetShapeId = 'heart';
  private pendingImageSpec: CustomPuzzleSpec | null = null;
  private testingCustomSpec: CustomPuzzleSpec | null = null;
  private customQrVisible = false;
  private rtaActive = false;
  private rtaElapsedSec = 0;
  private collectionStageId: number | null = null;
  private collectionAligned = true;
  private resetConfirmArmed = false;

  // Timers & Juice
  private transitionTimer = 0;
  private transitionHalfDone = false;
  private pendingStageIndex = 0;
  private dropTimer = 0;
  private slowMoTimer = 0;
  private phaseUnlockTimer = 0;
  private clearCelebrateTime = 0;
  private stageElapsedSec = 0;
  private usedHintThisStage = false;
  private hintBannerTimer = 0;
  private hintArrowTimer = 0;
  private readonly _hintSolPos = new THREE.Vector3();
  private readonly _hintToSol = new THREE.Vector3();
  private readonly _hintCamRight = new THREE.Vector3();
  private readonly _hintCamUp = new THREE.Vector3();
  private swipeOnboardTimer = 0;
  private swipeOnboardShown = false;
  private breathClock = 0;
  private nextBtnFadeTimeout: number | null = null;
  private flavorTimeout: number | null = null;
  private stampTimeout: number | null = null;
  private noticeTimeout: number | null = null;
  private loadingHideTimeout: number | null = null;
  private orientationResizeTimeout: number | null = null;
  private qaCtxRestoreTimeout: number | null = null;
  private snapshotDataUrl = '';
  private snapshotSourceCanvas: HTMLCanvasElement | null = null;
  private snapshotRatio: '16:9' | '1:1' | '9:16' = '16:9';
  private snapshotFilter: 'standard' | 'sepia' | 'mono' | 'cinema' = 'standard';

  // Live Localization State Trackers (for instant zero-reload language switching)
  private lastUnlockedAchievementId: AchievementId = 'first_illusion';
  private activeNoticeSpec: { key: I18nKey; vars?: Record<string, string | number> } | null = null;
  private activeStatusSpec: { key: I18nKey; vars?: Record<string, string | number>; focus: boolean } | null = null;
  private lastImageStatus: { key: I18nKey; vars?: Record<string, string | number> } | null = null;
  private lastDailyCompareState:
    | { type: 'none' }
    | { type: 'noYesterday' }
    | { type: 'compare'; yesterdaySec: number; diff: number } = { type: 'none' };

  // Auto Lite Mode FPS Monitor
  private fpsAccumTime = 0;
  private fpsFrames = 0;
  private lowFpsStreak = 0;

  // Alignment state
  private holdTimer = 0;
  private lastJudgment: JudgmentResult = {
    angleDeg: 180,
    dot: -1,
    vectorDistance: 2,
    isUpValid: true,
    distanceDiff: 0,
    isDistanceValid: true,
    inProximityZone: false,
    inSlowZone: false,
    inSnapZone: false,
    canSnap: false,
    inTolerance: false,
    aligned: false,
  };
  private debugVisible = false;
  private lastCamAz = 0;
  private lastCamPt = 0;

  // Modal focus / history stack
  private openModalEl: HTMLElement | null = null;
  private lastFocusedBeforeModal: HTMLElement | null = null;

  private rafId = 0;
  private onResizeBound: () => void;
  private onOrientationChangeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private onPopStateBound: () => void;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.loupeCanvas = byId<HTMLCanvasElement>('loupe-canvas');
    this.loupeCtx = this.loupeCanvas?.getContext('2d') ?? null;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isCoarsePointer(),
      powerPreference: 'default', // Avoid triggering dual-GPU context switches
      preserveDrawingBuffer: false,
    });
    this.configureRendererState();

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);
    this.audio = new AudioManager();
    this.timer = new THREE.Timer();

    this.controller = new OrbitCameraController(this.camera, this.canvas, {
      onDragEnd: () => this.handlePointerRelease(),
      onUserInteraction: () => {
        this.audio.unlock();
        if (this.swipeOnboardTimer > 0) {
          this.swipeOnboardTimer = 0;
          byId('swipe-onboard')?.classList.remove('visible');
        }
        if (this.chillMode) {
          this.setChillMode(false);
        }
        if (this.revealSlideshowActive) {
          this.revealSlideshowActive = false;
        }
      },
      onDragStateChange: (dragging) => {
        if (this.screen === 'playing' && this.stageState !== 'INSPECTION' && this.stageState !== 'COLLECTION_VIEW') {
          byId('hud')?.classList.toggle('rotating', dragging && !this.loupeActive);
        }
      },
      onTap: (clientX, clientY) => this.handleCanvasTap(clientX, clientY),
      onPointerDownIntercept: (clientX, clientY) => {
        if (!this.canPlayerManipulate()) return false;
        if (this.loupeActive) {
          this.updateLoupePosition(clientX, clientY);
          return true;
        }
        if (!this.gimmicks) return false;
        this.setRaycasterFromClient(clientX, clientY);
        this.lastPropMoveMs = performance.now();
        return this.gimmicks.tryPointerDown(this.raycaster, clientX, clientY);
      },
      onPointerMoveIntercept: (clientX, clientY) => {
        if (this.loupeActive) {
          this.updateLoupePosition(clientX, clientY);
          return;
        }
        if (!this.gimmicks) return;
        const now = performance.now();
        const dtSec = Math.max(0.008, (now - this.lastPropMoveMs) / 1000);
        this.lastPropMoveMs = now;
        this.setRaycasterFromClient(clientX, clientY);
        this.gimmicks.handlePointerMove(this.raycaster, clientX, clientY, dtSec);
      },
      onPointerUpIntercept: () => {
        if (this.loupeActive) return;
        this.gimmicks?.handlePointerUp();
      },
      onPointerHover: (clientX, clientY) => {
        if (this.loupeActive) {
          this.updateLoupePosition(clientX, clientY);
          return;
        }
        if (!this.canPlayerManipulate() || !this.gimmicks) return;
        this.setRaycasterFromClient(clientX, clientY);
        if (this.gimmicks.isNightModeActive()) {
          if (this.raycaster.ray.intersectPlane(this._flashPlane, this._flashHit)) {
            this._flashHit.x = THREE.MathUtils.clamp(this._flashHit.x, -3.4, 3.4);
            this._flashHit.z = THREE.MathUtils.clamp(this._flashHit.z, -2.6, 2.6);
            this.studyAssets?.setFlashlightTarget(this._flashHit);
          }
        }
        this.gimmicks.updateHover(this.raycaster);
      },
    });

    this.onResizeBound = this.handleResize.bind(this);
    this.onOrientationChangeBound = () => {
      this.handleResize();
      requestAnimationFrame(() => {
        if (!this.disposed) this.handleResize();
      });
      if (this.orientationResizeTimeout !== null) {
        window.clearTimeout(this.orientationResizeTimeout);
      }
      this.orientationResizeTimeout = window.setTimeout(() => {
        this.orientationResizeTimeout = null;
        if (!this.disposed) this.handleResize();
      }, 180);
    };
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onContextLostBound = this.handleContextLost.bind(this);
    this.onContextRestoredBound = this.handleContextRestored.bind(this);
    this.onPopStateBound = this.handlePopState.bind(this);

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('orientationchange', this.onOrientationChangeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('popstate', this.onPopStateBound);
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    this.bindUiControls();
    this.applyLanguage(this.lang);
    this.handleResize();
    this.registerWindowHandle();

    void this.init().catch(() => {
      byId('loading-screen')?.classList.add('hidden');
    });
  }

  private configureRendererState(): void {
    const cap = this.saveData.settings.liteMode ? 1.0 : isCoarsePointer() ? 1.5 : 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
  }

  private handleContextLost(e: Event): void {
    e.preventDefault();
    this.contextLost = true;
    this.paused = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    byId('webgl-lost-overlay')?.classList.add('visible');
  }

  private handleContextRestored(): void {
    this.contextLost = false;
    this.configureRendererState();
    this.handleResize();
    if (this.studyAssets) {
      this.studyAssets.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            m.needsUpdate = true;
          });
        }
      });
      this.renderer.shadowMap.needsUpdate = true;
    }
    byId('webgl-lost-overlay')?.classList.remove('visible');
    this.paused = false;
    this.timer.reset();
    this.ensureRafRunning();
  }

  private ensureRafRunning(): void {
    if (this.disposed || this.contextLost || this.rafId !== 0) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private get lang(): Language {
    return this.saveData.settings.language;
  }

  private get currentStage(): StageConfig {
    return this.activeStageOverride ?? STAGES[this.currentStageIndex] ?? STAGES[0];
  }

  private get currentPhase(): StagePhaseConfig {
    const stage = this.currentStage;
    return stage.phases[Math.min(this.currentPhaseIndex, stage.phases.length - 1)];
  }

  private isSecretUnlocked(): boolean {
    return getMainStages().every((s) => Boolean(this.saveData.records[s.id]?.cleared));
  }

  private getClearedMainCount(): number {
    return getMainStages().filter((s) => Boolean(this.saveData.records[s.id]?.cleared)).length;
  }

  private async init(): Promise<void> {
    try {
      // Load save data (with 450ms timeout) and 3D study assets in parallel so locale & settings are ready before URL seed checks
      const [loadedSave, studyAssets] = await Promise.all([
        loadSaveData().catch(() => createFreshSave()),
        createStudyScene((ratio) => {
          const bar = byId('loading-bar');
          if (bar) bar.style.width = `${Math.round(15 + ratio * 85)}%`;
        }),
      ]);
      if (this.disposed) return;

      this.saveData = loadedSave;
      this.studyAssets = studyAssets;

      this.gimmicks = new DeskGimmickManager(
        this.studyAssets.deskRoot,
        this.studyAssets.lampRoot,
        {
          onLampToggle: (lampOn, darkFluorescentActive, silent) => {
            this.studyAssets?.setLampLightingState(lampOn, darkFluorescentActive);
            this.studyAssets?.setNightModeState(this.gimmicks?.isNightModeActive() ?? false);
            if (!silent && this.ready && this.screen === 'playing') {
              this.audio.playLampSwitch(lampOn);
              if (darkFluorescentActive) {
                this.showNoticeKey('gimmickLampDarkGlow', undefined, 2800);
              } else {
                this.showNoticeKey(lampOn ? 'gimmickLampOn' : 'gimmickLampOff', undefined, 2200);
              }
            }
          },
          onDrawerToggle: (open, memoText) => {
            if (this.ready && this.screen === 'playing') {
              this.audio.playDrawerSlide(open);
              if (open) {
                if (memoText) {
                  this.showNotice(memoText, 2600);
                } else {
                  this.showNoticeKey('gimmickDrawerOpen', undefined, 2600);
                }
              } else {
                this.showNoticeKey('gimmickDrawerClose', undefined, 2600);
              }
            }
          },
          onBookToggle: (open) => {
            if (this.ready && this.screen === 'playing') {
              this.audio.playBookFlip(open);
              this.showNoticeKey(open ? 'gimmickBookOpen' : 'gimmickBookClose', undefined, 2400);
            }
          },
          onMusicBoxTrigger: () => {
            if (this.ready && this.screen === 'playing') {
              this.audio.playMusicBoxMelody();
              this.showNoticeKey('gimmickMusicBox', undefined, 2800);
            }
          },
          onHourglassFlip: () => {
            if (this.ready && this.screen === 'playing') {
              this.audio.playHourglassFlip();
              this.showNoticeKey('gimmickHourglass', undefined, 2600);
            }
          },
          onGlobeSpin: (isFast) => {
            if (isFast && this.ready && this.screen === 'playing') {
              this.showNoticeKey('gimmickGlobe', undefined, 1900);
            }
          },
          onPropBump: (kind, intensity) => {
            this.audio.playPropBump(kind, intensity);
          },
          onPropDragAudio: (speed, dragging) => {
            this.audio.updatePropDragFriction(speed, dragging);
          },
          onGlobeAudio: (angularSpeed) => {
            this.audio.updateGlobeWhoosh(angularSpeed);
          },
          onCursorChange: (cursor) => {
            if (!this.loupeActive) {
              this.canvas.style.cursor = cursor;
            }
          },
        }
      );

      this.applySettings();
      this.applyLanguage(this.lang);
      this.mountStageImmediate(0, true);
      this.syncDeskProgression();
      this.ready = true;
      this.refreshTitleButtons();

      if (QA_MENU_ENABLED) {
        const qaBtn = byId('btn-qa-open');
        if (qaBtn) qaBtn.style.display = 'inline-flex';
        this.buildQaButtons();
      }
      this.syncDebugToggleVisibility();

      this.unsubscribeAutoSave = registerAutoSave(() => this.saveData);

      const bar = byId('loading-bar');
      if (bar) bar.style.width = '100%';
      this.loadingHideTimeout = window.setTimeout(() => {
        this.loadingHideTimeout = null;
        byId('loading-screen')?.classList.add('hidden');
      }, 140);

      // Check URL parameter ?s=<seedCode> to jump directly into a shared custom puzzle
      this.checkUrlSeedParam();

      this.timer.reset();
      this.ensureRafRunning();
    } catch {
      byId('loading-screen')?.classList.add('hidden');
    }
  }

  private checkUrlSeedParam(): void {
    try {
      const params = new URLSearchParams(window.location.search);
      const seed = params.get('s');
      if (!seed) return;
      const spec = decodeSeedCode(seed);
      if (spec) {
        const by = params.get('by');
        const note = params.get('note');
        if (by) spec.creatorName = sanitizeCreatorName(by);
        if (note) spec.clearNote = sanitizeClearNote(note);
        this.launchCustomStage(spec, false);
      } else {
        // Stay on the title screen; never force-start Stage 1 for a bad code.
        this.showNoticeKey('statusInvalidSeed', undefined, 3400);
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  private refreshTitleButtons(): void {
    const startNew = byId<HTMLButtonElement>('btn-start-new');
    const contBtn = byId<HTMLButtonElement>('btn-continue');
    const dailyBtn = byId<HTMLButtonElement>('btn-daily');
    const createBtn = byId<HTMLButtonElement>('btn-create');
    if (startNew) startNew.disabled = !this.ready;
    if (dailyBtn) dailyBtn.disabled = !this.ready;
    if (createBtn) createBtn.disabled = !this.ready;
    const hasProgress = Object.values(this.saveData.records).some((r) => r.cleared);
    if (contBtn) contBtn.disabled = !this.ready || !hasProgress;

    byId('title-crown')?.classList.toggle('visible', this.isSecretUnlocked());
  }

  private resolveEffectiveTheme(stageTheme: StageThemeId): StageThemeId {
    const ov = this.saveData.settings.lightingOverride;
    if (ov === 'stage') return stageTheme;
    if (ov === 'auto') {
      const hour = new Date().getHours();
      this.lastRealtimeHour = hour;
      return getRealtimeThemeForHour(hour);
    }
    return LIGHTING_OVERRIDE_DEFS[ov]?.mappedTheme ?? stageTheme;
  }

  private applySettings(): void {
    const s = this.saveData.settings;
    this.controller.setPreferences(s.sensitivity, s.invertRotation, s.reduceMotion);
    this.audio.setMuted(s.muted);
    this.audio.setVolumes(s.bgmVolume, s.sfxVolume, s.ambientEnabled, s.ambientVolume);
    this.audio.setRainyDay(s.rainyDay);

    this.configureRendererState();
    this.studyAssets?.setLiteMode(s.liteMode);
    this.studyAssets?.setReduceMotion(s.reduceMotion);
    this.studyAssets?.setRainyDay(s.rainyDay);
    if (!s.ghostEnabled) {
      this.studyAssets?.setGhostDotPosition(null);
    }
    document.body.classList.toggle('reduce-motion', s.reduceMotion);
    document.body.classList.toggle('left-handed', s.leftHandedLayout);
    if (!s.visualAudioHint) {
      byId('visual-audio-hint-frame')?.classList.remove('active');
    }
    if (this.studyAssets) {
      this.studyAssets.applyTheme(this.resolveEffectiveTheme(this.currentStage.theme), false);
    }

    const muteBtn = byId('btn-mute');
    if (muteBtn) {
      muteBtn.textContent = s.muted ? '✕' : '♪';
      muteBtn.classList.toggle('active', !s.muted);
      muteBtn.setAttribute('aria-pressed', String(!s.muted));
    }
    byId('assist-bar')?.classList.toggle('hidden', !s.assistVisible);

    // Clean / Stream mode
    if (this.screen === 'playing' && this.stageState !== 'INSPECTION' && this.stageState !== 'COLLECTION_VIEW' && this.stageState !== 'KALEIDOSCOPE') {
      byId('hud')?.classList.toggle('hidden', s.cleanMode);
      byId('btn-exit-clean')?.classList.toggle('visible', s.cleanMode);
    } else {
      byId('btn-exit-clean')?.classList.remove('visible');
    }

    // Sync settings modal controls (+ aria-pressed for assistive tech)
    const setSegState = (id: string, active: boolean) => {
      const el = byId(id);
      if (!el) return;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    };
    setSegState('btn-lang-ja', s.language === 'ja');
    setSegState('btn-lang-en', s.language === 'en');
    setSegState('btn-sens-low', s.sensitivity === 'low');
    setSegState('btn-sens-med', s.sensitivity === 'medium');
    setSegState('btn-sens-high', s.sensitivity === 'high');
    setSegState('btn-invert-off', !s.invertRotation);
    setSegState('btn-invert-on', s.invertRotation);
    setSegState('btn-amb-off', !s.ambientEnabled);
    setSegState('btn-amb-on', s.ambientEnabled);
    setSegState('btn-rain-off', !s.rainyDay);
    setSegState('btn-rain-on', s.rainyDay);
    setSegState('btn-ghost-off', !s.ghostEnabled);
    setSegState('btn-ghost-on', s.ghostEnabled);
    setSegState('btn-assist-off', !s.assistVisible);
    setSegState('btn-assist-on', s.assistVisible);
    setSegState('btn-clean-off', !s.cleanMode);
    setSegState('btn-clean-on', s.cleanMode);
    setSegState('btn-lite-off', !s.liteMode);
    setSegState('btn-lite-on', s.liteMode);
    setSegState('btn-reduce-motion-off', !s.reduceMotion);
    setSegState('btn-reduce-motion-on', s.reduceMotion);
    setSegState('btn-visual-audio-off', !s.visualAudioHint);
    setSegState('btn-visual-audio-on', s.visualAudioHint);
    setSegState('btn-left-handed-off', !s.leftHandedLayout);
    setSegState('btn-left-handed-on', s.leftHandedLayout);
    setSegState('btn-debug-off', !this.debugVisible);
    setSegState('btn-debug-on', this.debugVisible);

    const bgmIn = byId<HTMLInputElement>('input-bgm-vol');
    const sfxIn = byId<HTMLInputElement>('input-sfx-vol');
    const ambIn = byId<HTMLInputElement>('input-amb-vol');
    if (bgmIn) bgmIn.value = String(Math.round(s.bgmVolume * 100));
    if (sfxIn) sfxIn.value = String(Math.round(s.sfxVolume * 100));
    if (ambIn) ambIn.value = String(Math.round(s.ambientVolume * 100));

    this.renderLightingButtons();
  }

  private renderLightingButtons(): void {
    const wrap = byId('lighting-seg-group');
    if (!wrap) return;
    const cleared = this.getClearedMainCount();
    const l = this.lang;
    wrap.innerHTML = '';
    (Object.keys(LIGHTING_OVERRIDE_DEFS) as LightingOverride[]).forEach((key) => {
      const def = LIGHTING_OVERRIDE_DEFS[key];
      const unlocked = cleared >= def.unlockClears;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      const isSelected = this.saveData.settings.lightingOverride === key;
      if (isSelected) btn.classList.add('active');
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.disabled = !unlocked;
      btn.textContent = unlocked ? def.label[l] : `🔒 ${def.label[l]}`;
      btn.addEventListener('click', () => {
        if (!unlocked) return;
        this.updateSetting({ lightingOverride: key });
      });
      wrap.appendChild(btn);
    });
  }

  private applyLanguage(lang: Language): void {
    const l: Language = lang === 'en' ? 'en' : 'ja';
    this.saveData.settings.language = l;
    document.documentElement.lang = l;
    document.title = `${t(l, 'gameBrand')} — ${t(l, 'gameTitle')}`;

    const setText = (id: string, text: string) => {
      const el = byId(id);
      if (el) el.textContent = text;
    };
    const setAria = (id: string, label: string, title?: string) => {
      const el = byId(id);
      if (!el) return;
      el.setAttribute('aria-label', label);
      if (title !== undefined) el.setAttribute('title', title);
    };
    const setLangSegState = (id: string, active: boolean) => {
      const el = byId(id);
      if (!el) return;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    };

    // Sync language toggle buttons (Title quick toggle + Settings modal JA/EN buttons)
    setText('btn-lang-quick', t(l, 'langQuickToggle'));
    setLangSegState('btn-lang-ja', l === 'ja');
    setLangSegState('btn-lang-en', l === 'en');

    // Loading & WebGL recovery
    setText('loading-label', t(l, 'loadingLabel'));
    setText('webgl-lost-title', t(l, 'webglLostTitle'));
    setText('webgl-lost-desc', t(l, 'webglLostDesc'));
    setText('btn-webgl-reload', t(l, 'webglReloadBtn'));

    // Title screen
    setText('title-brand', t(l, 'gameBrand'));
    setText('title-main', t(l, 'gameTitle'));
    setText('title-eyebrow', t(l, 'gameEyebrow'));
    setText('title-tagline', t(l, 'titleTagline'));
    setText('btn-start-new', t(l, 'btnStartNew'));
    setText('btn-continue', t(l, 'btnContinue'));
    setText('btn-daily', t(l, 'btnDaily'));
    setText('btn-create', t(l, 'btnCreate'));
    setText('btn-challenge-code', t(l, 'btnChallengeCode'));
    setText('btn-title-rta', t(l, 'btnRta'));
    setText('btn-title-collection', t(l, 'btnCollection'));
    setText('btn-how-to', t(l, 'titleHowToIcon'));
    setText('btn-exit-clean', t(l, 'cleanModeExit'));

    // Localized ARIA labels & titles for ALL HUD & dialog buttons
    setAria('game-canvas', t(l, 'ariaCanvas'));
    setAria('btn-lang-quick', t(l, 'ariaLangToggle'), t(l, 'settingLang'));
    setAria('btn-how-to', t(l, 'ariaHowTo'), t(l, 'btnHowTo'));
    setAria('btn-chapters', t(l, 'ariaChapters'), t(l, 'btnChapters'));
    setAria('btn-hint-top', t(l, 'ariaHint'), `${t(l, 'btnHint')} (H)`);
    setAria('btn-restart-stage', t(l, 'ariaRestart'), t(l, 'btnRestart'));
    setAria('btn-settings', t(l, 'ariaSettings'), t(l, 'btnSettings'));
    setAria('btn-mute', t(l, 'ariaMute'), t(l, 'btnMute'));
    setAria('btn-debug-toggle', t(l, 'ariaDebug'), `${t(l, 'btnDebug')} (Shift+D)`);
    setAria('btn-reset', t(l, 'ariaReset'), `${t(l, 'btnReset')} (R)`);
    setAria('btn-hint', t(l, 'ariaHint'), `${t(l, 'btnHint')} (H)`);
    setAria('btn-rot-left', t(l, 'ariaRotLeft'), t(l, 'ariaRotLeft'));
    setAria('btn-rot-right', t(l, 'ariaRotRight'), t(l, 'ariaRotRight'));
    setAria('btn-zoom-in', t(l, 'ariaZoomIn'), t(l, 'ariaZoomIn'));
    setAria('btn-zoom-out', t(l, 'ariaZoomOut'), t(l, 'ariaZoomOut'));
    setAria('btn-exit-clean', t(l, 'cleanModeExit'), t(l, 'cleanModeExit'));
    setAria('btn-loupe-corner', t(l, 'ariaLoupe'), `${t(l, 'btnLoupe')} (L)`);
    for (const closeId of [
      'btn-close-chapters',
      'btn-close-settings',
      'btn-close-howto',
      'btn-close-create',
      'btn-close-code',
      'btn-close-snapshot',
      'btn-close-crest',
      'btn-close-qa',
    ]) {
      setAria(closeId, t(l, 'ariaClose'), t(l, 'btnClose'));
    }

    // In-game HUD labels
    setText('lbl-reset', t(l, 'btnReset'));
    setText('lbl-hint', t(l, 'btnHint'));
    setText('lbl-loupe', t(l, 'btnLoupe'));
    setText('btn-rot-left', t(l, 'rotLeft'));
    setText('btn-rot-right', t(l, 'rotRight'));
    setText('btn-zoom-in', t(l, 'zoomIn'));
    setText('btn-zoom-out', t(l, 'zoomOut'));
    this.updateZoomReadout();
    this.gimmicks?.setLanguage(l);

    // Clear overlay & floating bars
    setText('btn-aha-replay', t(l, 'btnAhaReplay'));
    setText('btn-inspect', t(l, 'btnInspect'));
    setText('btn-snapshot', t(l, 'btnSnapshot'));
    setText('btn-share-sns', t(l, 'btnShareSns'));
    setText('inspect-text', t(l, 'inspectBanner'));
    setText('btn-inspect-reveal', t(l, 'btnRevealSlideshow'));
    setText('btn-inspect-chill', this.chillMode ? t(l, 'btnChillModeOn') : t(l, 'btnChillMode'));
    setText('btn-exit-inspect', t(l, 'btnExitInspect'));
    setText('collection-banner-text', t(l, 'collectionBanner'));
    const colToggleBtn = byId('btn-col-toggle');
    if (colToggleBtn) {
      colToggleBtn.textContent = this.collectionAligned
        ? t(l, 'collectionToggleScatter')
        : t(l, 'collectionToggleAlign');
    }
    setText('btn-col-chill', this.chillMode ? t(l, 'btnChillModeOn') : t(l, 'btnChillMode'));
    setText('btn-col-sound', t(l, 'collectionSoundTest'));
    setText('btn-col-exit', t(l, 'collectionExit'));
    setText('credits-thanks', t(l, 'creditsThanks'));
    setText('credits-remix', t(l, 'creditsRemix'));
    setText('btn-kaleido-exit', t(l, 'btnBackTitle'));

    // Detective Notebook modal
    setText('chapters-title', t(l, 'chaptersTitle'));
    setText('chapters-subtitle', t(l, 'chaptersSubtitle'));
    setText('tab-stages', t(l, 'tabStages'));
    setText('tab-collection', t(l, 'tabCollection'));
    setText('tab-achievements', t(l, 'tabAchievements'));
    setText('play-stats-title', t(l, 'statsTitle'));
    const clearedTotal = STAGES.filter((s) => this.saveData.records[s.id]?.cleared).length;
    const pct = Math.round((clearedTotal / STAGES.length) * 100);
    setText('notebook-rate-badge', t(l, 'collectionRate', { pct }));

    // Settings modal
    setText('settings-title', t(l, 'settingsTitle'));
    setText('settings-tab-controls', t(l, 'settingsTabControls'));
    setText('settings-tab-audio', t(l, 'settingsTabAudio'));
    setText('settings-tab-system', t(l, 'settingsTabSystem'));
    setText('lbl-setting-lang', t(l, 'settingLang'));
    setText('lbl-setting-sens', t(l, 'settingSensitivity'));
    setText('lbl-setting-invert', t(l, 'settingInvert'));
    setText('lbl-setting-bgmvol', t(l, 'settingBgmVol'));
    setText('lbl-setting-sfxvol', t(l, 'settingSfxVol'));
    setText('lbl-setting-ambient', t(l, 'settingAmbient'));
    setText('lbl-setting-ambvol', t(l, 'settingAmbientVol'));
    setText('lbl-setting-rain', t(l, 'settingRainyDay'));
    setText('lbl-setting-lighting', t(l, 'settingLighting'));
    setText('lbl-setting-ghost', t(l, 'settingGhostTrail'));
    setText('lbl-setting-assist', t(l, 'settingAssistBar'));
    setText('lbl-setting-clean', t(l, 'settingCleanMode'));
    setText('lbl-setting-lite', t(l, 'settingLiteMode'));
    setText('lbl-setting-reduce-motion', t(l, 'settingReduceMotion'));
    setText('lbl-setting-visual-audio', t(l, 'settingVisualAudioHint'));
    setText('lbl-setting-left-handed', t(l, 'settingLeftHanded'));
    setText('lbl-setting-debug', t(l, 'settingDebugMode'));
    setText('lbl-setting-reset', t(l, 'settingResetData'));
    setText('btn-reset-save', this.resetConfirmArmed ? t(l, 'settingResetConfirm') : t(l, 'settingResetData'));
    setText('btn-sens-low', t(l, 'sensLow'));
    setText('btn-sens-med', t(l, 'sensMed'));
    setText('btn-sens-high', t(l, 'sensHigh'));
    setText('btn-invert-off', t(l, 'toggleOff'));
    setText('btn-invert-on', t(l, 'toggleOn'));
    setText('btn-amb-off', t(l, 'toggleOff'));
    setText('btn-amb-on', t(l, 'toggleOn'));
    setText('btn-rain-off', t(l, 'toggleOff'));
    setText('btn-rain-on', t(l, 'toggleOn'));
    setText('btn-ghost-off', t(l, 'toggleOff'));
    setText('btn-ghost-on', t(l, 'toggleOn'));
    setText('btn-assist-off', t(l, 'toggleOff'));
    setText('btn-assist-on', t(l, 'toggleOn'));
    setText('btn-clean-off', t(l, 'toggleOff'));
    setText('btn-clean-on', t(l, 'toggleOn'));
    setText('btn-lite-off', t(l, 'toggleOff'));
    setText('btn-lite-on', t(l, 'toggleOn'));
    setText('btn-reduce-motion-off', t(l, 'toggleOff'));
    setText('btn-reduce-motion-on', t(l, 'toggleOn'));
    setText('btn-visual-audio-off', t(l, 'toggleOff'));
    setText('btn-visual-audio-on', t(l, 'toggleOn'));
    setText('btn-left-handed-off', t(l, 'toggleOff'));
    setText('btn-left-handed-on', t(l, 'toggleOn'));
    setText('btn-debug-off', t(l, 'toggleOff'));
    setText('btn-debug-on', t(l, 'toggleOn'));
    setAria('input-bgm-vol', t(l, 'settingBgmVol'));
    setAria('input-sfx-vol', t(l, 'settingSfxVol'));
    setAria('input-amb-vol', t(l, 'settingAmbientVol'));

    // How-to-Play modal
    setText('howto-title', t(l, 'howToTitle'));
    setText('howto-step1-title', t(l, 'howToStep1Title'));
    setText('howto-step1-desc', t(l, 'howToStep1Desc'));
    setText('howto-step2-title', t(l, 'howToStep2Title'));
    setText('howto-step2-desc', t(l, 'howToStep2Desc'));
    setText('howto-step3-title', t(l, 'howToStep3Title'));
    setText('howto-step3-desc', t(l, 'howToStep3Desc'));

    // Custom Create Studio modal
    setText('create-title', t(l, 'createTitle'));
    setText('create-subtitle', t(l, 'createSubtitle'));
    setText('create-tab-text', t(l, 'createTabText'));
    setText('create-tab-preset', t(l, 'createTabPreset'));
    setText('create-tab-image', t(l, 'createTabImage'));
    setText('create-tab-workshop', t(l, 'createTabWorkshop'));
    const customTextIn = byId<HTMLInputElement>('input-custom-text');
    if (customTextIn) customTextIn.placeholder = t(l, 'createTextPlaceholder');
    setText('create-text-hint', t(l, 'createTextHint'));
    setText('create-image-hint', t(l, 'createImageHint'));
    if (this.lastImageStatus) {
      setText('create-image-status', t(l, this.lastImageStatus.key, this.lastImageStatus.vars));
    }
    setText('lbl-create-creator', t(l, 'createCreatorLabel'));
    setText('lbl-create-note', t(l, 'createNoteLabel'));
    const creatorIn = byId<HTMLInputElement>('input-creator-name');
    if (creatorIn) creatorIn.placeholder = t(l, 'createCreatorPlaceholder');
    const noteIn = byId<HTMLInputElement>('input-clear-note');
    if (noteIn) noteIn.placeholder = t(l, 'createNotePlaceholder');
    setText('btn-create-test', t(l, 'createBtnTest'));
    setText('btn-copy-custom-code', t(l, 'createCopyCode'));
    setText('btn-copy-custom-url', t(l, 'createCopyUrl'));
    setText('btn-show-custom-qr', this.customQrVisible ? t(l, 'createHideQr') : t(l, 'createShowQr'));
    setText('custom-qr-caption', t(l, 'createQrCaption'));

    // Challenge Seed Code modal
    setText('code-title', t(l, 'codeInputTitle'));
    setText('code-subtitle', t(l, 'codeInputSubtitle'));
    const seedIn = byId<HTMLInputElement>('input-seed-code');
    if (seedIn) seedIn.placeholder = t(l, 'codeInputPlaceholder');
    setText('btn-play-seed', t(l, 'codeInputBtn'));

    // Achievement stamp toast (keep both label & title localized even when hidden)
    setText('stamp-toast-label', t(l, 'achievementUnlocked'));
    const achDef = ACHIEVEMENTS.find((a) => a.id === this.lastUnlockedAchievementId) ?? ACHIEVEMENTS[0];
    if (achDef) setText('stamp-toast-title', achDef.title[l]);

    // Active dynamic banners / toasts / status pill: always re-render from the
    // stored i18n spec so a language switch never leaves stale-language text,
    // even while a modal pauses the simulation loop.
    const flavorEl = byId('flavor-banner');
    if (flavorEl) {
      flavorEl.textContent = this.currentStage.flavorText[l];
    }
    const noticeEl = byId('notice-toast');
    if (noticeEl && this.activeNoticeSpec) {
      noticeEl.textContent = t(l, this.activeNoticeSpec.key, this.activeNoticeSpec.vars);
    }
    const statusEl = byId('status-pill');
    if (statusEl && this.activeStatusSpec) {
      statusEl.textContent = t(l, this.activeStatusSpec.key, this.activeStatusSpec.vars);
      statusEl.classList.toggle('focus-active', this.activeStatusSpec.focus);
    }
    setText('btn-lamp-off', t(l, 'btnLampOff'));
    const seedErrEl = byId('seed-code-error');
    if (seedErrEl?.classList.contains('visible')) {
      seedErrEl.textContent = t(l, 'statusInvalidSeed');
    }

    // Snapshot modal
    setText('snapshot-title', t(l, 'snapshotTitle'));
    const snapImg = byId<HTMLImageElement>('snapshot-preview-img');
    if (snapImg) snapImg.alt = t(l, 'snapshotTitle');
    setText('lbl-snapshot-ratio', t(l, 'snapshotRatioLabel'));
    setText('lbl-snapshot-filter', t(l, 'snapshotFilterLabel'));
    setText('btn-filter-standard', t(l, 'snapshotFilterStandard'));
    setText('btn-filter-sepia', t(l, 'snapshotFilterSepia'));
    setText('btn-filter-mono', t(l, 'snapshotFilterMono'));
    setText('btn-filter-cinema', t(l, 'snapshotFilterCinema'));
    setText('btn-snapshot-download', t(l, 'snapshotDownload'));
    if (byId('snapshot-modal')?.classList.contains('visible') && this.snapshotSourceCanvas) {
      this.renderSnapshotPreview();
    }

    // Ending banner & Secret Crest modal
    setText('ending-title', t(l, 'endingBannerTitle'));
    setText('ending-sub', t(l, 'endingBannerSub'));
    setText('crest-title', t(l, 'endingCrestTitle'));
    setText('crest-sub', t(l, 'endingCrestSub'));
    setText('btn-open-kaleidoscope', t(l, 'endingKaleidoscopeBtn'));

    // Re-render dynamic widgets & open panels immediately
    this.renderLightingButtons();
    this.renderPresetButtons();
    this.refreshStageHudText();
    if (this.stageState === 'CLEARED') {
      this.refreshClearOverlayLocale();
    } else {
      // Ensure hidden clear overlay placeholders also never retain stale language strings
      setText('clear-title', t(l, 'clearTitle'));
      setText('clear-time', t(l, 'clearTime', { sec: '0.0' }));
      setText('clear-stamp', t(l, 'stampGoldEye'));
      setText('next-stage-btn', t(l, 'btnNextStage'));
    }
    if (byId('chapters-modal')?.classList.contains('visible')) {
      this.renderNotebook();
    }
    if (byId('create-modal')?.classList.contains('visible') && this.createModeTab === 'workshop') {
      this.renderWorkshopList();
    }
    if (this.debugVisible) {
      this.updateDebugPanel();
    }
  }

  private updateZoomReadout(): void {
    const zr = byId('zoom-readout');
    if (!zr) return;
    const stage = this.currentStage;
    const l = this.lang;
    if (!stage.requireDistance || this.screen !== 'playing') {
      zr.textContent = t(l, 'zoomLabel');
      return;
    }
    zr.textContent =
      Math.abs(this.lastJudgment.distanceDiff) <= stage.distanceTolerance
        ? t(l, 'zoomOk')
        : this.lastJudgment.distanceDiff > 0
          ? t(l, 'zoomCloser')
          : t(l, 'zoomFarther');
  }

  private updateDebugPanel(): void {
    const dbg = byId('debug-panel');
    if (!dbg || !this.debugVisible) return;
    const stage = this.currentStage;
    const phase = this.currentPhase;
    const ang = this.controller.getAngles();
    const result = this.lastJudgment;
    dbg.innerHTML = [
      `<strong>[DEBUG]</strong> Stage ${stage.id} (P${this.currentPhaseIndex + 1}/${stage.phases.length}) | Lite:${this.saveData.settings.liteMode ? 'ON' : 'OFF'} | Lamp:${this.gimmicks?.isLampOn() ? 'ON' : 'OFF'}`,
      `Cam: Az ${ang.azimuthDeg.toFixed(1)}° / Pt ${ang.pitchDeg.toFixed(1)}° / D ${ang.distance.toFixed(2)}`,
      `Target: Az ${phase.targetAzimuthDeg.toFixed(1)}° / Pt ${phase.targetPitchDeg.toFixed(1)}° / D ${phase.targetDistance.toFixed(2)}`,
      `${t(this.lang, 'debugAngleRemaining')}: ${result.angleDeg.toFixed(2)}° | Vec: ${result.vectorDistance.toFixed(4)} | Up:${result.isUpValid ? 'OK' : 'NG'} | ${this.stageState}`,
    ].join('<br/>');
  }

  private refreshClearOverlayLocale(): void {
    const stage = this.currentStage;
    const l = this.lang;
    const starsEarned = this.computeStars(this.stageElapsedSec, this.usedHintThisStage);
    const allMainCleared = this.isSecretUnlocked();
    const mainStages = getMainStages();
    const rtaLastIdx = mainStages.length - 1;
    const isFinalMain = !stage.isSecret && !this.activeStageOverride && stage.id === mainStages[rtaLastIdx].id;

    const titleEl = byId('clear-title');
    if (titleEl) {
      if (this.rtaActive && this.currentStageIndex === rtaLastIdx) {
        titleEl.textContent = `${t(l, 'rtaFinishTitle')} (${this.formatDurationCompact(this.rtaElapsedSec, l)})`;
      } else if (this.testingCustomSpec) {
        titleEl.textContent = t(l, 'clearTitleCustomVerified');
      } else if (stage.isDaily) {
        titleEl.textContent = t(l, 'clearTitleDaily');
      } else if (allMainCleared && isFinalMain) {
        titleEl.textContent = t(l, 'clearTitleAll');
      } else {
        titleEl.textContent = t(l, 'clearTitle');
      }
    }
    const timeEl = byId('clear-time');
    if (timeEl) timeEl.textContent = t(l, 'clearTime', { sec: this.stageElapsedSec.toFixed(1) });
    const stampEl = byId('clear-stamp');
    if (stampEl) {
      stampEl.textContent = this.usedHintThisStage
        ? t(l, 'stampHint')
        : starsEarned === 3
          ? t(l, 'stampGoldEye')
          : t(l, 'stampPure');
    }
    const memoEl = byId('clear-memo');
    if (memoEl) memoEl.textContent = stage.detectiveMemo[l];
    const descEl = byId('clear-desc');
    if (descEl) descEl.textContent = stage.clearDesc[l];
    const cName = stage.customSpec?.creatorName ? sanitizeCreatorName(stage.customSpec.creatorName) : '';
    const byEl = byId('clear-creator-by');
    if (byEl && cName) byEl.textContent = t(l, 'clearCreatorBy', { name: cName });

    // Re-render daily comparison text if active
    const dailyCompareEl = byId('clear-daily-compare');
    if (dailyCompareEl) {
      if (this.lastDailyCompareState.type === 'compare') {
        const { yesterdaySec, diff } = this.lastDailyCompareState;
        const cmp =
          diff <= 0
            ? t(l, 'dailyFaster', { diff: Math.abs(diff).toFixed(1) })
            : t(l, 'dailySlower', { diff: diff.toFixed(1) });
        dailyCompareEl.textContent = `${t(l, 'dailyYesterday', { sec: yesterdaySec.toFixed(1) })} — ${cmp}`;
      } else if (this.lastDailyCompareState.type === 'noYesterday') {
        dailyCompareEl.textContent = t(l, 'dailyNoYesterday');
      }
    }

    // Re-render next stage CTA button text
    const nextBtn = byId<HTMLButtonElement>('next-stage-btn');
    if (nextBtn) {
      if (this.activeStageOverride || (this.rtaActive && this.currentStageIndex >= rtaLastIdx)) {
        nextBtn.textContent = t(l, 'btnBackTitle');
      } else if (isFinalMain && allMainCleared) {
        nextBtn.textContent = t(l, 'btnEndingCrest');
      } else {
        const nextIdx = this.currentStageIndex + 1;
        if (nextIdx < STAGES.length) {
          const nextSt = STAGES[nextIdx];
          if (nextSt.isSecret && allMainCleared) {
            nextBtn.textContent = t(l, 'btnPlaySecret');
          } else if (!nextSt.isSecret) {
            nextBtn.textContent = t(l, 'btnNextStage');
          } else {
            nextBtn.textContent = t(l, 'btnReplayAll');
          }
        } else {
          nextBtn.textContent = t(l, 'btnReplayAll');
        }
      }
    }
  }

  private refreshStageHudText(): void {
    const stage = this.currentStage;
    const l = this.lang;
    const mainStages = getMainStages();
    const prog = byId('stage-progress-text');
    if (prog) {
      if (stage.isDaily) {
        prog.textContent = t(l, 'stageProgressDaily');
      } else if (stage.isCustom) {
        prog.textContent = t(l, 'stageProgressCustom');
      } else if (stage.isSecret) {
        prog.textContent = t(l, 'stageProgressSecret');
      } else {
        const mainPos = mainStages.findIndex((s) => s.id === stage.id) + 1;
        prog.textContent = t(l, 'stageProgressMain', {
          n: Math.max(1, mainPos),
          total: mainStages.length,
        });
      }
    }
    const titleEl = byId('stage-title-text');
    if (titleEl) titleEl.textContent = stage.title[l];

    const phaseBadge = byId('phase-sub-badge');
    if (phaseBadge) {
      if (stage.phases.length > 1) {
        phaseBadge.classList.add('visible');
        phaseBadge.textContent = `${t(l, 'phaseBadge', {
          cur: this.currentPhaseIndex + 1,
          total: stage.phases.length,
        })} — ${this.currentPhase.label[l]}`;
      } else {
        phaseBadge.classList.remove('visible');
        phaseBadge.textContent = t(l, 'phaseBadge', { cur: 1, total: 1 });
      }
    }
  }

  // =========================================================================
  // MODAL MANAGEMENT (Focus Trap + Browser Back Button + Camera Isolation)
  // =========================================================================
  private getVisibleModalFocusables(modalEl: HTMLElement): HTMLElement[] {
    const candidates = Array.from(
      modalEl.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
      )
    );
    return candidates.filter((el) => {
      if (el.offsetParent === null) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
  }

  private openModal(modalId: string): void {
    const el = byId(modalId);
    if (!el) return;
    const wasAnotherOpen = Boolean(this.openModalEl && this.openModalEl !== el);
    if (wasAnotherOpen && this.openModalEl) {
      this.openModalEl.classList.remove('visible');
    } else if (!this.openModalEl) {
      this.lastFocusedBeforeModal = document.activeElement as HTMLElement | null;
    }
    this.openModalEl = el;
    el.classList.add('visible');
    this.controller.setInputLocked(true);

    // Push subtle history state so browser Back closes the modal instead of leaving the page
    try {
      if (wasAnotherOpen && window.history.state?.pfModal) {
        window.history.replaceState({ pfModal: modalId }, '');
      } else if (!wasAnotherOpen) {
        window.history.pushState({ pfModal: modalId }, '');
      }
    } catch {
      // Ignore in restricted iframes
    }

    const focusables = this.getVisibleModalFocusables(el);
    focusables[0]?.focus();
  }

  private closeOpenModal(fromPopState = false): void {
    if (!this.openModalEl) return;
    const closedModalId = this.openModalEl.id;
    this.openModalEl.classList.remove('visible');
    this.openModalEl = null;
    this.resetConfirmArmed = false;

    if (
      this.screen === 'playing' &&
      (this.stageState === 'PLAYING' ||
        this.stageState === 'CHECKING' ||
        this.stageState === 'INSPECTION' ||
        this.stageState === 'COLLECTION_VIEW')
    ) {
      this.controller.setInputLocked(false);
    }

    if (!fromPopState) {
      try {
        if (window.history.state?.pfModal) {
          window.history.back();
        }
      } catch {
        // Ignore
      }
    }
    if (this.lastFocusedBeforeModal && document.contains(this.lastFocusedBeforeModal)) {
      this.lastFocusedBeforeModal.focus();
    }
    this.lastFocusedBeforeModal = null;

    // Crest modal opened from the Stage 6 clear card: closing it proceeds to
    // the first secret stage (the kaleidoscope button clears the flag first).
    if (closedModalId === 'crest-modal' && this.crestPendingSecret) {
      this.crestPendingSecret = false;
      const secretIdx = STAGES.findIndex((s) => s.isSecret);
      if (secretIdx >= 0 && this.isSecretUnlocked() && this.stageState === 'CLEARED') {
        this.transitionToStage(secretIdx);
      }
    }
  }

  private handlePopState(): void {
    if (this.openModalEl) {
      this.closeOpenModal(true);
    }
  }

  private bindUiControls(): void {
    // WebGL Reload
    byId('btn-webgl-reload')?.addEventListener('click', () => {
      window.location.reload();
    });

    // Title Screen 4 Primary Buttons
    byId('btn-start-new')?.addEventListener('click', () => {
      if (!this.ready) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.rtaActive = false;
      this.startNewGame(0);
    });

    byId('btn-continue')?.addEventListener('click', () => {
      if (!this.ready) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.rtaActive = false;
      const idx = THREE.MathUtils.clamp(this.saveData.lastPlayedStageIndex, 0, STAGES.length - 1);
      const st = STAGES[idx];
      const safeIdx = st?.isSecret && !this.isSecretUnlocked() ? 0 : idx;
      this.startNewGame(safeIdx);
    });

    byId('btn-daily')?.addEventListener('click', () => {
      if (!this.ready) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.rtaActive = false;
      const dailyStage = buildDailyStageConfig(getTodayDateString());
      this.launchStageOverride(dailyStage);
    });

    byId('btn-create')?.addEventListener('click', () => {
      if (!this.ready) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openModal('create-modal');
    });

    byId('btn-challenge-code')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openModal('code-modal');
    });

    byId('btn-title-rta')?.addEventListener('click', () => {
      if (!this.ready) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.rtaActive = true;
      this.rtaElapsedSec = 0;
      byId('rta-badge')?.classList.add('visible');
      this.startNewGame(0);
    });

    byId('btn-title-collection')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openNotebook('collection');
    });

    byId('btn-lang-quick')?.addEventListener('click', () => {
      this.audio.unlock();
      this.updateSetting({ language: this.lang === 'ja' ? 'en' : 'ja' });
    });

    byId('btn-how-to')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openModal('howto-modal');
    });

    byId('btn-qa-open')?.addEventListener('click', () => {
      this.openModal('qa-modal');
    });

    // Clean Mode Exit
    byId('btn-exit-clean')?.addEventListener('click', () => {
      this.updateSetting({ cleanMode: false });
    });

    // HUD Controls
    byId('btn-chapters')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openNotebook('stages');
    });

    byId('btn-hint-top')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.triggerHint();
    });

    byId('btn-restart-stage')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('reset');
      this.saveData.stats.retryCount += 1;
      void persistSaveData(this.saveData);
      this.restartCurrentStage();
    });

    byId('btn-settings')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.openModal('settings-modal');
    });

    byId('btn-mute')?.addEventListener('click', () => {
      this.audio.unlock();
      this.updateSetting({ muted: !this.saveData.settings.muted });
    });

    byId('btn-debug-toggle')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.toggleDebug();
    });

    byId('btn-reset')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('reset');
      this.holdTimer = 0;
      this.setLoupeActive(false);
      this.controller.resetToInitial(this.currentStage);
      this.gimmicks?.resetAll();
      this.showNoticeKey('gimmickResetDone', undefined, 1800);
    });

    byId('btn-loupe-corner')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setLoupeActive(!this.loupeActive);
    });

    byId('btn-hint')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.triggerHint();
    });

    byId('btn-rot-left')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('tick', 0.8);
      this.controller.nudgeAzimuth(-9);
    });

    byId('btn-rot-right')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('tick', 0.8);
      this.controller.nudgeAzimuth(9);
    });

    byId('btn-zoom-in')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('tick', 0.75);
      this.controller.nudgeDistance(-0.22);
    });

    byId('btn-zoom-out')?.addEventListener('click', () => {
      if (!this.canPlayerManipulate()) return;
      this.audio.unlock();
      this.audio.playSfx('tick', 0.75);
      this.controller.nudgeDistance(0.22);
    });

    // Modal Close Buttons & Backdrop Clicks
    const modalPairs: [string, string][] = [
      ['chapters-modal', 'btn-close-chapters'],
      ['settings-modal', 'btn-close-settings'],
      ['howto-modal', 'btn-close-howto'],
      ['create-modal', 'btn-close-create'],
      ['code-modal', 'btn-close-code'],
      ['snapshot-modal', 'btn-close-snapshot'],
      ['crest-modal', 'btn-close-crest'],
      ['qa-modal', 'btn-close-qa'],
    ];
    for (const [mId, btnId] of modalPairs) {
      byId(btnId)?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.playSfx('ui');
        this.closeOpenModal();
      });
      byId(mId)?.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      byId(mId)?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target === byId(mId)) {
          this.closeOpenModal();
        }
      });
    }

    // Notebook Tabs
    byId('tab-stages')?.addEventListener('click', () => this.switchNotebookTab('stages'));
    byId('tab-collection')?.addEventListener('click', () => this.switchNotebookTab('collection'));
    byId('tab-achievements')?.addEventListener('click', () => this.switchNotebookTab('achievements'));

    // Settings Modal Tabs
    byId('settings-tab-controls')?.addEventListener('click', () => this.switchSettingsTab('controls'));
    byId('settings-tab-audio')?.addEventListener('click', () => this.switchSettingsTab('audio'));
    byId('settings-tab-system')?.addEventListener('click', () => this.switchSettingsTab('system'));

    // Settings Controls
    byId('btn-lang-ja')?.addEventListener('click', () => this.updateSetting({ language: 'ja' }));
    byId('btn-lang-en')?.addEventListener('click', () => this.updateSetting({ language: 'en' }));
    byId('btn-sens-low')?.addEventListener('click', () => this.updateSetting({ sensitivity: 'low' }));
    byId('btn-sens-med')?.addEventListener('click', () => this.updateSetting({ sensitivity: 'medium' }));
    byId('btn-sens-high')?.addEventListener('click', () => this.updateSetting({ sensitivity: 'high' }));
    byId('btn-invert-off')?.addEventListener('click', () => this.updateSetting({ invertRotation: false }));
    byId('btn-invert-on')?.addEventListener('click', () => this.updateSetting({ invertRotation: true }));
    byId('btn-amb-off')?.addEventListener('click', () => this.updateSetting({ ambientEnabled: false }));
    byId('btn-amb-on')?.addEventListener('click', () => this.updateSetting({ ambientEnabled: true }));
    byId('btn-rain-off')?.addEventListener('click', () => this.updateSetting({ rainyDay: false }));
    byId('btn-rain-on')?.addEventListener('click', () => this.updateSetting({ rainyDay: true }));
    byId('btn-ghost-off')?.addEventListener('click', () => this.updateSetting({ ghostEnabled: false }));
    byId('btn-ghost-on')?.addEventListener('click', () => this.updateSetting({ ghostEnabled: true }));
    byId('btn-assist-off')?.addEventListener('click', () => this.updateSetting({ assistVisible: false }));
    byId('btn-assist-on')?.addEventListener('click', () => this.updateSetting({ assistVisible: true }));
    byId('btn-clean-off')?.addEventListener('click', () => this.updateSetting({ cleanMode: false }));
    byId('btn-clean-on')?.addEventListener('click', () => this.updateSetting({ cleanMode: true }));
    byId('btn-lite-off')?.addEventListener('click', () => this.updateSetting({ liteMode: false }));
    byId('btn-lite-on')?.addEventListener('click', () => this.updateSetting({ liteMode: true }));
    byId('btn-reduce-motion-off')?.addEventListener('click', () => this.updateSetting({ reduceMotion: false }));
    byId('btn-reduce-motion-on')?.addEventListener('click', () => this.updateSetting({ reduceMotion: true }));
    byId('btn-visual-audio-off')?.addEventListener('click', () => this.updateSetting({ visualAudioHint: false }));
    byId('btn-visual-audio-on')?.addEventListener('click', () => this.updateSetting({ visualAudioHint: true }));
    byId('btn-left-handed-off')?.addEventListener('click', () => this.updateSetting({ leftHandedLayout: false }));
    byId('btn-left-handed-on')?.addEventListener('click', () => this.updateSetting({ leftHandedLayout: true }));
    byId('btn-debug-off')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setDebugVisible(false);
    });
    byId('btn-debug-on')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setDebugVisible(true);
    });

    byId<HTMLInputElement>('input-bgm-vol')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.updateSetting({ bgmVolume: val }, false);
    });
    byId<HTMLInputElement>('input-sfx-vol')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.updateSetting({ sfxVolume: val }, false);
    });
    byId<HTMLInputElement>('input-amb-vol')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.updateSetting({ ambientVolume: val }, false);
    });

    // Two-step safe save reset (no browser confirm dialog)
    byId('btn-reset-save')?.addEventListener('click', async () => {
      try {
        this.audio.unlock();
        if (!this.resetConfirmArmed) {
          this.resetConfirmArmed = true;
          const btn = byId('btn-reset-save');
          if (btn) btn.textContent = t(this.lang, 'settingResetConfirm');
          this.audio.playSfx('ui');
          return;
        }
        this.resetConfirmArmed = false;
        this.saveData = await resetSaveData();
        this.applySettings();
        this.applyLanguage(this.lang);
        this.syncDeskProgression();
        this.refreshTitleButtons();
        this.showNoticeKey('settingResetDone');
        this.closeOpenModal();
      } catch {
        this.resetConfirmArmed = false;
      }
    });

    // Custom Create Studio Tabs & Upload
    byId('create-tab-text')?.addEventListener('click', () => this.switchCreateTab('text'));
    byId('create-tab-preset')?.addEventListener('click', () => this.switchCreateTab('preset'));
    byId('create-tab-image')?.addEventListener('click', () => this.switchCreateTab('image'));
    byId('create-tab-workshop')?.addEventListener('click', () => this.switchCreateTab('workshop'));

    byId<HTMLInputElement>('input-custom-text')?.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      el.value = sanitizeCustomText(el.value);
    });

    byId<HTMLInputElement>('input-custom-image')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      const statusEl = byId('create-image-status');
      if (!file) return;
      const reader = new FileReader();
      reader.onerror = () => {
        this.pendingImageSpec = null;
        this.lastImageStatus = { key: 'createImageFailed' };
        if (statusEl) statusEl.textContent = t(this.lang, 'createImageFailed');
      };
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => {
          this.pendingImageSpec = null;
          this.lastImageStatus = { key: 'createImageFailed' };
          if (statusEl) statusEl.textContent = t(this.lang, 'createImageFailed');
        };
        img.onload = () => {
          const spec = buildImageCustomSpecFromCanvas(img);
          if (spec) {
            this.pendingImageSpec = spec;
            this.lastImageStatus = { key: 'createImageSliced', vars: { count: spec.cells.length } };
            if (statusEl) {
              statusEl.textContent = t(this.lang, 'createImageSliced', { count: spec.cells.length });
            }
          } else {
            this.pendingImageSpec = null;
            this.lastImageStatus = { key: 'createImageFailed' };
            if (statusEl) statusEl.textContent = t(this.lang, 'createImageFailed');
          }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

    byId('btn-create-test')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSfx('ui');
      let spec: CustomPuzzleSpec;
      if (this.createModeTab === 'text') {
        const val = byId<HTMLInputElement>('input-custom-text')?.value ?? 'KEY';
        spec = buildTextCustomSpec(val);
      } else if (this.createModeTab === 'preset') {
        spec = buildPresetCustomSpec(this.selectedPreset);
      } else {
        spec = this.pendingImageSpec ?? buildPresetCustomSpec('star');
      }
      const creatorName = sanitizeCreatorName(byId<HTMLInputElement>('input-creator-name')?.value ?? '');
      const clearNote = sanitizeClearNote(byId<HTMLInputElement>('input-clear-note')?.value ?? '');
      if (creatorName) spec.creatorName = creatorName;
      if (clearNote) spec.clearNote = clearNote;
      this.saveSpecToWorkshop(spec);
      this.closeOpenModal();
      this.launchCustomStage(spec, true);
    });

    // Challenge Seed Code
    byId('btn-play-seed')?.addEventListener('click', () => {
      this.audio.unlock();
      const input = byId<HTMLInputElement>('input-seed-code');
      const raw = input?.value ?? '';
      const spec = decodeSeedCode(raw);
      if (spec) {
        const errEl = byId('seed-code-error');
        if (errEl) {
          errEl.classList.remove('visible');
          errEl.textContent = '';
        }
        this.closeOpenModal();
        this.audio.playSfx('ui');
        this.launchCustomStage(spec, false);
      } else {
        // Invalid code: show an error and let the player fix the input.
        // Do not close the modal and do not move to any stage.
        const errEl = byId('seed-code-error');
        if (errEl) {
          errEl.textContent = t(this.lang, 'statusInvalidSeed');
          errEl.classList.add('visible');
        }
        this.audio.playSfx('tick', 0.7);
        input?.focus();
        input?.select();
      }
    });

    // Clear Card Actions
    byId('btn-aha-replay')?.addEventListener('click', () => {
      if (this.stageState !== 'CLEARED' || this.ahaReplayActive) return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.startAhaReplay();
    });

    byId('btn-inspect')?.addEventListener('click', () => {
      if (this.stageState !== 'CLEARED') return;
      this.audio.playSfx('ui');
      this.enterInspectionMode();
    });

    byId('btn-inspect-reveal')?.addEventListener('click', () => {
      if (this.stageState !== 'INSPECTION') return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.startRevealSlideshow();
    });

    byId('btn-inspect-chill')?.addEventListener('click', () => {
      if (this.stageState !== 'INSPECTION') return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setChillMode(!this.chillMode);
    });

    byId('btn-exit-inspect')?.addEventListener('click', () => {
      if (this.stageState !== 'INSPECTION') return;
      this.audio.playSfx('ui');
      this.exitInspectionMode();
    });

    byId('btn-snapshot')?.addEventListener('click', () => {
      this.audio.playSfx('ui');
      this.captureCommemorativeSnapshot();
    });

    // Photo Studio Aspect Ratio & Color Tone Controls
    const bindRatio = (id: string, ratio: '16:9' | '1:1' | '9:16') => {
      byId(id)?.addEventListener('click', () => {
        this.audio.playSfx('ui');
        this.snapshotRatio = ratio;
        this.syncSnapshotControlButtons();
        this.renderSnapshotPreview();
      });
    };
    bindRatio('btn-ratio-16-9', '16:9');
    bindRatio('btn-ratio-1-1', '1:1');
    bindRatio('btn-ratio-9-16', '9:16');

    const bindFilter = (id: string, filter: 'standard' | 'sepia' | 'mono' | 'cinema') => {
      byId(id)?.addEventListener('click', () => {
        this.audio.playSfx('ui');
        this.snapshotFilter = filter;
        this.syncSnapshotControlButtons();
        this.renderSnapshotPreview();
      });
    };
    bindFilter('btn-filter-standard', 'standard');
    bindFilter('btn-filter-sepia', 'sepia');
    bindFilter('btn-filter-mono', 'mono');
    bindFilter('btn-filter-cinema', 'cinema');

    byId('btn-snapshot-download')?.addEventListener('click', () => {
      if (!this.snapshotDataUrl) return;
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = this.snapshotDataUrl;
      a.download = `perspective_diorama_stage${this.currentStage.id}_${ymd}.png`;
      a.click();
    });

    byId('btn-share-sns')?.addEventListener('click', () => {
      this.audio.playSfx('ui');
      const st = this.currentStage;
      const stars = '★'.repeat(this.computeStars(this.stageElapsedSec, this.usedHintThisStage));
      const shareText = t(this.lang, 'snsShareText', {
        title: st.title[this.lang],
        sec: this.stageElapsedSec.toFixed(1),
        stars,
      });
      this.copyTextToClipboard(shareText);
    });

    byId('btn-copy-custom-code')?.addEventListener('click', () => {
      const code = byId('clear-custom-code')?.textContent ?? '';
      if (code) this.copyTextToClipboard(code);
    });

    byId('btn-copy-custom-url')?.addEventListener('click', () => {
      const url = this.getActiveCustomShareUrl();
      if (url) this.copyTextToClipboard(url);
    });

    byId('btn-show-custom-qr')?.addEventListener('click', () => {
      this.audio.playSfx('ui');
      this.toggleCustomQrDisplay();
    });

    // Collection 3D Controls
    byId('btn-col-toggle')?.addEventListener('click', () => {
      if (this.stageState !== 'COLLECTION_VIEW') return;
      this.audio.playSfx('ui');
      this.collectionAligned = !this.collectionAligned;
      this.controller.setCollectionViewAngle(this.collectionAligned, this.currentPhase);
      const btn = byId('btn-col-toggle');
      if (btn) {
        btn.textContent = this.collectionAligned
          ? t(this.lang, 'collectionToggleScatter')
          : t(this.lang, 'collectionToggleAlign');
      }
    });

    byId('btn-col-chill')?.addEventListener('click', () => {
      if (this.stageState !== 'COLLECTION_VIEW') return;
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setChillMode(!this.chillMode);
    });

    byId('btn-col-sound')?.addEventListener('click', () => {
      this.audio.playSoundTestPreview(this.currentStage.bgmRootHz ?? 220);
    });

    byId('btn-col-exit')?.addEventListener('click', () => {
      this.audio.playSfx('ui');
      this.exitCollection3dView();
    });

    // Ending Crest -> Kaleidoscope Credits
    byId('btn-open-kaleidoscope')?.addEventListener('click', () => {
      this.audio.playSfx('endingFanfare', 0.9);
      this.crestPendingSecret = false;
      this.closeOpenModal();
      this.enterKaleidoscopeCredits();
    });

    byId('btn-kaleido-exit')?.addEventListener('click', () => {
      this.audio.playSfx('ui');
      this.returnToTitle();
    });

    // Next Stage Button
    byId('next-stage-btn')?.addEventListener('click', () => {
      if (this.nextButtonLocked || this.stageState !== 'CLEARED') return;
      this.nextButtonLocked = true;
      const btn = byId<HTMLButtonElement>('next-stage-btn');
      if (btn) btn.disabled = true;
      this.audio.unlock();
      this.audio.playSfx('ui');

      // Daily / Custom -> Return to Title
      if (this.activeStageOverride) {
        this.returnToTitle();
        return;
      }

      // RTA mode: run through all main stages (Stages 1..6)
      if (this.rtaActive) {
        const mainCount = getMainStages().length;
        const nextIdx = this.currentStageIndex + 1;
        if (nextIdx < mainCount) {
          this.transitionToStage(nextIdx);
          return;
        }
        this.rtaActive = false;
        byId('rta-badge')?.classList.remove('visible');
        this.returnToTitle();
        return;
      }

      const mainStages = getMainStages();
      const isFinalMain = this.currentStage.id === mainStages[mainStages.length - 1].id;
      // NOTE: confirmStageClear() sets endingActive=true for the celebration, so
      // it must NOT gate the crest modal (that made the crest unreachable).
      if (isFinalMain && this.isSecretUnlocked()) {
        this.nextButtonLocked = false;
        if (btn) btn.disabled = false;
        this.crestPendingSecret = true;
        this.openModal('crest-modal');
        return;
      }

      const nextIndex = this.currentStageIndex + 1;
      if (nextIndex < STAGES.length) {
        const nextStage = STAGES[nextIndex];
        if (!nextStage.isSecret || this.isSecretUnlocked()) {
          this.transitionToStage(nextIndex);
          return;
        }
      }
      this.nextButtonLocked = false;
      if (btn) btn.disabled = false;
      this.openNotebook('stages');
    });

    // Lamp-off rescue button (Stage 2 etc.: aligned angle + lamp still on)
    byId('btn-lamp-off')?.addEventListener('click', () => {
      if (!this.gimmicks?.isLampOn()) return;
      this.audio.unlock();
      this.gimmicks.toggleLamp();
      byId('btn-lamp-off')?.classList.remove('visible');
    });

    // QA Menu Buttons
    byId('btn-qa-unlock-all')?.addEventListener('click', () => {
      for (const s of STAGES) {
        this.saveData.records[s.id] = {
          cleared: true,
          bestTimeSec: 11.4,
          usedHint: false,
          stars: 3,
          bonusStarFound: true,
        };
      }
      this.syncDeskProgression();
      this.refreshTitleButtons();
      this.renderLightingButtons();
      void persistSaveData(this.saveData);
      this.showNotice('QA: All stages unlocked');
      this.closeOpenModal();
    });

    byId('btn-qa-ending')?.addEventListener('click', () => {
      this.crestPendingSecret = false;
      this.closeOpenModal();
      this.openModal('crest-modal');
    });

    byId('btn-qa-kaleido')?.addEventListener('click', () => {
      this.closeOpenModal();
      this.enterKaleidoscopeCredits();
    });

    byId('btn-qa-ctx-lost')?.addEventListener('click', () => {
      this.closeOpenModal();
      this.handleContextLost(new Event('webglcontextlost'));
      if (this.qaCtxRestoreTimeout !== null) {
        window.clearTimeout(this.qaCtxRestoreTimeout);
      }
      this.qaCtxRestoreTimeout = window.setTimeout(() => {
        this.qaCtxRestoreTimeout = null;
        if (!this.disposed) this.handleContextRestored();
      }, 1800);
    });
  }

  private buildQaButtons(): void {
    const grid = byId('qa-stage-buttons');
    if (!grid) return;
    grid.innerHTML = '';
    STAGES.forEach((s, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'assist-btn';
      b.textContent = s.isSecret ? `Secret ${s.id}` : `Stage ${s.id}`;
      b.addEventListener('click', () => {
        this.closeOpenModal();
        this.startNewGame(idx);
      });
      grid.appendChild(b);
    });
  }

  private renderPresetButtons(): void {
    const grid = byId('preset-btn-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const icons: Record<PresetShapeId, string> = { heart: '♥', star: '★', cat: '🐱', crown: '👑' };
    (['heart', 'star', 'cat', 'crown'] as PresetShapeId[]).forEach((id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      if (this.selectedPreset === id) btn.classList.add('active');
      btn.textContent = `${icons[id]} ${PRESET_SHAPE_LABELS[id][this.lang]}`;
      btn.addEventListener('click', () => {
        this.selectedPreset = id;
        this.audio.playSfx('ui');
        this.renderPresetButtons();
      });
      grid.appendChild(btn);
    });
  }

  private switchSettingsTab(tab: 'controls' | 'audio' | 'system'): void {
    this.settingsTab = tab;
    this.audio.playSfx('ui');
    const pairs: ['controls' | 'audio' | 'system', string, string][] = [
      ['controls', 'settings-tab-controls', 'settings-pane-controls'],
      ['audio', 'settings-tab-audio', 'settings-pane-audio'],
      ['system', 'settings-tab-system', 'settings-pane-system'],
    ];
    for (const [key, btnId, paneId] of pairs) {
      const active = key === tab;
      const btn = byId(btnId);
      if (btn) {
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      }
      const pane = byId(paneId);
      if (pane) pane.style.display = active ? 'block' : 'none';
    }
  }

  private switchCreateTab(tab: 'text' | 'preset' | 'image' | 'workshop'): void {
    this.createModeTab = tab;
    this.audio.playSfx('ui');
    byId('create-tab-text')?.classList.toggle('active', tab === 'text');
    byId('create-tab-preset')?.classList.toggle('active', tab === 'preset');
    byId('create-tab-image')?.classList.toggle('active', tab === 'image');
    byId('create-tab-workshop')?.classList.toggle('active', tab === 'workshop');
    const pText = byId('create-pane-text');
    const pPreset = byId('create-pane-preset');
    const pImg = byId('create-pane-image');
    const pWork = byId('create-pane-workshop');
    const metaFields = byId('create-meta-fields');
    const footerActions = byId('create-footer-actions');
    if (pText) pText.style.display = tab === 'text' ? 'block' : 'none';
    if (pPreset) pPreset.style.display = tab === 'preset' ? 'block' : 'none';
    if (pImg) pImg.style.display = tab === 'image' ? 'block' : 'none';
    if (pWork) pWork.style.display = tab === 'workshop' ? 'block' : 'none';
    const isWorkshop = tab === 'workshop';
    if (metaFields) metaFields.style.display = isWorkshop ? 'none' : 'grid';
    if (footerActions) footerActions.style.display = isWorkshop ? 'none' : 'flex';
    if (isWorkshop) {
      this.renderWorkshopList();
    }
  }

  private saveSpecToWorkshop(spec: CustomPuzzleSpec): void {
    if (spec.mode === 'image') return; // Image uploads aren't seed-reconstructible across reloads
    const seedCode = encodeSeedCode(spec);
    const item: WorkshopItem = {
      id: `${spec.mode}_${spec.label}_${seedCode}`,
      mode: spec.mode,
      label: spec.label,
      text: spec.text,
      preset: spec.preset,
      seedCode,
      creatorName: spec.creatorName,
      clearNote: spec.clearNote,
      updatedAt: Date.now(),
    };
    upsertWorkshopItem(item);
    if (this.createModeTab === 'workshop') {
      this.renderWorkshopList();
    }
  }

  private renderWorkshopList(): void {
    const listEl = byId('workshop-list');
    if (!listEl) return;
    const l = this.lang;
    const items = loadWorkshopItems();
    listEl.innerHTML = '';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'workshop-empty';
      empty.textContent = t(l, 'workshopEmpty');
      listEl.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'workshop-item';

      const head = document.createElement('div');
      head.className = 'workshop-item-head';
      const title = document.createElement('span');
      title.className = 'workshop-item-title';
      title.textContent = item.label;
      const code = document.createElement('span');
      code.className = 'workshop-item-code';
      code.textContent = item.seedCode;
      head.append(title, code);
      card.appendChild(head);

      if (item.creatorName || item.clearNote) {
        const meta = document.createElement('div');
        meta.className = 'workshop-item-meta';
        const parts: string[] = [];
        if (item.creatorName) parts.push(t(l, 'clearCreatorBy', { name: item.creatorName }));
        if (item.clearNote) parts.push(t(l, 'quotedText', { text: item.clearNote }));
        meta.textContent = parts.join(' / ');
        card.appendChild(meta);
      }

      const actions = document.createElement('div');
      actions.className = 'workshop-item-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'assist-btn hint-accent';
      playBtn.textContent = t(l, 'workshopPlay');
      playBtn.addEventListener('click', () => {
        const spec = decodeSeedCode(item.seedCode);
        if (!spec) return;
        spec.creatorName = item.creatorName;
        spec.clearNote = item.clearNote;
        this.audio.playSfx('ui');
        this.closeOpenModal();
        this.launchCustomStage(spec, true);
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'assist-btn';
      editBtn.textContent = t(l, 'workshopEdit');
      editBtn.addEventListener('click', () => {
        const creatorIn = byId<HTMLInputElement>('input-creator-name');
        const noteIn = byId<HTMLInputElement>('input-clear-note');
        if (creatorIn) creatorIn.value = item.creatorName ?? '';
        if (noteIn) noteIn.value = item.clearNote ?? '';
        if (item.mode === 'preset' && item.preset) {
          this.selectedPreset = item.preset;
          this.renderPresetButtons();
          this.switchCreateTab('preset');
        } else {
          const textIn = byId<HTMLInputElement>('input-custom-text');
          if (textIn) textIn.value = item.text ?? item.label;
          this.switchCreateTab('text');
        }
      });

      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'assist-btn';
      shareBtn.textContent = t(l, 'workshopShare');
      shareBtn.addEventListener('click', () => {
        const spec = decodeSeedCode(item.seedCode);
        if (!spec) return;
        spec.creatorName = item.creatorName;
        spec.clearNote = item.clearNote;
        const base = `${window.location.origin}${window.location.pathname}`;
        this.copyTextToClipboard(buildCustomShareUrl(base, spec));
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'assist-btn';
      delBtn.textContent = t(l, 'workshopDelete');
      delBtn.addEventListener('click', () => {
        this.audio.playSfx('ui');
        deleteWorkshopItem(item.id);
        this.renderWorkshopList();
      });

      actions.append(playBtn, editBtn, shareBtn, delBtn);
      card.appendChild(actions);
      listEl.appendChild(card);
    }
  }

  private getActiveCustomShareUrl(): string {
    const base = `${window.location.origin}${window.location.pathname}`;
    if (this.testingCustomSpec) {
      return buildCustomShareUrl(base, this.testingCustomSpec);
    }
    const code = byId('clear-custom-code')?.textContent ?? '';
    if (!code) return '';
    return `${base}?s=${encodeURIComponent(code)}`;
  }

  private toggleCustomQrDisplay(): void {
    const wrap = byId('custom-qr-wrap');
    const svgHolder = byId('custom-qr-svg');
    const btn = byId('btn-show-custom-qr');
    if (!wrap || !svgHolder) return;

    this.customQrVisible = !this.customQrVisible;
    if (this.customQrVisible) {
      const url = this.getActiveCustomShareUrl();
      const svg = url ? generateQrSvg(url) : null;
      if (svg) {
        svgHolder.innerHTML = svg;
        wrap.classList.add('visible');
      } else {
        this.customQrVisible = false;
        wrap.classList.remove('visible');
        this.showNoticeKey('createQrTooLong', undefined, 2600);
      }
    } else {
      wrap.classList.remove('visible');
    }
    if (btn) {
      btn.textContent = this.customQrVisible ? t(this.lang, 'createHideQr') : t(this.lang, 'createShowQr');
    }
  }

  private updateSetting(patch: Partial<SaveData['settings']>, playSound = true): void {
    this.audio.unlock();
    this.saveData.settings = { ...this.saveData.settings, ...patch };
    this.applySettings();
    if ('language' in patch && patch.language) {
      saveLanguagePreference(patch.language);
      this.applyLanguage(patch.language);
    }
    if (playSound && !this.saveData.settings.muted) {
      this.audio.playSfx('ui');
    }
    void persistSaveData(this.saveData);
  }

  // =========================================================================
  // DETECTIVE NOTEBOOK (Chapters / 3D Collection Shelf / Achievements)
  // =========================================================================
  private openNotebook(initialTab: 'stages' | 'collection' | 'achievements' = 'stages'): void {
    this.switchNotebookTab(initialTab);
    this.renderNotebook();
    this.openModal('chapters-modal');
  }

  private switchNotebookTab(tab: 'stages' | 'collection' | 'achievements'): void {
    byId('tab-stages')?.classList.toggle('active', tab === 'stages');
    byId('tab-collection')?.classList.toggle('active', tab === 'collection');
    byId('tab-achievements')?.classList.toggle('active', tab === 'achievements');
    const cList = byId('chapter-list');
    const colGrid = byId('collection-grid');
    const aList = byId('achievement-list');
    const statsBox = byId('play-stats-section');
    if (cList) cList.style.display = tab === 'stages' ? 'flex' : 'none';
    if (colGrid) colGrid.style.display = tab === 'collection' ? 'grid' : 'none';
    if (aList) aList.style.display = tab === 'achievements' ? 'flex' : 'none';
    if (statsBox) statsBox.style.display = tab === 'achievements' ? 'block' : 'none';
  }

  private formatDurationCompact(sec: number, l: Language): string {
    if (!Number.isFinite(sec) || sec <= 0) return t(l, 'durationZero');
    if (sec < 60) return t(l, 'durationSec', { sec: sec.toFixed(1) });
    const mins = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    return t(l, 'durationMinSec', { min: mins, sec: String(rem).padStart(2, '0') });
  }

  private renderPlayStats(): void {
    const grid = byId('play-stats-grid');
    if (!grid) return;
    const l = this.lang;
    const st = this.saveData.stats;
    const avgSec = st.totalClears > 0 ? st.totalDiscoveryTimeSec / st.totalClears : 0;
    const items: Array<{ label: string; val: string }> = [
      { label: t(l, 'statsTotalTime'), val: this.formatDurationCompact(st.totalDiscoveryTimeSec, l) },
      {
        label: t(l, 'statsAvgTime'),
        val: st.totalClears > 0 ? this.formatDurationCompact(avgSec, l) : '--',
      },
      {
        label: t(l, 'statsNoHintClears'),
        val: t(l, 'countTimes', { n: st.noHintClears }),
      },
      {
        label: t(l, 'statsRetries'),
        val: t(l, 'countTimes', { n: st.retryCount }),
      },
    ];
    grid.innerHTML = '';
    for (const item of items) {
      const cell = document.createElement('div');
      cell.className = 'play-stat-cell';
      const lbl = document.createElement('div');
      lbl.className = 'play-stat-label';
      lbl.textContent = item.label;
      const val = document.createElement('div');
      val.className = 'play-stat-val';
      val.textContent = item.val;
      cell.append(lbl, val);
      grid.appendChild(cell);
    }
  }

  private renderNotebook(): void {
    const l = this.lang;
    const secretUnlocked = this.isSecretUnlocked();
    const clearedTotal = STAGES.filter((s) => this.saveData.records[s.id]?.cleared).length;
    const pct = Math.round((clearedTotal / STAGES.length) * 100);
    const rateBadge = byId('notebook-rate-badge');
    if (rateBadge) rateBadge.textContent = t(l, 'collectionRate', { pct });

    // 1. Chapters List
    const chapterList = byId('chapter-list');
    if (chapterList) {
      chapterList.innerHTML = '';
      STAGES.forEach((stage, idx) => {
        const rec = this.saveData.records[stage.id];
        const locked = Boolean(stage.isSecret && !secretUnlocked);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chapter-item';
        if (!this.activeStageOverride && idx === this.currentStageIndex) btn.classList.add('current');
        if (stage.isSecret) btn.classList.add('secret-item');
        btn.disabled = locked;

        const left = document.createElement('div');
        const nameDiv = document.createElement('div');
        nameDiv.className = 'chapter-name';
        nameDiv.textContent = locked ? `🔒 ${stage.title[l]}` : stage.title[l];
        const metaDiv = document.createElement('div');
        metaDiv.className = 'chapter-meta';
        if (locked) {
          metaDiv.textContent = t(l, 'chapterSecretLockHint');
        } else if (rec?.cleared && rec.bestTimeSec !== null) {
          const stars = '★'.repeat(rec.stars || 1) + '☆'.repeat(Math.max(0, 3 - (rec.stars || 1)));
          const bonus = rec.bonusStarFound ? ' ✦' : '';
          metaDiv.textContent = `${stars}  •  ${t(l, 'clearTime', { sec: rec.bestTimeSec.toFixed(1) })}${bonus}`;
        } else {
          metaDiv.textContent = stage.flavorText[l];
        }
        left.append(nameDiv, metaDiv);

        const badge = document.createElement('span');
        badge.className = 'chapter-badge';
        badge.textContent = locked
          ? t(l, 'chapterLocked')
          : rec?.cleared
            ? `✓ ${t(l, 'chapterCleared')}`
            : t(l, 'chapterUnplayed');

        btn.append(left, badge);
        btn.addEventListener('click', () => {
          if (locked) return;
          this.audio.playSfx('ui');
          this.closeOpenModal();
          this.rtaActive = false;
          byId('rta-badge')?.classList.remove('visible');
          if (this.screen === 'title') {
            this.startNewGame(idx);
          } else {
            this.activeStageOverride = null;
            this.transitionToStage(idx, true);
          }
        });
        chapterList.appendChild(btn);
      });
    }

    // 2. Collection 3D Shelf
    const colGrid = byId('collection-grid');
    if (colGrid) {
      colGrid.innerHTML = '';
      STAGES.forEach((stage, idx) => {
        const rec = this.saveData.records[stage.id];
        const discovered = Boolean(rec?.cleared);
        const card = document.createElement('div');
        card.className = 'collection-card' + (discovered ? '' : ' locked');

        const title = document.createElement('div');
        title.className = 'chapter-name';
        title.textContent = discovered ? stage.shortName[l] : t(l, 'chapterUnknownTitle');

        const meta = document.createElement('div');
        meta.className = 'chapter-meta';
        if (discovered && rec) {
          const stars = '★'.repeat(rec.stars || 1);
          const timeStr = rec.bestTimeSec !== null ? this.formatDurationCompact(rec.bestTimeSec, l) : '--';
          meta.textContent = `${stars}  ${timeStr}${rec.bonusStarFound ? '  ✦' : ''}`;
        } else {
          meta.textContent = t(l, 'chapterUnplayed');
        }

        const memo = document.createElement('div');
        memo.className = 'chapter-meta';
        memo.style.fontStyle = 'italic';
        memo.textContent = discovered ? stage.detectiveMemo[l] : '';

        card.append(title, meta, memo);

        if (discovered) {
          const actions = document.createElement('div');
          actions.className = 'collection-card-actions';

          const viewBtn = document.createElement('button');
          viewBtn.type = 'button';
          viewBtn.className = 'assist-btn hint-accent';
          viewBtn.style.minHeight = '44px';
          viewBtn.textContent = t(l, 'collectionView3d');
          viewBtn.addEventListener('click', () => {
            this.audio.playSfx('ui');
            this.closeOpenModal();
            this.enterCollection3dView(idx);
          });

          const soundBtn = document.createElement('button');
          soundBtn.type = 'button';
          soundBtn.className = 'assist-btn';
          soundBtn.style.minHeight = '44px';
          soundBtn.textContent = t(l, 'collectionSoundTest');
          soundBtn.addEventListener('click', () => {
            this.audio.playSoundTestPreview(stage.bgmRootHz ?? 220);
          });

          actions.append(viewBtn, soundBtn);
          card.appendChild(actions);
        }

        colGrid.appendChild(card);
      });
    }

    // 3. Achievements Stamp Page
    const achList = byId('achievement-list');
    if (achList) {
      achList.innerHTML = '';
      for (const def of ACHIEVEMENTS) {
        const unlocked = Boolean(this.saveData.achievements[def.id]);
        const row = document.createElement('div');
        row.className = 'achievement-card' + (unlocked ? ' unlocked' : '');

        const ic = document.createElement('div');
        ic.className = 'ach-stamp-icon';
        ic.textContent = unlocked ? def.icon : '◇';

        const info = document.createElement('div');
        const nm = document.createElement('div');
        nm.className = 'chapter-name';
        nm.textContent = def.title[l];
        const ds = document.createElement('div');
        ds.className = 'chapter-meta';
        ds.textContent = def.desc[l];
        info.append(nm, ds);

        row.append(ic, info);
        achList.appendChild(row);
      }
    }
    this.renderPlayStats();
  }

  private enterCollection3dView(stageIdx: number): void {
    this.setChillMode(false);
    this.screen = 'playing';
    this.activeStageOverride = null;
    this.collectionStageId = STAGES[stageIdx].id;
    this.collectionAligned = true;
    byId('title-screen')?.classList.add('hidden');
    byId('hud')?.classList.add('hidden');
    byId('clear-overlay')?.classList.remove('visible');
    byId('inspect-bar')?.classList.remove('visible');

    this.mountStageImmediate(stageIdx, false, false, false);
    this.stageState = 'COLLECTION_VIEW';
    // Settle parts immediately so user can admire immediately
    if (this.builtStage) {
      for (const p of this.builtStage.parts) {
        p.landed = true;
        p.group.position.copy(p.basePos);
      }
    }
    this.controller.setInputLocked(false);
    this.controller.setCollectionViewAngle(true, this.currentPhase);
    const btn = byId('btn-col-toggle');
    if (btn) btn.textContent = t(this.lang, 'collectionToggleScatter');
    byId('collection-bar')?.classList.add('visible');
  }

  private exitCollection3dView(): void {
    this.setChillMode(false);
    byId('collection-bar')?.classList.remove('visible');
    this.collectionStageId = null;
    this.stageState = 'PLAYING';
    if (!this.saveData.settings.cleanMode) {
      byId('hud')?.classList.remove('hidden');
    }
    this.openNotebook('collection');
  }

  private enterKaleidoscopeCredits(): void {
    this.setChillMode(false);
    this.cancelAhaReplay(false);
    this.studyAssets?.setDeskSwapOffset(0);
    this.screen = 'playing';
    this.stageState = 'KALEIDOSCOPE';
    this.endingActive = true;
    byId('title-screen')?.classList.add('hidden');
    byId('hud')?.classList.add('hidden');
    byId('clear-overlay')?.classList.remove('visible');
    byId('ending-banner')?.classList.remove('visible');
    byId('kaleidoscope-bar')?.classList.add('visible');
    this.controller.setInputLocked(false);

    const allSilhouettes: SilhouetteType[] = getMainStages().map(
      (s) => s.phases[s.phases.length - 1].silhouetteType
    );
    this.studyAssets?.setEndingCelebration(true, allSilhouettes, true);
    this.audio.setInspectionMuffled(false);
  }

  private returnToTitle(): void {
    this.setChillMode(false);
    this.cancelAhaReplay(false);
    this.revealSlideshowActive = false;
    this.screen = 'title';
    this.stageState = 'PLAYING';
    this.activeStageOverride = null;
    this.testingCustomSpec = null;
    this.rtaActive = false;
    this.endingActive = false;
    this.crestPendingSecret = false;
    this.audio.setInspectionMuffled(false);
    this.studyAssets?.setEndingCelebration(false, []);
    this.studyAssets?.setSpotlightMode(false);
    this.studyAssets?.setGhostDotPosition(null);
    this.studyAssets?.setNightModeState(false);
    byId('rta-badge')?.classList.remove('visible');
    byId('hud')?.classList.add('hidden');
    byId('btn-exit-clean')?.classList.remove('visible');
    byId('clear-overlay')?.classList.remove('visible');
    byId('inspect-bar')?.classList.remove('visible');
    byId('collection-bar')?.classList.remove('visible');
    byId('kaleidoscope-bar')?.classList.remove('visible');
    byId('ending-banner')?.classList.remove('visible');
    byId('title-screen')?.classList.remove('hidden');
    this.mountStageImmediate(0, true);
    this.refreshTitleButtons();
  }

  // =========================================================================
  // GAMEPLAY LAUNCH & STAGE LIFECYCLE
  // =========================================================================
  private startNewGame(stageIndex: number): void {
    this.activeStageOverride = null;
    this.testingCustomSpec = null;
    this.screen = 'playing';
    byId('title-screen')?.classList.add('hidden');
    byId('kaleidoscope-bar')?.classList.remove('visible');
    if (!this.saveData.settings.cleanMode) {
      byId('hud')?.classList.remove('hidden');
    } else {
      byId('btn-exit-clean')?.classList.add('visible');
    }

    const preserveCamera = stageIndex === 0;
    this.mountStageImmediate(stageIndex, false, preserveCamera);
    if (preserveCamera) {
      this.controller.glideFromTitleToStage(this.currentStage, () => {
        if (this.stageState === 'PLAYING' && !this.openModalEl) {
          this.controller.setInputLocked(false);
        }
      });
    }
  }

  private launchCustomStage(spec: CustomPuzzleSpec, isTestPlay: boolean): void {
    this.testingCustomSpec = isTestPlay ? spec : null;
    this.rtaActive = false;
    byId('rta-badge')?.classList.remove('visible');
    const customStage = customSpecToStageConfig(spec);
    this.launchStageOverride(customStage);
  }

  private launchStageOverride(stage: StageConfig): void {
    this.activeStageOverride = stage;
    this.screen = 'playing';
    byId('title-screen')?.classList.add('hidden');
    if (!this.saveData.settings.cleanMode) {
      byId('hud')?.classList.remove('hidden');
    } else {
      byId('btn-exit-clean')?.classList.add('visible');
    }
    this.mountStageImmediate(0, false);
  }

  private restartCurrentStage(): void {
    this.holdTimer = 0;
    this.mountStageImmediate(this.currentStageIndex, false);
  }

  private canPlayerManipulate(): boolean {
    return (
      !this.openModalEl &&
      this.screen === 'playing' &&
      (this.stageState === 'PLAYING' || this.stageState === 'CHECKING')
    );
  }

  private syncDebugToggleVisibility(): void {
    const dbgBtn = byId('btn-debug-toggle');
    if (!dbgBtn) return;
    const show = QA_MENU_ENABLED || this.debugVisible;
    dbgBtn.style.display = show ? 'inline-flex' : 'none';
  }

  private setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    byId('debug-panel')?.classList.toggle('visible', this.debugVisible);
    this.syncDebugToggleVisibility();
    const dbgBtn = byId('btn-debug-toggle');
    if (dbgBtn) {
      dbgBtn.classList.toggle('active', this.debugVisible);
      dbgBtn.setAttribute('aria-pressed', String(this.debugVisible));
    }
    byId('btn-debug-off')?.classList.toggle('active', !this.debugVisible);
    byId('btn-debug-off')?.setAttribute('aria-pressed', String(!this.debugVisible));
    byId('btn-debug-on')?.classList.toggle('active', this.debugVisible);
    byId('btn-debug-on')?.setAttribute('aria-pressed', String(this.debugVisible));
    if (this.debugVisible) {
      this.updateDebugPanel();
    }
  }

  private toggleDebug(): void {
    this.setDebugVisible(!this.debugVisible);
  }

  private transitionToStage(index: number, allowInterrupt = false): void {
    if (this.stageState === 'TRANSITION_IN' && !allowInterrupt) return;
    this.activeStageOverride = null;
    this.pendingStageIndex = THREE.MathUtils.clamp(index, 0, STAGES.length - 1);
    this.stageState = 'TRANSITION_IN';
    this.transitionTimer = 0;
    this.transitionHalfDone = false;
    this.studyAssets?.setDeskSwapOffset(0);
    this.controller.setInputLocked(true);
    this.audio.setInspectionMuffled(false);
    byId('clear-overlay')?.classList.remove('visible');
    byId('inspect-bar')?.classList.remove('visible');
    byId('ending-banner')?.classList.remove('visible');
    this.endingActive = false;
    this.studyAssets?.setEndingCelebration(false, []);
    this.studyAssets?.setSpotlightMode(false);
    if (!this.saveData.settings.cleanMode) {
      byId('hud')?.classList.remove('hidden');
    }
    byId('hud')?.classList.remove('rotating');
    document.querySelector('.hud-bottom')?.classList.remove('cleared-hide');
  }

  private mountStageImmediate(index: number, isTitlePreview: boolean, preserveCamera = false, recordLastPlayed = true): void {
    if (!this.studyAssets) return;

    if (this.builtStage) {
      this.studyAssets.deskRoot.remove(this.builtStage.root);
      disposeObjectTree(this.builtStage.root);
      this.builtStage = null;
    }

    if (this.nextBtnFadeTimeout !== null) {
      window.clearTimeout(this.nextBtnFadeTimeout);
      this.nextBtnFadeTimeout = null;
    }

    if (!this.activeStageOverride) {
      this.currentStageIndex = THREE.MathUtils.clamp(index, 0, STAGES.length - 1);
      if (!isTitlePreview && recordLastPlayed) {
        // Persist at stage start so "Continue" returns to this stage even if
        // the player quits mid-stage.
        this.saveData.lastPlayedStageIndex = this.currentStageIndex;
        void persistSaveData(this.saveData);
      }
    }
    this.currentPhaseIndex = 0;
    const stage = this.currentStage;

    this.studyAssets.setFixedLightPosition(
      stage.archetype === 'shadow_seven' ? STAGE_THEMES.afternoon.mainLightPos : null
    );
    this.studyAssets.applyTheme(this.resolveEffectiveTheme(stage.theme), isTitlePreview);
    this.studyAssets.setExtraDummiesVisible(Boolean(stage.extraDummies));
    this.studyAssets.setSpotlightMode(false);
    this.studyAssets.setDeskSwapOffset(0);
    this.studyAssets.setEndingCelebration(false, []);
    this.audio.setStageBgmRoot(stage.bgmRootHz ?? 220);
    this.audio.setInspectionMuffled(false);
    this.endingActive = false;
    byId('ending-banner')?.classList.remove('visible');

    const bonusAlreadyFound = Boolean(this.saveData.records[stage.id]?.bonusStarFound);
    this.builtStage = buildPuzzleStage(stage, bonusAlreadyFound);
    this.studyAssets.deskRoot.add(this.builtStage.root);

    this.setLoupeActive(false);
    this.setChillMode(false);
    this.cancelAhaReplay(false);
    this.revealSlideshowActive = false;
    this.gimmicks?.mountForStage(stage.id, this.builtStage.bonusStar);
    this.studyAssets.setNightModeState(!isTitlePreview && (this.gimmicks?.isNightModeActive() ?? false));
    this.studyAssets.setFlashlightTarget(null);
    this.studyAssets.setGhostDotPosition(null);

    this.holdTimer = 0;
    this.clearCelebrateTime = 0;
    this.stageElapsedSec = 0;
    this.usedHintThisStage = false;
    this.hintBannerTimer = 0;
    this.hintArrowTimer = 0;
    this.stage1MoveTimer = 0;
    this.stage1GentleHintShown = false;
    this.stage1GentleHintTimer = 0;
    this.currentGhostSamples = [];
    this.ghostSampleAccum = 0;
    this.lastDailyCompareState = { type: 'none' };
    byId('hint-arrow')?.classList.remove('visible');
    this.nextButtonLocked = false;
    const nextBtn = byId<HTMLButtonElement>('next-stage-btn');
    if (nextBtn) nextBtn.disabled = false;
    byId('clear-overlay')?.classList.remove('visible');
    byId('inspect-bar')?.classList.remove('visible');
    document.querySelector('.hud-bottom')?.classList.remove('cleared-hide');
    byId('focus-meter-wrap')?.classList.remove('visible');
    const fill = byId('focus-meter-fill');
    if (fill) fill.style.width = '0%';
    this.activeStatusSpec = null;
    byId('status-pill')?.classList.remove('visible');
    byId('btn-lamp-off')?.classList.remove('visible');
    this.swipeOnboardTimer = 0;
    byId('swipe-onboard')?.classList.remove('visible');

    this.controller.configureForStage(stage, preserveCamera);
    byId('zoom-bar')?.classList.toggle('hidden', !stage.requireDistance);
    this.refreshStageHudText();
    this.updateZoomReadout();

    if (isTitlePreview) {
      this.stageState = 'PLAYING';
      this.controller.setInputLocked(true);
    } else {
      this.stageState = 'DROPPING';
      this.dropTimer = 0;
      this.controller.setInputLocked(true);
      for (const p of this.builtStage.parts) {
        p.landed = false;
        if (p.phaseIndex === 0 && p.isFloating) {
          p.group.position.set(p.basePos.x, p.basePos.y + 1.85, p.basePos.z);
        }
      }
      // Show subtle stage flavor text (<= 15 chars)
      this.showFlavorBanner(stage.flavorText[this.lang]);
      if (stage.isNightMode) {
        this.showNoticeKey('nightModeIntroHint', undefined, 3400);
      }
    }
  }

  private showFlavorBanner(text: string): void {
    const el = byId('flavor-banner');
    if (!el || !text) return;
    el.textContent = text;
    el.classList.add('visible');
    if (this.flavorTimeout !== null) window.clearTimeout(this.flavorTimeout);
    this.flavorTimeout = window.setTimeout(() => {
      el.classList.remove('visible');
      this.flavorTimeout = null;
    }, 3200);
  }

  private get displayLang(): Language {
    // The language actually on screen (document lang), so notices/status never
    // appear in the other language even if settings state lags behind.
    return document.documentElement.lang === 'en' ? 'en' : document.documentElement.lang === 'ja' ? 'ja' : this.lang;
  }

  private showNoticeKey(key: I18nKey, vars?: Record<string, string | number>, ms = 2400): void {
    this.activeNoticeSpec = { key, vars };
    this.showNoticeInternal(t(this.displayLang, key, vars), ms);
  }

  private showNotice(text: string, ms = 2400): void {
    this.activeNoticeSpec = null;
    this.showNoticeInternal(text, ms);
  }

  private showNoticeInternal(text: string, ms: number): void {
    const el = byId('notice-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('visible');
    if (this.noticeTimeout !== null) window.clearTimeout(this.noticeTimeout);
    this.noticeTimeout = window.setTimeout(() => {
      el.classList.remove('visible');
      this.activeNoticeSpec = null;
      this.noticeTimeout = null;
    }, ms);
  }

  private unlockAchievement(id: AchievementId): void {
    if (this.saveData.achievements[id]) return;
    this.saveData.achievements[id] = true;
    this.lastUnlockedAchievementId = id;
    void persistSaveData(this.saveData);

    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    this.audio.playSfx('stamp', 0.9);
    const toast = byId('stamp-toast');
    const ic = byId('stamp-toast-icon');
    const lb = byId('stamp-toast-label');
    const tt = byId('stamp-toast-title');
    if (ic) ic.textContent = def.icon;
    if (lb) lb.textContent = t(this.lang, 'achievementUnlocked');
    if (tt) tt.textContent = def.title[this.lang];
    toast?.classList.add('visible');
    if (this.stampTimeout !== null) window.clearTimeout(this.stampTimeout);
    this.stampTimeout = window.setTimeout(() => {
      toast?.classList.remove('visible');
      this.stampTimeout = null;
    }, 3400);
  }

  private triggerHint(): void {
    if (!this.studyAssets) return;
    this.audio.unlock();
    this.audio.playSfx('hint');
    this.usedHintThisStage = true;
    this.hintBannerTimer = 2.2;
    this.hintArrowTimer = 1.5;

    const phase = this.currentPhase;
    this.studyAssets.triggerHintShootingStar(
      this.camera,
      this.controller.pivot,
      phase.targetAzimuthDeg,
      phase.targetPitchDeg,
      phase.targetDistance
    );
    this.updateHintArrowOverlay();
  }

  private updateHintArrowOverlay(): void {
    const arrowEl = byId('hint-arrow');
    if (!arrowEl) return;
    if (this.hintArrowTimer <= 0 || !this.canPlayerManipulate()) {
      arrowEl.classList.remove('visible');
      return;
    }
    const phase = this.currentPhase;
    anglesToCameraPosition(
      phase.targetAzimuthDeg,
      phase.targetPitchDeg,
      phase.targetDistance,
      this.controller.pivot,
      this._hintSolPos
    );
    this._hintToSol.copy(this._hintSolPos).sub(this.camera.position);
    this._hintCamRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._hintCamUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);

    const sx = this._hintToSol.dot(this._hintCamRight);
    const sy = this._hintToSol.dot(this._hintCamUp);
    const angleRad = Math.atan2(-sy, sx);
    const radiusPx = Math.min(window.innerWidth, window.innerHeight) * 0.22;
    const offsetX = Math.cos(angleRad) * radiusPx;
    const offsetY = Math.sin(angleRad) * radiusPx;
    const rotDeg = THREE.MathUtils.radToDeg(angleRad);

    arrowEl.style.transform = `translate(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px) rotate(${rotDeg.toFixed(1)}deg)`;
    arrowEl.classList.add('visible');
  }

  private setRaycasterFromClient(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }

  private setLoupeActive(active: boolean): void {
    this.loupeActive = active;
    const btn = byId('btn-loupe-corner');
    if (btn) {
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (active) {
      if (this.loupePos.x <= 0 && this.loupePos.y <= 0) {
        this.loupePos.x = window.innerWidth * 0.5;
        this.loupePos.y = window.innerHeight * 0.45;
      }
      this.updateLoupePosition(this.loupePos.x, this.loupePos.y);
      this.loupeCanvas?.classList.add('visible');
      this.canvas.style.cursor = 'crosshair';
      if (this.screen === 'playing') {
        this.showNoticeKey('loupeActiveHint', undefined, 2400);
      }
    } else {
      this.loupeCanvas?.classList.remove('visible');
      this.canvas.style.cursor = 'grab';
    }
  }

  private updateLoupePosition(clientX: number, clientY: number): void {
    const pad = 20;
    const x = THREE.MathUtils.clamp(clientX, pad, Math.max(pad, window.innerWidth - pad));
    const y = THREE.MathUtils.clamp(clientY, pad, Math.max(pad, window.innerHeight - pad));
    this.loupePos.x = x;
    this.loupePos.y = y;
    if (this.loupeCanvas) {
      const halfW = (this.loupeCanvas.offsetWidth || 164) * 0.5;
      const halfH = (this.loupeCanvas.offsetHeight || 164) * 0.5;
      const safeMargin = 10;
      const minX = halfW + safeMargin;
      const maxX = Math.max(minX, window.innerWidth - halfW - safeMargin);
      const minY = halfH + safeMargin;
      const maxY = Math.max(minY, window.innerHeight - halfH - safeMargin);
      const displayX = THREE.MathUtils.clamp(x, minX, maxX);
      // On touch devices lift the lens slightly above the finger so it isn't occluded, then clamp safely
      const rawDisplayY = isCoarsePointer() ? y - 56 : y;
      const displayY = THREE.MathUtils.clamp(rawDisplayY, minY, maxY);
      this.loupeCanvas.style.left = `${displayX.toFixed(1)}px`;
      this.loupeCanvas.style.top = `${displayY.toFixed(1)}px`;
    }
  }

  private renderLoupeOverlay(): void {
    if (!this.loupeActive || !this.loupeCanvas || !this.loupeCtx) return;
    const ctx = this.loupeCtx;
    const lw = this.loupeCanvas.width;
    const lh = this.loupeCanvas.height;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || this.canvas.width <= 0 || this.canvas.height <= 0) return;

    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const zoom = 2.6;
    const srcW = (lw / zoom) * (scaleX / (window.devicePixelRatio || 1)) * 1.15;
    const srcH = (lh / zoom) * (scaleY / (window.devicePixelRatio || 1)) * 1.15;
    const cx = (this.loupePos.x - rect.left) * scaleX;
    const cy = (this.loupePos.y - rect.top) * scaleY;
    const sx = THREE.MathUtils.clamp(cx - srcW * 0.5, 0, Math.max(0, this.canvas.width - srcW));
    const sy = THREE.MathUtils.clamp(cy - srcH * 0.5, 0, Math.max(0, this.canvas.height - srcH));

    ctx.save();
    ctx.clearRect(0, 0, lw, lh);
    ctx.beginPath();
    ctx.arc(lw * 0.5, lh * 0.5, lw * 0.5 - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.drawImage(this.canvas, sx, sy, srcW, srcH, 0, 0, lw, lh);

    // Subtle glass sheen & warm brass vignette
    const grad = ctx.createRadialGradient(lw * 0.36, lh * 0.32, 8, lw * 0.5, lh * 0.5, lw * 0.5);
    grad.addColorStop(0, 'rgba(255, 248, 224, 0.14)');
    grad.addColorStop(0.72, 'rgba(255, 248, 224, 0)');
    grad.addColorStop(1, 'rgba(24, 16, 10, 0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, lw, lh);

    // Delicate precision crosshair reticle at center
    ctx.strokeStyle = 'rgba(244, 212, 135, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lw * 0.5 - 12, lh * 0.5);
    ctx.lineTo(lw * 0.5 - 4, lh * 0.5);
    ctx.moveTo(lw * 0.5 + 4, lh * 0.5);
    ctx.lineTo(lw * 0.5 + 12, lh * 0.5);
    ctx.moveTo(lw * 0.5, lh * 0.5 - 12);
    ctx.lineTo(lw * 0.5, lh * 0.5 - 4);
    ctx.moveTo(lw * 0.5, lh * 0.5 + 4);
    ctx.lineTo(lw * 0.5, lh * 0.5 + 12);
    ctx.stroke();
    ctx.restore();
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.studyAssets || this.screen !== 'playing' || this.openModalEl) return;
    if (this.loupeActive) return;
    this.setRaycasterFromClient(clientX, clientY);

    // 1. Check Hidden Bonus Star first! (If hidden in drawer, require drawer open)
    if (this.builtStage?.bonusStar && this.builtStage.bonusStar.visible) {
      const inClosedDrawer =
        this.builtStage.bonusStar.parent?.parent?.name === 'gimmick_small_drawer' &&
        !(this.gimmicks?.isDrawerOpen() ?? true);
      if (!inClosedDrawer) {
        const starHits = this.raycaster.intersectObject(this.builtStage.bonusStar, true);
        if (starHits.length > 0) {
          const starPos = new THREE.Vector3();
          this.builtStage.bonusStar.getWorldPosition(starPos);
          this.builtStage.bonusStar.visible = false;
          this.audio.playSfx('bonusStar', 0.95);
          this.studyAssets.spawnClearBurst(starPos);
          const st = this.currentStage;
          const prev = this.saveData.records[st.id] ?? {
            cleared: false,
            bestTimeSec: null,
            usedHint: false,
            stars: 0,
            bonusStarFound: false,
          };
          this.saveData.records[st.id] = { ...prev, bonusStarFound: true };
          void persistSaveData(this.saveData);
          this.showNoticeKey('statusBonusFound', undefined, 3000);
          this.unlockAchievement('bonus_hunter');
          return;
        }
      }
    }

    // 2. Check Interactive Desk Gimmicks (Lamp, Drawer, Book, Music Box, Hourglass, Globe)
    if (this.gimmicks?.tryHandleTap(this.raycaster)) {
      return;
    }

    // 3. Check Interactive Dummy Props (material-specific ASMR sound!)
    const matKind = this.studyAssets.tryInteractDummy(this.raycaster);
    if (matKind) {
      this.audio.playDummyTap(matKind);
    }
  }

  private handlePointerRelease(): void {
    if (!this.canPlayerManipulate()) return;
    const stage = this.currentStage;
    const phase = this.currentPhase;
    const result = evaluateAnamorphicAlignment(this.camera, this.controller.pivot, stage, phase);
    const gimmickOk = this.gimmicks?.isStageGimmickConditionMet() ?? true;

    if (result.canSnap && gimmickOk) {
      this.stageState = 'SNAPPING';
      this.audio.playSfx('woodSnap');
      this.controller.snapToPhase(phase, () => {
        if (this.stageState === 'SNAPPING') {
          this.stageState = 'CHECKING';
          this.holdTimer = Math.max(this.holdTimer, HOLD_CONFIRM_SECONDS * 0.65);
        }
      });
    }
  }

  private beginSlowMoConfirm(): void {
    if (this.stageState !== 'PLAYING' && this.stageState !== 'CHECKING') return;
    this.stageState = 'SLOWMO';
    this.slowMoTimer = 0;
    this.swipeOnboardTimer = 0;
    byId('swipe-onboard')?.classList.remove('visible');
    this.controller.setInputLocked(true);
    this.audio.playSfx('woodLock');
    this.studyAssets?.spawnClearBurst(this.controller.pivot);
  }

  private finishSlowMoConfirm(): void {
    if (this.stageState !== 'SLOWMO') return;
    const stage = this.currentStage;
    if (this.currentPhaseIndex + 1 < stage.phases.length) {
      this.stageState = 'PHASE_UNLOCK';
      this.phaseUnlockTimer = 0;
      this.holdTimer = 0;
      return;
    }
    this.confirmStageClear();
  }

  private computeStars(elapsedSec: number, usedHint: boolean): number {
    if (!usedHint && elapsedSec <= STAR_THRESHOLDS.goldEyeMaxSeconds) return 3;
    if (!usedHint || elapsedSec <= STAR_THRESHOLDS.silverMaxSeconds) return 2;
    return 1;
  }

  private confirmStageClear(): void {
    if (this.stageState === 'CLEARED' || this.stageState === 'INSPECTION') return;
    this.stageState = 'CLEARED';
    this.controller.setInputLocked(true);
    this.clearCelebrateTime = 0;
    byId('hud')?.classList.remove('rotating');

    const stage = this.currentStage;
    const l = this.lang;
    const starsEarned = this.computeStars(this.stageElapsedSec, this.usedHintThisStage);

    // Save records for standard stages (including personal best ghostTrail and PlayStats)
    if (!this.activeStageOverride) {
      const prev = this.saveData.records[stage.id];
      const isNewBest =
        prev?.bestTimeSec === null ||
        prev?.bestTimeSec === undefined ||
        this.stageElapsedSec < prev.bestTimeSec;
      const bestTime = isNewBest ? this.stageElapsedSec : prev.bestTimeSec!;
      const pureAchieved = (prev?.cleared && !prev.usedHint) || !this.usedHintThisStage;
      const bestStars = Math.max(prev?.stars ?? 0, starsEarned);
      // Append final target sample so ghost arrives cleanly at the solved angle
      const finalSample: GhostSample = [
        Number(this.currentPhase.targetAzimuthDeg.toFixed(1)),
        Number(this.currentPhase.targetPitchDeg.toFixed(1)),
        Number(this.currentPhase.targetDistance.toFixed(2)),
      ];
      const recordedTrail =
        this.currentGhostSamples.length >= 1
          ? [...this.currentGhostSamples.slice(0, 299), finalSample]
          : undefined;
      const ghostTrail = isNewBest && recordedTrail ? recordedTrail : prev?.ghostTrail;

      this.saveData.records[stage.id] = {
        cleared: true,
        bestTimeSec: Number(bestTime.toFixed(1)),
        usedHint: !pureAchieved,
        stars: bestStars,
        bonusStarFound: Boolean(prev?.bonusStarFound),
        ...(ghostTrail ? { ghostTrail } : {}),
      };
      this.saveData.stats.totalClears += 1;
      this.saveData.stats.totalDiscoveryTimeSec = Number(
        (this.saveData.stats.totalDiscoveryTimeSec + this.stageElapsedSec).toFixed(2)
      );
      if (!this.usedHintThisStage) {
        this.saveData.stats.noHintClears += 1;
      }
      this.unlockAchievement('first_illusion');
      if (starsEarned >= 3) this.unlockAchievement('golden_eye');
      if (this.isSecretUnlocked()) this.unlockAchievement('all_clear');
      void persistSaveData(this.saveData);
      this.syncDeskProgression();
      this.refreshTitleButtons();
      this.renderLightingButtons();
    }
    this.studyAssets?.setGhostDotPosition(null);

    // Daily record save & yesterday comparison
    const dailyCompareEl = byId('clear-daily-compare');
    if (dailyCompareEl) dailyCompareEl.classList.remove('visible');
    this.lastDailyCompareState = { type: 'none' };
    if (stage.isDaily && stage.customSpec?.dailyDate) {
      const today = stage.customSpec.dailyDate;
      const prevToday = this.saveData.dailyRecords[today];
      const curT = Number(this.stageElapsedSec.toFixed(1));
      if (!prevToday || curT < prevToday.bestTimeSec) {
        this.saveData.dailyRecords[today] = { date: today, bestTimeSec: curT };
        void persistSaveData(this.saveData);
      }
      const yesterday = getTodayDateString(-1);
      const yRec = this.saveData.dailyRecords[yesterday];
      if (dailyCompareEl) {
        if (yRec) {
          const diff = Number((curT - yRec.bestTimeSec).toFixed(1));
          this.lastDailyCompareState = { type: 'compare', yesterdaySec: yRec.bestTimeSec, diff };
          const cmp =
            diff <= 0
              ? t(l, 'dailyFaster', { diff: Math.abs(diff).toFixed(1) })
              : t(l, 'dailySlower', { diff: diff.toFixed(1) });
          dailyCompareEl.textContent = `${t(l, 'dailyYesterday', { sec: yRec.bestTimeSec.toFixed(1) })} — ${cmp}`;
        } else {
          this.lastDailyCompareState = { type: 'noYesterday' };
          dailyCompareEl.textContent = t(l, 'dailyNoYesterday');
        }
        dailyCompareEl.classList.add('visible');
      }
    }

    // Custom test-play verification -> issue shareable seed code (text & preset only)
    const customShareEl = byId('clear-custom-share');
    if (customShareEl) customShareEl.classList.remove('visible');
    this.customQrVisible = false;
    byId('custom-qr-wrap')?.classList.remove('visible');
    const qrBtn = byId('btn-show-custom-qr');
    if (qrBtn) qrBtn.textContent = t(l, 'createShowQr');
    if (this.testingCustomSpec) {
      if (this.testingCustomSpec.mode !== 'image') {
        const code = encodeSeedCode(this.testingCustomSpec);
        const codeEl = byId('clear-custom-code');
        if (codeEl) codeEl.textContent = code;
        customShareEl?.classList.add('visible');
        this.saveSpecToWorkshop(this.testingCustomSpec);
      } else {
        this.showNoticeKey('createImageLocalOnly', undefined, 3200);
      }
      this.unlockAchievement('artisan');
    }

    // Safely render optional creator name & clear note via textContent (never innerHTML)
    const noteBox = byId('clear-creator-note-box');
    const byEl = byId('clear-creator-by');
    const noteEl = byId('clear-creator-note');
    const cName = stage.customSpec?.creatorName ? sanitizeCreatorName(stage.customSpec.creatorName) : '';
    const cNote = stage.customSpec?.clearNote ? sanitizeClearNote(stage.customSpec.clearNote) : '';
    if (noteBox) {
      if (cName || cNote) {
        if (byEl) {
          byEl.textContent = cName ? t(l, 'clearCreatorBy', { name: cName }) : '';
          byEl.style.display = cName ? 'block' : 'none';
        }
        if (noteEl) {
          noteEl.textContent = cNote;
          noteEl.style.display = cNote ? 'block' : 'none';
        }
        noteBox.classList.add('visible');
      } else {
        noteBox.classList.remove('visible');
      }
    }

    // Audio: crystal chime right after lock click (or full ending melody)
    const allMainCleared = this.isSecretUnlocked();
    const mainStages = getMainStages();
    const isFinalMain = !stage.isSecret && !this.activeStageOverride && stage.id === mainStages[mainStages.length - 1].id;

    if (allMainCleared && (isFinalMain || stage.isSecret)) {
      this.audio.playSfx('endingFanfare', 0.9);
      this.endingActive = true;
      const allSilhouettes: SilhouetteType[] = mainStages.map(
        (s) => s.phases[s.phases.length - 1].silhouetteType
      );
      this.studyAssets?.setEndingCelebration(true, allSilhouettes, false);
      byId('ending-banner')?.classList.add('visible');
    } else {
      this.audio.playSfx('clear', 0.9);
    }

    if (navigator.vibrate) {
      try {
        navigator.vibrate([16, 36, 24]);
      } catch {
        // Ignore
      }
    }

    this.studyAssets?.setSpotlightMode(true);
    this.studyAssets?.spawnClearBurst(this.controller.pivot);
    this.studyAssets?.triggerDeskClearCelebration();
    this.hintArrowTimer = 0;
    byId('hint-arrow')?.classList.remove('visible');

    const fill = byId('focus-meter-fill');
    if (fill) fill.style.width = '100%';
    byId('focus-meter-wrap')?.classList.remove('visible');

    // Clear Card copy
    const titleEl = byId('clear-title');
    const rtaLastIdx = mainStages.length - 1;
    if (titleEl) {
      if (this.rtaActive && this.currentStageIndex === rtaLastIdx) {
        const total = Number(this.rtaElapsedSec.toFixed(1));
        if (this.saveData.bestRtaSec === null || total < this.saveData.bestRtaSec) {
          this.saveData.bestRtaSec = total;
          void persistSaveData(this.saveData);
        }
        titleEl.textContent = `${t(l, 'rtaFinishTitle')} (${this.formatDurationCompact(total, l)})`;
      } else if (this.testingCustomSpec) {
        titleEl.textContent = t(l, 'clearTitleCustomVerified');
      } else if (stage.isDaily) {
        titleEl.textContent = t(l, 'clearTitleDaily');
      } else if (allMainCleared && isFinalMain) {
        titleEl.textContent = t(l, 'clearTitleAll');
      } else {
        titleEl.textContent = t(l, 'clearTitle');
      }
    }

    const starsEl = byId('clear-stars');
    if (starsEl) starsEl.textContent = '★'.repeat(starsEarned) + '☆'.repeat(3 - starsEarned);

    const timeEl = byId('clear-time');
    if (timeEl) timeEl.textContent = t(l, 'clearTime', { sec: this.stageElapsedSec.toFixed(1) });

    const stampEl = byId('clear-stamp');
    if (stampEl) {
      stampEl.classList.remove('stamp-gold', 'stamp-pure', 'stamp-hint');
      if (this.usedHintThisStage) {
        stampEl.textContent = t(l, 'stampHint');
        stampEl.classList.add('stamp-hint');
      } else if (starsEarned === 3) {
        stampEl.textContent = t(l, 'stampGoldEye');
        stampEl.classList.add('stamp-gold');
      } else {
        stampEl.textContent = t(l, 'stampPure');
        stampEl.classList.add('stamp-pure');
      }
    }

    const memoEl = byId('clear-memo');
    if (memoEl) memoEl.textContent = stage.detectiveMemo[l];

    const descEl = byId('clear-desc');
    if (descEl) descEl.textContent = stage.clearDesc[l];

    const nextBtn = byId<HTMLButtonElement>('next-stage-btn');
    if (nextBtn) {
      if (this.activeStageOverride || (this.rtaActive && this.currentStageIndex >= rtaLastIdx)) {
        nextBtn.textContent = t(l, 'btnBackTitle');
      } else if (isFinalMain && allMainCleared) {
        nextBtn.textContent = t(l, 'btnEndingCrest');
      } else {
        const nextIdx = this.currentStageIndex + 1;
        if (nextIdx < STAGES.length) {
          const nextSt = STAGES[nextIdx];
          if (nextSt.isSecret && allMainCleared) {
            nextBtn.textContent = t(l, 'btnPlaySecret');
          } else if (!nextSt.isSecret) {
            nextBtn.textContent = t(l, 'btnNextStage');
          } else {
            nextBtn.textContent = t(l, 'btnReplayAll');
          }
        } else {
          nextBtn.textContent = t(l, 'btnReplayAll');
        }
      }

      this.nextButtonLocked = true;
      nextBtn.disabled = true;
      nextBtn.classList.add('delayed-hidden');
      if (this.nextBtnFadeTimeout !== null) window.clearTimeout(this.nextBtnFadeTimeout);
      this.nextBtnFadeTimeout = window.setTimeout(() => {
        this.nextButtonLocked = false;
        nextBtn.disabled = false;
        nextBtn.classList.remove('delayed-hidden');
        this.nextBtnFadeTimeout = null;
      }, 800);
    }

    document.querySelector('.hud-bottom')?.classList.add('cleared-hide');
    byId('clear-overlay')?.classList.add('visible');
  }

  private startAhaReplay(): void {
    if (this.stageState !== 'CLEARED' || this.ahaReplayActive) return;
    this.ahaReplayActive = true;
    this.setChillMode(false);
    const phase = this.currentPhase;
    // Hide all UI overlays temporarily for clean SNS recording
    byId('clear-overlay')?.classList.remove('visible');
    byId('hud')?.classList.add('hidden');
    byId('ending-banner')?.classList.remove('visible');
    byId('btn-exit-clean')?.classList.remove('visible');

    // Start from a dramatic scattered offset angle and glide smoothly over 3s to the solved perspective
    const startAz = (phase.targetAzimuthDeg + 88) % 360;
    const startPt = THREE.MathUtils.clamp(phase.targetPitchDeg + 14, 16, 62);
    const startDist = Math.min(6.35, phase.targetDistance + 0.35);
    this.controller.setInputLocked(true);
    this.controller.setAnglesImmediate(startAz, startPt, startDist);
    this.controller.animateTo(
      phase.targetAzimuthDeg,
      phase.targetPitchDeg,
      phase.targetDistance,
      3.0,
      () => {
        if (!this.ahaReplayActive) return;
        this.audio.playSfx('woodSnap');
        this.studyAssets?.spawnClearBurst(this.controller.pivot, true);
        if (this.ahaReplayRestoreTimeout !== null) {
          window.clearTimeout(this.ahaReplayRestoreTimeout);
        }
        this.ahaReplayRestoreTimeout = window.setTimeout(() => {
          this.ahaReplayRestoreTimeout = null;
          this.cancelAhaReplay(true);
        }, 550);
      },
      'inOutCubic'
    );
  }

  private cancelAhaReplay(restoreClearOverlay: boolean): void {
    if (this.ahaReplayRestoreTimeout !== null) {
      window.clearTimeout(this.ahaReplayRestoreTimeout);
      this.ahaReplayRestoreTimeout = null;
    }
    if (!this.ahaReplayActive) return;
    this.ahaReplayActive = false;
    this.controller.cancelAnimations();
    if (restoreClearOverlay && this.stageState === 'CLEARED') {
      const phase = this.currentPhase;
      this.controller.setAnglesImmediate(phase.targetAzimuthDeg, phase.targetPitchDeg, phase.targetDistance);
      if (!this.saveData.settings.cleanMode) {
        byId('hud')?.classList.remove('hidden');
      } else {
        byId('btn-exit-clean')?.classList.add('visible');
      }
      if (this.endingActive) {
        byId('ending-banner')?.classList.add('visible');
      }
      byId('clear-overlay')?.classList.add('visible');
    }
  }

  private startRevealSlideshow(): void {
    if (this.stageState !== 'INSPECTION') return;
    this.setChillMode(false);
    this.revealSlideshowActive = true;
    const phase = this.currentPhase;
    // Start at the solved angle, then sweep to true side (1.5s) and angled top-down (1.5s) = 3.0s total
    this.controller.setAnglesImmediate(phase.targetAzimuthDeg, phase.targetPitchDeg, phase.targetDistance);
    this.controller.startSlideshow(
      [
        {
          az: (phase.targetAzimuthDeg + 90) % 360,
          pt: 20,
          dist: Math.min(6.35, phase.targetDistance + 0.3),
          duration: 1.5,
          easing: 'inOutCubic',
        },
        {
          az: (phase.targetAzimuthDeg + 138) % 360,
          pt: 66,
          dist: Math.min(6.35, phase.targetDistance + 0.45),
          duration: 1.5,
          easing: 'inOutCubic',
        },
      ],
      () => {
        this.revealSlideshowActive = false;
      }
    );
  }

  private setChillMode(active: boolean): void {
    this.chillMode = active;
    this.chillFrameAccum = 0;
    const l = this.lang;
    const label = active ? t(l, 'btnChillModeOn') : t(l, 'btnChillMode');
    for (const id of ['btn-inspect-chill', 'btn-col-chill']) {
      const btn = byId(id);
      if (!btn) continue;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.textContent = label;
    }
  }

  private enterInspectionMode(): void {
    this.cancelAhaReplay(false);
    this.setChillMode(false);
    this.revealSlideshowActive = false;
    this.stageState = 'INSPECTION';
    byId('clear-overlay')?.classList.remove('visible');
    byId('hud')?.classList.add('hidden');
    byId('inspect-bar')?.classList.add('visible');
    this.audio.setInspectionMuffled(true); // Dreamy muffled acoustics!
    this.controller.setInputLocked(false);
    this.controller.swingForInspection();
  }

  private exitInspectionMode(): void {
    this.setChillMode(false);
    this.revealSlideshowActive = false;
    this.controller.cancelAnimations();
    this.stageState = 'CLEARED';
    byId('inspect-bar')?.classList.remove('visible');
    if (!this.saveData.settings.cleanMode) {
      byId('hud')?.classList.remove('hidden');
    }
    byId('clear-overlay')?.classList.add('visible');
    this.audio.setInspectionMuffled(false);
    this.controller.setInputLocked(true);
    this.controller.snapToPhase(this.currentPhase, () => {});
  }

  private syncSnapshotControlButtons(): void {
    const setActive = (id: string, active: boolean) => {
      const el = byId(id);
      if (!el) return;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    };
    setActive('btn-ratio-16-9', this.snapshotRatio === '16:9');
    setActive('btn-ratio-1-1', this.snapshotRatio === '1:1');
    setActive('btn-ratio-9-16', this.snapshotRatio === '9:16');
    setActive('btn-filter-standard', this.snapshotFilter === 'standard');
    setActive('btn-filter-sepia', this.snapshotFilter === 'sepia');
    setActive('btn-filter-mono', this.snapshotFilter === 'mono');
    setActive('btn-filter-cinema', this.snapshotFilter === 'cinema');
  }

  /** Captures a clean source 3D frame and opens the Photo Studio modal */
  private captureCommemorativeSnapshot(): void {
    try {
      if (!this.studyAssets || this.contextLost || this.canvas.width <= 0 || this.canvas.height <= 0) {
        this.showNoticeKey('snapshotUnavailable');
        return;
      }
      // Render a fresh frame immediately before reading canvas
      this.renderer.render(this.studyAssets.scene, this.camera);

      const src = document.createElement('canvas');
      src.width = this.canvas.width;
      src.height = this.canvas.height;
      const sctx = src.getContext('2d');
      if (!sctx) return;
      sctx.drawImage(this.canvas, 0, 0);
      this.snapshotSourceCanvas = src;

      this.syncSnapshotControlButtons();
      this.renderSnapshotPreview();
      this.openModal('snapshot-modal');
    } catch {
      this.showNoticeKey('snapshotUnavailable');
    }
  }

  /** Renders the Photo Studio preview PNG using selected aspect ratio, tone filter & subtle watermark */
  private renderSnapshotPreview(): void {
    try {
      const src = this.snapshotSourceCanvas;
      if (!src || src.width <= 0 || src.height <= 0) return;

      const dims =
        this.snapshotRatio === '1:1'
          ? { outW: 1080, outH: 1080 }
          : this.snapshotRatio === '9:16'
            ? { outW: 720, outH: 1280 }
            : { outW: 1280, outH: 720 };

      const { outW, outH } = dims;
      const c = document.createElement('canvas');
      c.width = outW;
      c.height = outH;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      // Warm dark study mat background
      ctx.fillStyle = '#18110d';
      ctx.fillRect(0, 0, outW, outH);

      const pad = 26;
      const footerH = 74;
      const frameX = pad;
      const frameY = pad;
      const frameW = outW - pad * 2;
      const frameH = outH - pad - footerH;

      // Center-cover crop so 3D view fills any aspect ratio without stretching
      const srcAspect = src.width / src.height;
      const dstAspect = frameW / frameH;
      let sx = 0;
      let sy = 0;
      let sw = src.width;
      let sh = src.height;
      if (srcAspect > dstAspect) {
        sw = src.height * dstAspect;
        sx = (src.width - sw) * 0.5;
      } else {
        sh = src.width / dstAspect;
        sy = (src.height - sh) * 0.5;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(frameX, frameY, frameW, frameH);
      ctx.clip();

      if (this.snapshotFilter === 'sepia') {
        ctx.filter = 'sepia(0.75) contrast(1.06) brightness(0.98)';
      } else if (this.snapshotFilter === 'mono') {
        ctx.filter = 'grayscale(1) contrast(1.18) brightness(1.02)';
      } else if (this.snapshotFilter === 'cinema') {
        ctx.filter = 'sepia(0.22) saturate(1.15) contrast(1.12) brightness(0.96)';
      } else {
        ctx.filter = 'none';
      }
      ctx.drawImage(src, sx, sy, sw, sh, frameX, frameY, frameW, frameH);
      ctx.filter = 'none';

      // Cinema tone: subtle warm amber tint + stronger cinematic vignette
      if (this.snapshotFilter === 'cinema') {
        ctx.fillStyle = 'rgba(255, 198, 120, 0.08)';
        ctx.fillRect(frameX, frameY, frameW, frameH);
        const cx = frameX + frameW * 0.5;
        const cy = frameY + frameH * 0.5;
        const rInner = Math.min(frameW, frameH) * 0.34;
        const rOuter = Math.hypot(frameW, frameH) * 0.56;
        const vig = ctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(0.65, 'rgba(18, 10, 6, 0.28)');
        vig.addColorStop(1, 'rgba(10, 5, 3, 0.72)');
        ctx.fillStyle = vig;
        ctx.fillRect(frameX, frameY, frameW, frameH);
      }

      // Subtle watermark logo in bottom-right corner of the photo
      const l = this.lang;
      ctx.save();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.font = 'bold 18px Georgia, serif';
      ctx.fillStyle = 'rgba(244, 212, 135, 0.62)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 6;
      ctx.fillText(t(l, 'gameBrand'), frameX + frameW - 14, frameY + frameH - 12);
      ctx.restore();

      ctx.restore();

      // Brass inner border
      ctx.strokeStyle = '#d8a950';
      ctx.lineWidth = 3;
      ctx.strokeRect(frameX, frameY, frameW, frameH);

      // Bottom caption strip
      const st = this.currentStage;
      const stars = '★'.repeat(this.computeStars(this.stageElapsedSec, this.usedHintThisStage));
      ctx.fillStyle = '#f7eedc';
      ctx.font = 'bold 19px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(
        `${st.title[l]}   •   ${this.formatDurationCompact(this.stageElapsedSec, l)}   ${stars}`,
        pad,
        outH - 26
      );

      this.snapshotDataUrl = c.toDataURL('image/png');
      const imgEl = byId<HTMLImageElement>('snapshot-preview-img');
      if (imgEl) imgEl.src = this.snapshotDataUrl;
    } catch {
      this.showNoticeKey('snapshotUnavailable');
    }
  }

  private copyFallback(text: string): void {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) {
        this.showNoticeKey('copiedToast');
      } else {
        this.showNotice(text, 3500);
      }
    } catch {
      this.showNotice(text, 3500);
    }
  }

  private copyTextToClipboard(text: string): void {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            this.showNoticeKey('copiedToast');
          })
          .catch(() => {
            this.copyFallback(text);
          });
      } else {
        this.copyFallback(text);
      }
    } catch {
      this.copyFallback(text);
    }
  }

  private syncDeskProgression(): void {
    if (!this.studyAssets) return;
    const clearedSilhouettes: SilhouetteType[] = [];
    for (const s of STAGES) {
      if (this.saveData.records[s.id]?.cleared) {
        clearedSilhouettes.push(s.phases[s.phases.length - 1].silhouetteType);
      }
    }
    this.studyAssets.syncDeskTrophies(clearedSilhouettes);
    this.studyAssets.syncCompanionState(clearedSilhouettes.length);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Hidden QA shortcut (Ctrl+Shift+Q)
    if (QA_MENU_ENABLED && e.ctrlKey && e.shiftKey && e.code === 'KeyQ') {
      e.preventDefault();
      this.openModal('qa-modal');
      return;
    }

    // Focus trap inside active modal + Esc safely closes any open modal
    if (this.openModalEl) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeOpenModal();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = this.getVisibleModalFocusables(this.openModalEl);
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (!active || !this.openModalEl.contains(active) || !focusables.includes(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
          } else if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
      return;
    }

    // Ignore hotkeys while typing in form inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.ahaReplayActive) {
        this.cancelAhaReplay(true);
      } else if (this.revealSlideshowActive) {
        this.revealSlideshowActive = false;
        this.controller.cancelAnimations();
      } else if (this.loupeActive) {
        this.setLoupeActive(false);
      } else if (this.stageState === 'INSPECTION') {
        this.exitInspectionMode();
      } else if (this.stageState === 'COLLECTION_VIEW') {
        this.exitCollection3dView();
      } else if (this.stageState === 'KALEIDOSCOPE') {
        this.returnToTitle();
      }
      return;
    }

    if (e.shiftKey && e.code === 'KeyD' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      this.toggleDebug();
      return;
    }
    if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && this.screen === 'playing') {
      this.updateSetting({ cleanMode: !this.saveData.settings.cleanMode });
      return;
    }
    if (this.screen === 'title' && (e.key === 'Enter' || e.key === ' ') && this.ready) {
      e.preventDefault();
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.startNewGame(0);
      return;
    }
    if (!this.canPlayerManipulate() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'r' || e.key === 'R') {
      this.audio.unlock();
      this.audio.playSfx('reset');
      this.setLoupeActive(false);
      this.controller.resetToInitial(this.currentStage);
      this.gimmicks?.resetAll();
      this.showNoticeKey('gimmickResetDone', undefined, 1800);
    } else if (e.key === 'h' || e.key === 'H') {
      this.triggerHint();
    } else if (e.key === 'l' || e.key === 'L') {
      this.audio.unlock();
      this.audio.playSfx('ui');
      this.setLoupeActive(!this.loupeActive);
    }
  }

  private handleResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const cap = this.saveData.settings.liteMode ? 1.0 : isCoarsePointer() ? 1.5 : 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(w, h, false);
    this.controller.updateResponsiveProjection(w, h);
    if (this.loupeActive) {
      this.updateLoupePosition(this.loupePos.x, this.loupePos.y);
    }
  }

  private stepSimulation(dt: number): void {
    // While any modal is open, freeze elapsed time, hold judgment and RTA.
    if (this.openModalEl) return;
    const rawDt = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    const stage = this.currentStage;
    const phase = this.currentPhase;
    const reduceMotion = this.saveData.settings.reduceMotion;
    const simDt = this.stageState === 'SLOWMO' && !reduceMotion ? rawDt * 0.25 : rawDt;

    // Periodic check for Real-Time (Auto) Lighting hour transitions
    if (this.saveData.settings.lightingOverride === 'auto' && this.studyAssets) {
      this.realtimeHourCheckAccum += rawDt;
      if (this.realtimeHourCheckAccum >= 30) {
        this.realtimeHourCheckAccum = 0;
        const curHour = new Date().getHours();
        if (curHour !== this.lastRealtimeHour) {
          this.lastRealtimeHour = curHour;
          this.studyAssets.applyTheme(getRealtimeThemeForHour(curHour), false);
        }
      }
    }

    // Auto Lite Mode FPS monitoring (skip while power-saving Chill Mode intentionally throttles to 30fps)
    if (!this.saveData.settings.liteMode && !this.chillMode && rawDt > 0.001) {
      this.fpsAccumTime += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccumTime >= 1.2) {
        const fps = this.fpsFrames / this.fpsAccumTime;
        this.fpsAccumTime = 0;
        this.fpsFrames = 0;
        if (fps < 26) {
          this.lowFpsStreak += 1;
          if (this.lowFpsStreak >= 2) {
            this.lowFpsStreak = 0;
            this.updateSetting({ liteMode: true }, false);
            this.showNoticeKey('statusLiteEnabled', undefined, 2600);
          }
        } else {
          this.lowFpsStreak = 0;
        }
      }
    }

    // Update dynamic audio (Lo-Fi BGM, proximity swell within 30 deg, camera wood friction)
    const isActivelyPlaying =
      this.screen === 'playing' && (this.stageState === 'PLAYING' || this.stageState === 'CHECKING');
    this.audio.updateFrame(
      rawDt,
      this.lastJudgment.angleDeg,
      this.controller.getAngularSpeedDegPerSec(),
      isActivelyPlaying
    );

    // Inspection Mode connoisseur achievement tracker (60s cumulative)
    if (this.stageState === 'INSPECTION') {
      this.saveData.inspectionTotalSec += rawDt;
      if (this.saveData.inspectionTotalSec >= 60 && !this.saveData.achievements.connoisseur) {
        this.unlockAchievement('connoisseur');
      }
    }

    // RTA live timer
    if (this.rtaActive && this.screen === 'playing' && this.stageState !== 'CLEARED') {
      this.rtaElapsedSec += rawDt;
      const rtaText = byId('rta-timer-text');
      if (rtaText) {
        const mins = Math.floor(this.rtaElapsedSec / 60);
        const secs = (this.rtaElapsedSec % 60).toFixed(1).padStart(4, '0');
        rtaText.textContent = `${String(mins).padStart(2, '0')}:${secs}`;
      }
    }

    // Desk-swap transition
    if (this.stageState === 'TRANSITION_IN') {
      this.transitionTimer += rawDt;
      const half = 0.28;
      if (this.transitionTimer < half) {
        const tNorm = this.transitionTimer / half;
        this.studyAssets?.setDeskSwapOffset(-tNorm * tNorm * 1.4);
      } else {
        if (!this.transitionHalfDone) {
          this.transitionHalfDone = true;
          this.mountStageImmediate(this.pendingStageIndex, false);
          this.stageState = 'TRANSITION_IN';
        }
        const tNorm = THREE.MathUtils.clamp((this.transitionTimer - half) / half, 0, 1);
        const ease = 1 - Math.pow(1 - tNorm, 3);
        this.studyAssets?.setDeskSwapOffset(-(1 - ease) * 1.4);
        if (tNorm >= 1) {
          this.studyAssets?.setDeskSwapOffset(0);
          this.stageState = 'DROPPING';
          this.dropTimer = 0;
        }
      }
      this.studyAssets?.updateEffects(rawDt, this.camera, this.controller.pivot, 180, false);
      return;
    }

    const isTitle = this.screen === 'title';
    const allowIdleHint = this.screen === 'playing' && this.stageState === 'PLAYING' && !this.openModalEl;
    const isChillOrbit =
      this.chillMode && (this.stageState === 'INSPECTION' || this.stageState === 'COLLECTION_VIEW');
    this.controller.update(
      simDt,
      stage,
      phase,
      allowIdleHint,
      isTitle || this.stageState === 'KALEIDOSCOPE',
      isChillOrbit
    );

    // Stage-start drop-in animation
    if (this.stageState === 'DROPPING' && this.builtStage) {
      this.dropTimer += rawDt;
      let allLanded = true;
      for (const p of this.builtStage.parts) {
        if (p.phaseIndex !== this.currentPhaseIndex) continue;
        if (!p.isFloating) {
          p.landed = true;
          continue;
        }
        const localT = this.dropTimer - p.dropDelay;
        if (localT < 0) {
          allLanded = false;
          continue;
        }
        const dur = 0.36;
        const u = THREE.MathUtils.clamp(localT / dur, 0, 1);
        const bounce = u < 1 ? (1 - u) * (1 - u) * 1.85 + Math.sin(u * Math.PI) * 0.08 * (1 - u) : 0;
        p.group.position.set(p.basePos.x, p.basePos.y + bounce, p.basePos.z);
        if (u >= 1) {
          if (!p.landed) {
            p.landed = true;
            this.audio.playSfx('land', 0.65);
          }
        } else {
          allLanded = false;
        }
      }
      if (allLanded) {
        this.stageState = 'PLAYING';
        if (!this.openModalEl && !this.controller.isAnimating()) {
          this.controller.setInputLocked(false);
        }
        if (stage.id === 1 && !this.swipeOnboardShown && !this.activeStageOverride) {
          this.swipeOnboardShown = true;
          this.swipeOnboardTimer = 3.0;
          byId('swipe-onboard')?.classList.add('visible');
        }
      }
    }

    if (this.swipeOnboardTimer > 0) {
      this.swipeOnboardTimer = Math.max(0, this.swipeOnboardTimer - rawDt);
      if (this.swipeOnboardTimer <= 0) {
        byId('swipe-onboard')?.classList.remove('visible');
      }
    }

    if (this.stageState === 'SLOWMO') {
      this.slowMoTimer += rawDt;
      const slowMoDur = this.saveData.settings.reduceMotion ? 0.04 : 0.15;
      if (this.slowMoTimer >= slowMoDur) {
        this.finishSlowMoConfirm();
      }
    }

    if (this.stageState === 'PHASE_UNLOCK' && this.builtStage) {
      this.phaseUnlockTimer += rawDt;
      this.setStatusKey('statusPhase1Done', true);
      if (this.phaseUnlockTimer >= 1.15) {
        this.currentPhaseIndex += 1;
        this.builtStage.setActivePhaseVisibility(this.currentPhaseIndex);
        this.refreshStageHudText();
        this.stageState = 'DROPPING';
        this.dropTimer = 0;
        for (const p of this.builtStage.parts) {
          if (p.phaseIndex === this.currentPhaseIndex && p.isFloating) {
            p.landed = false;
            p.group.position.set(p.basePos.x, p.basePos.y + 1.85, p.basePos.z);
          }
        }
      }
    }

    const result = evaluateAnamorphicAlignment(this.camera, this.controller.pivot, stage, phase);
    this.lastJudgment = result;

    this.studyAssets?.updateEffects(
      simDt,
      this.camera,
      this.controller.pivot,
      isActivelyPlaying ? result.angleDeg : 90,
      this.stageState === 'CLEARED' || this.endingActive
    );
    this.gimmicks?.update(rawDt, this.camera);

    this.updatePartVisuals(simDt, result.angleDeg);

    if (this.screen !== 'playing') return;

    if (this.stageState === 'PLAYING' || this.stageState === 'CHECKING') {
      this.stageElapsedSec += rawDt;

      // Record camera trajectory at 0.2s intervals for Personal Best Ghost
      if (!this.activeStageOverride && this.currentGhostSamples.length < 299) {
        this.ghostSampleAccum += rawDt;
        if (this.currentGhostSamples.length === 0 || this.ghostSampleAccum >= 0.2) {
          this.ghostSampleAccum = 0;
          const a = this.controller.getAngles();
          this.currentGhostSamples.push([
            Number(a.azimuthDeg.toFixed(1)),
            Number(a.pitchDeg.toFixed(1)),
            Number(a.distance.toFixed(2)),
          ]);
        }
      }

      // Replay Personal Best Ghost golden light dot on cleared stages
      this.updateGhostPlayback();

      // Stage 1 first-time gentle auto-hint after 20s of moving camera without approaching target
      if (
        stage.id === 1 &&
        !this.activeStageOverride &&
        !this.saveData.records[1]?.cleared &&
        !this.stage1GentleHintShown
      ) {
        if (result.inProximityZone) {
          this.stage1GentleHintShown = true;
        } else if (this.controller.isDragging() || this.controller.getAngularSpeedDegPerSec() > 4) {
          this.stage1MoveTimer += rawDt;
          if (this.stage1MoveTimer >= 20.0) {
            this.stage1GentleHintShown = true;
            this.stage1GentleHintTimer = 5.5;
          }
        }
      }
    } else {
      this.studyAssets?.setGhostDotPosition(null);
    }

    if (this.stage1GentleHintTimer > 0) {
      this.stage1GentleHintTimer = Math.max(0, this.stage1GentleHintTimer - rawDt);
    }
    if (this.hintBannerTimer > 0) {
      this.hintBannerTimer = Math.max(0, this.hintBannerTimer - rawDt);
    }
    if (this.hintArrowTimer > 0) {
      this.hintArrowTimer = Math.max(0, this.hintArrowTimer - rawDt);
      this.updateHintArrowOverlay();
    }

    this.controller.setSlowZone(isActivelyPlaying && result.inSlowZone);

    if (stage.requireDistance) {
      this.updateZoomReadout();
    }

    const glyph = byId('proximity-glyph');
    if (glyph) {
      if (result.inSlowZone) {
        glyph.textContent = '✦';
        glyph.className = 'hot';
      } else if (result.inProximityZone) {
        glyph.textContent = '◈';
        glyph.className = 'warm';
      } else {
        glyph.textContent = '◇';
        glyph.className = '';
      }
    }

    const vahFrame = byId('visual-audio-hint-frame');
    if (vahFrame) {
      if (
        this.saveData.settings.visualAudioHint &&
        (this.stageState === 'PLAYING' || this.stageState === 'CHECKING' || this.stageState === 'SNAPPING')
      ) {
        const intensity = result.isUpValid ? THREE.MathUtils.clamp(1 - result.angleDeg / 35, 0, 1) : 0;
        vahFrame.style.setProperty('--vah-intensity', intensity.toFixed(3));
        vahFrame.classList.toggle('active', intensity > 0.02);
      } else {
        vahFrame.classList.remove('active');
      }
    }

    if (this.stageState === 'CLEARED' || this.stageState === 'INSPECTION') {
      byId('btn-lamp-off')?.classList.remove('visible');
      this.clearCelebrateTime += rawDt;
      if (this.loupeActive) this.setLoupeActive(false);
    } else if (this.stageState === 'SNAPPING') {
      this.setStatusKey('statusAligning', true);
      byId('focus-meter-wrap')?.classList.add('visible');
      const fill = byId('focus-meter-fill');
      if (fill) fill.style.width = `${Math.min(95, Math.round((this.holdTimer / HOLD_CONFIRM_SECONDS) * 100))}%`;
    } else if (this.stageState === 'PLAYING' || this.stageState === 'CHECKING') {
      const fastDragging = this.controller.isDraggingFast();
      const gimmickOk = this.gimmicks?.isStageGimmickConditionMet() ?? true;
      // Rescue button: angle aligned but the desk lamp must be turned off.
      // (On portrait phones the lamp itself can be off-screen at this angle.)
      byId('btn-lamp-off')?.classList.toggle(
        'visible',
        result.aligned && !gimmickOk && (this.gimmicks?.isLampOn() ?? false)
      );
      if (result.aligned && !fastDragging && gimmickOk) {
        this.stageState = 'CHECKING';
        this.holdTimer += rawDt;
        const progress = THREE.MathUtils.clamp(this.holdTimer / HOLD_CONFIRM_SECONDS, 0, 1);
        byId('focus-meter-wrap')?.classList.add('visible');
        const fill = byId('focus-meter-fill');
        if (fill) fill.style.width = `${Math.round(progress * 100)}%`;
        this.setStatusKey('statusHold', true);
        if (this.holdTimer >= HOLD_CONFIRM_SECONDS) {
          this.setLoupeActive(false);
          this.beginSlowMoConfirm();
        }
      } else {
        if (this.stageState === 'CHECKING') {
          this.stageState = 'PLAYING';
          if (!this.openModalEl) {
            this.controller.setInputLocked(false);
          }
        }
        this.holdTimer = Math.max(0, this.holdTimer - rawDt * 2.5);
        if (this.holdTimer <= 0.01) {
          byId('focus-meter-wrap')?.classList.remove('visible');
          const fill = byId('focus-meter-fill');
          if (fill) fill.style.width = '0%';
        }

        if (this.hintBannerTimer > 0) {
          this.setStatusKey('statusHintFired', true);
        } else if (result.aligned && !gimmickOk) {
          this.setStatusKey('gimmickNeedLampOff', true);
        } else if (result.inTolerance && !result.isDistanceValid && stage.requireDistance) {
          this.setStatusKey(
            result.distanceDiff > 0 ? 'statusZoomCloser' : 'statusZoomFarther',
            true
          );
        } else if (result.inSlowZone) {
          this.setStatusKey('statusClose', true);
        } else if (result.inProximityZone) {
          this.setStatusKey('statusWarm', false);
        } else if (this.stage1GentleHintTimer > 0) {
          this.setStatusKey('stage1GentleHint', true);
        } else if (this.controller.isIdleHintActive()) {
          this.setStatusKey('statusIdleGuide', false);
        } else {
          this.activeStatusSpec = null;
          byId('status-pill')?.classList.remove('visible');
        }
      }
    }

    if (this.debugVisible) {
      this.updateDebugPanel();
    }
  }

  private updateGhostPlayback(): void {
    if (!this.studyAssets || this.activeStageOverride || !this.saveData.settings.ghostEnabled) {
      this.studyAssets?.setGhostDotPosition(null);
      return;
    }
    const rec = this.saveData.records[this.currentStage.id];
    const trail = rec?.ghostTrail;
    if (!rec?.cleared || !trail || trail.length < 2) {
      this.studyAssets.setGhostDotPosition(null);
      return;
    }
    const stepPos = this.stageElapsedSec / 0.2;
    const idx0 = Math.min(trail.length - 1, Math.floor(stepPos));
    const idx1 = Math.min(trail.length - 1, idx0 + 1);
    const frac = THREE.MathUtils.clamp(stepPos - idx0, 0, 1);
    const s0 = trail[idx0];
    const s1 = trail[idx1];
    const az = s0[0] + shortestAngleDiffDeg(s0[0], s1[0]) * frac;
    const pt = THREE.MathUtils.lerp(s0[1], s1[1], frac);
    // Project the ghost's viewing ray onto an orbit ring around the desk so it's gracefully visible
    anglesToCameraPosition(az, pt, 2.25, this.controller.pivot, this._ghostPos);
    this.studyAssets.setGhostDotPosition(this._ghostPos);
  }

  private setStatusKey(key: I18nKey, focus: boolean, vars?: Record<string, string | number>): void {
    this.activeStatusSpec = { key, vars, focus };
    this.setStatusMessage(t(this.displayLang, key, vars), focus);
  }

  private setStatusMessage(msg: string, focus: boolean): void {
    const el = byId('status-pill');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    el.classList.toggle('focus-active', focus);
  }

  private updatePartVisuals(dt: number, angleDiffDeg: number): void {
    if (!this.builtStage) return;
    const slowFactor = this.gimmicks?.getHourglassSlowFactor() ?? 1.0;
    this.breathClock += dt * slowFactor;

    // Gentle sparkle rotation on hidden bonus star
    if (this.builtStage.bonusStar && this.builtStage.bonusStar.visible) {
      this.builtStage.bonusStar.rotation.y += dt * 1.4;
      const baseY = (this.builtStage.bonusStar.userData.baseY as number) ?? 0.22;
      this.builtStage.bonusStar.position.y = baseY + Math.sin(this.breathClock * 2.6) * 0.03;
    }

    const ang = this.controller.getAngles();
    const rotDelta = Math.hypot(shortestAngleDiffDeg(this.lastCamAz, ang.azimuthDeg), ang.pitchDeg - this.lastCamPt);
    this.lastCamAz = ang.azimuthDeg;
    this.lastCamPt = ang.pitchDeg;
    const rotSpeedDegPerSec = rotDelta / Math.max(dt, 0.004);
    const glint = THREE.MathUtils.clamp(rotSpeedDegPerSec * 0.0008, 0, 0.24);

    const breathScale =
      this.stageState === 'PLAYING' || this.stageState === 'CHECKING'
        ? THREE.MathUtils.clamp((angleDiffDeg - 5) / 18, 0, 1)
        : 0;

    const musicLift = this.gimmicks?.getMusicBoxLift() ?? 0;
    const hourglassBoost = this.gimmicks?.getHourglassFloatBoost() ?? 0;
    const isDarkStage = this.gimmicks?.isDarkFluorescentStage() ?? false;
    const isDarkActive = this.gimmicks?.isDarkFluorescentActive() ?? false;
    const reduceMotion = this.saveData.settings.reduceMotion;

    const settleBlend = 1 - Math.exp(-16 * Math.max(0, dt));
    const activeParts = this.builtStage.parts.filter((p) => p.phaseIndex === this.currentPhaseIndex);
    activeParts.forEach((p, idx) => {
      if (p.group.userData.baseScale === undefined) {
        p.group.userData.baseScale = p.group.scale.x;
      }
      const baseScale = p.group.userData.baseScale as number;

      if (p.isFloating && (this.stageState === 'PLAYING' || this.stageState === 'CHECKING')) {
        const motionScale = reduceMotion ? 0.15 : 1.0;
        const bobAmp = (0.032 * breathScale + hourglassBoost) * motionScale;
        const bob = Math.sin(this.breathClock * 1.9 + p.breathPhase) * bobAmp;
        const targetY = p.basePos.y + bob + musicLift;
        p.group.position.y = THREE.MathUtils.lerp(p.group.position.y, targetY, 1 - Math.exp(-10 * Math.max(0, dt)));
        p.group.scale.setScalar(THREE.MathUtils.lerp(p.group.scale.x, baseScale, settleBlend));
      } else if (
        p.isFloating &&
        (this.stageState === 'SNAPPING' ||
          this.stageState === 'SLOWMO' ||
          this.stageState === 'CLEARED' ||
          this.stageState === 'INSPECTION' ||
          this.stageState === 'COLLECTION_VIEW')
      ) {
        p.group.position.y = THREE.MathUtils.lerp(p.group.position.y, p.basePos.y, settleBlend);
        // Subtle celebratory scale bloom on lock-in
        if (!reduceMotion && (this.stageState === 'CLEARED' || this.stageState === 'SLOWMO')) {
          const bloom = Math.exp(-Math.pow((this.clearCelebrateTime - idx * 0.08 - 0.12) / 0.22, 2)) * 0.042;
          p.group.scale.setScalar(baseScale * (1 + bloom));
        } else {
          p.group.scale.setScalar(THREE.MathUtils.lerp(p.group.scale.x, baseScale, settleBlend));
        }
      }

      const warmth =
        this.stageState === 'PLAYING' || this.stageState === 'CHECKING'
          ? THREE.MathUtils.clamp(1 - angleDiffDeg / 30, 0, 1)
          : 0;
      let emissiveIntensity = Math.max(0.16 + warmth * 0.24, glint);
      let roughnessBoost = 0;
      let metalnessBoost = 0;
      let champagnePeak = 0;

      // Dark Fluorescent Gimmick (Req 236): vivid bioluminescent glow ONLY when lamp is OFF!
      if (isDarkStage && (this.stageState === 'PLAYING' || this.stageState === 'CHECKING')) {
        if (isDarkActive) {
          emissiveIntensity = 0.92 + warmth * 0.48 + Math.sin(this.breathClock * 3.0 + idx) * 0.08;
          roughnessBoost = -0.15;
        } else {
          emissiveIntensity = 0.04;
        }
      }

      if (this.stageState === 'SNAPPING') {
        emissiveIntensity = 0.72 + 0.22 * Math.sin(this.breathClock * 14);
        roughnessBoost = -0.18;
        metalnessBoost = 0.08;
        champagnePeak = 0.35;
      } else if (this.stageState === 'CLEARED' || this.stageState === 'SLOWMO' || this.stageState === 'PHASE_UNLOCK') {
        const wave = THREE.MathUtils.clamp((this.clearCelebrateTime - idx * 0.11) / 0.32, 0, 1);
        const flashPeak = Math.exp(-Math.pow((this.clearCelebrateTime - idx * 0.11 - 0.16) / 0.26, 2)) * 1.05;
        const pulse = 0.42 + 0.18 * Math.sin(this.clearCelebrateTime * 3.2 - idx * 0.45);
        emissiveIntensity = Math.max(0.36, wave * (0.64 + pulse) + flashPeak);
        roughnessBoost = -0.22 * wave - flashPeak * 0.08;
        metalnessBoost = 0.1 * wave;
        champagnePeak = THREE.MathUtils.clamp(flashPeak * 0.85, 0, 1);
      } else if (this.stageState === 'INSPECTION' || this.stageState === 'COLLECTION_VIEW') {
        emissiveIntensity = 0.28 + 0.1 * Math.sin(this.breathClock * 2.2 + idx * 0.4);
        roughnessBoost = -0.08;
      }

      for (const mat of p.glowMaterials) {
        if (mat.userData.baseRoughness === undefined) {
          mat.userData.baseRoughness = mat.roughness;
        }
        if (mat.userData.baseMetalness === undefined) {
          mat.userData.baseMetalness = mat.metalness;
        }
        if (isDarkActive && this.stageState !== 'CLEARED' && this.stageState !== 'SLOWMO') {
          mat.emissive.setHex(0x63f5ff);
        } else if (champagnePeak > 0.05) {
          mat.emissive.setHex(0xdfa536).lerp(new THREE.Color(0xfff0b2), champagnePeak);
        } else {
          mat.emissive.setHex(
            this.stageState === 'CLEARED' || this.stageState === 'SLOWMO' ? 0xe5ad3a : 0xb88424
          );
        }
        mat.emissiveIntensity = emissiveIntensity;
        mat.roughness = THREE.MathUtils.clamp(
          (mat.userData.baseRoughness as number) + roughnessBoost,
          0.08,
          0.85
        );
        mat.metalness = THREE.MathUtils.clamp(
          (mat.userData.baseMetalness as number) + metalnessBoost,
          0.0,
          0.98
        );
      }
    });
  }

  private loop = (time: number): void => {
    if (this.disposed || this.contextLost) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.05);

    // Power-saving ~30fps cadence in Chill Work/Study Mode
    if (this.chillMode && (this.stageState === 'INSPECTION' || this.stageState === 'COLLECTION_VIEW')) {
      this.chillFrameAccum += dt;
      if (this.chillFrameAccum < 1 / 30) {
        return;
      }
      const steppedDt = Math.min(this.chillFrameAccum, 0.05);
      this.chillFrameAccum = 0;
      if (!this.paused) {
        this.stepSimulation(steppedDt);
      }
      if (this.studyAssets && !this.contextLost) {
        this.renderer.render(this.studyAssets.scene, this.camera);
      }
      return;
    }

    if (!this.paused) {
      this.stepSimulation(dt);
    }

    if (this.studyAssets && !this.contextLost) {
      this.renderer.render(this.studyAssets.scene, this.camera);
      if (this.loupeActive) {
        this.renderLoupeOverlay();
      }
    }
  };

  private getStateSnapshot(): GameStateSnapshot {
    const stage = this.currentStage;
    const ang = this.controller.getAngles();
    const clearedMain = this.getClearedMainCount();
    const totalStars = Object.values(this.saveData.records).reduce((acc, r) => acc + (r.stars || 0), 0);
    return {
      screen: this.screen,
      stageIndex: this.currentStageIndex,
      stageId: stage.id,
      stageName: stage.title[this.lang],
      stageState: this.stageState,
      phaseIndex: this.currentPhaseIndex,
      totalPhases: stage.phases.length,
      score: clearedMain * 100 + totalStars * 25,
      clearedStages: Object.values(this.saveData.records).filter((r) => r.cleared).length,
      totalMainStages: getMainStages().length,
      totalStages: STAGES.length,
      secretUnlocked: this.isSecretUnlocked(),
      inspectionMode: this.stageState === 'INSPECTION',
      endingActive: this.endingActive,
      cleanMode: this.saveData.settings.cleanMode,
      liteMode: this.saveData.settings.liteMode,
      rainyDay: this.saveData.settings.rainyDay,
      chillMode: this.chillMode,
      rtaActive: this.rtaActive,
      rtaElapsedSec: Number(this.rtaElapsedSec.toFixed(1)),
      contextLost: this.contextLost,
      language: this.lang,
      angleDiffDeg: Number(this.lastJudgment.angleDeg.toFixed(2)),
      distanceDiff: Number(this.lastJudgment.distanceDiff.toFixed(3)),
      holdProgress: Number(THREE.MathUtils.clamp(this.holdTimer / HOLD_CONFIRM_SECONDS, 0, 1).toFixed(2)),
      azimuthDeg: Number(ang.azimuthDeg.toFixed(1)),
      pitchDeg: Number(ang.pitchDeg.toFixed(1)),
      distance: Number(ang.distance.toFixed(2)),
      loupeActive: this.loupeActive,
      lampOn: this.gimmicks?.isLampOn() ?? true,
      drawerOpen: this.gimmicks?.isDrawerOpen() ?? false,
      bookOpen: this.gimmicks?.isBookOpen() ?? false,
      darkFluorescentActive: this.gimmicks?.isDarkFluorescentActive() ?? false,
      nightModeActive: this.gimmicks?.isNightModeActive() ?? false,
      player: {
        azimuthDeg: Number(ang.azimuthDeg.toFixed(1)),
        pitchDeg: Number(ang.pitchDeg.toFixed(1)),
        distance: Number(ang.distance.toFixed(2)),
      },
    };
  }

  private runSelfCheck(): SelfCheckReport {
    // 1. Stage data integrity check
    const stageErrors: string[] = [];
    const seenIds = new Set<number>();
    for (const s of STAGES) {
      if (seenIds.has(s.id)) stageErrors.push(`Duplicate stage id: ${s.id}`);
      seenIds.add(s.id);
      if (!s.title?.ja || !s.title?.en) stageErrors.push(`Stage ${s.id}: missing localized title`);
      if (!s.shortName?.ja || !s.shortName?.en) stageErrors.push(`Stage ${s.id}: missing shortName`);
      if (!s.detectiveMemo?.ja || !s.detectiveMemo?.en) stageErrors.push(`Stage ${s.id}: missing detectiveMemo`);
      if (!s.clearDesc?.ja || !s.clearDesc?.en) stageErrors.push(`Stage ${s.id}: missing clearDesc`);
      if (!STAGE_THEMES[s.theme]) stageErrors.push(`Stage ${s.id}: invalid theme "${s.theme}"`);
      if (!Array.isArray(s.phases) || s.phases.length === 0) {
        stageErrors.push(`Stage ${s.id}: no phases defined`);
      } else {
        s.phases.forEach((ph, idx) => {
          if (!Number.isFinite(ph.targetAzimuthDeg) || !Number.isFinite(ph.targetPitchDeg) || !Number.isFinite(ph.targetDistance)) {
            stageErrors.push(`Stage ${s.id} phase ${idx}: invalid target camera numbers`);
          }
          if (!Array.isArray(ph.parts) || ph.parts.length === 0) {
            stageErrors.push(`Stage ${s.id} phase ${idx}: no parts`);
          }
        });
      }
    }

    // 2. Key DOM buttons & modals null check
    const requiredDomIds = [
      'game-canvas',
      'title-screen',
      'btn-start-new',
      'btn-continue',
      'btn-daily',
      'btn-create',
      'hud',
      'status-pill',
      'btn-chapters',
      'btn-settings',
      'btn-hint',
      'btn-reset',
      'btn-restart-stage',
      'btn-loupe-corner',
      'clear-overlay',
      'btn-aha-replay',
      'btn-inspect',
      'btn-snapshot',
      'btn-share-sns',
      'next-stage-btn',
      'inspect-bar',
      'btn-inspect-reveal',
      'btn-inspect-chill',
      'btn-exit-inspect',
      'collection-bar',
      'btn-col-toggle',
      'btn-col-chill',
      'btn-col-sound',
      'btn-col-exit',
      'chapters-modal',
      'play-stats-section',
      'play-stats-grid',
      'settings-modal',
      'lighting-seg-group',
      'btn-rain-off',
      'btn-rain-on',
      'btn-ghost-off',
      'btn-ghost-on',
      'howto-modal',
      'create-modal',
      'code-modal',
      'snapshot-modal',
      'crest-modal',
    ];
    const missingDom = requiredDomIds.filter((id) => document.getElementById(id) === null);

    // 3. Save data read/write round-trip check (uses isolated probe key)
    const storageResult = runStorageSelfTest();

    // 4. i18n dictionary key completeness check (ja vs en)
    const dicts = getI18nDictionaries();
    const jaKeys = Object.keys(dicts.ja);
    const enKeys = Object.keys(dicts.en);
    const enSet = new Set(enKeys);
    const jaSet = new Set(jaKeys);
    const missingInEn = jaKeys.filter((k) => !enSet.has(k));
    const missingInJa = enKeys.filter((k) => !jaSet.has(k));
    const emptyKeys: string[] = [];
    for (const k of jaKeys) {
      if (!dicts.ja[k as keyof typeof dicts.ja]?.trim()) emptyKeys.push(`ja.${k}`);
    }
    for (const k of enKeys) {
      if (!dicts.en[k as keyof typeof dicts.en]?.trim()) emptyKeys.push(`en.${k}`);
    }

    const report: SelfCheckReport = {
      passed:
        stageErrors.length === 0 &&
        missingDom.length === 0 &&
        storageResult.ok &&
        missingInEn.length === 0 &&
        missingInJa.length === 0 &&
        emptyKeys.length === 0,
      stages: { ok: stageErrors.length === 0, count: STAGES.length, errors: stageErrors },
      dom: { ok: missingDom.length === 0, checked: requiredDomIds.length, missing: missingDom },
      storage: storageResult,
      i18n: {
        ok: missingInEn.length === 0 && missingInJa.length === 0 && emptyKeys.length === 0,
        jaKeys: jaKeys.length,
        enKeys: enKeys.length,
        missingInEn,
        missingInJa,
        emptyKeys,
      },
    };

    console.group(`[PERSPECTIVE DIORAMA] Self-Check: ${report.passed ? 'PASS' : 'FAIL'}`);
    console.log('1. Stages:', report.stages);
    console.log('2. DOM Elements:', report.dom);
    console.log('3. Save Storage:', report.storage);
    console.log('4. i18n Dictionaries:', report.i18n);
    console.groupEnd();

    return report;
  }

  private registerWindowHandle(): void {
    // Debug/QA handle is exposed only with ?debug=1 in the URL.
    try {
      if (new URLSearchParams(window.location.search).get('debug') !== '1') return;
    } catch {
      return;
    }
    const self = this;
    const handle: GameHandle = {
      get state() {
        return self.getStateSnapshot();
      },
      sim(seconds: number) {
        const steps = Math.max(1, Math.round(seconds * 60));
        const stepDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          self.stepSimulation(stepDt);
        }
        if (self.studyAssets && !self.contextLost) {
          self.renderer.render(self.studyAssets.scene, self.camera);
          if (self.loupeActive) {
            self.renderLoupeOverlay();
          }
        }
      },
      pause() {
        self.paused = true;
      },
      resume() {
        self.paused = false;
      },
      setCameraAngle(azimuthDeg: number, pitchDeg: number, distance?: number) {
        self.controller.setAnglesImmediate(azimuthDeg, pitchDeg, distance);
        self.stepSimulation(0.016);
        if (self.studyAssets && !self.contextLost) {
          self.renderer.render(self.studyAssets.scene, self.camera);
        }
      },
      snapToTarget() {
        if (self.gimmicks && !self.gimmicks.isStageGimmickConditionMet()) {
          self.gimmicks.toggleLamp();
        }
        const phase = self.currentPhase;
        self.controller.setAnglesImmediate(
          phase.targetAzimuthDeg,
          phase.targetPitchDeg,
          phase.targetDistance
        );
        self.stepSimulation(0.016);
        if (self.studyAssets && !self.contextLost) {
          self.renderer.render(self.studyAssets.scene, self.camera);
        }
      },
      loadStageById(stageId: number) {
        const idx = STAGES.findIndex((s) => s.id === stageId);
        if (idx >= 0) {
          self.activeStageOverride = null;
          self.mountStageImmediate(idx, false);
          handle.sim(1.2);
        }
      },
      toggleLamp() {
        self.gimmicks?.toggleLamp();
        self.stepSimulation(0.016);
      },
      toggleDrawer() {
        self.gimmicks?.toggleDrawer();
        self.stepSimulation(0.016);
      },
      toggleBook() {
        self.gimmicks?.toggleBook();
        self.stepSimulation(0.016);
      },
      toggleLoupe(active?: boolean) {
        self.setLoupeActive(active !== undefined ? active : !self.loupeActive);
        if (self.studyAssets && !self.contextLost) {
          self.renderer.render(self.studyAssets.scene, self.camera);
          if (self.loupeActive) {
            self.renderLoupeOverlay();
          }
        }
      },
      triggerGimmick(type: DeskGimmickType) {
        self.gimmicks?.triggerGimmickByType(type);
        self.stepSimulation(0.016);
      },
      resetDesk() {
        self.setLoupeActive(false);
        self.controller.resetToInitial(self.currentStage);
        self.gimmicks?.resetAll();
        self.stepSimulation(0.016);
      },
      simulateContextLost() {
        self.handleContextLost(new Event('webglcontextlost'));
      },
      applyLanguage(lang: Language) {
        self.updateSetting({ language: lang }, false);
      },
    };
    window.game = handle;
    window.runSelfCheck = () => self.runSelfCheck();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    const timers: Array<number | null> = [
      this.nextBtnFadeTimeout,
      this.flavorTimeout,
      this.stampTimeout,
      this.noticeTimeout,
      this.ahaReplayRestoreTimeout,
      this.loadingHideTimeout,
      this.orientationResizeTimeout,
      this.qaCtxRestoreTimeout,
    ];
    for (const id of timers) {
      if (id !== null) window.clearTimeout(id);
    }
    this.nextBtnFadeTimeout = null;
    this.flavorTimeout = null;
    this.stampTimeout = null;
    this.noticeTimeout = null;
    this.ahaReplayRestoreTimeout = null;
    this.loadingHideTimeout = null;
    this.orientationResizeTimeout = null;
    this.qaCtxRestoreTimeout = null;

    this.unsubscribeAutoSave?.();
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('orientationchange', this.onOrientationChangeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('popstate', this.onPopStateBound);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.controller.dispose();
    this.audio.dispose();
    this.gimmicks?.dispose();
    if (this.builtStage && this.studyAssets) {
      this.studyAssets.deskRoot.remove(this.builtStage.root);
      disposeObjectTree(this.builtStage.root);
    }
    this.studyAssets?.dispose();
    this.renderer.dispose();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AnamorphicDeskGame();
});
