export type ScreenMode = 'title' | 'playing' | 'gameover';

export type StageState =
  | 'TRANSITION_IN'
  | 'DROPPING'
  | 'PLAYING'
  | 'CHECKING'
  | 'SNAPPING'
  | 'SLOWMO'
  | 'PHASE_UNLOCK'
  | 'CLEARED'
  | 'INSPECTION'
  | 'COLLECTION_VIEW'
  | 'KALEIDOSCOPE';

export type Language = 'ja' | 'en';
export type SensitivityLevel = 'low' | 'medium' | 'high';
export type LightingOverride = 'stage' | 'auto' | 'daylight' | 'sunset' | 'midnight';
export type DummyMaterialKind = 'wood' | 'ceramic' | 'metal';

export type StageThemeId =
  | 'morning'
  | 'midnight'
  | 'afternoon'
  | 'dusk'
  | 'twilight'
  | 'chronometer'
  | 'starlight';

export type SilhouetteType =
  | 'key'
  | 'constellation'
  | 'seven'
  | 'butterfly'
  | 'chest_emblem'
  | 'pocket_watch'
  | 'stardust'
  | 'hourglass'
  | 'crescent_key'
  | 'custom';

export type PuzzleArchetype =
  | 'golden_key'
  | 'constellation'
  | 'shadow_seven'
  | 'butterfly'
  | 'key_and_chest'
  | 'pocket_watch'
  | 'stardust_secret'
  | 'lunar_hourglass'
  | 'crescent_key'
  | 'custom_voxel';

export type PresetShapeId = 'heart' | 'star' | 'cat' | 'crown';

export type AchievementId =
  | 'first_illusion'
  | 'golden_eye'
  | 'bonus_hunter'
  | 'connoisseur'
  | 'all_clear'
  | 'artisan';

export interface LocalizedText {
  ja: string;
  en: string;
}

export interface CustomVoxelCell {
  x: number; // normalized -1..1
  y: number; // normalized -1..1
  layer: number; // 0..2 depth slice
  colorHex?: number;
}

export interface CustomPuzzleSpec {
  mode: 'text' | 'preset' | 'image';
  label: string;
  text?: string;
  preset?: PresetShapeId;
  cells: CustomVoxelCell[];
  targetAzimuthDeg: number;
  targetPitchDeg: number;
  seedCode?: string;
  creatorName?: string;
  clearNote?: string;
  isDaily?: boolean;
  dailyDate?: string;
}

export interface WorkshopItem {
  id: string;
  mode: 'text' | 'preset' | 'image';
  label: string;
  text?: string;
  preset?: PresetShapeId;
  seedCode: string;
  creatorName?: string;
  clearNote?: string;
  updatedAt: number;
}

export interface PartPlacementSpec {
  id: string;
  /** Signed depth offset along target view ray: negative = closer to camera, positive = farther */
  depthOffset: number;
  /** Segment identifier interpreted by the puzzle builder */
  segment: string;
  /** Whether this part floats (gets gentle idle breathing that stills near solution) */
  floating?: boolean;
}

export interface StagePhaseConfig {
  phaseIndex: number;
  label: LocalizedText;
  silhouetteType: SilhouetteType;
  targetAzimuthDeg: number;
  targetPitchDeg: number;
  targetDistance: number;
  toleranceDeg?: number;
  parts: PartPlacementSpec[];
}

export interface StageConfig {
  id: number;
  isSecret?: boolean;
  isNightMode?: boolean;
  isCustom?: boolean;
  isDaily?: boolean;
  archetype: PuzzleArchetype;
  title: LocalizedText;
  shortName: LocalizedText;
  flavorText: LocalizedText;
  detectiveMemo: LocalizedText;
  clearDesc: LocalizedText;
  theme: StageThemeId;
  bgmRootHz?: number;
  bonusStarPos?: [number, number, number];
  /** Initial camera angles (70-110 deg off from phase 0 target) */
  initialAzimuthDeg: number;
  initialPitchDeg: number;
  initialDistance: number;
  requireDistance: boolean;
  minDistance: number;
  maxDistance: number;
  distanceTolerance: number;
  pivotY: number;
  /** Extra decoy props for high-difficulty secret stage */
  extraDummies?: boolean;
  /** Custom voxel/image puzzle data when archetype === 'custom_voxel' */
  customSpec?: CustomPuzzleSpec;
  /** 1 phase for normal stages, 2 phases for Stage 5 */
  phases: StagePhaseConfig[];
}

export interface CameraAngles {
  azimuthDeg: number;
  pitchDeg: number;
  distance: number;
}

