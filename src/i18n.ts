import type { Language } from './types';

export type I18nKey =
  | 'gameTitle'
  | 'gameBrand'
  | 'gameEyebrow'
  | 'titleTagline'
  | 'btnStartNew'
  | 'btnContinue'
  | 'btnDaily'
  | 'btnCreate'
  | 'btnChallengeCode'
  | 'btnRta'
  | 'btnCollection'
  | 'btnHowTo'
  | 'loadingLabel'
  | 'stageProgressMain'
  | 'stageProgressSecret'
  | 'stageProgressDaily'
  | 'stageProgressCustom'
  | 'phaseBadge'
  | 'btnChapters'
  | 'btnSettings'
  | 'btnHint'
  | 'btnReset'
  | 'btnRestart'
  | 'btnMute'
  | 'btnDebug'
  | 'rotLeft'
  | 'rotRight'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomOk'
  | 'zoomCloser'
  | 'zoomFarther'
  | 'statusAligning'
  | 'statusHold'
  | 'statusWarm'
  | 'statusClose'
  | 'statusZoomCloser'
  | 'statusZoomFarther'
  | 'statusIdleGuide'
  | 'statusPhase1Done'
  | 'statusHintFired'
  | 'statusBonusFound'
  | 'statusInvalidSeed'
  | 'statusLiteEnabled'
  | 'clearTitle'
  | 'clearTitleAll'
  | 'clearTitleDaily'
  | 'clearTitleCustomVerified'
  | 'clearTime'
  | 'stampGoldEye'
  | 'stampPure'
  | 'stampHint'
  | 'btnInspect'
  | 'btnSnapshot'
  | 'btnShareSns'
  | 'btnNextStage'
  | 'btnPlaySecret'
  | 'btnEndingCrest'
  | 'btnReplayAll'
  | 'btnBackTitle'
  | 'inspectBanner'
  | 'btnExitInspect'
  | 'chaptersTitle'
  | 'chaptersSubtitle'
  | 'tabStages'
  | 'tabCollection'
  | 'tabAchievements'
  | 'chapterLocked'
  | 'chapterSecretLockHint'
  | 'chapterCleared'
  | 'chapterUnplayed'
  | 'collectionRate'
  | 'collectionView3d'
  | 'collectionToggleAlign'
  | 'collectionToggleScatter'
  | 'collectionSoundTest'
  | 'collectionExit'
  | 'collectionBanner'
  | 'btnClose'
  | 'settingsTitle'
  | 'settingLang'
  | 'settingSensitivity'
  | 'sensLow'
  | 'sensMed'
  | 'sensHigh'
  | 'settingInvert'
  | 'settingBgmVol'
  | 'settingSfxVol'
  | 'settingAmbient'
  | 'settingAmbientVol'
  | 'settingLighting'
  | 'settingAssistBar'
  | 'settingCleanMode'
  | 'settingLiteMode'
  | 'settingDebugMode'
  | 'settingResetData'
  | 'settingResetConfirm'
  | 'settingResetDone'
  | 'toggleOn'
  | 'toggleOff'
  | 'howToTitle'
  | 'howToStep1Title'
  | 'howToStep1Desc'
  | 'howToStep2Title'
  | 'howToStep2Desc'
  | 'howToStep3Title'
  | 'howToStep3Desc'
  | 'createTitle'
  | 'createSubtitle'
  | 'createTabText'
  | 'createTabPreset'
  | 'createTabImage'
  | 'createTextPlaceholder'
  | 'createTextHint'
  | 'createImageHint'
  | 'createBtnTest'
  | 'createVerifiedNote'
  | 'createCopyCode'
  | 'createCopyUrl'
  | 'codeInputTitle'
  | 'codeInputSubtitle'
  | 'codeInputPlaceholder'
  | 'codeInputBtn'
  | 'copiedToast'
  | 'dailyYesterday'
  | 'dailyNoYesterday'
  | 'dailyFaster'
  | 'dailySlower'
  | 'rtaLabel'
  | 'rtaFinishTitle'
  | 'rtaTotalTime'
  | 'rtaBestTime'
  | 'snapshotTitle'
  | 'snapshotDownload'
  | 'endingBannerTitle'
  | 'endingBannerSub'
  | 'endingCrestTitle'
  | 'endingCrestSub'
  | 'endingKaleidoscopeBtn'
  | 'creditsThanks'
  | 'creditsRemix'
  | 'achievementUnlocked'
  | 'webglLostTitle'
  | 'webglLostDesc'
  | 'webglReloadBtn'
  | 'cleanModeExit'
  | 'ariaChapters'
  | 'ariaRestart'
  | 'ariaSettings'
  | 'ariaMute'
  | 'ariaDebug'
  | 'ariaReset'
  | 'ariaHint'
  | 'ariaRotLeft'
  | 'ariaRotRight'
  | 'ariaZoomIn'
  | 'ariaZoomOut'
  | 'ariaHowTo'
  | 'ariaLangToggle'
  | 'ariaClose'
  | 'ariaCanvas'
  | 'btnLoupe'
  | 'ariaLoupe'
  | 'loupeActiveHint'
  | 'gimmickLampOn'
  | 'gimmickLampOff'
  | 'gimmickLampDarkGlow'
  | 'gimmickNeedLampOff'
  | 'btnLampOff'
  | 'gimmickDrawerOpen'
  | 'gimmickDrawerClose'
  | 'gimmickDrawerMemo'
  | 'gimmickMusicBox'
  | 'gimmickBookOpen'
  | 'gimmickBookClose'
  | 'gimmickHourglass'
  | 'gimmickGlobe'
  | 'gimmickMovableHint'
  | 'gimmickResetDone'
  | 'settingsTabControls'
  | 'settingsTabAudio'
  | 'settingsTabSystem'
  | 'settingReduceMotion'
  | 'settingVisualAudioHint'
  | 'settingLeftHanded'
  | 'snapshotRatioLabel'
  | 'snapshotFilterLabel'
  | 'snapshotFilterStandard'
  | 'snapshotFilterSepia'
  | 'snapshotFilterMono'
  | 'snapshotFilterCinema'
  | 'createTabWorkshop'
  | 'createCreatorLabel'
  | 'createCreatorPlaceholder'
  | 'createNoteLabel'
  | 'createNotePlaceholder'
  | 'createShowQr'
  | 'createHideQr'
  | 'createQrCaption'
  | 'createQrTooLong'
  | 'clearCreatorBy'
  | 'workshopEmpty'
  | 'workshopPlay'
  | 'workshopEdit'
  | 'workshopShare'
  | 'workshopDelete'
  | 'btnAhaReplay'
  | 'btnRevealSlideshow'
  | 'btnChillMode'
  | 'btnChillModeOn'
  | 'settingRainyDay'
  | 'settingGhostTrail'
  | 'stage1GentleHint'
  | 'statsTitle'
  | 'statsTotalTime'
  | 'statsAvgTime'
  | 'statsNoHintClears'
  | 'statsRetries'
  | 'nightModeIntroHint'
  | 'createImageSliced'
  | 'createImageFailed'
  | 'createImageLocalOnly'
  | 'snapshotUnavailable'
  | 'debugAngleRemaining'
  | 'langQuickToggle'
  | 'titleHowToIcon'
  | 'zoomLabel'
  | 'snsShareText'
  | 'chapterUnknownTitle'
  | 'quotedText'
  | 'durationZero'
  | 'durationSec'
  | 'durationMinSec'
  | 'countTimes';

