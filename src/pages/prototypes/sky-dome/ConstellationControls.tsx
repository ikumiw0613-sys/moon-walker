import definitions from './constellationDefinitions.json'
import { CONSTELLATION_ART_IDS, CONSTELLATION_IDS, DEFAULT_CONSTELLATION_SETTINGS } from './constellationSettings'
import type { ConstellationSettings } from './constellationSettings'

const seasons = [...new Set(definitions.map(({ season }) => season))]
const artEntries = definitions.filter(({ id }) => CONSTELLATION_ART_IDS.includes(id))

export function ConstellationControls({
  settings,
  onChange,
  debugOverride,
  onDebugOverrideChange,
  unlockedCount,
  catalogAvailable,
  failed,
  onOpenCollection,
}: {
  settings: ConstellationSettings
  onChange: (settings: ConstellationSettings) => void
  debugOverride: boolean
  onDebugOverrideChange: (enabled: boolean) => void
  unlockedCount: number
  catalogAvailable: boolean
  failed: boolean
  onOpenCollection: () => void
}) {
  return (
    <details className="sky-dome-appearance" id="sky-dome-constellations">
      <summary>星座線</summary>
      <p className="sky-dome-constellation-mode" role="status">
        {debugOverride
          ? 'デバッグ仮表示中（LP・購入状態・保存データには影響しません）'
          : `通常表示中（解放済み ${unlockedCount} / ${definitions.length} 星座を反映）`}
      </p>
      <div className="lunar-buttons">
        <button type="button" onClick={onOpenCollection}>星座コレクションを開く</button>
      </div>
      <label className="sky-dome-color-toggle">
        <input
          id="sky-dome-constellation-debug-override"
          type="checkbox"
          checked={debugOverride}
          onChange={event => onDebugOverrideChange(event.currentTarget.checked)}
        />
        デバッグ仮表示で上書き（未解放の星座も検証）
      </label>
      <label className="sky-dome-color-toggle">
        <input
          id="sky-dome-constellation-enabled"
          type="checkbox"
          checked={settings.enabled}
          disabled={!debugOverride}
          onChange={event => onChange({ ...settings, enabled: event.currentTarget.checked })}
        />
        星座線を表示（デバッグ）
      </label>
      <label className="sky-dome-color-toggle">
        <input id="sky-dome-constellation-star-highlight" type="checkbox" checked={settings.starHighlight} onChange={event =>
          onChange({ ...settings, starHighlight: event.currentTarget.checked })} />
        構成恒星を強調
      </label>
      {!catalogAvailable && <p>実恒星を使う比較モード B・D で表示できます。</p>}
      {failed && <p role="status">星座線を読み込めませんでした。</p>}
      <div className="lunar-buttons">
        <button type="button" disabled={!debugOverride}
          onClick={() => onChange({ ...settings, enabled: true, selected: CONSTELLATION_IDS })}>すべて表示</button>
        <button type="button" disabled={!debugOverride}
          onClick={() => onChange({ ...settings, selected: [] })}>すべて非表示</button>
        <button type="button" onClick={() => onChange(DEFAULT_CONSTELLATION_SETTINGS)}>星座設定をリセット</button>
      </div>
      <div className="sky-dome-fov">
        <label htmlFor="sky-dome-constellation-opacity">線の不透明度</label>
        <output htmlFor="sky-dome-constellation-opacity">{Math.round(settings.opacity * 100)}%</output>
        <input id="sky-dome-constellation-opacity" type="range" min={0} max={1} step={0.05} value={settings.opacity}
          onChange={event => onChange({ ...settings, opacity: event.currentTarget.valueAsNumber })} />
      </div>
      <div className="sky-dome-fov">
        <label htmlFor="sky-dome-constellation-core-brightness">中心輝度の倍率</label>
        <output htmlFor="sky-dome-constellation-core-brightness">{settings.coreBrightness.toFixed(2)}倍</output>
        <input id="sky-dome-constellation-core-brightness" type="range" min={1} max={2.5} step={0.05} value={settings.coreBrightness}
          disabled={!settings.starHighlight}
          onChange={event => onChange({ ...settings, coreBrightness: event.currentTarget.valueAsNumber })} />
      </div>
      <div className="sky-dome-fov">
        <label htmlFor="sky-dome-constellation-halo-strength">追加ハローの強度</label>
        <output htmlFor="sky-dome-constellation-halo-strength">{settings.haloStrength.toFixed(2)}</output>
        <input id="sky-dome-constellation-halo-strength" type="range" min={0} max={1} step={0.05} value={settings.haloStrength}
          disabled={!settings.starHighlight}
          onChange={event => onChange({ ...settings, haloStrength: event.currentTarget.valueAsNumber })} />
      </div>
      <div className="sky-dome-fov">
        <label htmlFor="sky-dome-constellation-halo-radius">追加ハローの広がり</label>
        <output htmlFor="sky-dome-constellation-halo-radius">{settings.haloRadius.toFixed(2)}</output>
        <input id="sky-dome-constellation-halo-radius" type="range" min={0} max={1.2} step={0.05} value={settings.haloRadius}
          disabled={!settings.starHighlight || settings.haloStrength === 0}
          onChange={event => onChange({ ...settings, haloRadius: event.currentTarget.valueAsNumber })} />
      </div>
      <div className="sky-dome-constellation-grid">
        {seasons.map(season => <fieldset key={season}>
          <legend>{season}</legend>
          {definitions.filter(item => item.season === season).map(({ id, ja }) =>
            <label className="sky-dome-color-toggle" key={id}>
              <input
                type="checkbox"
                disabled={!debugOverride}
                checked={settings.selected.includes(id)}
                onChange={event => onChange({
                  ...settings,
                  selected: event.currentTarget.checked ? [...settings.selected, id] : settings.selected.filter(item => item !== id),
                })}
              />
              {ja}
            </label>)}
        </fieldset>)}
      </div>
      <div className="sky-dome-constellation-art">
        <p className="sky-dome-constellation-art-title">星座イラスト（線画シルエット・12星座）</p>
        <label className="sky-dome-color-toggle">
          <input
            id="sky-dome-constellation-art-enabled"
            type="checkbox"
            disabled={!debugOverride}
            checked={settings.artEnabled}
            onChange={event => onChange({ ...settings, artEnabled: event.currentTarget.checked })}
          />
          星座イラストを表示（デバッグ）
        </label>
        <div className="lunar-buttons">
          <button type="button" disabled={!debugOverride}
            onClick={() => onChange({ ...settings, artEnabled: true, artSelected: CONSTELLATION_ART_IDS })}>
            イラストをすべて表示
          </button>
          <button type="button" disabled={!debugOverride}
            onClick={() => onChange({ ...settings, artSelected: [] })}>
            イラストをすべて非表示
          </button>
          <button type="button" onClick={() => onChange({
            ...settings,
            artEnabled: DEFAULT_CONSTELLATION_SETTINGS.artEnabled,
            artSelected: DEFAULT_CONSTELLATION_SETTINGS.artSelected,
            artOutlineEnabled: DEFAULT_CONSTELLATION_SETTINGS.artOutlineEnabled,
            artFillEnabled: DEFAULT_CONSTELLATION_SETTINGS.artFillEnabled,
            artGlowEnabled: DEFAULT_CONSTELLATION_SETTINGS.artGlowEnabled,
            artOutlineOpacity: DEFAULT_CONSTELLATION_SETTINGS.artOutlineOpacity,
            artFillOpacity: DEFAULT_CONSTELLATION_SETTINGS.artFillOpacity,
            artGlowStrength: DEFAULT_CONSTELLATION_SETTINGS.artGlowStrength,
            artSearchFactor: DEFAULT_CONSTELLATION_SETTINGS.artSearchFactor,
            artViewingFactor: DEFAULT_CONSTELLATION_SETTINGS.artViewingFactor,
            artMoonAttenuation: DEFAULT_CONSTELLATION_SETTINGS.artMoonAttenuation,
          })}>
            イラスト設定をリセット
          </button>
        </div>
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-constellation-art-outline-enabled" type="checkbox" checked={settings.artOutlineEnabled} onChange={event =>
            onChange({ ...settings, artOutlineEnabled: event.currentTarget.checked })} />
          輪郭線を表示
        </label>
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-constellation-art-outline-opacity">輪郭線の不透明度</label>
          <output htmlFor="sky-dome-constellation-art-outline-opacity">{Math.round(settings.artOutlineOpacity * 100)}%</output>
          <input id="sky-dome-constellation-art-outline-opacity" type="range" min={0} max={0.5} step={0.01}
            value={settings.artOutlineOpacity} disabled={!settings.artOutlineEnabled}
            onChange={event => onChange({ ...settings, artOutlineOpacity: event.currentTarget.valueAsNumber })} />
        </div>
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-constellation-art-fill-enabled" type="checkbox" checked={settings.artFillEnabled} onChange={event =>
            onChange({ ...settings, artFillEnabled: event.currentTarget.checked })} />
          内部の塗りを表示
        </label>
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-constellation-art-fill-opacity">塗りの不透明度</label>
          <output htmlFor="sky-dome-constellation-art-fill-opacity">{Math.round(settings.artFillOpacity * 100)}%</output>
          <input id="sky-dome-constellation-art-fill-opacity" type="range" min={0} max={0.25} step={0.01}
            value={settings.artFillOpacity} disabled={!settings.artFillEnabled}
            onChange={event => onChange({ ...settings, artFillOpacity: event.currentTarget.valueAsNumber })} />
        </div>
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-constellation-art-glow-enabled" type="checkbox" checked={settings.artGlowEnabled} onChange={event =>
            onChange({ ...settings, artGlowEnabled: event.currentTarget.checked })} />
          外側グローを表示
        </label>
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-constellation-art-glow-strength">グロー強度</label>
          <output htmlFor="sky-dome-constellation-art-glow-strength">{Math.round(settings.artGlowStrength * 100)}%</output>
          <input id="sky-dome-constellation-art-glow-strength" type="range" min={0} max={0.2} step={0.01}
            value={settings.artGlowStrength} disabled={!settings.artGlowEnabled}
            onChange={event => onChange({ ...settings, artGlowStrength: event.currentTarget.valueAsNumber })} />
        </div>
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-constellation-art-search-factor">探索中の減衰率</label>
          <output htmlFor="sky-dome-constellation-art-search-factor">{Math.round(settings.artSearchFactor * 100)}%</output>
          <input id="sky-dome-constellation-art-search-factor" type="range" min={0} max={1} step={0.05} value={settings.artSearchFactor}
            onChange={event => onChange({ ...settings, artSearchFactor: event.currentTarget.valueAsNumber })} />
        </div>
        <div className="sky-dome-fov">
          <label htmlFor="sky-dome-constellation-art-viewing-factor">観賞中の減衰率</label>
          <output htmlFor="sky-dome-constellation-art-viewing-factor">{Math.round(settings.artViewingFactor * 100)}%</output>
          <input id="sky-dome-constellation-art-viewing-factor" type="range" min={0} max={1} step={0.05} value={settings.artViewingFactor}
            onChange={event => onChange({ ...settings, artViewingFactor: event.currentTarget.valueAsNumber })} />
        </div>
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-constellation-art-moon-attenuation" type="checkbox" checked={settings.artMoonAttenuation} onChange={event =>
            onChange({ ...settings, artMoonAttenuation: event.currentTarget.checked })} />
          月近傍での減衰を有効にする
        </label>
        <div className="sky-dome-constellation-art-grid">
          {seasons.map(season => <fieldset key={season}>
            <legend>{season}</legend>
            {artEntries.filter(item => item.season === season).map(({ id, ja }) => {
              const unlocked = settings.artUnlocked.includes(id)
              return (
                <label className="sky-dome-color-toggle" key={id}>
                  <input
                    type="checkbox"
                    disabled={!debugOverride || !unlocked}
                    checked={unlocked && settings.artSelected.includes(id)}
                    onChange={event => onChange({
                      ...settings,
                      artSelected: event.currentTarget.checked
                        ? [...settings.artSelected, id]
                        : settings.artSelected.filter(item => item !== id),
                    })}
                  />
                  {ja}
                </label>
              )
            })}
          </fieldset>)}
        </div>
      </div>
      <p className="sky-dome-credit">
        星座線 · <a href="https://github.com/Stellarium/stellarium/blob/daace2add6a1bf886e8ee1934f51e9c69f818d18/skycultures/modern/description.md" target="_blank" rel="noreferrer">Stellarium team（Modern）</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
        {' · '}12星座を抽出し、HYG恒星IDに変換
        {' · '}<a href="/sky-dome/constellation-lines-ATTRIBUTION.txt" target="_blank" rel="noreferrer">出典の詳細</a>
      </p>
      <p className="sky-dome-credit">
        星座イラスト · moon-walkerオリジナル線画シルエット（3層SVG→WebP）
        {' · '}<a href="/sky-dome/constellations/ATTRIBUTION.txt" target="_blank" rel="noreferrer">素材・生成手順の詳細</a>
      </p>
    </details>
  )
}
