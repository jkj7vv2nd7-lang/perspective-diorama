import type { CustomPuzzleSpec, CustomVoxelCell, PresetShapeId, StageConfig } from './types';

// Crisp 5x7 pixel font for A-Z, 0-9 (used for custom alphanumeric 3D illusions)
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};

const PRESET_GRIDS: Record<PresetShapeId, string[]> = {
  heart: [
    '00110001100',
    '01111011110',
    '11111111111',
    '11111111111',
    '01111111110',
    '00111111100',
    '00011111000',
    '00001110000',
    '00000100000',
  ],
  star: [
    '00000100000',
    '00001110000',
    '00001110000',
    '11111111111',
    '01111111110',
    '00111111100',
    '00111011100',
    '01100000110',
    '10000000001',
  ],
  cat: [
    '01100000110',
    '01110001110',
    '01111111110',
    '11011111011',
    '11111111111',
    '11110101111',
    '01111111110',
    '00111111100',
    '00011111000',
  ],
  crown: [
    '10000100001',
    '11001110011',
    '11101110111',
    '11111111111',
    '11011111011',
    '11111111111',
    '01111111110',
    '01111111110',
  ],
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Strict alphanumeric validation & sanitization (1..6 chars) */
export function sanitizeCustomText(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

/** Sanitize optional creator display name (max 12 chars, strip control chars) */
export function sanitizeCreatorName(raw: string): string {
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 12);
}

/** Sanitize optional clear message note (max 40 chars, strip control chars) */
export function sanitizeClearNote(raw: string): string {
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40);
}

/** Verify angle is strictly within comfortable playable camera bounds */
function clampPlayableTarget(azDeg: number, ptDeg: number): { az: number; pt: number } {
  const az = ((Math.round(azDeg) % 360) + 360) % 360;
  const pt = Math.max(18, Math.min(54, Math.round(ptDeg)));
  return { az, pt };
}

export function buildTextCustomSpec(rawText: string, azOpt?: number, ptOpt?: number): CustomPuzzleSpec {
  const text = sanitizeCustomText(rawText) || 'KEY';
  const rng = mulberry32(hashString(`T:${text}`));
  const { az, pt } = clampPlayableTarget(
    azOpt ?? 25 + rng() * 310,
    ptOpt ?? 22 + rng() * 24
  );

  const cells: CustomVoxelCell[] = [];
  const charW = 5;
  const gap = 1;
  const totalCols = text.length * charW + (text.length - 1) * gap;
  const totalRows = 7;
  const scale = Math.min(1.65 / Math.max(1, totalCols), 0.16);

  for (let ci = 0; ci < text.length; ci++) {
    const glyph = FONT_5X7[text[ci]] ?? FONT_5X7.A;
    for (let r = 0; r < totalRows; r++) {
      for (let c = 0; c < charW; c++) {
        if (glyph[r][c] === '1') {
          const gx = ci * (charW + gap) + c - (totalCols - 1) / 2;
          const gy = (totalRows - 1) / 2 - r;
          const layer = (ci + r + c) % 3;
          cells.push({
            x: Number((gx * scale).toFixed(3)),
            y: Number((gy * scale).toFixed(3)),
            layer,
          });
        }
      }
    }
  }

  const spec: CustomPuzzleSpec = {
    mode: 'text',
    label: text,
    text,
    cells,
    targetAzimuthDeg: az,
    targetPitchDeg: pt,
  };
  spec.seedCode = encodeSeedCode(spec);
  return spec;
}

export function buildPresetCustomSpec(preset: PresetShapeId, azOpt?: number, ptOpt?: number): CustomPuzzleSpec {
  const grid = PRESET_GRIDS[preset] ?? PRESET_GRIDS.heart;
  const rng = mulberry32(hashString(`P:${preset}:${azOpt ?? 0}`));
  const { az, pt } = clampPlayableTarget(
    azOpt ?? 30 + rng() * 300,
    ptOpt ?? 22 + rng() * 24
  );

  const rows = grid.length;
  const cols = grid[0].length;
  const scale = 1.25 / Math.max(rows, cols);
  const cells: CustomVoxelCell[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === '1') {
        const gx = c - (cols - 1) / 2;
        const gy = (rows - 1) / 2 - r;
        const layer = Math.floor(rng() * 3);
        cells.push({
          x: Number((gx * scale).toFixed(3)),
          y: Number((gy * scale).toFixed(3)),
          layer,
        });
      }
    }
  }

  const spec: CustomPuzzleSpec = {
    mode: 'preset',
    label: preset.toUpperCase(),
    preset,
    cells,
    targetAzimuthDeg: az,
    targetPitchDeg: pt,
  };
  spec.seedCode = encodeSeedCode(spec);
  return spec;
}

