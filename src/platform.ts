import { DEFAULT_AUDIO_LEVELS } from './config';
import type { AchievementId, GhostSample, Language, LightingOverride, PlayStats, SaveData, UserSettings, WorkshopItem } from './types';

const SAVE_KEY = 'wood_desk_key_puzzle_save_v2'; // Preserve v2 key for backward-compatible upgrades!
const LANG_KEY = 'perspective_diorama_lang_v1';
const WORKSHOP_KEY = 'perspective_diorama_workshop_v1';
const MAX_WORKSHOP_ITEMS = 5;
const SCHEMA_VERSION = 4;
const memoryStore = new Map<string, unknown>();

/** Detect initial language from browser locale: ja* -> 'ja', otherwise 'en' */
export function detectSystemLanguage(): Language {
  try {
    const navLang = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    return navLang.toLowerCase().startsWith('ja') ? 'ja' : 'en';
  } catch {
    return 'ja';
  }
}

/** Safely load persisted language from localStorage (with try-catch + memory fallback) */
export function loadSavedLanguage(): Language | null {
  try {
    const stored = window.localStorage.getItem(LANG_KEY);
    if (stored === 'ja' || stored === 'en') {
      memoryStore.set(LANG_KEY, stored);
      return stored;
    }
  } catch {
    // Sandboxed iframe or private mode without localStorage
  }
  const mem = memoryStore.get(LANG_KEY);
  return mem === 'ja' || mem === 'en' ? mem : null;
}

/** Safely save selected language to localStorage (with try-catch + memory fallback) */
export function saveLanguagePreference(lang: Language): void {
  memoryStore.set(LANG_KEY, lang);
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Sandboxed iframe or quota exceeded
  }
}

/** Resolve initial language: saved preference if present, else browser locale */
export function resolveInitialLanguage(): Language {
  return loadSavedLanguage() ?? detectSystemLanguage();
}

export const DEFAULT_SETTINGS: UserSettings = {
  language: 'ja',
  sensitivity: 'medium',
  invertRotation: false,
  muted: false,
  bgmVolume: DEFAULT_AUDIO_LEVELS.bgmVolume,
  sfxVolume: DEFAULT_AUDIO_LEVELS.sfxVolume,
  ambientEnabled: true,
  ambientVolume: DEFAULT_AUDIO_LEVELS.ambientVolume,
  rainyDay: false,
  assistVisible: true,
  lightingOverride: 'stage',
  cleanMode: false,
  liteMode: false,
  reduceMotion: false,
  visualAudioHint: false,
  leftHandedLayout: false,
  ghostEnabled: true,
};

export const DEFAULT_ACHIEVEMENTS: Record<AchievementId, boolean> = {
  first_illusion: false,
  golden_eye: false,
  bonus_hunter: false,
  connoisseur: false,
  all_clear: false,
  artisan: false,
};

export const DEFAULT_STATS: PlayStats = {
  totalDiscoveryTimeSec: 0,
  totalClears: 0,
  noHintClears: 0,
  retryCount: 0,
};

export const DEFAULT_SAVE: SaveData = {
  schemaVersion: SCHEMA_VERSION,
  records: {},
  achievements: { ...DEFAULT_ACHIEVEMENTS },
  inspectionTotalSec: 0,
  dailyRecords: {},
  bestRtaSec: null,
  lastPlayedStageIndex: 0,
  stats: { ...DEFAULT_STATS },
  settings: { ...DEFAULT_SETTINGS },
};

function clamp01(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.min(1, Math.max(0, val)) : fallback;
}

function parseLighting(val: unknown): LightingOverride {
  if (val === 'auto' || val === 'daylight' || val === 'sunset' || val === 'midnight' || val === 'stage') {
    return val;
  }
  return 'stage';
}

