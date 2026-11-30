import { useCallback, useEffect } from 'react'
import type { Navigate } from '../../app/navigation/AppNavigation'
import { AppLink } from '../../app/navigation/AppNavigation'
import { holdOrientationDuringTransition } from '../../features/device-orientation/orientationTransitionBridge'
import { useDeviceOrientation } from '../../features/device-orientation/useDeviceOrientation'
import { useNorthCalibration } from '../../features/north-calibration/useNorthCalibration'
import type { NorthCalibration } from '../../features/north-calibration/horizontalCalibration'
import { useNorthCalibrationSampling } from '../../features/north-calibration/useNorthCalibrationSampling'
import { useCurrentObservationTime } from '../../shared/time/useCurrentObservationTime'

import '../../shared/styles/frontend.css'
import './CalibrationPage.css'

export const CALIBRATION_COMPLETE_DISPLAY_MS = 600

export function CalibrationPage({ navigate, completionPath = '/ar', production = false, onProceed }: {
  navigate: Navigate
  completionPath?: '/ar' | '/ar/legacy' | '/prototypes/sky-dome'
  production?: boolean
  onProceed?: (target: '/ar' | '/experience') => void
}) {
  const { state, requestPermission, retryConnection, diagnostics } = useDeviceOrientation({ autoStart: production })
  const { saveNorthCalibration, absoluteOrientation } = useNorthCalibration()
  const saveCalibration = useCallback((value: NorthCalibration) => {
    // The relative calibration uses WebKit's compass heading, which is magnetic north.
    saveNorthCalibration(production && !value.absoluteOrientation ? { ...value, magneticReference: true } : value)
  }, [production, saveNorthCalibration])
  const { now: currentTime } = useCurrentObservationTime(true, 1000)
  const { measurement, isCurrentCompletion } = useNorthCalibrationSampling(
    diagnostics.lastAccepted, state.status === 'active', saveCalibration,
  )
  const complete = measurement.phase === 'complete'
  const requiresPermission = typeof window !== 'undefined'
    && typeof (window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: unknown } | undefined)?.requestPermission === 'function'
  useEffect(() => {
    if (!requiresPermission && state.status === 'idle') void requestPermission()
  }, [requiresPermission, state.status, requestPermission])

  useEffect(() => {
    if (!complete || production) return
    const timer = window.setTimeout(() => {
      if (isCurrentCompletion() && document.visibilityState !== 'hidden') {
        if (!absoluteOrientation) holdOrientationDuringTransition()
        if (completionPath === '/prototypes/sky-dome') navigate(completionPath, { replace: true })
        else navigate(completionPath)
      }
    }, CALIBRATION_COMPLETE_DISPLAY_MS)
    return () => window.clearTimeout(timer)
  }, [complete, production, absoluteOrientation, navigate, isCurrentCompletion, completionPath])

  function proceedTo(target: '/ar' | '/experience') {
    onProceed?.(target)
    if (!absoluteOrientation) holdOrientationDuringTransition()
    navigate(target)
  }

  return <main className={`mw-screen mw-calibration${complete ? ' is-complete' : ''}`}>
    <section className="mw-calibration-content" aria-labelledby="calibration-title">
      {production && <p className="mw-calibration-eyebrow">{complete ? 'READY · 準備完了' : 'MOON WALKER · 方位の準備'}</p>}
      <p className="mw-calibration-current-time">現在時刻<br /><time dateTime={currentTime.toISOString()}>{currentTime.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' })}</time></p>
      <div className="mw-calibration-visual">
        <img className="mw-calibration-guide" src="/calibration-guide.png" alt="スマホをまっすぐ前に向けるイメージ" />
        <p className="mw-calibration-image-caption">{production && complete ? '準備完了 · モードを選んでください' : 'スマホをまっすぐ前に向けてください'}</p>
      </div>
      <h1 id="calibration-title" className="mw-sr-only">向きセンサー</h1>
      <div className="mw-ar-controls mw-calibration-sensor">
        {!complete && state.status === 'unavailable' && <button type="button" className="mw-primary" onClick={retryConnection}>向きセンサーに再接続する</button>}
        {!complete && ['idle', 'denied', 'error'].includes(state.status) && <button type="button" className="mw-primary" onClick={() => void requestPermission()}>向きセンサーを許可する</button>}
        <p role="status"><span className="mw-calibration-status-dot" aria-hidden="true" />{state.status === 'active' ? measurement.message : state.message || '向きセンサーを取得中です'}</p>
        {state.status === 'active' && <progress className="mw-calibration-progress" aria-label="向きの測定" max={1} value={measurement.progress} />}
        {production && complete && (
          <div className="mw-calibration-mode-choices" role="group" aria-label="モードを選択">
            <button type="button" className="mw-primary mw-mode-choice" onClick={() => proceedTo('/ar')}>
              <span className="mw-mode-choice-title">観測モード</span>
              <span className="mw-mode-choice-desc">今の空を観測する · 観測記録とLPを獲得できる</span>
            </button>
            <button type="button" className="mw-secondary mw-mode-choice" onClick={() => proceedTo('/experience')}>
              <span className="mw-mode-choice-title">体験モード</span>
              <span className="mw-mode-choice-desc">好きな日時の星空を楽しむ · 星座や風景を自由に試せる</span>
            </button>
          </div>
        )}
        {production && !complete && ['unsupported', 'denied', 'error', 'unavailable'].includes(state.status) && <>
          <AppLink to="/experience" navigate={navigate} className="mw-secondary">体験モードで星空を見る</AppLink>
          <AppLink to="/moon-info" navigate={navigate} className="mw-secondary">月の情報を見る</AppLink>
        </>}
        {completionPath === '/prototypes/sky-dome' && <AppLink to="/prototypes/sky-dome" navigate={navigate} className="mw-secondary">3D天球に戻る</AppLink>}
      </div>
    </section>
  </main>
}
