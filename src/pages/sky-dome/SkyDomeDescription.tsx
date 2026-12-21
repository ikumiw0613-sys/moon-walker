import type { Comparison } from './skyDomeConfig'
import type { PanoramaStatus } from './skyPanorama'
import type { MoonTextureStatus } from './skyMoon'

type Props = {
  production: boolean
  experience: boolean
  sampleLocationLabel: string | null
  observationMode: 'live' | 'manual'
  hasMoonObservation: boolean
  comparison: Comparison
  terrainEnabled: boolean
  atmosphereEnabled: boolean
  hasError: boolean
  sensorEnabled: boolean
  panoramaStatus: PanoramaStatus
  usesCatalog: boolean
  moonStatus: MoonTextureStatus
  moonVisible: boolean
}

export function SkyDomeDescription({
  production,
  experience,
  sampleLocationLabel,
  observationMode,
  hasMoonObservation,
  comparison,
  terrainEnabled,
  atmosphereEnabled,
  hasError,
  sensorEnabled,
  panoramaStatus,
  usesCatalog,
  moonStatus,
  moonVisible,
}: Props) {
  return (
    <div>
      {production && <p>仮想の星空を表示しています。カメラ映像は使用していません。</p>}
      {experience ? (
        <p>{sampleLocationLabel ? `${sampleLocationLabel}と指定日時に基づく体験用の星空です。`
          : '現在地と指定日時に基づく体験用の星空です。'}</p>
      ) : observationMode === 'live'
        ? <p>{hasMoonObservation ? '現在地と端末時刻に基づく天体配置です。'
          : '現在地の取得まで、参照用の固定天球を表示します。'}</p>
        : <p>手動で指定した日時・地点の検証用の空です。</p>}
      {production && !experience && <p>観測画面では現在地を端末内の天体計算に使います。緯度・経度は観測記録やバックアップに含まれません。</p>}
      {experience && <p>体験モードでは観測記録の登録やLunar Pointsの増減、解放状態の保存は行われません。</p>}
      {comparison === 'A' && <p>比較モード A の恒星と天の川には固定の配置を使用します。</p>}
      {terrainEnabled && <p>{production ? '風景と薄雲は仮想的な演出です。' : '表示中の風景は演出用です。実際の観測地点の地形は反映していません。'}</p>}
      {atmosphereEnabled && <p>大気は観賞用の表現です。実際の天候や昼夜は反映していません。</p>}
      {!hasError && (sensorEnabled || !production) && <p className="sky-dome-instruction">
        {sensorEnabled ? production ? 'スマートフォンを空に向け、矢印を目安に月を照準の中央へ。'
          : '端末を向けて星空を見渡す' : 'ドラッグして星空を見渡す'}
      </p>}
      {!hasError && panoramaStatus === 'ready' && (
        <p className="sky-dome-credit">
          <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noreferrer">ESO/S. Brunier</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          {comparison === 'A' ? ' · 色・サイズ調整済み' : ' · 赤道座標へ再投影、写真の恒星を抑制'}
        </p>
      )}
      {usesCatalog && (
        <p className="sky-dome-credit">
          <a href="https://github.com/astronexus/HYG-Database/tree/c7f7f883fe67/hyg/CURRENT" target="_blank" rel="noreferrer">HYG v4.1（David Nash / Astronexus）</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
          {' · 等級で抽出、配信用に変換'}
        </p>
      )}
      {!hasError && moonStatus === 'ready' && moonVisible && (
        <p className="sky-dome-credit">
          <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">月面 · Solar System Scope（NASAデータ）</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          {' · WebP変換'}
        </p>
      )}
    </div>
  )
}
