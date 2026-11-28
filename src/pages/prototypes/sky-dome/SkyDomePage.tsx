import { useEffect, useRef, useState } from 'react'
import { AppLink } from '../../../app/navigation/AppNavigation'
import type { Navigate } from '../../../app/navigation/AppNavigation'
import { createSkyDome, INITIAL_FOV, MAX_FOV, MIN_FOV } from './createSkyDome'
import './SkyDomePage.css'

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
        </details>
      )}
    </main>
  )
}