function parseGhostTrail(raw: unknown): GhostSample[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: GhostSample[] = [];
  for (const pt of raw) {
    if (
      Array.isArray(pt) &&
      pt.length >= 3 &&
      typeof pt[0] === 'number' &&
      Number.isFinite(pt[0]) &&
      typeof pt[1] === 'number' &&
      Number.isFinite(pt[1]) &&
      typeof pt[2] === 'number' &&
      Number.isFinite(pt[2])
    ) {
      out.push([pt[0], pt[1], pt[2]]);
      if (out.length >= 300) break;
    }
  }
  return out.length >= 2 ? out : undefined;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export function createFreshSave(): SaveData {
  return {
    schemaVersion: SCHEMA_VERSION,
    records: {},
    achievements: { ...DEFAULT_ACHIEVEMENTS },
    inspectionTotalSec: 0,
    dailyRecords: {},
    bestRtaSec: null,
    lastPlayedStageIndex: 0,
    stats: { ...DEFAULT_STATS },
    settings: {
      ...DEFAULT_SETTINGS,
      language: resolveInitialLanguage(),
    },
  };
}

export function hydrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    return createFreshSave();
  }
  const obj = raw as Partial<SaveData>;
  const s = (obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) as Partial<UserSettings>;

  const savedLangPref = loadSavedLanguage();
  const resolvedLang: Language =
    savedLangPref ?? (s.language === 'ja' || s.language === 'en' ? s.language : detectSystemLanguage());

  const settings: UserSettings = {
    language: resolvedLang,
    sensitivity: s.sensitivity === 'low' || s.sensitivity === 'high' ? s.sensitivity : 'medium',
    invertRotation: Boolean(s.invertRotation),
    muted: Boolean(s.muted),
    bgmVolume: clamp01(s.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
    sfxVolume: clamp01(s.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    ambientEnabled: s.ambientEnabled !== false,
    ambientVolume: clamp01(s.ambientVolume, DEFAULT_SETTINGS.ambientVolume),
    rainyDay: Boolean(s.rainyDay),
    assistVisible: s.assistVisible !== false,
    lightingOverride: parseLighting(s.lightingOverride),
    cleanMode: Boolean(s.cleanMode),
    liteMode: Boolean(s.liteMode),
    reduceMotion: Boolean(s.reduceMotion),
    visualAudioHint: Boolean(s.visualAudioHint),
    leftHandedLayout: Boolean(s.leftHandedLayout),
    ghostEnabled: s.ghostEnabled !== false,
  };

  const records: SaveData['records'] = {};
  if (obj.records && typeof obj.records === 'object') {
    for (const [k, rec] of Object.entries(obj.records)) {
      const id = Number(k);
      if (!Number.isFinite(id) || !rec || typeof rec !== 'object') continue;
      const r = rec as Partial<SaveData['records'][number]>;
      const cleared = Boolean(r.cleared);
      const bestTimeSec =
        typeof r.bestTimeSec === 'number' && Number.isFinite(r.bestTimeSec) && r.bestTimeSec >= 0
          ? r.bestTimeSec
          : null;
      const usedHint = Boolean(r.usedHint);
      const stars =
        typeof r.stars === 'number' && Number.isFinite(r.stars)
          ? Math.min(3, Math.max(0, Math.round(r.stars)))
          : cleared
            ? usedHint
              ? 1
              : 2
            : 0;
      const ghostTrail = parseGhostTrail(r.ghostTrail);
      records[id] = {
        cleared,
        bestTimeSec,
        usedHint,
        stars,
        bonusStarFound: Boolean(r.bonusStarFound),
        ...(ghostTrail ? { ghostTrail } : {}),
      };
    }
  }

  const achievements: Record<AchievementId, boolean> = { ...DEFAULT_ACHIEVEMENTS };
  if (obj.achievements && typeof obj.achievements === 'object') {
    for (const key of Object.keys(DEFAULT_ACHIEVEMENTS) as AchievementId[]) {
      achievements[key] = Boolean((obj.achievements as Record<string, unknown>)[key]);
    }
  }

  const dailyRecords: SaveData['dailyRecords'] = {};
  if (obj.dailyRecords && typeof obj.dailyRecords === 'object') {
    for (const [dateKey, rec] of Object.entries(obj.dailyRecords)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !rec || typeof rec !== 'object') continue;
      const best = (rec as { bestTimeSec?: unknown }).bestTimeSec;
      if (typeof best === 'number' && Number.isFinite(best) && best >= 0) {
        dailyRecords[dateKey] = { date: dateKey, bestTimeSec: best };
      }
    }
  }

  // Hydrate or migrate play stats gracefully from records
  const rawStats = obj.stats && typeof obj.stats === 'object' ? (obj.stats as Partial<PlayStats>) : null;
  let stats: PlayStats;
  if (rawStats && typeof rawStats.totalClears === 'number' && Number.isFinite(rawStats.totalClears)) {
    stats = {
      totalDiscoveryTimeSec:
        typeof rawStats.totalDiscoveryTimeSec === 'number' && Number.isFinite(rawStats.totalDiscoveryTimeSec)
          ? Math.max(0, rawStats.totalDiscoveryTimeSec)
          : 0,
      totalClears: Math.max(0, Math.floor(rawStats.totalClears)),
      noHintClears:
        typeof rawStats.noHintClears === 'number' && Number.isFinite(rawStats.noHintClears)
          ? Math.max(0, Math.floor(rawStats.noHintClears))
          : 0,
      retryCount:
        typeof rawStats.retryCount === 'number' && Number.isFinite(rawStats.retryCount)
          ? Math.max(0, Math.floor(rawStats.retryCount))
          : 0,
    };
  } else {
    let totalTime = 0;
    let totalClears = 0;
    let noHint = 0;
    for (const r of Object.values(records)) {
      if (r.cleared) {
        totalClears += 1;
        if (r.bestTimeSec !== null) totalTime += r.bestTimeSec;
        if (!r.usedHint) noHint += 1;
      }
    }
    stats = {
      totalDiscoveryTimeSec: totalTime,
      totalClears,
      noHintClears: noHint,
      retryCount: 0,
    };
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    records,
    achievements,
    inspectionTotalSec:
      typeof obj.inspectionTotalSec === 'number' && Number.isFinite(obj.inspectionTotalSec)
        ? Math.max(0, obj.inspectionTotalSec)
        : 0,
    dailyRecords,
    bestRtaSec:
      typeof obj.bestRtaSec === 'number' && Number.isFinite(obj.bestRtaSec) && obj.bestRtaSec > 0
        ? obj.bestRtaSec
        : null,
    lastPlayedStageIndex:
      typeof obj.lastPlayedStageIndex === 'number' && Number.isFinite(obj.lastPlayedStageIndex)
        ? Math.max(0, Math.floor(obj.lastPlayedStageIndex))
        : 0,
    stats,
    settings,
  };
}

