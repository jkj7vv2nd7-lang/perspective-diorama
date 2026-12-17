/**
 * ============================================================================
 * PERSPECTIVE DIORAMA — 木の上の鍵パズル
 * Remix-Friendly Master Configuration (Colors, Lighting, Achievements, QA)
 * ============================================================================
 * Title: PERSPECTIVE DIORAMA (木の上の鍵パズル)
 * Genre: 3D Anamorphic Perspective Puzzle
 * Controls: Drag / Swipe / WASD / Arrow Keys to Orbit 360°,
 *           Pinch / Wheel / +/- to Zoom (Secret Stages),
 *           Tap Props for ASMR sounds, R: Reset View, Shift+D: Debug, H: Hint,
 *           L: Loupe, C: Clean Mode, Esc: Close Modal / Exit Inspection.
 * Remix Tip: Edit palettes, star thresholds, presets, or QA_MENU_ENABLED below!
 */

import type { AchievementId, LightingOverride, LocalizedText, PresetShapeId, StageThemeId } from './types';

/** Set to true during development to show the developer QA jump menu */
export const QA_MENU_ENABLED = false;

/** Star rating thresholds (Stage clear always awards >= 1 star so players never get stuck) */
export const STAR_THRESHOLDS = {
  goldEyeMaxSeconds: 15.0, // No hint + <= 15s -> 3 stars (Golden Eye)
  silverMaxSeconds: 28.0,  // No hint OR <= 28s -> 2 stars
};

/** Default audio levels (60% so first launch is gentle and never startling) */
export const DEFAULT_AUDIO_LEVELS = {
  bgmVolume: 0.6,
  sfxVolume: 0.6,
  ambientVolume: 0.45,
};

export interface StageThemePalette {
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  mainLightHex: number;
  mainLightIntensity: number;
  mainLightPos: [number, number, number];
  deskTintHex: number;
  blotterHex: number;
  windowSkyTop: string;
  windowSkyBottom: string;
  windowAccent: string;
  windowStars: boolean;
}

/** Stage lighting & window sky palettes (Remix-ready) */
export const STAGE_THEMES: Record<StageThemeId, StageThemePalette> = {
  morning: {
    bgHex: 0x201914,
    fogHex: 0x201914,
    fogDensity: 0.046,
    hemiSkyHex: 0xfff5e4,
    hemiGroundHex: 0x4b3424,
    hemiIntensity: 1.55,
    mainLightHex: 0xffe9c4,
    mainLightIntensity: 2.85,
    mainLightPos: [4.8, 7.6, 3.6],
    deskTintHex: 0xfff0dc,
    blotterHex: 0x21362a,
    windowSkyTop: '#4c6d8a',
    windowSkyBottom: '#f2c896',
    windowAccent: '#fff0c8',
    windowStars: false,
  },
  midnight: {
    bgHex: 0x0e111b,
    fogHex: 0x0e111b,
    fogDensity: 0.056,
    hemiSkyHex: 0xb8ccff,
    hemiGroundHex: 0x211924,
    hemiIntensity: 1.28,
    mainLightHex: 0xffd79c,
    mainLightIntensity: 2.6,
    mainLightPos: [4.2, 6.8, -3.5],
    deskTintHex: 0xd0c6be,
    blotterHex: 0x162033,
    windowSkyTop: '#0b1024',
    windowSkyBottom: '#1c2b4a',
    windowAccent: '#e8f0ff',
    windowStars: true,
  },
  afternoon: {
    bgHex: 0x1c140e,
    fogHex: 0x1c140e,
    fogDensity: 0.05,
    hemiSkyHex: 0xffe6c4,
    hemiGroundHex: 0x422818,
    hemiIntensity: 1.42,
    mainLightHex: 0xffd194,
    mainLightIntensity: 2.9,
    mainLightPos: [5.0, 6.4, 2.2],
    deskTintHex: 0xf7dfc4,
    blotterHex: 0x233022,
    windowSkyTop: '#4f7c9b',
    windowSkyBottom: '#e7d5b5',
    windowAccent: '#fff4d4',
    windowStars: false,
  },
  dusk: {
    bgHex: 0x1f1318,
    fogHex: 0x1f1318,
    fogDensity: 0.052,
    hemiSkyHex: 0xffcfb8,
    hemiGroundHex: 0x3b2128,
    hemiIntensity: 1.4,
    mainLightHex: 0xffb782,
    mainLightIntensity: 2.8,
    mainLightPos: [-4.4, 6.6, 4.2],
    deskTintHex: 0xf0cfc0,
    blotterHex: 0x2a2330,
    windowSkyTop: '#33203d',
    windowSkyBottom: '#df7850',
    windowAccent: '#ffcf96',
    windowStars: false,
  },
  twilight: {
    bgHex: 0x15101a,
    fogHex: 0x15101a,
    fogDensity: 0.054,
    hemiSkyHex: 0xe8d4ff,
    hemiGroundHex: 0x32211a,
    hemiIntensity: 1.35,
    mainLightHex: 0xffdfa8,
    mainLightIntensity: 2.85,
    mainLightPos: [4.4, 7.2, 3.8],
    deskTintHex: 0xe6d4c4,
    blotterHex: 0x241d31,
    windowSkyTop: '#161433',
    windowSkyBottom: '#5a3a6b',
    windowAccent: '#f5d4ff',
    windowStars: true,
  },
  chronometer: {
    bgHex: 0x18130e,
    fogHex: 0x18130e,
    fogDensity: 0.05,
    hemiSkyHex: 0xfff0d4,
    hemiGroundHex: 0x38271a,
    hemiIntensity: 1.44,
    mainLightHex: 0xffe0a6,
    mainLightIntensity: 2.8,
    mainLightPos: [-4.2, 7.0, -3.4],
    deskTintHex: 0xedd8c0,
    blotterHex: 0x1b2b28,
    windowSkyTop: '#1d2733',
    windowSkyBottom: '#4b5563',
    windowAccent: '#d4e2f0',
    windowStars: true,
  },
  starlight: {
    bgHex: 0x0b0d17,
    fogHex: 0x0b0d17,
    fogDensity: 0.058,
    hemiSkyHex: 0xd0deff,
    hemiGroundHex: 0x231b2b,
    hemiIntensity: 1.32,
    mainLightHex: 0xffe7b8,
    mainLightIntensity: 2.7,
    mainLightPos: [3.8, 7.4, 3.8],
    deskTintHex: 0xc8c4cc,
    blotterHex: 0x15192e,
    windowSkyTop: '#070918',
    windowSkyBottom: '#1c1842',
    windowAccent: '#c4d8ff',
    windowStars: true,
  },
};

