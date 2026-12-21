# ディレクトリ構成

関連するHook・型・計算処理・UIを機能ごとにまとめ、画面の組み立てと機能の実装を分ける。

```text
src/
├─ main.tsx                    # Reactの起動・本番時のService Worker登録
├─ app/
│  ├─ App.tsx                  # 画面の選択・Providerの配置・PC表示切替
│  ├─ useDesktopViewport.ts    # デスクトップ幅判定
│  ├─ navigation/              # 遷移処理・リンク・ナビゲーション
│  └─ tests/                   # 画面遷移・北補正の保持・Debug/AR・3D天球統合テスト
├─ pages/
│  ├─ home/                    # 現在地の月の状態と天気を確認する画面
│  ├─ calibration/             # 北基準の調整・観測／体験モード選択画面
│  ├─ observe/                 # 観測前の位置情報・キャリブレーションゲート
│  ├─ sky-dome/                # 本番3D星空・月観測（/ar・/observe）・体験モード（/experience）・開発用プロトタイプ（/prototypes/sky-dome）
│  ├─ desktop/                 # PC向け案内画面（現在URLの動的SVG QRコード・PC体験導線）
│  ├─ ar/                      # 従来の2D AR画面（/ar/legacy）・表示状態のHook・専用部品
│  ├─ moon-info/               # 月の情報・次の特別な月イベント画面
│  └─ debug/                   # 診断画面の組み立て
├─ features/
│  ├─ geolocation/             # 位置情報API・状態・取得操作UI
│  ├─ device-orientation/      # 向きセンサー・端末回転・北基準の変換・遷移ブリッジ
│  ├─ north-calibration/       # 校正の判定・Context・保存状態
│  ├─ moon/                    # 天文計算・月齢と月相・特別な月イベント
│  ├─ moon-guide/              # 月の端末座標・案内・画面投影
│  ├─ sky/                     # 2D星空の描画・背景・視差
│  ├─ weather/                 # Open-Meteo天気・雲量取得と表示カード
│  └─ debug/                   # 診断表示・手動姿勢・仮想視点・太陽検証
├─ pwa/                        # Service Workerテンプレート・登録・更新通知UI
└─ shared/
   ├─ math/                    # 角度・座標・ベクトル・行列の計算と型
   ├─ geo/                     # 地理的な方位・距離・磁気偏角の計算
   ├─ time/                    # 通常画面の観測時刻
   └─ styles/                  # グローバル・複数画面共通のCSS
```

## 配置と依存のルール

- `app/App.tsx` はアプリ全体の状態と画面の選択を担当する。ブラウザー履歴の操作は `app/navigation/useNavigation.ts` に置く。
- `pages` は機能を組み合わせ、画面を構成する。画面遷移には `app/navigation` のリンクと型を使う。ナビゲーションから画面を参照しない。
- `features` は画面から独立した機能を担当する。画面専用の表示状態や部品は、その画面の近くに置く。
- `shared` は機能に依存しない処理だけを置く。`app`・`pages`・`features` を参照しない。
- 機能間の参照は必要な場合に許可するが、循環参照は作らない。端末姿勢と北補正の計算をUIの都合で複製しない。
- 特定の機能に属する型は、その機能の中に置く。汎用のベクトル・行列型は `shared/math/types.ts` に置く。
- コンポーネント専用CSSは隣に置く。共通の画面スタイルを先に、画面専用CSSを後に読み込む。
- 単体テストは対象ファイルの隣に置く。複数画面をまたぐテストは `app/tests` に置く。

`features/debug/debug-base.css` は診断画面とその部品が利用する基本スタイル。画面全体のレイアウトは `pages/debug/DebugPage.css` が担当する。

## 計算と状態の境界

`shared/math/vector3.ts` は方向ベクトル・回転行列・行列積を扱う。DeviceOrientationのZ-X-Y変換と保存済み北補正の適用は `features/device-orientation/deviceRotation.ts` が担当する。

`features/moon/moonPhase.ts` の `getMoonPhase(date)` は、指定時刻の月齢 `ageDays`・月相角 `cycleAngle`・照明率 `illuminatedFraction` を返す。月齢は直前の新月からの経過日数、月相角は新月0°・満月180°の0〜360°未満、照明率は明るい部分の割合を0〜1で表す。月齢の日数から照明率を近似せず、それぞれを `astronomy-engine` で計算する。React・位置情報・現在時刻の取得を含めず、後続の影描画や画面から同じ観測時刻を渡して利用する。