export function runStorageSelfTest(): { ok: boolean; detail: string } {
  const probeKey = '__pd_self_check_probe__';
  try {
    const sample = createFreshSave();
    sample.stats.retryCount = 3;
    sample.settings.rainyDay = true;
    const serialized = JSON.stringify(sample);
    const hydrated = hydrateSave(JSON.parse(serialized));
    if (hydrated.stats.retryCount !== 3 || hydrated.settings.rainyDay !== true) {
      return { ok: false, detail: 'Save hydration round-trip mismatch' };
    }
    try {
      window.localStorage.setItem(probeKey, serialized);
      const readBack = window.localStorage.getItem(probeKey);
      window.localStorage.removeItem(probeKey);
      if (readBack !== serialized) {
        return { ok: false, detail: 'localStorage read-back mismatch' };
      }
      return { ok: true, detail: 'localStorage + hydrateSave round-trip OK' };
    } catch {
      memoryStore.set(probeKey, sample);
      const mem = memoryStore.get(probeKey);
      memoryStore.delete(probeKey);
      return {
        ok: Boolean(mem),
        detail: 'memoryStore fallback + hydrateSave round-trip OK (sandboxed localStorage)',
      };
    }
  } catch (err) {
    return { ok: false, detail: `Exception: ${String(err)}` };
  }
}

function readLocalSaveRaw(): unknown {
  try {
    const str = window.localStorage.getItem(SAVE_KEY);
    if (str) return JSON.parse(str);
  } catch {
    // Sandboxed iframe or private mode without localStorage
  }
  return memoryStore.get(SAVE_KEY) ?? null;
}

export async function loadSaveData(): Promise<SaveData> {
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage && typeof pfStorage.get === 'function') {
    try {
      // On timeout/error, fall back to the localStorage copy instead of a fresh save.
      const TIMED_OUT = Symbol('pf-get-timeout');
      const raw = await withTimeout<unknown>(pfStorage.get(SAVE_KEY, null), 450, TIMED_OUT);
      if (raw !== TIMED_OUT && raw !== null && raw !== undefined) {
        return hydrateSave(raw);
      }
      // Pillowfort had nothing (or timed out): the local mirror may still hold progress.
      const localRaw = readLocalSaveRaw();
      if (localRaw !== null && localRaw !== undefined) return hydrateSave(localRaw);
      if (raw !== TIMED_OUT) return hydrateSave(raw);
    } catch {
      // Fallback below
    }
  }
  return hydrateSave(readLocalSaveRaw());
}

