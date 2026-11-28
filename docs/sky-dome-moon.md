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
