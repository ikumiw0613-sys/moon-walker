import { ATMOSPHERE_PRESETS } from './skyAtmosphere'
import type { SkyAtmosphereSettings } from './skyAtmosphere'

const colors = [
  { key: 'zenith', label: '天頂の色' },
  { key: 'horizon', label: '地平線の色' },
] as const

const sliders = [
  { key: 'blue', label: '空の青み' },
  { key: 'brightness', label: '地平線付近の明るさ' },
  { key: 'warm', label: '暖色の大気光の強さ' },
  { key: 'spread', label: '大気光の広がり' },
  { key: 'extinction', label: '恒星の減光の強さ' },
] as const

export function SkyAtmosphereControls({ settings, onChange }: {
  settings: SkyAtmosphereSettings
  onChange: (settings: SkyAtmosphereSettings) => void
}) {
  const preset = ATMOSPHERE_PRESETS.find(option =>
    colors.every(({ key }) => option.settings[key] === settings[key]) &&
    sliders.every(({ key }) => option.settings[key] === settings[key]))

  return (
    <details className="sky-dome-appearance">
      <summary>夜空の大気を調整</summary>
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-atmosphere-enabled" type="checkbox" checked={settings.enabled}
          onChange={event => onChange({ ...settings, enabled: event.currentTarget.checked })} />
        大気表現を有効にする
      </label>
      <label className="sky-dome-select">
        大気プリセット
        <select id="sky-dome-atmosphere-preset" value={preset?.name ?? ''}
          aria-describedby="sky-dome-atmosphere-help" onChange={event => {
            const selection = ATMOSPHERE_PRESETS.find(option => option.name === event.currentTarget.value)
            if (selection) onChange(selection.settings)
          }}>
          <option value="" disabled>カスタム</option>
          {ATMOSPHERE_PRESETS.map(({ name }) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <p id="sky-dome-atmosphere-help">描画比較用のプリセットです。現在地の大気状態は反映していません。</p>
      {colors.map(({ key, label }) => (
        <label key={key} className="sky-dome-atmosphere-color">
          {label}
          <input id={`sky-dome-atmosphere-${key}`} type="color" value={settings[key]} disabled={!settings.enabled}
            onChange={event => onChange({ ...settings, [key]: event.currentTarget.value })} />
        </label>
      ))}
      {sliders.map(({ key, label }) => {
        const id = `sky-dome-atmosphere-${key}`
        return (
          <div className="sky-dome-appearance-control" key={key}>
            <label htmlFor={id}>{label}</label>
            <output htmlFor={id}>{Math.round(settings[key] * 100)}%</output>
            <input id={id} type="range" min={0} max={1} step={0.01} value={settings[key]} disabled={!settings.enabled}
              onInput={event => onChange({ ...settings, [key]: event.currentTarget.valueAsNumber })} />
          </div>
        )
      })}
    </details>
  )
}
