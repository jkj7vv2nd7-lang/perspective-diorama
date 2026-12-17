import type { StageConfig } from './types';

/**
 * Declarative stage table (Remix-ready!).
 * Emotional difficulty curve:
 *  Stage 1: Easy & gratifying (<30s first "Aha!" discovery, forgiving 7.2° tolerance)
 *  Stage 2: Wonder of depth constellation
 *  Stage 3: Light & Shadow numeral 7
 *  Stage 4: Deep 3D symmetrical butterfly
 *  Stage 5: Two-phase unlock climax (Key -> Royal Chest Emblem)
 *  Stage 6: Intricate Antique Pocket Watch
 *  Secret 7: High-difficulty Stardust Seal (zoom required + decoys)
 *  Extra Secret 8: Ultra-high-difficulty Lunar Hourglass (tight 4.6° tolerance + zoom + decoys)
 */
export const STAGES: StageConfig[] = [
  {
    id: 1,
    archetype: 'golden_key',
    title: {
      ja: '第1の秘密：忘れられた鍵',
      en: 'Secret 1: The Forgotten Key',
    },
    shortName: {
      ja: '黄金の鍵',
      en: 'Golden Key',
    },
    flavorText: {
      ja: '書斎に遺された最初の鍵',
      en: 'The first key left on the desk',
    },
    detectiveMemo: {
      ja: '「真鍮の欠片が朝日に重なったとき、閉ざされた引き出しの記憶が蘇った。」',
      en: '"When the brass shards aligned in morning light, the locked drawer remembered its owner."',
    },
    clearDesc: {
      ja: '3つの真鍮片が朝の光の中で重なり、古びた黄金の鍵が姿を現しました。',
      en: 'Three brass fragments converged in morning light to reveal the forgotten golden key.',
    },
    theme: 'morning',
    bgmRootHz: 220.0, // A3
    bonusStarPos: [-2.68, 0.24, 1.56],
    initialAzimuthDeg: 118, // +80 deg from target 38 (easy first discovery!)
    initialPitchDeg: 26,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.12,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '黄金の鍵', en: 'Golden Key' },
        silhouetteType: 'key',
        targetAzimuthDeg: 38,
        targetPitchDeg: 22,
        targetDistance: 5.5,
        toleranceDeg: 7.2, // Generous for joyful <30s first-time clear
        parts: [
          { id: 'front', depthOffset: -1.05, segment: 'bit', floating: true },
          { id: 'middle', depthOffset: 0.0, segment: 'shaft', floating: true },
          { id: 'back', depthOffset: 1.15, segment: 'bow', floating: true },
        ],
      },
    ],
  },
  {
    id: 2,
    archetype: 'constellation',
    title: {
      ja: '第2の秘密：小さな望遠鏡の星座',
      en: 'Secret 2: Little Telescope Constellation',
    },
    shortName: {
      ja: '望遠鏡の星座',
      en: 'Star Constellation',
    },
    flavorText: {
      ja: '夜空を映す真鍮の星図',
      en: 'A brass star chart of midnight',
    },
    detectiveMemo: {
      ja: '「離れた星々も、たった一つの窓辺から見れば確かな星座を描いていた。」',
      en: '"Even distant stars form a single constellation when viewed from the right window."',
    },
    clearDesc: {
      ja: '奥行きの異なる4つの星と線が一筋に結ばれ、机の上に小さな星座が輝きました。',
      en: 'Four staggered star nodes and brass lines linked across depth into a glowing constellation.',
    },
    theme: 'midnight',
    bgmRootHz: 246.94, // B3
    bonusStarPos: [2.52, 0.22, -1.78],
    initialAzimuthDeg: 128,
    initialPitchDeg: 30,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.18,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '小さな星座', en: 'Constellation' },
        silhouetteType: 'constellation',
        targetAzimuthDeg: 218,
        targetPitchDeg: 25,
        targetDistance: 5.5,
        toleranceDeg: 6.2,
        parts: [
          { id: 'star_near', depthOffset: -1.35, segment: 'star_left', floating: true },
          { id: 'line_mid1', depthOffset: -0.45, segment: 'star_mid_left', floating: true },
          { id: 'line_mid2', depthOffset: 0.55, segment: 'star_mid_right', floating: true },
          { id: 'star_far', depthOffset: 1.4, segment: 'star_right', floating: true },
        ],
      },
    ],
  },
  {
    id: 3,
    archetype: 'shadow_seven',
    title: {
      ja: '第3の秘密：光と影の数字',
      en: 'Secret 3: Number of Light & Shadow',
    },
    shortName: {
      ja: '光と影の7',
      en: 'Shadow Seven',
    },
    flavorText: {
      ja: '午後の影に隠れた暗号',
      en: 'A cipher cast in afternoon shade',
    },
    detectiveMemo: {
      ja: '「光だけでは見えない数字。影と手を結んだ瞬間に、約束の刻が浮かび上がった。」',
      en: '"Light alone hid the numeral; only when paired with shadow did the hour emerge."',
    },
    clearDesc: {
      ja: '本棚とペン立てが落とす影と、浮かぶ真鍮片が溶け合い、鮮やかな「7」が浮かび上がりました。',
      en: 'The drop shadow of the miniature shelf and pen holder fused with brass pieces into the numeral "7".',
    },
    theme: 'afternoon',
    bgmRootHz: 196.0, // G3
    bonusStarPos: [-2.45, 0.22, -1.65],
    initialAzimuthDeg: 222,
    initialPitchDeg: 34,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 0.92,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '数字の7', en: 'Numeral 7' },
        silhouetteType: 'seven',
        targetAzimuthDeg: 312,
        targetPitchDeg: 38,
        targetDistance: 5.5,
        toleranceDeg: 6.0,
        parts: [
          { id: 'serif', depthOffset: -0.95, segment: 'seven_serif', floating: true },
          { id: 'top_bar', depthOffset: 0.12, segment: 'seven_top', floating: true },
          { id: 'crossbar', depthOffset: 0.92, segment: 'seven_cross', floating: true },
          { id: 'shadow_stem', depthOffset: 0.0, segment: 'seven_shadow', floating: false },
        ],
      },
    ],
  },
  {
    id: 4,
    archetype: 'butterfly',
    title: {
      ja: '第4の秘密：森の蝶',
      en: 'Secret 4: Forest Butterfly',
    },
    shortName: {
      ja: '森の蝶',
      en: 'Forest Butterfly',
    },
    flavorText: {
      ja: '夕暮れに舞う標本の翅',
      en: 'Specimen wings in dusk glow',
    },
    detectiveMemo: {
      ja: '「バラバラだった琥珀の翅は、斜め上の瞳にだけ静かな羽ばたきを見せた。」',
      en: '"Scattered amber wings only beat as one when observed from high above."',
    },
    clearDesc: {
      ja: '前後に大きく離れた左右の翅が、斜め上からの視点で1羽の美しい蝶へと重なりました。',
      en: 'Deeply staggered wing fragments united from above into a single symmetrical butterfly.',
    },
    theme: 'dusk',
    bgmRootHz: 174.61, // F3
    bonusStarPos: [2.58, 0.26, 1.65],
    initialAzimuthDeg: 48,
    initialPitchDeg: 32,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.12,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '森の蝶', en: 'Butterfly' },
        silhouetteType: 'butterfly',
        targetAzimuthDeg: 136,
        targetPitchDeg: 48,
        targetDistance: 5.5,
        toleranceDeg: 6.0,
        parts: [
          { id: 'wing_lu', depthOffset: -1.3, segment: 'wing_left_upper', floating: true },
          { id: 'wing_rl', depthOffset: -0.65, segment: 'wing_right_lower', floating: true },
          { id: 'body', depthOffset: 0.0, segment: 'butterfly_body', floating: true },
          { id: 'wing_ll', depthOffset: 0.72, segment: 'wing_left_lower', floating: true },
          { id: 'wing_ru', depthOffset: 1.28, segment: 'wing_right_upper', floating: true },
        ],
      },
    ],
  },
  {
    id: 5,
    archetype: 'key_and_chest',
    title: {
      ja: '第5の秘密：鍵と宝箱の紋章',
      en: 'Secret 5: Key & Chest Emblem',
    },
    shortName: {
      ja: '宝箱の紋章',
      en: 'Chest Emblem',
    },
    flavorText: {
      ja: '二重の鍵が守る最後の封蝋',
      en: 'Two locks guard the final seal',
    },
    detectiveMemo: {
      ja: '「壊れた時計の奥に、昨日の約束が隠れていた。二つの視線が秘密の手紙を開く。」',
      en: '"Behind the broken timepiece lay yesterday’s promise—two angles to unseal the letter."',
    },
    clearDesc: {
      ja: '1つ目の視点で鍵を解き、2つ目の視点で宝箱の紋章を揃えました。2段の仕掛けが見事に開かれました。',
      en: 'You unlocked the key from the first angle, then aligned the royal chest emblem from the second!',
    },
    theme: 'twilight',
    bgmRootHz: 261.63, // C4
    bonusStarPos: [0.0, 0.18, -2.55],
    initialAzimuthDeg: 298,
    initialPitchDeg: 26,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.14,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '第1の視点：鍵', en: 'Phase 1: The Key' },
        silhouetteType: 'key',
        targetAzimuthDeg: 32,
        targetPitchDeg: 22,
        targetDistance: 5.5,
        toleranceDeg: 6.0,
        parts: [
          { id: 'p1_front', depthOffset: -1.05, segment: 'ornate_bow', floating: true },
          { id: 'p1_mid', depthOffset: 0.08, segment: 'ornate_shaft', floating: true },
          { id: 'p1_back', depthOffset: 1.15, segment: 'ornate_bit', floating: true },
        ],
      },
      {
        phaseIndex: 1,
        label: { ja: '第2の視点：宝箱の紋章', en: 'Phase 2: Chest Emblem' },
        silhouetteType: 'chest_emblem',
        targetAzimuthDeg: 138,
        targetPitchDeg: 34,
        targetDistance: 5.5,
        toleranceDeg: 6.0,
        parts: [
          { id: 'p2_keyhole', depthOffset: -1.18, segment: 'chest_keyhole', floating: true },
          { id: 'p2_crown', depthOffset: -0.42, segment: 'chest_crown', floating: true },
          { id: 'p2_shield', depthOffset: 0.05, segment: 'chest_shield', floating: true },
          { id: 'p2_wing_l', depthOffset: 0.68, segment: 'chest_flourish_l', floating: true },
          { id: 'p2_wing_r', depthOffset: 1.2, segment: 'chest_flourish_r', floating: true },
        ],
      },
    ],
  },
  {
    id: 6,
    archetype: 'pocket_watch',
    title: {
      ja: '第6の秘密：時を刻む懐中時計',
      en: 'Secret 6: The Pocket Watch',
    },
    shortName: {
      ja: '懐中時計',
      en: 'Pocket Watch',
    },
    flavorText: {
      ja: '止まった針が示す追憶',
      en: 'Frozen hands keep a memory',
    },
    detectiveMemo: {
      ja: '「10時10分で止まった懐中時計。歯車が噛み合うたび、書斎の夜が静かに深まる。」',
      en: '"Stopped at ten past ten—as its gears aligned, the nocturnal study exhaled softly."',
    },
    clearDesc: {
      ja: '精密な歯車と針、真鍮の外枠が重なり合い、静かに時を刻む懐中時計が完成しました。',
      en: 'Delicate gears, hands, and brass bezel aligned into a timeless antique pocket watch.',
    },
    theme: 'chronometer',
    bgmRootHz: 293.66, // D4
    bonusStarPos: [-1.42, 0.22, 2.42],
    initialAzimuthDeg: 158,
    initialPitchDeg: 24,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.15,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '懐中時計', en: 'Pocket Watch' },
        silhouetteType: 'pocket_watch',
        targetAzimuthDeg: 248,
        targetPitchDeg: 30,
        targetDistance: 5.5,
        toleranceDeg: 5.8,
        parts: [
          { id: 'pw_hands', depthOffset: -1.25, segment: 'watch_hands', floating: true },
          { id: 'pw_crown', depthOffset: -0.55, segment: 'watch_crown', floating: true },
          { id: 'pw_gears', depthOffset: 0.05, segment: 'watch_gears', floating: true },
          { id: 'pw_bezel', depthOffset: 0.75, segment: 'watch_bezel', floating: true },
          { id: 'pw_chain', depthOffset: 1.32, segment: 'watch_ticks', floating: true },
        ],
      },
    ],
  },
  {
    id: 7,
    isSecret: true,
    archetype: 'stardust_secret',
    title: {
      ja: '裏ステージ：星屑の記憶',
      en: 'Secret Stage: Stardust Memories',
    },
    shortName: {
      ja: '星屑の記憶',
      en: 'Stardust Seal',
    },
    flavorText: {
      ja: '星屑の奥に眠る秘宝',
      en: 'A relic hidden in stardust',
    },
    detectiveMemo: {
      ja: '「距離と角度の両方が揃う一点。そこは書斎の主だけが知る天体観測室だった。」',
      en: '"Where both distance and gaze converge lies the secret observatory of the master."',
    },
    clearDesc: {
      ja: '数多の小物に紛れた極小の星屑片を見抜き、書斎最奥の秘宝「星屑の記憶」を完成させました！',
      en: 'Amidst a desk full of decoys, you united six tiny stardust fragments into the celestial seal!',
    },
    theme: 'starlight',
    bgmRootHz: 329.63, // E4
    bonusStarPos: [1.55, 0.24, 2.38],
    initialAzimuthDeg: 168,
    initialPitchDeg: 26,
    initialDistance: 5.8,
    requireDistance: true,
    minDistance: 4.3,
    maxDistance: 6.0,
    distanceTolerance: 0.36,
    pivotY: 1.14,
    extraDummies: true,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '星屑の記憶', en: 'Stardust Seal' },
        silhouetteType: 'stardust',
        targetAzimuthDeg: 262,
        targetPitchDeg: 34,
        targetDistance: 4.75,
        toleranceDeg: 5.2,
        parts: [
          { id: 'sd_1', depthOffset: -1.35, segment: 'stardust_core', floating: true },
          { id: 'sd_2', depthOffset: -0.82, segment: 'stardust_arc_a', floating: true },
          { id: 'sd_3', depthOffset: -0.22, segment: 'stardust_arc_b', floating: true },
          { id: 'sd_4', depthOffset: 0.35, segment: 'stardust_ray_a', floating: true },
          { id: 'sd_5', depthOffset: 0.88, segment: 'stardust_ray_b', floating: true },
          { id: 'sd_6', depthOffset: 1.38, segment: 'stardust_ring', floating: true },
        ],
      },
    ],
  },
  {
    id: 8,
    isSecret: true,
    archetype: 'lunar_hourglass',
    title: {
      ja: '真・裏ステージ：月光の砂時計',
      en: 'Extra Secret: Lunar Hourglass',
    },
    shortName: {
      ja: '月光の砂時計',
      en: 'Lunar Hourglass',
    },
    flavorText: {
      ja: '逆さに落ちる月光の砂',
      en: 'Moonlit sands falling upward',
    },
    detectiveMemo: {
      ja: '「最も細い視点の針穴を通した者だけが、時を巻き戻す月光の砂時計を目にする。」',
      en: '"Only one who threads the narrowest sightline witnesses the hourglass that rewinds night."',
    },
    clearDesc: {
      ja: '極限の角度と距離を見抜き、6つの微細な真鍮枠と月の砂が「月光の砂時計」へと結ばれました！',
      en: 'Threading the tightest angle and distance, six fine shards formed the Lunar Hourglass!',
    },
    theme: 'midnight',
    bgmRootHz: 233.08, // Bb3
    bonusStarPos: [-2.62, 0.25, -0.35],
    initialAzimuthDeg: 342,
    initialPitchDeg: 24,
    initialDistance: 5.9,
    requireDistance: true,
    minDistance: 4.25,
    maxDistance: 6.0,
    distanceTolerance: 0.30,
    pivotY: 1.15,
    extraDummies: true,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '月光の砂時計', en: 'Lunar Hourglass' },
        silhouetteType: 'hourglass',
        targetAzimuthDeg: 78,
        targetPitchDeg: 41,
        targetDistance: 4.65,
        toleranceDeg: 4.6, // High-difficulty post-clear challenge!
        parts: [
          { id: 'hg_top', depthOffset: -1.42, segment: 'hg_cap_top', floating: true },
          { id: 'hg_bot', depthOffset: -0.84, segment: 'hg_cap_bot', floating: true },
          { id: 'hg_glass_u', depthOffset: -0.25, segment: 'hg_bulb_top', floating: true },
          { id: 'hg_sand', depthOffset: 0.32, segment: 'hg_sand_stream', floating: true },
          { id: 'hg_glass_l', depthOffset: 0.88, segment: 'hg_bulb_bot', floating: true },
          { id: 'hg_pillars', depthOffset: 1.44, segment: 'hg_pillars', floating: true },
        ],
      },
    ],
  },
  {
    id: 9,
    isSecret: true,
    isNightMode: true,
    archetype: 'crescent_key',
    title: {
      ja: '裏ステージ：深夜の書斎',
      en: 'Secret Stage: Late-Night Study',
    },
    shortName: {
      ja: '三日月の鍵',
      en: 'Crescent Key',
    },
    flavorText: {
      ja: '灯りの消えた書斎を照らす月光',
      en: 'A soft beam in the midnight study',
    },
    detectiveMemo: {
      ja: '「ランプを消した深夜の書斎。手元の小さな光だけが、三日月の鍵の輪郭を浮かび上がらせた。」',
      en: '"With the desk lamp off at midnight, only a soft beam of light revealed the crescent key."',
    },
    clearDesc: {
      ja: '漆黒の書斎を手元の光で照らし出し、5つの真鍮片から「三日月の鍵」を完成させました！',
      en: 'Sweeping a soft beam through the midnight study, you united five brass shards into the Crescent Key!',
    },
    theme: 'midnight',
    bgmRootHz: 185.0, // F#3 moody midnight
    bonusStarPos: [2.42, 0.24, -1.62],
    initialAzimuthDeg: 295,
    initialPitchDeg: 28,
    initialDistance: 5.5,
    requireDistance: false,
    minDistance: 5.5,
    maxDistance: 5.5,
    distanceTolerance: 99,
    pivotY: 1.14,
    extraDummies: true,
    phases: [
      {
        phaseIndex: 0,
        label: { ja: '三日月の鍵', en: 'Crescent Key' },
        silhouetteType: 'crescent_key',
        targetAzimuthDeg: 196,
        targetPitchDeg: 26,
        targetDistance: 5.5,
        toleranceDeg: 5.6,
        parts: [
          { id: 'ck_crescent', depthOffset: -1.32, segment: 'ck_crescent_bow', floating: true },
          { id: 'ck_star', depthOffset: -0.62, segment: 'ck_star_jewel', floating: true },
          { id: 'ck_shaft', depthOffset: 0.04, segment: 'ck_shaft', floating: true },
          { id: 'ck_collar', depthOffset: 0.68, segment: 'ck_collar', floating: true },
          { id: 'ck_bit', depthOffset: 1.28, segment: 'ck_bit', floating: true },
        ],
      },
    ],
  },
];

export function getMainStages(): StageConfig[] {
  return STAGES.filter((s) => !s.isSecret);
}

export function getSecretStages(): StageConfig[] {
  return STAGES.filter((s) => Boolean(s.isSecret));
}