`features/moon/specialMoonEvents.ts` の `getNextSpecialMoonEvent(date)` は3年以内の満月・新月・月食と、端末の暦月で2回目の満月になるブルームーンを検索する。満月・新月は `SearchMoonPhase`、月食の種類とピークは `SearchLunarEclipse` を使う。今日のイベントがあれば時刻を過ぎていても今日のうちは優先し、同日イベントでは月食などpriorityが高いものを優先する。それ以外は日時が最も早いイベントを返す。スーパームーンは距離の統一基準がなく、中秋の名月は旧暦変換がないため未対応。

`features/moon/components/MoonDisc.tsx` は、画像と影を重ねる共通の表示領域。`moonDiscGeometry.ts` で100×100の座標、中心(50, 50)、半径50を定義する。透明な余白を含む `public/moon-image.png` の月の円盤をこの領域に合わせ、円形の `clipPath` で画像と追加のSVG要素を一緒に切り抜く。ARの月本体と画面端のマーカーは同じ部品を使い、表示サイズだけを親要素で指定する。元画像を差し替えた場合は、`SOURCE_MOON_IMAGE` の実寸・中心・直径を再計測する。

`features/moon/moonShadow.ts` の `getMoonShadowPath(phase)` は、月相角と照明率から影の閉じたSVGパスを生成する純粋関数。円盤の外周と、横半径が `半径 × |2 × 照明率 - 1|` の楕円状の明暗境界を組み合わせ、影の面積を円盤の `1 - 照明率` に合わせる。照明率0では全面を覆い、0.5では半円と直線、1では影がないため `null` を返す。向きを固定した模式表示として、満ちていく月は右、欠けていく月は左を明るくする。影の傾き・色・不透明度・ぼかしは描画側で扱う。

`MoonDisc` に `phase` を渡すと、`components/MoonShadow.tsx` が影のパスを画像の上に重ねる。画像と影は同じ円形領域で切り抜く。影の標準色は `#030814`、不透明度は0.98で、CSS変数 `--moon-shadow-color`・`--moon-shadow-opacity` で調整できる。月相の形はパスが決め、不透明度は見た目の調整に使う。照明率1では影を描画せず、月相を省略した場合は画像だけを表示する。

`/debug#moon-phase-preview` の月相プレビューは `features/debug/moon/MoonPhasePreview.tsx` が担当する。代表的な8つの月相を96px・AR本体と同じ46px・マーカーと同じ32px（不透明度0.75）で並べる。スライダー、境界前後のボタン、連続再生で形状の切替を確認できる。描画にはARと同じ `MoonDisc` を使い、操作はARの観測時刻や月相データを変更しない。確認用の照明率は月相角から模式的に生成し、実際の月齢・日時は生成しない。描画に必要な2項目は `MoonPhaseShape` 型で扱う。

`features/moon-guide/moonDeviceNavigation.ts` の `getMoonDeviceState` は、センサー姿勢・観測地点から計算した月・保存済み北補正を受け取り、DebugとAR共通の計算結果を返す。北補正は一度だけ適用する。

北補正の状態は `features/north-calibration/NorthCalibrationProvider.tsx` に保持する。アプリ内の画面遷移では保持し、ページ再読み込みでリセットする。

Debug画面の操作は `useDebugObservation`・`useManualOrientation`・`useDebugView` に分ける。位置情報や時刻モードが変わると月へ視点を合わせ、現在時刻の定期更新ではドラッグした視点を維持する。

AR画面の準備状態・地平線判定・案内・投影・背景の視差は `pages/ar/useARView.ts` が組み合わせる。月が地平線下にある場合も診断値を計算し、方向案内は表示しない。

通常画面は `shared/time/ObservationTimeProvider.tsx` が保持する一つの観測時刻を、`useObservationTime` で共有する。初期状態は端末の現在時刻で、10秒ごとの更新と画面への復帰時に最新の時刻へ更新する。キャリブレーション画面でテスト日時を選ぶと、固定時刻を画面遷移後も保持し、現在時刻に戻す操作では即時更新する。再読み込みで現在時刻に戻る。Providerなしの単独描画ではHookが現在時刻を更新する。