/** Slices an uploaded 2D image into a 14x14 silhouette across 3 depth layers */
export function buildImageCustomSpecFromCanvas(img: HTMLImageElement): CustomPuzzleSpec | null {
  try {
    const size = 14;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    const scaleFit = Math.min(size / Math.max(1, img.width), size / Math.max(1, img.height));
    const dw = img.width * scaleFit;
    const dh = img.height * scaleFit;
    ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

    const data = ctx.getImageData(0, 0, size, size).data;
    // Detect whether image has transparency or opaque background
    let hasAlpha = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 200) {
        hasAlpha = true;
        break;
      }
    }
    // Corner pixel brightness for opaque background removal
    const bgLum = (data[0] * 0.299 + data[1] * 0.587 + data[2] * 0.114);
    const cells: CustomVoxelCell[] = [];
    const step = 1.28 / size;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = (r * size + c) * 4;
        const a = data[idx + 3];
        const lum = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
        const active = hasAlpha ? a > 90 : Math.abs(lum - bgLum) > 34;
        if (active) {
          const gx = c - (size - 1) / 2;
          const gy = (size - 1) / 2 - r;
          const layer = (r + c) % 3;
          cells.push({
            x: Number((gx * step).toFixed(3)),
            y: Number((gy * step).toFixed(3)),
            layer,
          });
        }
      }
    }

    if (cells.length < 4) return null;
    const rng = mulberry32(cells.length * 7919 + 13);
    const { az, pt } = clampPlayableTarget(35 + rng() * 290, 24 + rng() * 20);

    return {
      mode: 'image',
      label: 'CUSTOM ART',
      cells: cells.slice(0, 140), // Keep GPU draw count light
      targetAzimuthDeg: az,
      targetPitchDeg: pt,
      seedCode: `I-${az.toString(36)}-${pt.toString(36)}`,
    };
  } catch {
    return null;
  }
}

/** Compact URL-safe seed encoder: e.g. T-LOVE-76-x (az/pt are base36; pt must decode to 10-75) */
export function encodeSeedCode(spec: CustomPuzzleSpec): string {
  const az36 = Math.round(spec.targetAzimuthDeg).toString(36);
  const pt36 = Math.round(spec.targetPitchDeg).toString(36);
  if (spec.mode === 'text' && spec.text) {
    return `T-${spec.text}-${az36}-${pt36}`;
  }
  if (spec.mode === 'preset' && spec.preset) {
    return `P-${spec.preset}-${az36}-${pt36}`;
  }
  return spec.seedCode ?? `T-KEY-${az36}-${pt36}`;
}

