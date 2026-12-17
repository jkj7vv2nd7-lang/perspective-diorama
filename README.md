# PERSPECTIVE DIORAMA — 木の上の鍵パズル

夜の書斎の木製デスクを舞台にした3D視点探索（アナモルフォーシス）パズル。
視点を360度巡らせ、ばらばらに浮かぶ真鍮の欠片がひとつのシルエットに重なる角度を見つけ出します。

- 遊び方・操作・ステージ構成: [manual.html](manual.html)
- 想定公開URL: https://jkj7vv2nd7-lang.github.io/perspective-diorama/

この作品は Pillowfort 製のゲームを土台に、監査で見つかった不具合の修正と調整を加えたものです。

## 構成

- `index.html` — ゲーム本体（UI・スタイル・import map）。Three.js 0.186.1 を jsDelivr CDN から読み込みます
- `src/*.ts` — TypeScript ソース（`main.ts` が入口）
- `dist/bundle.js` — esbuild でバンドルした配布用JS（`three` / `three/addons/*` は external、ソースマップなし）
- `assets/` — フォント（Spectral）、3Dモデル、テクスチャ（モデルと木目テクスチャは `scripts/generate_assets.py` で自前生成したもの。外部素材は使っていません）
- `manual.html` — 遊び方ページ
- `icon-180.png` / `icon-192.png` / `icon-512.png` / `og.jpg` — アイコンとOG画像
- `LICENSES.txt` — 第三者ライセンス（Three.js / Spectral）

## ビルド

```sh
npm install
npm run build
```

`npm run build` は esbuild で `src/main.ts` を `dist/bundle.js` にバンドルします
（externals: `three`, `three/addons/*`、minify あり、ソースマップなし）。

## ローカル確認

静的ファイルとして配信してください（`file://` ではモジュール読み込みができません）。

```sh
npx serve .
# または
python3 -m http.server 8000
```

デバッグ用ハンドル `window.game` / `window.runSelfCheck` は、URL に `?debug=1` があるときだけ公開されます。

## 保存データ

ブラウザ内（localStorage、および Pillowfort 環境では Pillowfort storage と両方）に保存されます。
キーは従来互換のため変更していません。

- `wood_desk_key_puzzle_save_v2`
- `perspective_diorama_lang_v1`
- `perspective_diorama_workshop_v1`

## ライセンス

Three.js（MIT）と Spectral フォント（SIL Open Font License 1.1）を使用しています。デスクの木目テクスチャと小物3Dモデルは自前生成です（`scripts/generate_assets.py` で再生成できます）。
詳細は [LICENSES.txt](LICENSES.txt) を参照してください。
