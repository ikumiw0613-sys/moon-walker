import { Component, useEffect } from 'react'
import type { ReactNode } from 'react'
import { AppLink } from '../../app/navigation/AppNavigation'
import type { Navigate } from '../../app/navigation/AppNavigation'
import { isObservationLocation } from '../../features/geolocation/geolocation'
import { LocationRefreshControl } from '../../features/geolocation/LocationRefreshControl'
import type { GeolocationAccess } from '../../features/geolocation/types'
import { useNorthCalibration } from '../../features/north-calibration/useNorthCalibration'

type SetupProps = { navigate: Navigate; children: ReactNode }

export function ObservationLocationGate({ navigate, children, location }: SetupProps & { location: GeolocationAccess }) {
  const { state, requestLocation } = location
  useEffect(() => {
    if (state.status === 'idle') void requestLocation()
  }, [state.status, requestLocation])

  if (state.status === 'success' && isObservationLocation(state.location)) return children

  const displayState = state.status === 'success'
    ? { status: 'error' as const, message: '現在地の値を確認できませんでした。もう一度取得してください。' }
    : state
  return (
    <main className="mw-screen mw-calibration">
      <section className="mw-calibration-content" aria-labelledby="observation-location-title">
        <h1 id="observation-location-title">観測する場所を確認</h1>
        <LocationRefreshControl state={displayState} requestLocation={requestLocation} />
        <AppLink to="/" navigate={navigate} className="mw-secondary">ホームへ</AppLink>
      </section>
    </main>
  )
}

export function ObservationCalibrationGate({ navigate, children }: SetupProps) {
  const { calibrated, northCorrection, needsRecalibration } = useNorthCalibration()
  if (calibrated && !needsRecalibration && northCorrection !== null && Number.isFinite(northCorrection)) return children

  return (
    <main className="mw-screen mw-calibration">
      <section className="mw-calibration-content" aria-labelledby="observation-calibration-title">
        <h1 id="observation-calibration-title">{needsRecalibration ? 'スマホの向きを合わせ直す' : 'スマホの向きを合わせる'}</h1>
        <p>月を探すには、スマートフォンの方位補正が必要です。</p>
        <AppLink to="/calibration" navigate={navigate} className="mw-primary">向きの調整へ</AppLink>
        <AppLink to="/" navigate={navigate} className="mw-secondary">ホームへ</AppLink>
      </section>
    </main>
  )
}

export class ObservationLoadBoundary extends Component<SetupProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { navigate } = this.props
    return (
      <main className="mw-screen mw-calibration">
        <section className="mw-calibration-content" aria-labelledby="observation-load-title">
          <h1 id="observation-load-title">星空を表示できませんでした</h1>
          <p role="alert">通信環境を確認して、もう一度お試しください。</p>
          <button type="button" className="mw-primary" onClick={() => window.location.reload()}>ページを再読み込み</button>
          <AppLink to="/ar/legacy" navigate={navigate} className="mw-secondary">従来の月の案内を開く</AppLink>
          <AppLink to="/" navigate={navigate} className="mw-secondary">ホームへ</AppLink>
        </section>
      </main>
    )
  }
}