export interface JudgmentResult {
  angleDeg: number;
  dot: number;
  vectorDistance: number;
  isUpValid: boolean;
  distanceDiff: number;
  isDistanceValid: boolean;
  inProximityZone: boolean; // <= 30 deg
  inSlowZone: boolean;      // <= 12 deg
  inSnapZone: boolean;      // <= 5 deg
  canSnap: boolean;         // inSnapZone + within snap distance window
  inTolerance: boolean;     // <= stage tolerance
  aligned: boolean;
}

export interface UserSettings {
  language: Language;
  sensitivity: SensitivityLevel;
  invertRotation: boolean;
  muted: boolean;
  bgmVolume: number;      // 0..1 (default 0.6)
  sfxVolume: number;      // 0..1 (default 0.6)
  ambientEnabled: boolean;
  ambientVolume: number;  // 0..1
  rainyDay: boolean;
  assistVisible: boolean;
  lightingOverride: LightingOverride;
  cleanMode: boolean;
  liteMode: boolean;
  reduceMotion: boolean;
  visualAudioHint: boolean;
  leftHandedLayout: boolean;
  ghostEnabled: boolean;
}

export type GhostSample = [number, number, number]; // [azimuthDeg, pitchDeg, distance]

export interface StageClearRecord {
  cleared: boolean;
  bestTimeSec: number | null;
  usedHint: boolean;
  stars: number; // 0..3
  bonusStarFound: boolean;
  ghostTrail?: GhostSample[];
}

export interface PlayStats {
  totalDiscoveryTimeSec: number;
  totalClears: number;
  noHintClears: number;
  retryCount: number;
}

export interface DailyRecord {
  date: string; // YYYY-MM-DD
  bestTimeSec: number;
}

export interface SaveData {
  schemaVersion: number;
  records: Record<number, StageClearRecord>;
  achievements: Record<AchievementId, boolean>;
  inspectionTotalSec: number;
  dailyRecords: Record<string, DailyRecord>;
  bestRtaSec: number | null;
  lastPlayedStageIndex: number;
  stats: PlayStats;
  settings: UserSettings;
}

export interface SelfCheckReport {
  passed: boolean;
  stages: { ok: boolean; count: number; errors: string[] };
  dom: { ok: boolean; checked: number; missing: string[] };
  storage: { ok: boolean; detail: string };
  i18n: { ok: boolean; jaKeys: number; enKeys: number; missingInEn: string[]; missingInJa: string[]; emptyKeys: string[] };
}

export type DeskGimmickType =
  | 'lamp'
  | 'drawer'
  | 'music_box'
  | 'book'
  | 'hourglass'
  | 'globe';

export interface GameStateSnapshot {
  screen: ScreenMode;
  stageIndex: number;
  stageId: number;
  stageName: string;
  stageState: StageState;
  phaseIndex: number;
  totalPhases: number;
  score: number;
  clearedStages: number;
  totalMainStages: number;
  totalStages: number;
  secretUnlocked: boolean;
  inspectionMode: boolean;
  endingActive: boolean;
  cleanMode: boolean;
  liteMode: boolean;
  rainyDay: boolean;
  chillMode: boolean;
  rtaActive: boolean;
  rtaElapsedSec: number;
  contextLost: boolean;
  language: Language;
  angleDiffDeg: number;
  distanceDiff: number;
  holdProgress: number;
  azimuthDeg: number;
  pitchDeg: number;
  distance: number;
  loupeActive: boolean;
  lampOn: boolean;
  drawerOpen: boolean;
  bookOpen: boolean;
  darkFluorescentActive: boolean;
  nightModeActive: boolean;
  player: {
    azimuthDeg: number;
    pitchDeg: number;
    distance: number;
  };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setCameraAngle(azimuthDeg: number, pitchDeg: number, distance?: number): void;
  snapToTarget(): void;
  loadStageById(stageId: number): void;
  toggleLamp?(): void;
  toggleDrawer?(): void;
  toggleBook?(): void;
  toggleLoupe?(active?: boolean): void;
  triggerGimmick?(type: DeskGimmickType): void;
  resetDesk?(): void;
  simulateContextLost?(): void;
  applyLanguage?(lang: Language): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    runSelfCheck?: () => SelfCheckReport;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete?(key: string): Promise<void>;
        onAutoSave?(
          callback: (reason: string) => Record<string, unknown> | void,
          options?: { intervalMs?: number }
        ): () => void;
      };
      gamepad?: {
        setControls(config: unknown): void;
      };
    };
  }
}
