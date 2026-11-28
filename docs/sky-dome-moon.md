# 3D天球の月（L3-02）

`/prototypes/sky-dome` の「月と観測条件」で日時（UTC）と緯度・経度を手動で指定する。初期値は東京の座標と 2026 年 11 月 24 日 14:53 UTC。「月を正面から見る」は視野角と倍率を保って月の中心に向く。拡大表示の初期値は 4 倍で、実寸と 1〜5 倍を選択できる。月が有効な間は垂直視野角を 8°まで下げて月面を確認できる。

## 観測と座標

Astronomy Engine から同じ時刻の地心 J2000 座標（AU）で月と太陽の位置を求める。観測者の位置も同じ座標・単位で取得する。観測者から月、観測者から太陽、月から太陽、月から観測者への各ベクトルを作り、まとめて地平座標へ回転する。標高は海抜 0 m。方位角は北から東回りで、高度に大気屈折は含まない。

天球の +X は西、+Y は天頂、+Z は北。実恒星カタログの J2000 基底と赤道座標の天の川背景を同じ観測条件で回転させる。赤道テクスチャ固有の UV 補正は背景だけに適用する。比較モード A の仮恒星と従来の ESO テクスチャは既存の向きを使う。

月から観測者・太陽への単位ベクトルの内積を `c` とすると、位相角は `acos(c)`、輝面率は `(1+c)/2`。実寸の視直径は `2 asin(1737.4 km / 距離)`。明るい側の角度は太陽方向の円盤接平面成分をカメラ座標へ移し、透視投影後の画面方向として表示する。画面右が 0°、上が 90°。正面方向がカメラの後ろにある場合や投影長がほぼゼロの場合は角度を表示しない。

## 円盤と月面

月の方向を向く四角形 1 枚に対し、シェーダーで円盤の内側に仮想球の法線を復元する。円外は破棄する。球面法線と光の内積で照明を計算し、太陽から光が届かない部分は設定された地球照風の輝度で描く。素材は sRGB として読み込んで線形 RGB で照明し、画面出力で sRGB に変換する。

円盤は深度を書き込む。天の川と恒星より手前、仮想地形より奥に置くことで、月の暗部も背景の星を遮る。月の中心が幾何学的な地平線より下なら描画と正面ボタンを無効にする。地形による見かけの遮蔽と高度の判定は独立している。

物理モデルで求めた月の北軸をテクスチャの北に使う。月面の中央経度を 0°に固定し、経度方向の秤動を省略する。見かけの北軸の傾きと観測者直下の緯度は変化する。地球照には簡易な演出を使う。照明デバッグでは月の位置と月面を保ちながら輝面率と照明方向だけを設定する。

## 素材と比較資料