`pages/ar/useARView.ts` は、共有された同じ `now` から月の位置と月相を計算する。位置情報が未取得でも月相は日時だけで計算できるため、`moonPhase` を返す。`ARPage` はこの同じ結果を月本体と画面端のマーカーへ渡し、それぞれの `MoonDisc` で影を描画する。影の描画側は独自に現在時刻を取得しない。Debugの固定日時・現在時刻モードは検証用として独立しており、現在時刻モードは端末時刻を使用する。

## 3D天球の本番構成（`src/pages/sky-dome/`）

本番の3D天体観測（`/ar`・`/observe`）、体験モード（`/experience`）、および開発用プロトタイプ（`/prototypes/sky-dome`）は共通の3D天球基盤 `src/pages/sky-dome/` を使用する。

- **画面とUIの分割**: `SkyDomePage.tsx` が状態とWebGLライフサイクルを統括し、定数・補助関数（`skyDomeConfig.ts`）、クレジット・説明（`SkyDomeDescription.tsx`）、ドック上の案内・観賞／視点切替オーバーレイ（`SkyDomeDockOverlays.tsx`）、開発用デバッグパネル（`SkyDomePrototypeSettings.tsx`）、本番設定UI（`ObservationUi.tsx` / `ObservationUi.css`）、ミニマルHUD（`LunarHud.tsx`）に分離している。
- **モード管理とデータ保護**: `skyMode.ts` の `SkyMode`（`'observation' | 'experience'`）と `ViewControlMode`（`'sensor' | 'drag'`）でモードを一元管理する。体験モードでは `experienceRecommendations.ts` で月が見やすい日時を自動選定し、`lunarCollectionStore.ts` の書き込みモードガードにより `localStorage`（観測記録・LP・風景解放）への変更を一切遮断する。
- **保存データとコレクション**: `lunarCollectionStore.ts` が観測記録スタンプ（1日1回 10 LP）・風景解放（海辺 30 LP）・JSONバックアップを管理する。旧スキーマ（v1 / v2 / 星座機能時代のv3）からの安全な読み込み互換を維持している。`LunarCollection.tsx` は `CollectionDialogLoader.tsx` 経由で遅延読み込みする。
- **PC案内とPWA**: PC幅（`useDesktopViewport.ts`）では `/experience` 以外のルートで `pages/desktop/DesktopGuide.tsx` を表示し、`uqr` による現在URLの動的SVG QRコード（`pages/desktop/qrCode.ts`）と `PWAUpdateNotice` を併せて提供する。Service Worker（`src/pwa/service-worker.template.js`）は `scripts/generate-precache-manifest.mjs` がビルド時にハッシュ付きマニフェストを埋め込んで生成する。

## 3D天球の全天球写真（L1-04a）

`createSkyDome.ts` は天球の中心に固定した視点から、恒星点群・全天球写真・合成の3モードで空を表示する。初期状態は1024×512の赤道座標合成表示（実恒星カタログ＋天の川背景）。開発ルート `/prototypes/sky-dome` では比較モードA〜Dの切り替えもできる。

### 出典と利用条件

