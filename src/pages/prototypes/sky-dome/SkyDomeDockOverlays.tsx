import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import type { MoonTextureStatus } from './skyMoon'
import type { useSkySensor } from './useSkySensor'
import type { ViewControlMode } from './skyMode'
import { ObservationStampControl } from './ObservationStampControl'
import type { LunarRecord } from './lunarCollectionStore'

export function SkyDomeErrorPanel({
  production,
  experience,
  error,
  navigate,
  onOpenRecords,
}: {
  production: boolean
  experience: boolean
  error: 'unsupported' | 'lost'
  navigate: Navigate
  onOpenRecords: () => void
}) {
  return (
    <section className="sky-dome-error" role="alert">
      <h2>{production ? '星空を表示できませんでした' : '3D天球を表示できません'}</h2>
      <p>{production ? (error === 'unsupported' ? (experience ? 'WebGL 2に対応したブラウザまたはスマートフォンでご利用ください。' : '別のブラウザか端末で開くか、従来の月の案内をご利用ください。')
        : '表示が中断されました。ページを開き直してください。') : error === 'unsupported'
        ? 'WebGL 2に対応したブラウザで開き、グラフィックアクセラレーションの設定を確認してください。'
        : '描画が中断されました。復帰しない場合は、ページを開き直してください。'}</p>
      {production && <div className="observation-error-actions">
        {!experience && <AppLink to="/ar/legacy" navigate={navigate} className="sky-dome-home">従来の月の案内を開く</AppLink>}
        {!experience && <button type="button" className="sky-dome-home" aria-haspopup="dialog" onClick={onOpenRecords}>観測記録</button>}
        {experience && <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>}
      </div>}
    </section>
  )
}

export function SensorWaitingNotice({
  sensor,
  sensorBlocked,
  experience,
}: {
  sensor: Pick<ReturnType<typeof useSkySensor>, 'status' | 'retryConnection' | 'start' | 'drag'>
  sensorBlocked: boolean
  experience: boolean
}) {
  return (
    <section className="sky-dome-sensor-status" aria-label="向きセンサー">
      <p role="status">{sensor.status === 'unsupported' ? 'この端末では向きセンサーを使えません。'
        : sensor.status === 'denied' ? 'ブラウザの設定で向きセンサーの利用を許可してください。'
          : sensorBlocked ? '端末の向きを取得できませんでした。'
            : '端末の向きを取得しています。スマートフォンをゆっくり動かしてください。'}</p>
      {sensor.status === 'unavailable' && <button type="button" onClick={sensor.retryConnection}>向きセンサーに再接続</button>}
      {['idle', 'denied', 'error'].includes(sensor.status) &&
        <button type="button" onClick={sensor.start}>向きセンサーを許可する</button>}
      {(sensorBlocked || experience) && <button type="button" onClick={sensor.drag}>ドラッグで見る</button>}
    </section>
  )
}

export function MoonLoadNotice({
  moonStatus,
  experience,
  navigate,
  onRetry,
}: {
  moonStatus: MoonTextureStatus
  experience: boolean
  navigate: Navigate
  onRetry: () => void
}) {
  return (
    <section className="sky-dome-sensor-status" aria-label="月の表示">
      <p role="status">{moonStatus === 'failed' ? '月の画像を読み込めませんでした。' : 'この端末では月の画像を表示できません。'}</p>
      {moonStatus === 'failed'
        ? <button type="button" onClick={onRetry}>月の画像を再読み込み</button>
        : !experience && <AppLink to="/ar/legacy" navigate={navigate} className="sky-dome-home">従来の月の案内を開く</AppLink>}
    </section>
  )
}

export function BelowHorizonGuide({
  onSwitchToExperience,
  onDismiss,
}: {
  onSwitchToExperience: () => void
  onDismiss: () => void
}) {
  return (
    <section className="observation-below-horizon" role="status" aria-label="月が地平線下にある場合の案内">
      <p className="observation-below-horizon-title">現在、月は地平線の下にあります</p>
      <p className="observation-below-horizon-desc">月が見える日時の星空を体験できます。</p>
      <div className="observation-below-horizon-actions">
        <button type="button" className="observation-below-horizon-primary" onClick={onSwitchToExperience}>
          体験モードで月を探す
        </button>
        <button type="button" onClick={onDismiss}>
          現在の星空を観賞する
        </button>
      </div>
    </section>
  )
}

