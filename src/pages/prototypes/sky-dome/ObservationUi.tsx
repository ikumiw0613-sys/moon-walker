import type { ReactNode } from 'react'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import type { SkyMode } from './skyMode'
import type { useSkySensor } from './useSkySensor'
import './ObservationUi.css'

export function ObservationSettings({ navigate, sensor, preset, selectPreset, clouds, setClouds,
  hud, toggleHud, effects, setEffects, magnification, credits, skyMode = 'observation', onSwitchMode, onOpenRecords }: {
  navigate: Navigate
  sensor: Pick<ReturnType<typeof useSkySensor>, 'requested' | 'correction' | 'start' | 'drag'>
  preset: string; selectPreset: (preset: string) => void
  clouds: boolean; setClouds: (value: boolean) => void
  hud: boolean; toggleHud: () => void
  effects: boolean; setEffects: (value: boolean) => void
  magnification?: ReactNode; credits: ReactNode
  skyMode?: SkyMode
  onSwitchMode?: () => void
  onOpenRecords?: () => void
}) {
  const experience = skyMode === 'experience'
  const sensorUnavailableInExperience = experience && sensor.correction === null
  return (
    <div className="sky-dome-settings observation-settings">
      <section className="observation-settings-group" aria-label="観測と操作">
        <h2 className="observation-settings-heading">観測と操作</h2>
        <label className="observation-setting-row">
          操作モード
          <select value={sensor.requested ? 'sensor' : 'drag'}
            onChange={event => event.currentTarget.value === 'sensor' ? sensor.start() : sensor.drag()}>
            <option value="sensor" disabled={sensorUnavailableInExperience}>
              {sensorUnavailableInExperience ? 'Sensor Mode（スマホの向き調整後に利用可）' : 'Sensor Mode'}
            </option>
            <option value="drag">Drag Mode</option>
          </select>
        </label>
        <div className="observation-settings-links">
          {onSwitchMode && (
            <button type="button" className="observation-mode-switch" onClick={onSwitchMode}>
              {experience ? '通常観測モードへ戻る' : '体験モードで試す'}
            </button>
          )}
          {!experience && <AppLink to="/calibration" navigate={navigate} className="sky-dome-home">向きを再調整</AppLink>}
          {experience && <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>}
        </div>
      </section>

      <section className="observation-settings-group" aria-label="星空の表示">
        <h2 className="observation-settings-heading">星空の表示</h2>
        <label className="observation-setting-row">
          星空
          <select value={preset} onChange={event => selectPreset(event.currentTarget.value)}>
            <option value="natural">Natural Sky</option>
            <option value="enhanced">Enhanced Sky</option>
          </select>
        </label>
        <label className="observation-setting-row">
          薄雲を表示<input type="checkbox" checked={clouds} onChange={event => setClouds(event.currentTarget.checked)} />
        </label>
        <label className="observation-setting-row">
          HUDを表示<input type="checkbox" checked={hud} onChange={toggleHud} />
        </label>
        <label className="observation-setting-row">
          発見・接近演出<input type="checkbox" checked={effects} onChange={event => setEffects(event.currentTarget.checked)} />
        </label>
        {magnification}
      </section>

      {!experience && onOpenRecords && (
        <section className="observation-settings-group" aria-label="データ管理">
          <h2 className="observation-settings-heading">データ管理</h2>
          <button type="button" className="observation-data-link" aria-haspopup="dialog" onClick={onOpenRecords}>
            観測記録・バックアップを開く
          </button>
        </section>
      )}

      <details className="observation-credits">
        <summary>星空と素材について</summary>
        {credits}
      </details>
    </div>
  )
}
