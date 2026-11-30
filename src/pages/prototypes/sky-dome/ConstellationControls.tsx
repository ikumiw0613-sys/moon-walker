import definitions from './constellationDefinitions.json'
import { CONSTELLATION_IDS } from './constellationSettings'
import type { ConstellationSettings } from './constellationSettings'

const seasons = [...new Set(definitions.map(({ season }) => season))]

export function ConstellationControls({ settings, onChange, catalogAvailable, failed }: {
  settings: ConstellationSettings
  onChange: (settings: ConstellationSettings) => void
  catalogAvailable: boolean
  failed: boolean
}) {
  return (
    <details className="sky-dome-appearance" id="sky-dome-constellations">
      <summary>星座線</summary>
      <label className="sky-dome-color-toggle">
        <input type="checkbox" checked={settings.enabled} onChange={event =>
          onChange({ ...settings, enabled: event.currentTarget.checked })} />
        星座線を表示
      </label>
      {!catalogAvailable && <p>実恒星を使う比較モード B・D で表示できます。</p>}
      {failed && <p role="status">星座線を読み込めませんでした。</p>}
      <div className="lunar-buttons">
        <button type="button" onClick={() => onChange({ ...settings, enabled: true, selected: CONSTELLATION_IDS })}>すべて表示</button>
        <button type="button" onClick={() => onChange({ ...settings, selected: [] })}>すべて非表示</button>
      </div>
      <div className="sky-dome-fov">
        <label htmlFor="sky-dome-constellation-opacity">線の不透明度</label>
        <output htmlFor="sky-dome-constellation-opacity">{Math.round(settings.opacity * 100)}%</output>
        <input id="sky-dome-constellation-opacity" type="range" min={0} max={1} step={0.05} value={settings.opacity}
          onChange={event => onChange({ ...settings, opacity: event.currentTarget.valueAsNumber })} />
      </div>
      <div className="sky-dome-constellation-grid">
        {seasons.map(season => <fieldset key={season}>
          <legend>{season}</legend>
          {definitions.filter(item => item.season === season).map(({ id, ja }) =>
            <label className="sky-dome-color-toggle" key={id}>
              <input type="checkbox" checked={settings.selected.includes(id)} onChange={event => onChange({
                ...settings,
                selected: event.currentTarget.checked ? [...settings.selected, id] : settings.selected.filter(item => item !== id),
              })} />
              {ja}
            </label>)}
        </fieldset>)}
      </div>
      <p className="sky-dome-credit">
        星座線 · <a href="https://github.com/Stellarium/stellarium/blob/daace2add6a1bf886e8ee1934f51e9c69f818d18/skycultures/modern/description.md" target="_blank" rel="noreferrer">Stellarium team（Modern）</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
        {' · '}12星座を抽出し、HYG恒星IDに変換
        {' · '}<a href="/sky-dome/constellation-lines-ATTRIBUTION.txt" target="_blank" rel="noreferrer">出典の詳細</a>
      </p>
    </details>
  )
}