/** Safe seed decoder with strict validation (returns null on malformed codes) */
export function decodeSeedCode(rawCode: string): CustomPuzzleSpec | null {
  try {
    const clean = rawCode.trim();
    if (!clean || clean.length > 36) return null;
    const parts = clean.split('-');
    if (parts.length !== 4) return null;

    const [kind, payload, azStr, ptStr] = parts;
    if (!/^[0-9a-z]+$/i.test(azStr) || !/^[0-9a-z]+$/i.test(ptStr)) {
      return null;
    }
    const az = parseInt(azStr, 36);
    const pt = parseInt(ptStr, 36);
    if (!Number.isFinite(az) || !Number.isFinite(pt) || az < 0 || az > 360 || pt < 10 || pt > 75) {
      return null;
    }

    if (kind === 'T') {
      if (!/^[A-Z0-9]{1,6}$/i.test(payload)) return null;
      const sanitized = sanitizeCustomText(payload);
      if (!sanitized) return null;
      return buildTextCustomSpec(sanitized, az, pt);
    }
    if (kind === 'P') {
      const p = payload.toLowerCase() as PresetShapeId;
      if (p === 'heart' || p === 'star' || p === 'cat' || p === 'crown') {
        return buildPresetCustomSpec(p, az, pt);
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

/** Builds a clean share URL with seed code and optional creator name / clear note */
export function buildCustomShareUrl(baseUrl: string, spec: CustomPuzzleSpec): string {
  const code = encodeSeedCode(spec);
  const params = new URLSearchParams();
  params.set('s', code);
  const creator = spec.creatorName ? sanitizeCreatorName(spec.creatorName) : '';
  const note = spec.clearNote ? sanitizeClearNote(spec.clearNote) : '';
  if (creator) params.set('by', creator);
  if (note) params.set('note', note);
  return `${baseUrl}?${params.toString()}`;
}

export function getTodayDateString(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const DAILY_WORDS = ['STAR', 'MOON', 'KEY', 'OWL', 'TIME', 'LUX', 'NIGHT', 'EYE', 'GOLD', 'ART'];
const DAILY_PRESETS: PresetShapeId[] = ['heart', 'star', 'cat', 'crown'];

/** Deterministic Daily Illusion puzzle seeded strictly by YYYY-MM-DD */
export function buildDailyStageConfig(dateStr = getTodayDateString()): StageConfig {
  const rng = mulberry32(hashString(`DAILY:${dateStr}`));
  const usePreset = rng() < 0.45;
  const az = Math.round(20 + rng() * 320);
  const pt = Math.round(22 + rng() * 24);

  const spec = usePreset
    ? buildPresetCustomSpec(DAILY_PRESETS[Math.floor(rng() * DAILY_PRESETS.length)], az, pt)
    : buildTextCustomSpec(DAILY_WORDS[Math.floor(rng() * DAILY_WORDS.length)], az, pt);

  spec.isDaily = true;
  spec.dailyDate = dateStr;

  return customSpecToStageConfig(spec, {
    id: 900,
    isDaily: true,
    titleJa: `デイリー錯視 (${dateStr})`,
    titleEn: `Daily Illusion (${dateStr})`,
    flavorJa: '今日だけの特別な錯視',
    flavorEn: "Today's unique perspective",
  });
}

export function customSpecToStageConfig(
  spec: CustomPuzzleSpec,
  meta?: {
    id?: number;
    isDaily?: boolean;
    titleJa?: string;
    titleEn?: string;
    flavorJa?: string;
    flavorEn?: string;
  }
): StageConfig {
  const initialAz = (spec.targetAzimuthDeg + 92) % 360;
  const initialPt = Math.max(18, Math.min(50, spec.targetPitchDeg + 8));

  return {
    id: meta?.id ?? 901,
    isCustom: !meta?.isDaily,
    isDaily: Boolean(meta?.isDaily),
    archetype: 'custom_voxel',
    title: {
      ja: meta?.titleJa ?? `カスタム錯視：「${spec.label}」`,
      en: meta?.titleEn ?? `Custom Illusion: "${spec.label}"`,
    },
    shortName: {
      ja: spec.label,
      en: spec.label,
    },
    flavorText: {
      ja: meta?.flavorJa ?? '誰かが遺した錯視の挑戦状',
      en: meta?.flavorEn ?? 'A crafted perspective challenge',
    },
    detectiveMemo: {
      ja: `「ばらばらに浮かぶ真鍮片の向こうに、『${spec.label}』のシルエットが浮かび上がった。」`,
      en: `"Across floating brass cubes, the hidden silhouette of '${spec.label}' appeared."`,
    },
    clearDesc: {
      ja: `3層に分かれた立体ブロックが重なり、「${spec.label}」が完成しました！`,
      en: `Three depth-sliced voxel layers aligned into "${spec.label}"!`,
    },
    theme: meta?.isDaily ? 'twilight' : 'chronometer',
    bgmRootHz: meta?.isDaily ? 261.63 : 246.94,
    initialAzimuthDeg: initialAz,
    initialPitchDeg: initialPt,
    initialDistance: 5.6,
    requireDistance: false,
    minDistance: 5.6,
    maxDistance: 5.6,
    distanceTolerance: 99,
    pivotY: 1.15,
    customSpec: spec,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: spec.label, en: spec.label },
        silhouetteType: 'custom',
        targetAzimuthDeg: spec.targetAzimuthDeg,
        targetPitchDeg: spec.targetPitchDeg,
        targetDistance: 5.6,
        toleranceDeg: 6.5,
        parts: [
          { id: 'cv_0', depthOffset: -1.15, segment: 'custom_layer_0', floating: true },
          { id: 'cv_1', depthOffset: 0.0, segment: 'custom_layer_1', floating: true },
          { id: 'cv_2', depthOffset: 1.15, segment: 'custom_layer_2', floating: true },
        ],
      },
    ],
  };
}
