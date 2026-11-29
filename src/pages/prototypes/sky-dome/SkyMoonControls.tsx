import type { Ref } from 'react'
import { MathUtils } from 'three'
import type { MoonAppearance, MoonObservation, MoonSite } from './moonObservation'
import { moonSizeFactor } from './skyMoon'
import type { MoonTextureStatus } from './skyMoon'
import { DEFAULT_MOON_LIGHTING, MOON_LIGHTING_PRESETS } from './moonLighting'
import type { MoonLighting } from './moonLighting'

const siteFields = [
  { key: 'latitude', label: '緯度（北が正）', limit: 90 },
  { key: 'longitude', label: '経度（東が正）', limit: 180 },
] as const

function MoonRange({ id, label, value, text, min, max, step, disabled, onChange }:
  { id: string; label: string; value: number; text: string; min: number; max: number; step: number;
    disabled?: boolean; onChange: (value: number) => void }) {
  return (
    <div className="sky-dome-appearance-control">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onInput={event => onChange(event.currentTarget.valueAsNumber)} />
    </div>
  )
}

export function SkyMoonControls({ site, setSite, appearance, setAppearance, observation, limbAngle, status, aim, retry, sensorMode, sizeLocked }:
  { site: MoonSite | null; setSite: (site: MoonSite) => void; appearance: MoonAppearance;
    setAppearance: (appearance: MoonAppearance) => void; observation: MoonObservation | null;
    limbAngle: Ref<HTMLElement>; status: MoonTextureStatus; aim: () => void; retry: () => void; sensorMode: boolean; sizeLocked: boolean }) {
  const fraction = appearance.debug ? appearance.debugFraction : observation?.fraction
  const diameter = observation && MathUtils.radToDeg(2 * observation.angularRadius)
  const size = moonSizeFactor(appearance)
  const { lighting } = appearance
  const preset = Object.entries(MOON_LIGHTING_PRESETS).find(([, entry]) => entry.lighting === lighting)?.[0] ?? ''
  function set<Key extends keyof MoonAppearance>(key: Key, value: MoonAppearance[Key]) {
    setAppearance({ ...appearance, [key]: value })
  }
  function setLighting<Key extends keyof MoonLighting>(key: Key, value: MoonLighting[Key]) {
    set('lighting', { ...lighting, [key]: value })
  }

  return (
    <>
      <button type="button" onClick={aim} disabled={sensorMode || !appearance.visible || !observation || observation.altitude < 0}>
        月を正面から見る
      </button>
      <details className="sky-dome-appearance" id="sky-dome-moon-controls">
        <summary>月と観測条件</summary>
        <p>月の高度は大気屈折を含まない値です。仮想地形は高度の判定に使いません。</p>
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-moon-visible" type="checkbox" checked={appearance.visible}
            onChange={event => set('visible', event.currentTarget.checked)} />
          月を表示
        </label>
        {site && (
          <>
            <label className="sky-dome-select">
              観測日時（UTC）
              <input id="sky-dome-moon-utc" type="datetime-local" value={site.utc}
                onChange={event => setSite({ ...site, utc: event.currentTarget.value })} />
            </label>
            <div className="sky-dome-moon-fields">
              {siteFields.map(({ key, label, limit }) => (
                <label className="sky-dome-select" key={key}>
                  {label}
                  <input id={`sky-dome-moon-${key}`} type="number" min={-limit} max={limit} step="any" value={site[key]}
                    onChange={event => setSite({ ...site, [key]: event.currentTarget.value })} />
                </label>
              ))}
            </div>
          </>
        )}
        <p role="status">
          {!observation ? (site ? '有効な日時と緯度・経度を入力してください。' : '現在地を取得すると月の位置を表示します。')
            : observation.altitude < 0 ? '月は地平線より下にあります。'
            : status === 'loading' && appearance.visible ? '月面画像を読み込み中です。'
            : status === 'failed' && appearance.visible ? '月面画像を読み込めませんでした。'
            : status === 'unsupported' && appearance.visible ? '端末が月面画像の解像度に対応していません。' : ''}
        </p>
        {status === 'failed' && appearance.visible && <button type="button" onClick={retry}>月面画像を再読み込み</button>}
        <dl className="sky-dome-readout sky-dome-moon-readout">
          <div><dt>{appearance.debug ? '輝面率（手動）' : '輝面率'}</dt>
            <dd>{fraction === undefined ? '—' : `${(fraction * 100).toFixed(1)}%`}</dd></div>
          <div><dt>方位角 / 高度</dt><dd>{observation
            ? `${observation.azimuth.toFixed(1)}° / ${observation.altitude.toFixed(1)}°` : '—'}</dd></div>
          <div><dt>月までの距離</dt><dd>{observation
            ? `${Math.round(observation.distanceKm).toLocaleString('ja-JP')} km` : '—'}</dd></div>
          <div><dt>視直径（実寸）</dt><dd>{diameter ? `${diameter.toFixed(3)}°` : '—'}</dd></div>
          <div><dt title="画面の右を0°とし、反時計回りに測定">明るい側の角度</dt><dd ref={limbAngle}>—</dd></div>
          <div><dt>表示倍率</dt><dd>{size.toFixed(1)} 倍</dd></div>
        </dl>
        <p>明るい側の角度は画面の右が 0°、上が 90° です。</p>
        <label className="sky-dome-select">
          月の表示サイズ
          <select id="sky-dome-moon-size" value={appearance.size} disabled={sizeLocked}
            onChange={event => set('size', event.currentTarget.value === 'actual' ? 'actual' : 'enhanced')}>
            <option value="actual">Actual Size（視直径どおり）</option>
            <option value="enhanced">Enhanced Size（観賞用の拡大）</option>
          </select>
        </label>
        <MoonRange id="sky-dome-moon-scale" label="月の拡大率" text={`${size.toFixed(1)} 倍`}
          min={1} max={5} step={0.1} value={size} disabled={sizeLocked || appearance.size === 'actual'}
          onChange={value => set('magnification', value)} />
        <label className="sky-dome-select">
          月面の比較設定
          <select id="sky-dome-moon-preset" value={preset} onChange={event => {
            const next = MOON_LIGHTING_PRESETS[event.currentTarget.value as keyof typeof MOON_LIGHTING_PRESETS]
            if (next) set('lighting', next.lighting)
          }}>
            <option value="" disabled>カスタム</option>
            {Object.entries(MOON_LIGHTING_PRESETS).map(([key, entry]) =>
              <option key={key} value={key}>{entry.label}</option>)}
          </select>
        </label>
        <label className="sky-dome-select">
          月面の反射モデル
          <select id="sky-dome-moon-reflection" value={lighting.reflection} onChange={event =>
            setLighting('reflection', event.currentTarget.value === 'lambert' ? 'lambert' : 'lommel-seeliger')}>
            <option value="lambert">Lambert（従来の補正付き）</option>
            <option value="lommel-seeliger">Lommel–Seeliger（近似）</option>
          </select>
        </label>
        <MoonRange id="sky-dome-moon-exposure" label="月面の露出"
          text={`${lighting.exposure.toFixed(1)} EV`} min={-1} max={2} step={0.1} value={lighting.exposure}
          onChange={value => setLighting('exposure', value)} />
        <MoonRange id="sky-dome-moon-brightness" label="月本体の輝度"
          text={`${lighting.brightness.toFixed(2)} 倍`} min={0.5} max={2} step={0.05} value={lighting.brightness}
          onChange={value => setLighting('brightness', value)} />
        <MoonRange id="sky-dome-moon-emissive" label="月の発光強度（0で無効）"
          text={lighting.emissiveStrength.toFixed(2)} min={0} max={1} step={0.05} value={lighting.emissiveStrength}
          onChange={value => setLighting('emissiveStrength', value)} />
        <MoonRange id="sky-dome-moon-earthshine" label="地球照風の明るさ（演出、0で無効）"
          text={lighting.earthshine.toFixed(3)} min={0} max={0.12} step={0.001} value={lighting.earthshine}
          onChange={value => setLighting('earthshine', value)} />
        <MoonRange id="sky-dome-moon-glow" label="ハローの強度（0で無効）"
          text={lighting.glowStrength.toFixed(2)} min={0} max={1} step={0.01} value={lighting.glowStrength}
          onChange={value => setLighting('glowStrength', value)} />
        <MoonRange id="sky-dome-moon-glow-width" label="ハローの範囲"
          text={`半径の ${(1 + lighting.glowWidth).toFixed(2)} 倍`} min={0.08} max={3.5} step={0.05}
          value={lighting.glowWidth} disabled={lighting.glowStrength === 0}
          onChange={value => setLighting('glowWidth', value)} />
        <MoonRange id="sky-dome-moon-capture-glow" label="捕捉時の発光倍率"
          text={`${lighting.captureGlowMultiplier.toFixed(2)} 倍`} min={1} max={2.5} step={0.05}
          value={lighting.captureGlowMultiplier}
          onChange={value => setLighting('captureGlowMultiplier', value)} />
        <button type="button" onClick={() => set('lighting', DEFAULT_MOON_LIGHTING)}>月面の照明設定をリセット</button>
        <MoonRange id="sky-dome-moon-roll" label="カメラのロール" text={`${appearance.roll}°`}
          min={-180} max={180} step={1} value={appearance.roll} disabled={sensorMode} onChange={value => set('roll', value)} />
        <label className="sky-dome-color-toggle">
          <input id="sky-dome-moon-debug" type="checkbox" checked={appearance.debug}
            onChange={event => set('debug', event.currentTarget.checked)} />
          照明デバッグモード
        </label>
        {appearance.debug && (
          <>
            <p>照明を手動で設定中です。月の位置は観測条件に従います。</p>
            <MoonRange id="sky-dome-moon-debug-fraction" label="手動の輝面率"
              text={`${Math.round(appearance.debugFraction * 100)}%`} min={0} max={1} step={0.01}
              value={appearance.debugFraction} onChange={value => set('debugFraction', value)} />
            <MoonRange id="sky-dome-moon-debug-angle" label="手動の照明方向"
              text={`${appearance.debugAngle}°`} min={0} max={359} step={1}
              value={appearance.debugAngle} onChange={value => set('debugAngle', value)} />
          </>
        )}
      </details>
    </>
  )
}
