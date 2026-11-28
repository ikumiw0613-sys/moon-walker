import { useEffect, useRef, useState } from 'react'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import { createSkyDome, INITIAL_FOV, MAX_FOV, MIN_FOV } from './createSkyDome'
import { DEFAULT_STAR_APPEARANCE } from './starMaterial'
import './SkyDomePage.css'

const appearanceControls = [
  { key: 'brightness', label: '全体の明るさ', min: 0.4, max: 2.6, step: 0.1, digits: 1, unit: '倍' },
  { key: 'maxSize', label: '星の最大サイズ', min: 2.8, max: 6, step: 0.1, digits: 1, unit: ' px' },
  { key: 'glow', label: '発光の強さ', min: 0, max: 1.8, step: 0.1, digits: 1, unit: '' },
  { key: 'distribution', label: '明るさの分布', min: 0.25, max: 0.75, step: 0.01, digits: 2, unit: '' },
  { key: 'colorStrength', label: '恒星色の強さ', min: 0, max: 1, step: 0.01, digits: 2, unit: '' },
  { key: 'haloStrength', label: 'ハローの強さ', min: 0, max: 1.25, step: 0.05, digits: 2, unit: '' },
  { key: 'haloWidth', label: 'ハローの広がり', min: 0, max: 1.5, step: 0.05, digits: 2, unit: '' },
] as const

function writeText(element: HTMLElement | null, value: string) {
  if (element && element.textContent !== value) element.textContent = value
}

function degrees(value: number) {
  return `${Math.round(value)}°`
}

export default function SkyDomePage({ navigate }: { navigate: Navigate }) {
  const surface = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof createSkyDome>>(null)
  const fps = useRef<HTMLElement>(null)
  const points = useRef<HTMLElement>(null)
  const rotation = useRef<HTMLElement>(null)
  const fovLabel = useRef<HTMLOutputElement>(null)
  const fovInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<'unsupported' | 'lost' | null>(null)
  const [appearance, setAppearance] = useState(DEFAULT_STAR_APPEARANCE)

  useEffect(() => {
    if (!surface.current) return
    view.current = createSkyDome(surface.current, readout => {
      writeText(fps.current, readout.fps?.toString() ?? '—')
      writeText(points.current, readout.points.toLocaleString('ja-JP'))
      writeText(rotation.current, `${degrees(readout.yaw)} / ${degrees(readout.pitch)}`)
      const fov = String(readout.fov)
      if (fovInput.current && fovInput.current.value !== fov) fovInput.current.value = fov
      if (fovLabel.current && fovLabel.current.value !== degrees(readout.fov)) fovLabel.current.value = degrees(readout.fov)
    }, lost => setError(lost ? 'lost' : null))
    if (!view.current) setError('unsupported')
    return () => {
      view.current?.dispose()
      view.current = null
    }
  }, [])

  useEffect(() => {
    view.current?.setAppearance(appearance)
  }, [appearance])

  return (
    <main className="sky-dome-page">
      <div ref={surface} className="sky-dome-surface" aria-hidden="true" />
      <header className="sky-dome-header">
        <div>
          <h1>3D天球</h1>
          <p>仮の星空です。実際の天体位置は再現していません。</p>
          {!error && <p className="sky-dome-instruction">ドラッグして星空を見渡す</p>}
        </div>
        <AppLink to="/" navigate={navigate} className="sky-dome-home">ホームへ</AppLink>
      </header>

      {error ? (
        <section className="sky-dome-error" role="alert">
          <h2>3D天球を表示できません</h2>
          <p>{error === 'unsupported'
            ? 'WebGL 2に対応したブラウザで開き、グラフィックアクセラレーションの設定を確認してください。'
            : '描画が中断されました。復帰しない場合は、ページを開き直してください。'}</p>
        </section>
      ) : (
        <details className="sky-dome-controls" open>
          <summary>描画情報と視点設定</summary>
          <dl className="sky-dome-readout">
            <div><dt title="ドラッグ中の直近の計測値">FPS</dt><dd ref={fps}>—</dd></div>
            <div><dt>星の描画数</dt><dd ref={points}>—</dd></div>
            <div><dt>左右角 / 上下角</dt><dd ref={rotation}>0° / 0°</dd></div>
          </dl>
          <div className="sky-dome-fov">
            <label htmlFor="sky-dome-fov">垂直視野角</label>
            <output ref={fovLabel} htmlFor="sky-dome-fov">{degrees(INITIAL_FOV)}</output>
            <input ref={fovInput} id="sky-dome-fov" type="range" min={MIN_FOV} max={MAX_FOV} step={1}
              defaultValue={INITIAL_FOV} onInput={event => view.current?.setFov(event.currentTarget.valueAsNumber)} />
          </div>
          <button type="button" onClick={() => view.current?.reset()}>視点をリセット</button>
          <details className="sky-dome-appearance">
            <summary>星の見え方を調整</summary>
            <label className="sky-dome-color-toggle">
              <input id="sky-dome-colorEnabled" type="checkbox" checked={appearance.colorEnabled}
                onChange={event => {
                  const colorEnabled = event.currentTarget.checked
                  setAppearance(current => ({ ...current, colorEnabled }))
                }} />
              恒星色を表示
            </label>
            {appearanceControls.map(({ key, label, min, max, step, digits, unit }) => {
              const id = `sky-dome-${key}`
              return (
                <div className="sky-dome-appearance-control" key={key}>
                  <label htmlFor={id}>{label}</label>
                  <output htmlFor={id}>{appearance[key].toFixed(digits)}{unit}</output>
                  <input id={id} type="range" min={min} max={max} step={step} value={appearance[key]}
                    aria-describedby={key === 'distribution' ? 'sky-dome-distribution-help' : undefined}
                    onInput={event => {
                      const value = event.currentTarget.valueAsNumber
                      setAppearance(current => ({ ...current, [key]: value }))
                    }} />
                  {key === 'distribution' && (
                    <p id="sky-dome-distribution-help">値を上げると暗い星が控えめになります。</p>
                  )}
                </div>
              )
            })}
            <button type="button" onClick={() => setAppearance(DEFAULT_STAR_APPEARANCE)}>描画設定をリセット</button>
          </details>
        </details>
      )}
    </main>
  )
}
