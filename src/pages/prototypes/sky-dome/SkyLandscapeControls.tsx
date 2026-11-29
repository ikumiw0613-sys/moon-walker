import type { LandscapeSettings } from './skyLandscape'
import type { LandscapeId } from './landscapeDefinitions'

const controls = [
  { key: 'height', label: '山の高さ', min: 0.35, max: 1.25 },
  { key: 'brightness', label: '風景の明るさ', min: 0.25, max: 1.5 },
  { key: 'haze', label: '遠景の霞の強さ', min: 0, max: 1 },
  { key: 'density', label: '街明かりの密度', min: 0, max: 1 },
  { key: 'lightBrightness', label: '街明かりの明るさ', min: 0, max: 1 },
] as const

export function SkyLandscapeControls({ settings, id, onChange }: {
  settings: LandscapeSettings
  id: LandscapeId
  onChange: (settings: LandscapeSettings) => void
}) {
  return (
    <details className="sky-dome-appearance">
      <summary>地平線と夜間風景を調整</summary>
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-terrain" type="checkbox" checked={settings.terrain}
          onChange={event => onChange({ ...settings, terrain: event.currentTarget.checked })} />
        風景を表示
      </label>
      {id === 'mountain' && <label className="sky-dome-color-toggle">
        <input id="sky-dome-city-lights" type="checkbox" checked={settings.lights} disabled={!settings.terrain}
          onChange={event => onChange({ ...settings, lights: event.currentTarget.checked })} />
        街明かりを表示
      </label>}
      {controls.filter(({ key }) => id === 'mountain' || key === 'brightness' || key === 'haze').map(({ key, label, min, max }) => {
        const controlId = `sky-dome-landscape-${key}`
        const disabled = !settings.terrain || ((key === 'density' || key === 'lightBrightness') && !settings.lights)
        return (
          <div className="sky-dome-appearance-control" key={key}>
            <label htmlFor={controlId}>{label}</label>
            <output htmlFor={controlId}>{Math.round(settings[key] * 100)}%</output>
            <input id={controlId} type="range" min={min} max={max} step={0.01} value={settings[key]} disabled={disabled}
              onInput={event => onChange({ ...settings, [key]: event.currentTarget.valueAsNumber })} />
          </div>
        )
      })}
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-clouds-visible" type="checkbox" checked={settings.clouds}
          onChange={event => onChange({ ...settings, clouds: event.currentTarget.checked })} />
        薄雲を表示
      </label>
      <div className="sky-dome-appearance-control">
        <label htmlFor="sky-dome-clouds-density">薄雲の濃さ</label>
        <output htmlFor="sky-dome-clouds-density">{Math.round(settings.cloudDensity * 100)}%</output>
        <input id="sky-dome-clouds-density" type="range" min={0} max={1} step={0.01} value={settings.cloudDensity}
          disabled={!settings.clouds} onInput={event => onChange({ ...settings, cloudDensity: event.currentTarget.valueAsNumber })} />
      </div>
      <p>薄雲は演出用です。実際の気象情報は反映していません。</p>
    </details>
  )
}
