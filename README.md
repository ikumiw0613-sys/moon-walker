# moon-walker

スマートフォンを空に向けて月を探し、現在地と時刻に一致したリアルな星空と月を観賞できるWebアプリ（PWA対応）です。

## Demo

- https://moon-walker.vercel.app/
- PCブラウザからアクセスした場合は、現在開いているURLに連動したQRコード案内と「PCで体験する」導線が表示されます。

## 主な機能

### 1. リアルな3D星空と月の観測（`/ar`・`/observe`）
- **実データに基づく天球描画**: HYG v4.1 恒星カタログ（最大8等級）と赤道座標系に再投影した天の川パノラマを、現在地と時刻に合わせてリアルタイム配置します。
- **月の探索・自動捕捉・観賞モード**: ミニマルなHUDで月の方向を案内し、照準が合うと観賞モードへ移行。満ち欠けや月面の明暗、倍率調整を楽しめます。
- **方位キャリブレーション（`/calibration`）**: 磁気センサーの絶対方位・磁気偏角補正や相対方位の調整を行い、空の向きと画面を合わせます。
- **月が地平線下にある場合の案内**: 月が出ていない時間帯でも、その場から体験モードへスムーズに移行できます。

### 2. 体験モード（`/experience`）
- **昼間・月没後・PCからでも体験可能**: おすすめの月が見える日時を自動探索して開始し、日付・時刻入力や ±12時間スライダーで自由に空を動かせます。
- **柔軟な視点操作**: スマートフォンでは画面上からセンサー操作とドラッグ操作を直接切り替え可能。PCではマウスドラッグでそのまま見渡せます。
- **通常観測データの完全保護**: 体験モードでの操作はメモリ上のみで完結し、観測記録・LP・解放状態（`localStorage`）には一切影響しません。

### 3. 観測記録・Lunar Points・風景コレクション
- **月相スタンプとLP**: ライブ観測で月を捕捉すると1日1回 10 LP と月相スタンプをカレンダーに記録できます。
- **風景の切り替え・解放**: 初期の「山岳」に加え、LPで「海辺（月光の海面反射と夜の岩礁シルエット付き）」を解放・切り替えできます（体験モードでは試用可能）。
- **JSONバックアップと復元**: 観測記録と風景の進捗をJSONファイルでエクスポート／インポートできます。

### 4. ホーム画面の天気・次の特別な月（`/`・`/moon-info`）
- **天気情報**: 月が地平線下にあるとき、ホーム画面の「天気を表示」から [Open-Meteo Forecast API](https://open-meteo.com/en/docs) を用いた現在地の天気・雲量を確認できます（APIキー不要、15分ごと更新）。
- **次の特別な月**: 月情報ページで、向こう3年以内の満月・新月・ブルームーン・月食の次回予定を表示します。

### 5. PWA・オフライン対応
- ビルド時にハッシュ付きプリキャッシュマニフェストと Service Worker（`/sw.js`）を自動生成し、更新通知（`PWAUpdateNotice`）から安全に新バージョンへ切り替えられます。

## Android / iOS での利用

- **Android（Chrome）**: HTTPS環境で開き、位置情報とモーションセンサーを許可してください。準備画面でスマートフォンを正面に向けると観測へ進みます。
- **iOS（Safari）**: HTTPS環境で開き、位置情報および画面上のボタンから向きセンサーの許可を行ってください。

## 技術スタック

- **フロントエンド**: React 19 / TypeScript / Vite 8
- **3D描画・天体計算**: Three.js / Astronomy Engine / geomagnetism
- **QRコード生成**: uqr（クライアントサイドSVG生成）
- **品質管理**: Vitest / Oxlint
- **ホスティング**: Vercel / 静的ホスティング対応（PWA Service Worker 組み込み）

## 開発コマンド

```sh
npm install
npm run dev              # 開発サーバー起動 (http://localhost:5173/)
npm run build            # 型チェック・本番ビルド・PWAマニフェスト生成
npm run preview          # 本番ビルドのプレビュー起動
npm run lint             # Oxlint による静的解析
npm test -- --run        # Vitest 全テスト実行
```

- 開発用の調整パネル付き3D天球プロトタイプは `/prototypes/sky-dome` から確認できます。
- ディレクトリの役割と依存ルールは [構成ガイド](./docs/architecture.md) を参照してください。
- 磁気環境診断と場所比較の実機確認は [コンパス診断ガイド](./docs/compass-diagnostics.md) を参照してください。
- AR投影のviewport・FOV・CSSの切り分けは [AR投影診断ガイド](./docs/ar-projection-diagnostics.md) を参照してください。

## 天体・気象データの出典

- **天の川パノラマ**: [ESO/S. Brunier](https://www.eso.org/public/images/eso0932a/)（CC BY 4.0）
- **恒星カタログ**: [HYG Database v4.1](https://github.com/astronexus/HYG-Database)（David Nash / Astronexus, CC BY-SA 4.0）
- **月面テクスチャ**: [Solar System Scope](https://www.solarsystemscope.com/textures/)（NASAデータ, CC BY 4.0）
- **天気情報**: [Open-Meteo Forecast API](https://open-meteo.com/en/docs)
