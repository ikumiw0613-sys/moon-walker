import type { LandscapeSettings } from './skyLandscape'

const controls = [
  { key: 'height', label: '山の高さ', min: 0.35, max: 1.25 },
  { key: 'brightness', label: '地形の明るさ', min: 0.25, max: 1.5 },
  { key: 'haze', label: '遠景の霞の強さ', min: 0, max: 1 },
  { key: 'density', label: '街明かりの密度', min: 0, max: 1 },
  { key: 'lightBrightness', label: '街明かりの明るさ', min: 0, max: 1 },
] as const

export function SkyLandscapeControls({ settings, onChange }: {
  settings: LandscapeSettings
  onChange: (settings: LandscapeSettings) => void
}) {
  return (
    <details className="sky-dome-appearance">
      <summary>地平線と夜間風景を調整</summary>
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-terrain" type="checkbox" checked={settings.terrain}
          onChange={event => onChange({ ...settings, terrain: event.currentTarget.checked })} />
        地形を表示
      </label>
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-city-lights" type="checkbox" checked={settings.lights} disabled={!settings.terrain}
          onChange={event => onChange({ ...settings, lights: event.currentTarget.checked })} />
        街明かりを表示
      </label>
      {controls.map(({ key, label, min, max }) => {
        const id = `sky-dome-landscape-${key}`
        const disabled = !settings.terrain || ((key === 'density' || key === 'lightBrightness') && !settings.lights)
        return (
          <div className="sky-dome-appearance-control" key={key}>
            <label htmlFor={id}>{label}</label>
            <output htmlFor={id}>{Math.round(settings[key] * 100)}%</output>
            <input id={id} type="range" min={min} max={max} step={0.01} value={settings[key]} disabled={disabled}
              onInput={event => onChange({ ...settings, [key]: event.currentTarget.valueAsNumber })} />
          </div>
        )
      })}
    </details>
  )
}