export async function persistSaveData(data: SaveData): Promise<void> {
  memoryStore.set(SAVE_KEY, data);
  // Always mirror to localStorage, even when Pillowfort storage exists,
  // so a Pillowfort timeout/failure can never lose progress.
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore in sandboxed iframe / quota exceeded
  }
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage && typeof pfStorage.set === 'function') {
    try {
      await withTimeout(pfStorage.set(SAVE_KEY, data), 450, data);
    } catch {
      // localStorage mirror above already holds the data
    }
  }
}

export async function resetSaveData(): Promise<SaveData> {
  const fresh = createFreshSave();
  memoryStore.set(SAVE_KEY, fresh);
  // Write the fresh save to BOTH stores so neither can resurrect old progress.
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore in sandboxed iframe / quota exceeded
  }
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage && typeof pfStorage.set === 'function') {
    try {
      await withTimeout(pfStorage.set(SAVE_KEY, fresh), 450, fresh);
    } catch {
      // localStorage mirror above already holds the fresh save
    }
  }
  return fresh;
}

export function registerAutoSave(getData: () => SaveData): () => void {
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage && typeof pfStorage.onAutoSave === 'function') {
    try {
      return pfStorage.onAutoSave(() => ({ [SAVE_KEY]: getData() }), { intervalMs: 12000 });
    } catch {
      return () => {};
    }
  }
  return () => {};
}

export function isCoarsePointer(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function hydrateWorkshopList(raw: unknown): WorkshopItem[] {
  if (!Array.isArray(raw)) return [];
  const items: WorkshopItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<WorkshopItem>;
    if (typeof e.id !== 'string' || typeof e.seedCode !== 'string' || typeof e.label !== 'string') continue;
    const mode = e.mode === 'preset' || e.mode === 'image' ? e.mode : 'text';
    items.push({
      id: e.id.slice(0, 48),
      mode,
      label: e.label.slice(0, 24),
      text: typeof e.text === 'string' ? e.text.slice(0, 6) : undefined,
      preset: e.preset,
      seedCode: e.seedCode.slice(0, 120),
      creatorName: typeof e.creatorName === 'string' ? e.creatorName.slice(0, 12) : undefined,
      clearNote: typeof e.clearNote === 'string' ? e.clearNote.slice(0, 40) : undefined,
      updatedAt: typeof e.updatedAt === 'number' && Number.isFinite(e.updatedAt) ? e.updatedAt : Date.now(),
    });
    if (items.length >= MAX_WORKSHOP_ITEMS) break;
  }
  return items;
}

export function loadWorkshopItems(): WorkshopItem[] {
  try {
    const str = window.localStorage.getItem(WORKSHOP_KEY);
    if (str) {
      const parsed = hydrateWorkshopList(JSON.parse(str));
      memoryStore.set(WORKSHOP_KEY, parsed);
      return parsed;
    }
  } catch {
    // Sandboxed iframe fallback
  }
  return hydrateWorkshopList(memoryStore.get(WORKSHOP_KEY));
}

export function saveWorkshopItems(items: WorkshopItem[]): WorkshopItem[] {
  const trimmed = items.slice(0, MAX_WORKSHOP_ITEMS);
  memoryStore.set(WORKSHOP_KEY, trimmed);
  try {
    window.localStorage.setItem(WORKSHOP_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore in sandboxed iframe / quota exceeded
  }
  // Mirror to Pillowfort as well (fire-and-forget; localStorage stays the sync source).
  try {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage && typeof pfStorage.set === 'function') {
      void withTimeout(pfStorage.set(WORKSHOP_KEY, trimmed), 450, trimmed).catch(() => {});
    }
  } catch {
    // Ignore
  }
  return trimmed;
}

export function upsertWorkshopItem(item: WorkshopItem): WorkshopItem[] {
  const existing = loadWorkshopItems().filter((x) => x.id !== item.id && x.seedCode !== item.seedCode);
  return saveWorkshopItems([item, ...existing].slice(0, MAX_WORKSHOP_ITEMS));
}

export function deleteWorkshopItem(id: string): WorkshopItem[] {
  const existing = loadWorkshopItems().filter((x) => x.id !== id);
  return saveWorkshopItems(existing);
}