export const I18N: Record<Language, Record<I18nKey, string>> = {
  ja: {
    gameTitle: '木の上の鍵パズル',
    gameBrand: 'PERSPECTIVE DIORAMA',
    gameEyebrow: '夜の書斎の3D視点探索パズル',
    titleTagline: '視点を巡らせ、机の上に隠された錯視のシルエットを見つけましょう。',
    btnStartNew: 'はじめる',
    btnContinue: '続きから',
    btnDaily: 'デイリー',
    btnCreate: 'つくる',
    btnChallengeCode: '誰かの問題に挑戦する',
    btnRta: 'RTA連続挑戦',
    btnCollection: '発見図鑑',
    btnHowTo: '遊び方',
    loadingLabel: '書斎を準備中…',
    stageProgressMain: '{n} / {total}',
    stageProgressSecret: '裏ステージ',
    stageProgressDaily: 'デイリー',
    stageProgressCustom: 'カスタム',
    phaseBadge: '視点 {cur} / {total}',
    btnChapters: '探偵手帳',
    btnSettings: '設定',
    btnHint: 'ヒント',
    btnReset: '初期位置',
    btnRestart: 'やり直す',
    btnMute: '音声切替',
    btnDebug: 'デバッグ表示',
    rotLeft: '◀ 左',
    rotRight: '右 ▶',
    zoomIn: '＋ 近づく',
    zoomOut: '離れる −',
    zoomOk: '距離 OK',
    zoomCloser: '少し近づく',
    zoomFarther: '少し離れる',
    statusAligning: 'ベストアングルへ噛み合っています…',
    statusHold: '形が重なっています…そのまま静止',
    statusWarm: '近づいています…澄んだ音色とホタルの光が強まります',
    statusClose: 'あと少し…ゆっくり角度を合わせてください',
    statusZoomCloser: '角度は一致！もう少し近づいてみましょう',
    statusZoomFarther: '角度は一致！少し離れてみましょう',
    statusIdleGuide: 'わずかに視点が導かれています…',
    statusPhase1Done: '第1の鍵が解錠されました！次は第2の紋章を探しましょう',
    statusHintFired: '鈴の音とともに、光の軌跡が正解の方向を示しています',
    statusBonusFound: '✦ 机の死角に隠された小さな星を見つけました！',
    statusInvalidSeed: 'シードコードが正しくありません。コードを確認して、もう一度入力してください。',
    statusLiteEnabled: '動作を軽くするため軽量描画モードに切り替えました',
    clearTitle: '発見！',
    clearTitleAll: '秘密の手紙の紋章が完成しました',
    clearTitleDaily: '本日の錯視を発見！',
    clearTitleCustomVerified: 'テストクリア完了！共有コード発行',
    clearTime: '発見時間：{sec}秒',
    stampGoldEye: '★★★ ゴールド・アイ',
    stampPure: '★★ 自力発見',
    stampHint: '★ ヒント発見',
    btnInspect: '鑑賞モード',
    btnSnapshot: '記念スナップ',
    btnShareSns: 'SNSシェア',
    btnNextStage: '次のステージへ',
    btnPlaySecret: '裏ステージへ',
    btnEndingCrest: '秘密の紋章を見る',
    btnReplayAll: '探偵手帳へ',
    btnBackTitle: 'タイトルへ',
    inspectBanner: '鑑賞モード — 夢のような残響の中で立体トリックを眺められます',
    btnExitInspect: 'リザルトへ戻る',
    chaptersTitle: 'ミニチュア探偵の手帳',
    chaptersSubtitle: '見つけた錯視の記録・図鑑・実績をめくれます',
    tabStages: 'ステージ記録',
    tabCollection: '発見図鑑',
    tabAchievements: '実績スタンプ',
    chapterLocked: '未解放',
    chapterSecretLockHint: '本編ステージをすべてクリアすると解放されます',
    chapterCleared: '発見済',
    chapterUnplayed: '未発見',
    collectionRate: '発見率 {pct}%',
    collectionView3d: '3D鑑賞',
    collectionToggleAlign: '揃った状態',
    collectionToggleScatter: 'バラバラ配置',
    collectionSoundTest: '♪ BGM試聴',
    collectionExit: '手帳へ戻る',
    collectionBanner: '発見図鑑 — 3Dモデルを自由に回して見比べられます',
    btnClose: '閉じる',
    settingsTitle: '書斎の設定',
    settingLang: '言語 / Language',
    settingSensitivity: 'カメラ回転感度',
    sensLow: '低',
    sensMed: '中',
    sensHigh: '高',
    settingInvert: '回転方向の反転',
    settingBgmVol: 'BGM音量',
    settingSfxVol: '効果音音量',
    settingAmbient: '暖炉と時計の環境音',
    settingAmbientVol: '環境音の音量',
    settingLighting: '書斎のライティング',
    settingAssistBar: '回転補助ボタン',
    settingCleanMode: '配信（クリーン）モード',
    settingLiteMode: '軽量描画モード',
    settingDebugMode: 'デバッグ角度表示 (Shift+D)',
    settingResetData: 'セーブデータ初期化',
    settingResetConfirm: '本当に初期化しますか？',
    settingResetDone: '記録を初期化しました',
    toggleOn: 'オン',
    toggleOff: 'オフ',
    howToTitle: '遊び方と操作方法',
    howToStep1Title: '1. 視点を回す',
    howToStep1Desc: 'ドラッグまたはスワイプで机の周囲を360度見渡します。小物タップでASMR環境音も鳴ります。',
    howToStep2Title: '2. 音と光を感じる',
    howToStep2Desc: '正解角度に近づくとホタルの光と澄んだベル和音が強まります。迷ったらヒントボタンを押しましょう。',
    howToStep3Title: '3. ピタリと重ねる',
    howToStep3Desc: 'パーツが1つのシルエットに重なると「カチャッ」と噛み合い発見！死角の小さな星も探してみてください。',
    createTitle: 'カスタム錯視エディタ',
    createSubtitle: '文字・プリセット・画像から自分だけの3D錯視を作成できます',
    createTabText: '文字から作る',
    createTabPreset: 'シルエット',
    createTabImage: '画像から作る',
    createTextPlaceholder: '英数字1〜6文字 (例: LOVE, 777)',
    createTextHint: '英数字（A-Z, 0-9）最大6文字まで入力できます',
    createImageHint: '手描きイラストやアイコン画像を選ぶと3層に奥行き分割されます',
    createBtnTest: 'テストプレイして検証',
    createVerifiedNote: 'クリア検証済み！友達に送って遊んでもらえます',
    createCopyCode: 'コードをコピー',
    createCopyUrl: '共有URLをコピー',
    codeInputTitle: '誰かの問題に挑戦する',
    codeInputSubtitle: '友達から送られたシードコードを入力してください',
    codeInputPlaceholder: '例: T-LOVE-76-x',
    codeInputBtn: 'この錯視に挑戦',
    copiedToast: 'クリップボードにコピーしました！',
    dailyYesterday: '昨日の記録：{sec}秒',
    dailyNoYesterday: '昨日の記録なし（今日が初挑戦！）',
    dailyFaster: '昨日より {diff}秒 短縮！',
    dailySlower: '昨日より +{diff}秒',
    rtaLabel: 'RTA 計測中',
    rtaFinishTitle: '全6ステージRTA達成！',
    rtaTotalTime: '合計タイム：{sec}秒',
    rtaBestTime: 'ベスト記録：{sec}秒',
    snapshotTitle: '記念スナップ',
    snapshotDownload: '画像を保存 (PNG)',
    endingBannerTitle: '秘密の手紙の紋章',
    endingBannerSub: 'すべての錯視の記憶が、ひとつの紋章として結ばれました',
    endingCrestTitle: '秘密の手紙の紋章 — 完成',
    endingCrestSub: '書斎に散らばっていた6つの記憶が、今ひとつの封蝋紋章になりました。',
    endingKaleidoscopeBtn: '万華鏡クレジットへ',
    creditsThanks: '夜の書斎を巡っていただき、ありがとうございました。',
    creditsRemix: 'PERSPECTIVE DIORAMA — Remix Welcome / Built with Three.js & Web Audio API',
    achievementUnlocked: '実績スタンプ獲得',
    webglLostTitle: '描画コンテキストを復旧しています…',
    webglLostDesc: 'GPUリソースが一時的に中断されました。自動で再描画を試みています。',
    webglReloadBtn: 'ページを再読み込み',
    cleanModeExit: 'UI表示',
    ariaChapters: '探偵手帳を開く（ステージ選択・図鑑・実績）',
    ariaRestart: '現在のステージをやり直す',
    ariaSettings: '書斎の設定を開く',
    ariaMute: '音声のオン・オフを切り替える',
    ariaDebug: 'デバッグ角度表示を切り替える',
    ariaReset: '視点を初期位置へ戻す',
    ariaHint: '正解の方向を光と矢印で示すヒント',
    ariaRotLeft: 'カメラを左へ少し回転',
    ariaRotRight: 'カメラを右へ少し回転',
    ariaZoomIn: 'カメラを少し近づける',
    ariaZoomOut: 'カメラを少し離す',
    ariaHowTo: '遊び方と操作方法を開く',
    ariaLangToggle: '表示言語を日本語・英語で切り替える',
    ariaClose: 'モーダルを閉じる',
    ariaCanvas: 'PERSPECTIVE DIORAMA 3D書斎ビュー（ドラッグまたはWASD/矢印キーで視点回転）',
    btnLoupe: 'ルーペ',
    ariaLoupe: '虫眼鏡（ルーペ）ツールのオン・オフを切り替える',
    loupeActiveHint: '虫眼鏡オン — 1本指でなぞって細部を拡大観察できます',
    gimmickLampOn: 'デスクランプ点灯 — 影の伸びる先に手がかりが浮かびます',
    gimmickLampOff: 'デスクランプ消灯 — 暗闇の中で微かな光が浮かび上がります',
    gimmickLampDarkGlow: '✦ 暗闇の中で蛍光パーツが青白く光り出しました！',
    gimmickNeedLampOff: '角度は一致！「デスクランプを消す」ボタン（またはランプ自体）をタップしましょう',
    btnLampOff: 'デスクランプを消す',
    gimmickDrawerOpen: '小さな引き出しを開けました — 中に手がかりメモがあります',
    gimmickDrawerClose: '小さな引き出しを閉めました',
    gimmickDrawerMemo: 'メモ：「光と影、そして引き出しの奥に秘密あり」',
    gimmickMusicBox: '♪ オルゴールの音色とともにパーツがふわりと浮かび上がります',
    gimmickBookOpen: '古書を開きました — 挿絵が錯視の背景と繋がります',
    gimmickBookClose: '古書を閉じました',
    gimmickHourglass: '砂時計を返しました — 砂が落ちる間、パーツが静かに浮遊します',
    gimmickGlobe: '地球儀がやわらかな風を切って回っています',
    gimmickMovableHint: '机上の積み木や小物はドラッグで横にどかせます',
    gimmickResetDone: '視点と机上の小物・ギミックを初期状態へ戻しました',
    settingsTabControls: '操作',
    settingsTabAudio: '音・環境音',
    settingsTabSystem: '表示・システム',
    settingReduceMotion: 'モーション軽減',
    settingVisualAudioHint: 'ビジュアル音響ヒント',
    settingLeftHanded: '左手用レイアウト',
    snapshotRatioLabel: '比率',
    snapshotFilterLabel: '色調フィルター',
    snapshotFilterStandard: '標準',
    snapshotFilterSepia: 'セピア',
    snapshotFilterMono: 'モノクロ',
    snapshotFilterCinema: 'シネマ',
    createTabWorkshop: 'マイ工房',
    createCreatorLabel: '作者名（任意・12文字まで）',
    createCreatorPlaceholder: '例: 書斎の職人',
    createNoteLabel: 'クリアメッセージ（任意・40文字まで）',
    createNotePlaceholder: '例: よく見つけたね！',
    createShowQr: 'QRコード',
    createHideQr: 'QRを閉じる',
    createQrCaption: 'スマホで読み取ってそのまま挑戦できます',
    createQrTooLong: 'URLが長すぎるためQRを生成できませんでした',
    clearCreatorBy: '制作：{name}',
    workshopEmpty: 'まだ保存された錯視がありません。作成してテストプレイすると自動で記録されます（最大5件）。',
    workshopPlay: 'あそぶ',
    workshopEdit: '編集',
    workshopShare: '共有URL',
    workshopDelete: '削除',
    btnAhaReplay: '3秒リプレイ',
    btnRevealSlideshow: '種明かし',
    btnChillMode: 'チル再生',
    btnChillModeOn: 'チル再生中',
    settingRainyDay: '雨の日（雨音・窓の雨粒）',
    settingGhostTrail: '自己ベスト・ゴースト',
    stage1GentleHint: 'もう少しゆっくり回すと、光が明るくなります',
    statsTitle: 'プレイ統計',
    statsTotalTime: '総発見時間',
    statsAvgTime: '平均発見時間',
    statsNoHintClears: 'ノーヒント達成数',
    statsRetries: 'リトライ回数',
    nightModeIntroHint: '深夜の書斎 — 柔らかな灯りで暗闇のパーツを照らして探しましょう',
    createImageSliced: '✓ {count}個のブロックを3層に分割しました',
    createImageFailed: '画像からシルエットを検出できませんでした',
    createImageLocalOnly: '画像カスタムはこのブラウザ内でのみプレイ可能です（共有コード非対応）',
    snapshotUnavailable: 'このブラウザではスナップショットを保存できません',
    debugAngleRemaining: '残り角度',
    langQuickToggle: 'EN',
    titleHowToIcon: '？',
    zoomLabel: '距離',
    snsShareText: '#PerspectiveDiorama 「{title}」を{sec}秒で発見！{stars}',
    chapterUnknownTitle: '？？？',
    quotedText: '「{text}」',
    durationZero: '0.0秒',
    durationSec: '{sec}秒',
    durationMinSec: '{min}分{sec}秒',
    countTimes: '{n}回',
  },
  en: {
    gameTitle: 'Desk of Illusions',
    gameBrand: 'PERSPECTIVE DIORAMA',
    gameEyebrow: 'Nocturnal 3D Perspective Puzzle',
    titleTagline: 'Orbit the miniature study desk and align scattered pieces into hidden silhouettes.',
    btnStartNew: 'New Game',
    btnContinue: 'Continue',
    btnDaily: 'Daily',
    btnCreate: 'Create',
    btnChallengeCode: 'Play a Seed Code',
    btnRta: 'Speedrun (RTA)',
    btnCollection: 'Collection',
    btnHowTo: 'How to Play',
    loadingLabel: 'Preparing the study…',
    stageProgressMain: '{n} / {total}',
    stageProgressSecret: 'Secret',
    stageProgressDaily: 'Daily',
    stageProgressCustom: 'Custom',
    phaseBadge: 'View {cur} / {total}',
    btnChapters: 'Notebook',
    btnSettings: 'Settings',
    btnHint: 'Hint',
    btnReset: 'Reset',
    btnRestart: 'Restart',
    btnMute: 'Toggle Audio',
    btnDebug: 'Debug Info',
    rotLeft: '◀ Left',
    rotRight: 'Right ▶',
    zoomIn: '+ Closer',
    zoomOut: 'Back −',
    zoomOk: 'Dist OK',
    zoomCloser: 'Move Closer',
    zoomFarther: 'Step Back',
    statusAligning: 'Locking into the sweet spot…',
    statusHold: 'Aligned… hold steady',
    statusWarm: 'Getting warmer… chimes and fireflies brighten',
    statusClose: 'Almost there… ease the angle slowly',
    statusZoomCloser: 'Angle matched! Move a little closer',
    statusZoomFarther: 'Angle matched! Step back slightly',
    statusIdleGuide: 'Gently drifting toward the clue…',
    statusPhase1Done: 'Phase 1 unlocked! Now find the second silhouette',
    statusHintFired: 'A distant chime guides a starlight trail to the solution',
    statusBonusFound: '✦ You discovered a hidden bonus star on the desk!',
    statusInvalidSeed: 'Invalid seed code. Please check the code and try again.',
    statusLiteEnabled: 'Switched to Lite Render Mode for smooth performance',
    clearTitle: 'Discovered!',
    clearTitleAll: 'The Secret Letter Crest is Complete',
    clearTitleDaily: 'Daily Illusion Solved!',
    clearTitleCustomVerified: 'Verified! Share Code Ready',
    clearTime: 'Discovery Time: {sec}s',
    stampGoldEye: '★★★ Golden Eye',
    stampPure: '★★ Pure Insight',
    stampHint: '★ Guided Discovery',
    btnInspect: 'Inspect',
    btnSnapshot: 'Snapshot',
    btnShareSns: 'Share Text',
    btnNextStage: 'Next Stage',
    btnPlaySecret: 'Secret Stage',
    btnEndingCrest: 'View Secret Crest',
    btnReplayAll: 'Notebook',
    btnBackTitle: 'Title',
    inspectBanner: 'Inspection Mode — Orbit freely in dreamy muffled acoustics',
    btnExitInspect: 'Back to Result',
    chaptersTitle: "Detective's Notebook",
    chaptersSubtitle: 'Browse stages, 3D collection shelf, and stamp achievements',
    tabStages: 'Chapters',
    tabCollection: 'Collection',
    tabAchievements: 'Stamps',
    chapterLocked: 'Locked',
    chapterSecretLockHint: 'Clear all main stages to unlock',
    chapterCleared: 'Cleared',
    chapterUnplayed: 'Undiscovered',
    collectionRate: 'Discovery {pct}%',
    collectionView3d: '3D View',
    collectionToggleAlign: 'Aligned View',
    collectionToggleScatter: 'Scattered View',
    collectionSoundTest: '♪ Sound Test',
    collectionExit: 'Back to Notebook',
    collectionBanner: 'Collection Shelf — Toggle Scattered vs Aligned & orbit freely',
    btnClose: 'Close',
    settingsTitle: 'Study Settings',
    settingLang: 'Language / 言語',
    settingSensitivity: 'Camera Sensitivity',
    sensLow: 'Low',
    sensMed: 'Med',
    sensHigh: 'High',
    settingInvert: 'Invert Rotation',
    settingBgmVol: 'BGM Volume',
    settingSfxVol: 'SFX Volume',
    settingAmbient: 'Fireplace & Clock',
    settingAmbientVol: 'Ambience Volume',
    settingLighting: 'Study Lighting',
    settingAssistBar: 'Rotation Assist Buttons',
    settingCleanMode: 'Stream (Clean) Mode',
    settingLiteMode: 'Lite Render Mode',
    settingDebugMode: 'Debug Angle Overlay (Shift+D)',
    settingResetData: 'Reset Save Data',
    settingResetConfirm: 'Confirm Reset?',
    settingResetDone: 'Save data cleared',
    toggleOn: 'On',
    toggleOff: 'Off',
    howToTitle: 'How to Play',
    howToStep1Title: '1. Orbit the Desk',
    howToStep1Desc: 'Drag or swipe to orbit 360° around the desk. Tap study props for tactile ASMR sounds.',
    howToStep2Title: '2. Listen & Watch',
    howToStep2Desc: 'Within 30°, fireflies brighten and a crystal bell chord swells. Use Hint anytime.',
    howToStep3Title: '3. Snap & Discover',
    howToStep3Desc: 'Line up scattered parts into one silhouette to lock them in! Also look for hidden bonus stars.',
    createTitle: 'Custom Illusion Studio',
    createSubtitle: 'Turn short text, preset icons, or 2D images into 3D perspective puzzles',
    createTabText: 'Text',
    createTabPreset: 'Presets',
    createTabImage: 'Image',
    createTextPlaceholder: '1-6 chars (e.g. LOVE, 777)',
    createTextHint: 'Alphanumeric (A-Z, 0-9), up to 6 characters',
    createImageHint: 'Upload a 2D drawing or icon to slice into 3 depth planes',
    createBtnTest: 'Test Play to Verify',
    createVerifiedNote: 'Playtest verified! Share this seed with friends',
    createCopyCode: 'Copy Code',
    createCopyUrl: 'Copy Share URL',
    codeInputTitle: 'Play a Seed Code',
    codeInputSubtitle: 'Paste a seed code shared by a friend',
    codeInputPlaceholder: 'e.g. T-LOVE-76-x',
    codeInputBtn: 'Play Puzzle',
    copiedToast: 'Copied to clipboard!',
    dailyYesterday: 'Yesterday: {sec}s',
    dailyNoYesterday: 'No record yesterday — first run!',
    dailyFaster: '{diff}s faster than yesterday!',
    dailySlower: '+{diff}s vs yesterday',
    rtaLabel: 'RTA RUN',
    rtaFinishTitle: '6-Stage RTA Complete!',
    rtaTotalTime: 'Total Time: {sec}s',
    rtaBestTime: 'Best RTA: {sec}s',
    snapshotTitle: 'Commemorative Snapshot',
    snapshotDownload: 'Save PNG',
    endingBannerTitle: 'The Secret Letter Crest',
    endingBannerSub: 'Every discovered memory united into one glowing emblem',
    endingCrestTitle: 'Secret Letter Crest — Complete',
    endingCrestSub: 'The six symbols scattered across the study have fused into a single wax-sealed crest.',
    endingKaleidoscopeBtn: 'Kaleidoscope Credits',
    creditsThanks: 'Thank you for exploring the nocturnal study.',
    creditsRemix: 'PERSPECTIVE DIORAMA — Remix Welcome / Built with Three.js & Web Audio API',
    achievementUnlocked: 'Stamp Earned',
    webglLostTitle: 'Restoring WebGL Context…',
    webglLostDesc: 'Graphics context was interrupted. Attempting automatic recovery.',
    webglReloadBtn: 'Reload Page',
    cleanModeExit: 'Show UI',
    ariaChapters: 'Open Detective Notebook (Chapters, Collection & Stamps)',
    ariaRestart: 'Restart current stage',
    ariaSettings: 'Open Study Settings',
    ariaMute: 'Toggle audio mute',
    ariaDebug: 'Toggle debug angle overlay',
    ariaReset: 'Reset camera to initial angle',
    ariaHint: 'Show gentle directional hint arrow and starlight',
    ariaRotLeft: 'Nudge camera slightly left',
    ariaRotRight: 'Nudge camera slightly right',
    ariaZoomIn: 'Move camera slightly closer',
    ariaZoomOut: 'Move camera slightly back',
    ariaHowTo: 'Open How to Play guide',
    ariaLangToggle: 'Switch language between Japanese and English',
    ariaClose: 'Close dialog',
    ariaCanvas: 'PERSPECTIVE DIORAMA 3D study view (drag or use WASD/Arrow keys to orbit)',
    btnLoupe: 'Loupe',
    ariaLoupe: 'Toggle magnifying glass loupe tool',
    loupeActiveHint: 'Loupe ON — Drag with one finger to magnify tiny details',
    gimmickLampOn: 'Desk Lamp ON — Cast shadows reveal subtle clues on the blotter',
    gimmickLampOff: 'Desk Lamp OFF — Faint luminescence emerges in the dark',
    gimmickLampDarkGlow: '✦ Fluorescent pieces glow vividly in the darkened study!',
    gimmickNeedLampOff: 'Angle aligned! Tap the "Turn off the desk lamp" button (or the lamp itself)',
    btnLampOff: 'Turn off the desk lamp',
    gimmickDrawerOpen: 'Small drawer opened — A parchment clue rests inside',
    gimmickDrawerClose: 'Small drawer closed',
    gimmickDrawerMemo: 'Memo: "Secrets sleep in shadow and inside the brass drawer"',
    gimmickMusicBox: '♪ Music box melody lifts the scattered pieces gently',
    gimmickBookOpen: 'Book opened — Its illustration connects with the illusion',
    gimmickBookClose: 'Book closed',
    gimmickHourglass: 'Hourglass flipped — Pieces drift in slow motion while sand falls',
    gimmickGlobe: 'The antique globe spins with a soft breeze',
    gimmickMovableHint: 'Drag wooden blocks or props aside to clear your view',
    gimmickResetDone: 'Camera, movable props, and desk gimmicks restored',
    settingsTabControls: 'Controls',
    settingsTabAudio: 'Audio',
    settingsTabSystem: 'Display & System',
    settingReduceMotion: 'Reduce Motion',
    settingVisualAudioHint: 'Visual Audio Hint',
    settingLeftHanded: 'Left-Handed Layout',
    snapshotRatioLabel: 'Aspect Ratio',
    snapshotFilterLabel: 'Color Tone',
    snapshotFilterStandard: 'Standard',
    snapshotFilterSepia: 'Sepia',
    snapshotFilterMono: 'Mono',
    snapshotFilterCinema: 'Cinema',
    createTabWorkshop: 'My Workshop',
    createCreatorLabel: 'Creator Name (optional, max 12)',
    createCreatorPlaceholder: 'e.g. Desk Artisan',
    createNoteLabel: 'Clear Note (optional, max 40)',
    createNotePlaceholder: 'e.g. You found the hidden angle!',
    createShowQr: 'QR Code',
    createHideQr: 'Hide QR',
    createQrCaption: 'Scan with a phone camera to play immediately',
    createQrTooLong: 'Share URL is too long for QR encoding',
    clearCreatorBy: 'Crafted by {name}',
    workshopEmpty: 'No saved creations yet. Test-play a puzzle to save it here automatically (up to 5).',
    workshopPlay: 'Play',
    workshopEdit: 'Edit',
    workshopShare: 'Share URL',
    workshopDelete: 'Delete',
    btnAhaReplay: '3s Replay',
    btnRevealSlideshow: 'Reveal',
    btnChillMode: 'Chill Mode',
    btnChillModeOn: 'Chill: ON',
    settingRainyDay: 'Rainy Day (Rain & Window Drops)',
    settingGhostTrail: 'Personal Best Ghost',
    stage1GentleHint: 'Try rotating a little slower—the light will brighten as you get closer',
    statsTitle: 'Play Statistics',
    statsTotalTime: 'Total Discovery Time',
    statsAvgTime: 'Average Time',
    statsNoHintClears: 'No-Hint Clears',
    statsRetries: 'Retries',
    nightModeIntroHint: 'Late-Night Study — Sweep your soft beam in the dark to find the pieces',
    createImageSliced: '✓ {count} blocks sliced across 3 depth layers',
    createImageFailed: 'Could not detect silhouette from image',
    createImageLocalOnly: 'Image puzzles are local-only (not shareable via seed code)',
    snapshotUnavailable: 'Snapshot unavailable on this browser',
    debugAngleRemaining: 'Angle Diff',
    langQuickToggle: '日本語',
    titleHowToIcon: '?',
    zoomLabel: 'Dist',
    snsShareText: '#PerspectiveDiorama Discovered "{title}" in {sec}s! {stars}',
    chapterUnknownTitle: '???',
    quotedText: '"{text}"',
    durationZero: '0.0s',
    durationSec: '{sec}s',
    durationMinSec: '{min}m {sec}s',
    countTimes: '{n}',
  },
};

export function getI18nDictionaries(): Record<Language, Record<I18nKey, string>> {
  return I18N;
}

export function t(lang: Language, key: I18nKey, vars?: Record<string, string | number>): string {
  let str = I18N[lang]?.[key] ?? I18N.ja[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(`{${k}}`, String(v));
    }
  }
  return str;
}