月面は Solar System Scope の NASA 観測データ由来の正距円筒マップを使用する。NASA CGI Moon Kit の配布ファイルが取得時に HTTP 403 を返したため、CC BY 4.0 を明示した代替素材を採用した。2048 × 1024 の JPEG を同じ寸法の WebP に変換した。配布時のクレジットと変換条件は [月面素材の帰属表記](../public/sky-dome/moon-albedo-ATTRIBUTION.txt) に記録している。[Solar System Scope](https://www.solarsystemscope.com/textures/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [NASA CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/)

主要な月相の UTC は米海軍天文台の 2026 年の表を使用する。NASA の 2026 年の月相資料は地心基準で、このプロトタイプの視直径、輝面率、画面上の傾きには地点による差が加わる。[USNO](https://aa.usno.navy.mil/calculated/moon/phases?year=2026) · [NASA Moon Phase and Libration, 2026](https://svs.gsfc.nasa.gov/5587/)

## 撮影結果

各月相は垂直視野角 8°、観賞用の倍率 5 倍。月が地平線より上に来る地点を選び、月を画面の中央に配置した。

| 月相 | 観測日時（UTC） | 輝面率 | スクリーンショット |
| --- | --- | ---: | --- |
| 新月付近 | 2026-11-09 07:02 | 0.3% | [新月](../artifacts/sky-dome/l3-02/new.png) |
| 三日月 | 2026-11-12 09:00 | 8.7% | [三日月](../artifacts/sky-dome/l3-02/crescent.png) |
| 上弦 | 2026-11-17 11:48 | 49.6% | [上弦](../artifacts/sky-dome/l3-02/first-quarter.png) |
| 満月 | 2026-11-24 14:53 | 99.8% | [満月](../artifacts/sky-dome/l3-02/full.png) |
| 下弦 | 2026-12-01 06:08 | 50.3% | [下弦](../artifacts/sky-dome/l3-02/last-quarter.png) |

上弦の輝面率は 49.6% のまま、カメラを 90° ロールすると明るい側の画面上の角度が 308° から 218° に変化した。[ロール後の上弦](../artifacts/sky-dome/l3-02/first-quarter-roll-90.png)

同じ日時・地点・視野角で実寸と観賞用の 5 倍を撮影した。[星空との合成](../artifacts/sky-dome/l3-02/combined.png) · [実寸](../artifacts/sky-dome/l3-02/actual-size.png) · [縦画面](../artifacts/sky-dome/l3-02/combined-mobile.png)

## 性能

Windows の Chrome と SwiftShader で L3-01b と L3-02 の本番ビルドを比較した。両方とも合成モード D、Enhanced Sky、限界等級 8（41,487 点）、天の川 2048 × 1024、垂直視野角 60°、開始時の左右角 −18°・上下角 28°。月が視野内にある状態で 2.5 秒のドラッグを 3 回ずつ実施し、FPS と描画間隔 p95 の中央値を集計した。

| 描画条件 | L3-01b FPS / p95 | L3-02 FPS / p95 |
| --- | ---: | ---: |
| PC 1280 × 800、DPR 1 | 17.6 / 78.9 ms | 17.9 / 69.0 ms |
| 縦画面 390 × 844、描画 DPR 2 | 15.6 / 86.9 ms | 15.3 / 86.8 ms |

月面画像は 802,268 バイト。RGBA8 のミップマップ込みで GPU メモリは約 10.7 MiB と推定する。ドラッグ終了後の待機描画は 0 回だった。ホームへの遷移では月面と背景のテクスチャ、キャンバス、WebGL コンテキストの解放を確認した。iPhone Safari 実機でのフレーム時間と入力欄の操作は未確認。[計測の生データ](../artifacts/sky-dome/l3-02/measurements.json)

## ビルドと回帰テスト

`npm run build` は成功。Vitest 全体は変更前 790 件成功・9 件失敗、変更後 800 件成功・9 件失敗。失敗したテストのファイルと名前は一致した。追加のテストでは地平座標と J2000 の整合、主要月相、地点・日時を変えたときの高度、画面中心から外れた三日月の照明方向、手動照明モードを確認した。

## 変更ファイル

| 用途 | ファイル |
| --- | --- |
| 天体計算とシェーダー | `moonObservation.ts`、`skyMoon.ts` |
| 天球との座標・描画統合 | `createSkyDome.ts`、`skyPanorama.ts`、`starCoordinates.ts` |
| プロトタイプ画面 | `SkyDomePage.tsx`、`SkyDomePage.css`、`SkyMoonControls.tsx` |
| 素材とクレジット | `public/sky-dome/moon-albedo-2048.webp`、`public/sky-dome/moon-albedo-ATTRIBUTION.txt` |
| PWA のオンデマンド取得 | `scripts/generate-precache-manifest.mjs`、`scripts/generate-precache-manifest.test.mjs` |
| 位置・月相・UI のテスト | `moonObservation.test.ts`、`src/app/tests/SkyDomeRoute.test.tsx` |
| 検証記録 | `docs/sky-dome-moon.md`、`artifacts/sky-dome/l3-02/` |

## L3-02a 月面の照明と輪郭

L3-02では線形 RGB のアルベドに `1.22 × mu0^0.72` を掛けていた。月の縁や三日月のように入射角が浅い領域ほど直接光が減る。地球照係数 0.035 は照明のない側でも模様を持ち上げ、明暗の差を小さくしていた。WebGLの sRGB テクスチャはサンプリング時に線形化され、`colorspace_fragment` が描画結果を sRGB に戻す。グローバルなトーンマッピングの適用や sRGB の二重変換はなかった。輪郭はピクセル単位の破棄で描画していた。

Lommel–Seeliger近似では太陽方向との内積 `mu0` と観測方向との内積 `mu` を使い、`2 × mu0 / max(mu0 + mu, 0.015)` を直接光の反射係数とする。係数 2 は両方の内積が 1 のときの応答を 1 に正規化する。直接光は `mu0 <= 0` でゼロ。入射がほぼ接線となる領域だけ `smoothstep(0, 0.03, mu0)` で安定化する。このモデルには月の位相関数や多重散乱を含めていない。[USGSの光度補正モデル](https://isis.astrogeology.usgs.gov/8.3.0/Application/presentation/PrinterFriendly/photemplate/photemplate.html)

露出は月の直接光だけに `2^EV` を適用する。正の露出では最大 RGB チャンネルが線形値 0.62 を超えた分を緩やかに圧縮し、色の比を保つ。地球照と光の広がりはそれぞれ強さ 0 で無効にできる。光の広がりは円盤の周囲だけに描き、光る側の方向と輝面率で重み付けする。輝面率 1.5% 以下では光を描かない。

円盤内部は不透明な深度を保つ。円盤の縁だけ `fwidth` と `smoothstep` で部分カバレッジを計算し、光の広がりと同じローカルパスで星空に合成する。このパスは深度を書き込まない。月面テクスチャとジオメトリは共有し、照明設定は uniform で反映する。

| 比較設定 | 反射 | 露出 | 地球照 | 輪郭 | 光の広がり |
| --- | --- | ---: | ---: | --- | --- |
| A 従来 | 補正付き Lambert | 0 EV | 0.035 | ハード | オフ |
| B 露出 | 補正付き Lambert | +0.9 EV | 0.035 | ハード | オフ |
| C 反射 | Lommel–Seeliger | 0 EV | 0.035 | ハード | オフ |
| D 初期値 | Lommel–Seeliger | +0.9 EV | 0.005 | 滑らか | 強さ 0.07、幅は半径の 25% |

「月面の照明設定をリセット」は比較設定 D に戻す。観測日時・地点・表示倍率は維持する。

比較画像は5相それぞれについて観測日時・地点・視点を固定し、垂直視野角 8°で A〜D を撮影した。輝面率、明るい側の角度、月の方位角・高度の画面出力は、変更前の本番ビルドと照合した。

三日月の照明部の平均画像輝度は 85.3 から 164.5 に上がり、暗部は 17.1 から 2.9 に下がった（8-bit画像上の値）。満月の円盤内部に RGB がすべて 255 の画素はなかった。手動で輝面率・地球照をともに 0 にした円盤の中心は黒で、光の広がりを切り替えても比較画像に差はなかった。

- 三日月と満月の改修前後。[L3-02とL3-02aの本番ビルド比較](../artifacts/sky-dome/l3-02a/before-after.png)
- 5倍表示の比較画像。[DPR 1](../artifacts/sky-dome/l3-02a/phases-enhanced-dpr1.png) · [DPR 2](../artifacts/sky-dome/l3-02a/phases-enhanced-dpr2.png)
- 実寸表示の比較画像。[DPR 1](../artifacts/sky-dome/l3-02a/phases-actual-dpr1.png) · [DPR 2](../artifacts/sky-dome/l3-02a/phases-actual-dpr2.png) · [輪郭のピクセル拡大](../artifacts/sky-dome/l3-02a/limb-dpr-detail.png)
- 星空との合成。[PC](../artifacts/sky-dome/l3-02a/combined.png) · [スマートフォン縦画面](../artifacts/sky-dome/l3-02a/combined-mobile.png)

L3-02と同様に Chrome の SwiftShader を使い、Enhanced Sky、8等級、天の川 2048 × 1024、垂直視野角 60°、左右角 −18°・上下角 28°の開始位置で比較した。各セルは2.5秒のドラッグを3回行った中央値。

| 描画条件 | L3-02 FPS / p95 | L3-02a FPS / p95 |
| --- | ---: | ---: |
| PC 1280 × 800、DPR 1 | 17.6 / 74.9 ms | 16.6 / 76.1 ms |
| 縦画面 390 × 844、描画 DPR 2 | 14.3 / 89.4 ms | 14.1 / 93.8 ms |

待機中の星空描画は0回。[測定値と月相ごとの読み取り](../artifacts/sky-dome/l3-02a/measurements.json)

`npm run build` は成功。Vitest 全体は変更前800件成功・9件失敗、変更後801件成功・9件失敗。失敗ケースのファイルとテスト名は一致した。iPhone Safari実機での性能と見え方は未確認。

## L3-03 現在地と時刻

初期表示は従来の Manual Observation。Live Observation に切り替え、「現在地を取得」を押すと既存の `useGeolocation` とブラウザーの単発取得を使う。緯度・経度、精度、標高はページ内で保持する。標高が未取得なら 0 m を使い、画面に近似と表示する。端末報告の標高を使う場合のジオイド補正は省略する。取得できない間は参照用の固定天球を表示し、手動観測の入力値はモードを切り替えても保持する。取得値をページ独自に永続化したり外部に送ったりする処理は追加していない。

デバイスの時計は1秒ごとに、天体の配置は10秒ごとに更新する。秒ごとの時計更新は時計コンポーネント内で完結する。10秒での地球自転は約0.042°で、試作画面の操作に対して十分小さく、描画要求の回数を抑えられる。バックグラウンド中はタイマーを停止し、`visibilitychange` と `pageshow` で復帰時の `Date` を取り直す。手動日時はUTCとして解釈し、どちらのモードも同じ `Date` ベースの観測条件を計算に渡す。端末のタイムゾーンは表示にだけ使う。

月・太陽の J2000 地心ベクトルと観測者の位置から視差を含む地平座標を求める。月面の北向きと太陽による照明にも、この1回の観測条件を共有する。方位角は真北を0°とし東回り。Three.js の +X は西、+Y は天頂、+Z は北。HYG v4.1 の J2000 赤経・赤緯と、J2000/ICRS へ近似変換した天の川に同じ回転を適用し、写真固有の向きはテクスチャのローカル回転で合わせる。Astronomy Engine の J2000 から観測日への回転に歳差・章動を含む。恒星ごとの固有運動・年周視差・光行差の補正は省略する。比較モード A は従来表示用の固定背景と仮恒星を使う。

既存ARの月は海抜0 mで大気屈折・光行差を含む Astronomy Engine の `Equator` / `Horizon` 経路を使う。3D天球は屈折なしの月の高度で地平線を判定する。仮想地形による見かけの遮蔽はこの判定から独立している。大気、仮想地形、Enhanced Sky、月の拡大を画面で観賞表現として案内する。

### 座標の比較

2026-11-24 14:53:00 UTC、標高0 mの固定地点を使った。JPL Horizonsは対象301（月）、観測点 `coord@399`、地理座標、`APPARENT=AIRLESS`、数量4（方位・高度）と10（輝面率）を指定した。[NASA JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

| 地点 | 3D天球 方位 / 高度 | 既存AR 方位 / 高度 | JPL 方位 / 高度 |
| --- | ---: | ---: | ---: |
| 東京 35.68°N、139.76°E | 214.0423° / 77.7654° | 214.0423° / 77.7690° | 214.0431° / 77.7651° |
| シドニー 33.87°S、151.21°E | 340.6898° / 27.0997° | 340.6898° / 27.1325° | 340.6893° / 27.0998° |

JPLとの方位・高度差は両地点で0.001°未満、輝面率差は0.01ポイント未満。SIMBADのICRS/J2000座標を使った北極星は両地点で真北に近く、東京では高度 +36.27°、シドニーでは −33.34°。同じ日時・緯度・経度・標高では Live と Manual が同じ月・恒星の回転を返すことをルートテストで確認した。[SIMBAD Polaris](https://simbad.u-strasbg.fr/simbad/sim-id?Ident=POLARIS)

### 変更ファイル

- 観測条件、位置情報、タイマー管理。`useSkyObservation.ts`、`moonObservation.ts`
- 観測パネルと天球への接続。`SkyObservationControls.tsx`、`SkyDomePage.tsx`、`SkyDomePage.css`、`SkyMoonControls.tsx`
- 時刻・モード・座標の検証。`src/app/tests/SkyDomeRoute.test.tsx`、`moonObservation.test.ts`
- 検証記録。`docs/sky-dome-moon.md`、`artifacts/sky-dome/l3-03/`

### 描画性能

ChromeのSwiftShaderで、東京の固定検証座標・月を正面にした視点・垂直視野角60°・Enhanced Sky（41,487点）・天の川2048×1024をそろえ、L3-02aの手動観測とL3-03のLiveを比較した。各セルは2.5秒のドラッグを3回行った中央値。

| 描画条件 | L3-02a FPS / p95 | L3-03 FPS / p95 |
| --- | ---: | ---: |
| PC 1280 × 800、DPR 1 | 17.6 / 69.3 ms | 17.4 / 66.0 ms |
| 縦画面 390 × 844、描画 DPR 2 | 16.2 / 75.2 ms | 15.5 / 84.6 ms |

Liveの画面はブラウザーで東京の固定座標と端末時刻を模擬して撮影した。実機のGPSとSafariでの権限取得・スリープ復帰・描画性能は未確認。[Live画面](../artifacts/sky-dome/l3-03/live-tokyo.png) · [計測の生データ](../artifacts/sky-dome/l3-03/measurements.json)

WebGLの計測で、時計だけの更新中は描画なし、天体配置の更新時は1フレームの描画を確認した。天体配置の更新と東京からシドニーへの位置再取得で、バッファ転送とテクスチャ割り当ては増えなかった。日付変更と `pageshow` の模擬では UTC 00:00 と JST 09:00 に即時同期した。

本番ビルドは成功。テストは変更前801件成功・9件失敗、変更後807件成功・9件失敗。失敗したファイルとテスト名は一致した。追加テストで、取得許可を要求するタイミング、拒否・取得失敗時の手動モード、1秒と10秒の更新間隔、バックグラウンド復帰、座標比較、標高と視差を確認した。

## L4-01 姿勢センサー

「描画情報と視点設定」の **Sensor Mode** ボタンから、既存の `useDeviceOrientation` で姿勢センサーを開始する。iPhoneの権限要求はボタン操作から直接呼び出す。拒否や未対応の場合は Drag Mode が選択された状態になる。姿勢の不完全なイベントは破棄し、受信停止とバックグラウンド移行では最後に描画した視点を保持する。端末を動かして有効なサンプルが再開すると追従する。再接続の操作も既存フックのものを使う。

端末の回転は既存ARと共通の `deviceOrientationToMatrix` が `Rz(α) Rx(β) Ry(γ)` で構成する。既存の `getNorthReferencedDeviceRotation` は保存された真北補正を ENU の鉛直軸回りに一度適用する。ENU の東・北・上を Three.js の −X・+Z・+Y に対応させた基底から Quaternion を作り、画面角度の反対向きの回転を端末のローカル Z 軸回りに右から掛ける。カメラは中心に固定し、ローカル −Z を視線に使う。真上・真下でも姿勢は有効で、地平線を基準にした方位とロールの数値は「—」と表示する。[W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/)

「方位をキャリブレーション」から既存の測定画面を開き、完了後に天球へ戻る。アプリ内の共通 Provider に補正を保持する。絶対方位で補正した場合は、取得済みの実際の現在地を使い、Provider が WMM の偏角を含む補正値を渡す。端末コンパスの値を毎フレーム重ねる処理は行わない。未補正や偏角未取得の場合は方位が目安であることを表示する。測定方式が一致しなければ「適用中」の値は「—」になる。バックグラウンド後は既存の補正無効化ルールに従う。月との角度差は表示中の視線から独立に計算する。

`DeviceMotion` は既存ARの重力整合性・静止判定で使われている。天球の回転には `DeviceOrientation` の3軸を使い、モーション用の権限要求や補正を追加しない。

姿勢イベントは最新値を描画側に渡し、Reactでは許可・取得・中断などの状態変化だけを扱う。Sensor Modeでは有効な姿勢がある間に限り、既存の `requestAnimationFrame` 経路を継続する。フレームの時間差を `1-exp(-Δt/τ)` の重みに変え、Quaternionの最短経路で slerp する。時定数は既定55 ms、調整範囲0〜150 ms。切り替え・受信再開時には350 msの移行区間を設ける。Drag Modeへの復帰では表示中の Quaternion を引き継ぎ、その後の描画はオンデマンド。天体の更新は既存の10秒間隔。

実際の月と照合する場合は、まず方位をキャリブレーションし、天球に戻って Live Observation の現在地を取得してから Sensor Mode を開始する。月の方位・高度は「月と観測条件」、視線との角度差は視点操作欄に表示する。

### 変更ファイル

- センサー取得と画面角度。`src/features/device-orientation/useDeviceOrientation.ts`、`useScreenOrientationAngle.ts`、`useDeviceOrientation.test.tsx`
- 方位補正と画面遷移。`src/features/north-calibration/NorthCalibrationContext.ts`、`NorthCalibrationProvider.tsx`、`src/app/App.tsx`、`src/app/navigation/AppNavigation.tsx`、`src/pages/calibration/CalibrationPage.tsx`
- 天球の姿勢・描画・UI。`skySensor.ts`、`skySensor.test.ts`、`useSkySensor.ts`、`createSkyDome.ts`、`SkyDomePage.tsx`、`SkyDomePage.css`、`SkyMoonControls.tsx`、`useSkyObservation.ts`
- ルートの回帰テストと検証記録。`src/app/tests/SkyDomeRoute.test.tsx`、`docs/sky-dome-moon.md`、`artifacts/sky-dome/l4-01/measurements.json`

### 検証

同じ姿勢と真北補正を与えた場合、縦画面の月の端末座標は既存ARと一致した。合成入力で東西南北、上下、真上、359°から1°への移動、縦横画面の切り替え、欠損値の保持を確認した。既定の55 msでは、16 ms間隔で符号を交互に変えた ±1° の合成ノイズは安定後に0.18°未満になり、30°のステップ入力に128 ms追従した時点の残差は3.2°未満だった。端末実機のノイズと遅延は別途確認が必要。

ChromeのSwiftShaderで390×844の縦画面（描画DPR 2）に2.5秒間センサーイベントを送った。恒星バッファとテクスチャの再転送は0回。バックグラウンド中とDrag Modeへの復帰後の追加フレームは0回。復帰後に新しい姿勢が届くと描画を再開した。ここでの数値は模擬イベントによるソフトウェア描画の測定値。[L4-01 計測データ](../artifacts/sky-dome/l4-01/measurements.json)

本番ビルドは成功。テストは変更前807件成功・9件失敗、変更後818件成功・9件失敗。追加のテストで、権限拒否、センサー値受信と解放、イベントごとのReact更新の抑制、方位・ロール、キャリブレーション画面への導線を確認した。iPhone Safari実機では、許可・拒否操作、縦横回転、静止時の揺れと追従遅延、スリープ復帰、補正後の実際の月との一致を確認する必要がある。
