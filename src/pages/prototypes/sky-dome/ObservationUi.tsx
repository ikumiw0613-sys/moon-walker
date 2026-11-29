import type { ReactNode } from 'react'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import type { useSkySensor } from './useSkySensor'
import './ObservationUi.css'

export function ObservationSettings({ navigate, sensor, preset, selectPreset, clouds, setClouds,
  hud, toggleHud, effects, setEffects, magnification, credits }: {
  navigate: Navigate
  sensor: Pick<ReturnType<typeof useSkySensor>, 'requested' | 'start' | 'drag'>
  preset: string; selectPreset: (preset: string) => void
  clouds: boolean; setClouds: (value: boolean) => void
  hud: boolean; toggleHud: () => void
  effects: boolean; setEffects: (value: boolean) => void
  magnification: ReactNode; credits: ReactNode
}) {
  return (
    <div className="sky-dome-settings observation-settings">
        <label className="observation-setting-row">
          操作モード
          <select value={sensor.requested ? 'sensor' : 'drag'}
            onChange={event => event.currentTarget.value === 'sensor' ? sensor.start() : sensor.drag()}>
            <option value="sensor">Sensor Mode</option>
            <option value="drag">Drag Mode</option>
          </select>
        </label>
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
        <AppLink to="/calibration" navigate={navigate} className="sky-dome-home">向きを再調整</AppLink>
        <details className="observation-credits">
          <summary>星空と素材について</summary>
          {credits}
        </details>
    </div>
  )
}