export function ExperienceFallbackNotice({
  reason,
  canUseSensor,
  onRetrySensor,
  onDismiss,
}: {
  reason: string
  canUseSensor: boolean
  onRetrySensor: () => void
  onDismiss: () => void
}) {
  return (
    <section className="sky-dome-sensor-status experience-sensor-fallback" role="status" aria-label="視点操作の案内">
      <p>{reason}</p>
      {canUseSensor && (
        <button type="button" onClick={onRetrySensor}>もう一度試す</button>
      )}
      <button type="button" onClick={onDismiss}>閉じる</button>
    </section>
  )
}

export function ViewingControlsPanel({
  production,
  experience,
  showHud,
  observationStatus,
  sensorRequested,
  isPreview,
  viewingMagnification,
  viewingTarget,
  onMagnify,
  today,
  record,
  recorded,
  storageError,
  registerObservation,
}: {
  production: boolean
  experience: boolean
  showHud: boolean
  observationStatus: string
  sensorRequested: boolean
  isPreview: boolean
  viewingMagnification: number
  viewingTarget: number
  onMagnify: (value: number) => void
  today: string
  record: LunarRecord | null
  recorded: boolean
  storageError: string
  registerObservation: (record: LunarRecord) => Promise<boolean>
}) {
  return (
    <section className="sky-dome-viewing-controls" aria-label="月の観賞">
      {production && !showHud && <p className="observation-viewing-status" role="status">
        {observationStatus}{!sensorRequested && ' · ドラッグ'}
      </p>}
      <label htmlFor="sky-dome-viewing-scale">{isPreview ? '観賞プレビューの月倍率' : '観賞用の月倍率'}</label>
      <output htmlFor="sky-dome-viewing-scale">実寸の{viewingMagnification.toFixed(1)}倍</output>
      <input id="sky-dome-viewing-scale" type="range" min={1} max={viewingTarget} step={0.1}
        value={viewingMagnification} aria-valuetext={`実寸の${viewingMagnification.toFixed(1)}倍`}
        onInput={event => onMagnify(event.currentTarget.valueAsNumber)} />
      {experience ? (
        <p className="experience-viewing-notice" role="status">
          通常の観測モードでは、月を観測してLunar Pointsを獲得できます。
        </p>
      ) : (
        <ObservationStampControl key={record?.observedAt ?? today} record={record} register={registerObservation}
          recorded={recorded}
          storageError={storageError}
          unavailableMessage={production ? '記録するには向きセンサーで月を探し直してください。' : undefined} />
      )}
    </section>
  )
}

export function ExperienceViewControlBar({
  sensorRequested,
  sensorEnabled,
  onSelectControl,
}: {
  sensorRequested: boolean
  sensorEnabled: boolean
  onSelectControl: (mode: ViewControlMode) => void
}) {
  return (
    <section className="experience-view-control" aria-label="視点操作モード">
      <div className="experience-view-control-buttons" role="group" aria-label="視点操作の切り替え">
        <button
          type="button"
          data-control-mode="sensor"
          aria-pressed={sensorRequested}
          onClick={() => onSelectControl('sensor')}
        >
          センサー
        </button>
        <button
          type="button"
          data-control-mode="drag"
          aria-pressed={!sensorRequested}
          onClick={() => onSelectControl('drag')}
        >
          ドラッグ
        </button>
      </div>
      <p className="experience-view-control-desc">
        <strong data-active-mode={sensorRequested ? 'sensor' : 'drag'}>
          {sensorRequested
            ? (sensorEnabled ? 'センサー：空に向けて見渡す' : 'センサー：向きを取得中…')
            : 'ドラッグ：なぞって見渡す'}
        </strong>
        <span>{sensorRequested ? 'ドラッグ：なぞって見渡す' : 'センサー：空に向けて見渡す'}</span>
      </p>
    </section>
  )
}