/** Resolve natural study lighting theme from local device hour (0-23) */
export function getRealtimeThemeForHour(hour: number): StageThemeId {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 16) return 'afternoon';
  if (h >= 16 && h < 20) return 'dusk';
  return 'midnight';
}

/** Unlockable global lighting theme overrides */
export const LIGHTING_OVERRIDE_DEFS: Record<
  LightingOverride,
  { unlockClears: number; label: LocalizedText; mappedTheme?: StageThemeId }
> = {
  stage: {
    unlockClears: 0,
    label: { ja: 'ステージ標準', en: 'Stage Default' },
  },
  auto: {
    unlockClears: 0,
    label: { ja: '時刻連動（自動）', en: 'Auto (Time)' },
  },
  daylight: {
    unlockClears: 0,
    label: { ja: '温かな昼光', en: 'Warm Daylight' },
    mappedTheme: 'morning',
  },
  sunset: {
    unlockClears: 2,
    label: { ja: '夕暮れのオレンジ', en: 'Sunset Amber' },
    mappedTheme: 'dusk',
  },
  midnight: {
    unlockClears: 4,
    label: { ja: '深夜の月明かり', en: 'Midnight Moon' },
    mappedTheme: 'midnight',
  },
};

/** Achievement definitions (Notebook Stamp style) */
export interface AchievementDef {
  id: AchievementId;
  icon: string;
  title: LocalizedText;
  desc: LocalizedText;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_illusion',
    icon: '🗝',
    title: { ja: '初めての錯視', en: 'First Illusion' },
    desc: { ja: 'いずれかのステージを初めて発見する', en: 'Discover your very first perspective illusion' },
  },
  {
    id: 'golden_eye',
    icon: '👁',
    title: { ja: 'ゴールド・アイ', en: 'Golden Eye' },
    desc: { ja: 'ノーヒント＆15秒以内で星3を獲得する', en: 'Earn 3 stars (No Hint & under 15s)' },
  },
  {
    id: 'bonus_hunter',
    icon: '✦',
    title: { ja: '死角の星探し', en: 'Star Seeker' },
    desc: { ja: '机の死角に隠された小さな星を見つける', en: 'Find a hidden bonus star on the desk' },
  },
  {
    id: 'connoisseur',
    icon: '🔭',
    title: { ja: '夜の鑑賞家', en: 'Night Connoisseur' },
    desc: { ja: '鑑賞モードで合計1分以上じっくり眺める', en: 'Spend over 1 minute admiring Inspection Mode' },
  },
  {
    id: 'all_clear',
    icon: '👑',
    title: { ja: '秘密の手紙の継承者', en: 'Heir of the Study' },
    desc: { ja: '本編の全ステージを発見し紋章を完成させる', en: 'Discover all main stages and unite the crest' },
  },
  {
    id: 'artisan',
    icon: '✎',
    title: { ja: '錯視の創造主', en: 'Illusion Artisan' },
    desc: { ja: 'カスタム錯視を作成しテストクリアする', en: 'Create and verify your own custom puzzle' },
  },
];

export const PRESET_SHAPE_LABELS: Record<PresetShapeId, LocalizedText> = {
  heart: { ja: 'ハート', en: 'Heart' },
  star: { ja: '星', en: 'Star' },
  cat: { ja: '小猫', en: 'Cat' },
  crown: { ja: '王冠', en: 'Crown' },
};