- 採用素材は欧州南天天文台の [The Milky Way panorama（eso0932a）](https://www.eso.org/public/images/eso0932a/)。Serge Brunierが地上から撮影した写真を合成した全天球画像で、天の川の暗黒帯と微光星を含む。公開版の [6000×3000 TIFF](https://cdn.eso.org/images/original/eso0932a.tif) を使用した。ESOの公開ページが案内する800メガピクセルの原版は対象外。撮影と合成の詳細は [ESOの発表](https://www.eso.org/public/news/eso0932/) を参照。
- クレジットは **ESO/S. Brunier**。同ページが案内するESOの画像利用規約とCC BY 4.0に基づき、出典・クレジット・加工内容を表示して公開Webでの配信、改変、再配布、商用利用が可能。ESOの推奨・認定を示唆する表記は利用規約で禁止されている。コンテスト応募に使う際は、第三者素材の可否や、主催者への独占的な権利付与などの応募規約も確認する。 [ESO画像利用規約](https://www.eso.org/public/copyright/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 第一候補のNASA版は赤道座標（ICRF/J2000）、中央が赤経0時、左方向に赤経が増加する正距円筒図法。明るいHipparcos・Tycho星を除いた背景にはESA/Gaia/DPACのクレジットが必要。公式のJPEG／EXR取得先がHTTP 403を返したため、ESOの公開写真を採用した。 [NASA Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/) · [NASA SVS利用条件](https://svs.gsfc.nasa.gov/help/) · [Gaia DR2クレジット要件](https://gea.esac.esa.int/archive/documentation/GDR2/Miscellaneous/sec_credit_and_citation_instructions/)

### 変換手順

1. ESOの公開TIFFを取得する。入力はRGB 6000×3000、埋め込みICCは sRGB IEC61966-2.1。入力のSHA-256は `10f209ab83e1fd89e7fa1ed70277ffc6ed19c43549f04ec637c6806d98aff035`。
2. Pillowで8-bit RGBを読み、各チャンネルをsRGBの標準伝達関数で線形値へ変換する。OpenCVの `cv2.resize(..., interpolation=cv2.INTER_AREA)` で1024×512、2048×1024、4096×2048に縮小する。2:1の全画角、画像の上下・左右、写真の内容を維持する。
3. 線形RGBをsRGBへ戻し、0〜255に丸める。PillowのWebPエンコーダーで品質91（1024版）、品質90（2048版・4096版）、いずれも `method=6` で `public/sky-dome/milky-way-{1024,2048,4096}.webp` として保存する。変換時のバージョンはPillow 11.3.0、libwebp 1.5.0、OpenCV 4.14.0。現在の描画初期値は明るさ0.42倍・コントラスト1.08倍として、明るい恒星が天の川に埋もれないバランスで線形色空間に適用する。

### 描画と座標

`skyPanorama.ts` は天球の内側を描く `SphereGeometry` と照明を使わない `ShaderMaterial` を管理する。外側の球を先に描き、深度への書き込みを無効にして既存の `Points` と重ねる。色はsRGBテクスチャから線形RGBへ展開し、調整後にsRGBへ戻す。画面全体を覆う写真には8ビット換算で最大約1階調の誤差のある近似式を使い、暗部の線形部分は維持する。Uは繰り返し、Vは端でクランプする。経度と緯度の縮小率が異なる極付近では、端末が対応していれば最大8倍の異方性フィルタリングを使う。 [MicrosoftのsRGB近似式](https://github.com/microsoft/DirectX-Graphics-Samples/blob/master/MiniEngine/Core/Shaders/ColorSpaceUtility.hlsli)

ESO写真は銀河面が横切る360°×180°の全天球。天の川の中心と、画像右下の大・小マゼラン雲の並びを照合し、中央を銀経0°、左方向を銀経増加、上を銀河北極として正距円筒で扱う。SphereGeometryのUを反転し、内側から見たときに元画像の左右に合わせる。球のローカル軸は +X が銀河中心、+Y が銀河北極、−Z が銀経90°。初期画角用の回転はメッシュの変換に置き、UVとローカル座標を維持する。将来の赤道座標・地平座標との接続では、銀河座標からの変換をこのメッシュの座標系に適用できる。写真の合成・投影誤差があるため現在の対応は表示用の近似。 [ESOの全天球写真](https://www.eso.org/public/images/eso0932a/) · [マゼラン雲の銀河座標（NASA/IPAC NED）](https://ned.ipac.caltech.edu/level5/Mateo/table1.html)

表示中の解像度だけをオンデマンドで取得する。アプリのPWA初期キャッシュからは3画像を除外し、読み込み中・失敗時・サイズ非対応時は恒星点群を表示する。解像度の選択可否はWebGLの `MAX_TEXTURE_SIZE` を参照する。解像度変更や離脱で既存テクスチャを破棄し、遅れて返った画像も破棄する。

| 解像度 | WebP本体 | GPU推定（RGBA8、ミップマップ込み） |
| --- | ---: | ---: |
| 1024×512 | 182,104 B（177.8 KiB） | 約2.67 MiB |
| 2048×1024 | 661,558 B（646.1 KiB） | 約10.67 MiB |
| 4096×2048 | 2,354,502 B（2.25 MiB） | 約42.67 MiB |

GPU推定は幅×高さ×4バイトと各ミップレベルの合計。フレームバッファや画像デコード時のCPU側メモリを含まない。

### 描画計測

WindowsのChrome 158（SwiftShader、WebGL 2）で本番ビルドを切り替え、同じ2.5秒間のドラッグ入力で計測した。デスクトップは1280×800・DPR 1、モバイルは390×844・端末DPR 3を描画DPR 2に制限。下表は描画フレーム間隔から求めたFPS。計測環境の最大テクスチャ幅は8192 px。

| 描画モード | デスクトップ | モバイルエミュレーション |
| --- | ---: | ---: |
| L1-03 恒星点群 | 41.2 | 39.1 |
| L1-04a 恒星点群 | 41.4 | 38.5 |
| L1-04a 全天球写真 1024 | 24.0 | 20.9 |
| L1-04a 合成 1024 | 23.2 | 20.4 |
| L1-04a 合成 4096 | 23.2 | 20.7 |

ソフトウェアGPUでは、画面全体にテクスチャを描くモードでFPSが低下する。実機GPUでの性能は未計測。

## 3D天球の夜空と大気光（L1-04b）

天球の中心から見たワールド座標の方向で、+Yを天頂、Y=0を地平線とする。単位方向のY成分が高度の正弦に当たる。天球の頂点からワールドのY成分を補間し、フラグメントシェーダーの `smoothstep` で地平線の光を計算する。写真は従来の銀河座標UVでサンプリングするため、カメラの首振りや写真の向きから大気の基準面を独立させている。地平より下の領域にも大気光を滑らかにつなげる。地表や観測地点に応じた地平座標への変換は別工程とする。

`skyAtmosphere.ts` はプリセット、共有uniform、地平線の光と透過率のGLSL関数を定義する。sRGBの色入力とESO写真を線形RGBへ変換し、天頂と地平線の色を補間して暖色光を加える。写真の放射輝度は地平線付近ほど減衰させ、空の光を加算してから一度だけsRGBに戻す。恒星点群は同じ高度から透過率を計算し、従来の星のアルファに掛ける。大気を無効にすると、写真の合成と恒星点群の描画は従来どおりになる。

初期プリセットは Deep Night。3種類のプリセットは描画比較用で、現在地の大気状態とは連動しない。描画設定のリセットでプリセット、写真設定、恒星設定を初期値に戻せる。1024を初期解像度として維持し、2048を標準候補、4096を高画質候補として個別に選択できる。大気設定の変更は写真と恒星点群が共有するuniformに反映する。写真を表示しないモードでは同じ天球メッシュが空の色を描く。

## 3D天球の仮想夜景（L2-01）

`skyLandscape.ts` はワールドのY=0を地平線として、カメラの周囲に地形を3層配置する。各層の輪郭は固定シードで作った4段階の周期ノイズを滑らかに補間する。768区間の終端と始端は同じ頂点列につながる。裾と底面を閉じているため、見下ろした方向でも地面を透かして星が見えることを防げる。近・中・遠景を手前から描いて深度を書き込み、その背後に天球と恒星点群を描く。山頂の高度は設定範囲の上限でも8°未満。初期視点と視点リセットは上向き12°で、既存の垂直視野角60°を使う。

街明かりは固定シードで大小6つの集落に分布させ、遠景の稜線より下でその斜面のすぐ手前に置く。暖色の小さな円形点群を1回で描画し、近景と中景の深度で遮る。遠い層ほど明るく薄い霞を加え、既存の大気色と暖色光を共有する。地形表示時は天の川の線形輝度を0.9倍にして星空と風景をなじませる。地形の高さは座標のY方向の倍率、明るさ・霞・街明かりの密度と明るさはuniformで更新する。仮想地形の扱いはこのシーン内で完結し、実際の月の可視性はここでは判定しない。

海辺風景（`createOceanLandscape`）は、下向き半球の波面シェーダー（月の高度・方位・輝面率に応じた海面反射付き）に加え、水平線まわりの複数方位に配置したプロシージャル岩礁・海食岩メッシュ（月光リムライト・水際白波シェーダー付き、1ドローコール統合）で構成する。

## 実恒星カタログ（L3-01）

HYG v4.1（David Nash / Astronexus、固定リビジョン `c7f7f883fe67`）から太陽、無効な赤経・赤緯、等級等の必須値を欠く行を除き、8等級までを抽出する。公開する派生データはCC BY-SA 4.0。出典と変更内容は画面と配信用アセットに記載する。 [HYGの版とライセンス](https://github.com/astronexus/HYG-Database/blob/c7f7f883fe67/hyg/README.md) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

`python scripts/prepare-hyg-catalog.py hygdata_v41.csv` で再生成できる。入力CSVのSHA-256は `d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd`。バイナリは8バイトのヘッダーと等級順の20バイト固定長レコードで、HYG ID（uint32）、赤経（時）、赤緯（度）、等級、B−V（float32、欠損はNaN）をリトルエンディアンで保持する。恒星名392件は別JSONにまとめる。描画時は829,748バイトのバイナリだけを取得する。欠損B−Vの112件は白色で扱う。6等級まで5,070件、7等級まで15,598件、8等級まで41,487件。GPUには恒星ごとに位置3、線形色3、光量とサイズ各1のfloat32を保持し、41,487件で1,327,584バイトとなる。 [固定版CSV](https://raw.githubusercontent.com/astronexus/HYG-Database/c7f7f883fe67/hyg/CURRENT/hygdata_v41.csv)

赤経の時を `π/12` 倍し、赤緯の度を `π/180` 倍する。赤道座標の単位ベクトルを `(-sin(RA) cos(Dec), sin(Dec), -cos(RA) cos(Dec))` として、+Yを北天極、−Zを赤経0時とする。観測地点と日時から求めた地平座標変換（未取得時は検証用の固定回転 `DEMO_HORIZON_FROM_EQUATORIAL`）を写真と点群に共有適用する。一つのPointsのGeometryを切り替え、限界等級の変更はdrawRangeだけを更新する。明るさは `10^(-0.4m)`、色はB−Vから近似色温度を求め、線形RGBと恒星シェーダーを使う。 [色温度モデル](https://arxiv.org/abs/1201.1809)

NASA SVSのDeep Star Maps 2020には明るいHipparcos・Tycho星を除いた赤道座標版があり、赤経0時が中央で左へ増える。NASA SVSの利用方針は例外を除き再利用を認める。Gaia DR2にはESA/Gaia/DPACのクレジットが必要で、欠損領域にはUSNOのUCAC3補完がある。公式EXRとJPEGの配信がHTTP 403だったため、採用素材はL1-04aと同じCC BY 4.0のESO公開TIFF。 `python scripts/prepare-equatorial-background.py eso0932a.tif` はコンパクトな恒星をメディアンフィルターで抑え、Gaia文書の銀河座標変換を使って赤道座標の全天球へ再投影する。赤経の向きはNASAの版と同じで、写真自体の投影誤差は残る。ESO/S. Brunierのクレジットと変更内容を表示する。 [NASA背景](https://svs.gsfc.nasa.gov/4851/) · [NASA SVS利用条件](https://svs.gsfc.nasa.gov/help/) · [Gaia DR2クレジット](https://gea.esac.esa.int/archive/documentation/GDR2/Miscellaneous/sec_credit_and_citation_instructions/) · [座標変換](https://gea.esac.esa.int/archive/documentation/GDR3/Data_processing/chap_cu3ast/sec_cu3ast_intro/ssec_cu3ast_intro_tansforms.html) · [ESO原画像](https://www.eso.org/public/images/eso0932a/)

### 微光星と明るい恒星のバランス（L3-01b）

実恒星の初期設定は Enhanced Sky（描画輝度指数0.42、最小径1.15 CSS px、最大サイズ7.0 px、ハロー強度0.55、8等級まで）。Natural Skyは指数0.39、描画最小径の追加なし、6等級まで。0〜2等星（オリオン座や夏の大三角などの主要恒星）が天の川や微光星に埋もれず肉眼感覚で際立つよう、等級ダイナミックレンジとハロー・中心輝度を調整している。描画パラメータはuniformで更新し、限界等級は同じGeometryのdrawRangeで切り替える。仮恒星モードの比較設定は独立させている。

## 検証

```sh
npm test -- --run
npm run build
npm run lint
```

PowerShellの実行ポリシーで `npm.ps1` が起動できない場合は `npm.cmd` を使う。

実機での北基準確認は [north-reference.md](./north-reference.md) を参照する。
