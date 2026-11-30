import { useEffect, useMemo, useState } from 'react'
import { AppLink } from '../../app/navigation/AppNavigation'
import type { Navigate } from '../../app/navigation/AppNavigation'
import type { GeolocationAccess } from '../../features/geolocation/types'
import { LocationRefreshControl } from '../../features/geolocation/LocationRefreshControl'
import { getMoonPosition, getNextMoonrise } from '../../features/moon/astronomy'
import { formatMoonrise } from '../../features/moon/formatMoonrise'
import { useObservationTime } from '../../shared/time/useObservationTime'
import { WeatherCard } from '../../features/weather/WeatherCard'
import '../../shared/styles/frontend.css'
import './HomePage.css'

export function HomePage({ navigate, state, requestLocation }: { navigate: Navigate } & GeolocationAccess) {
  const { now, mode } = useObservationTime()
  const [weatherVisible, setWeatherVisible] = useState(false)
  useEffect(() => {
    if (state.status === 'idle') void requestLocation()
  }, [state.status, requestLocation])
  const moon = useMemo(() => {
    if (state.status !== 'success') return null
    const { latitude, longitude } = state.location
    const position = getMoonPosition(latitude, longitude, now)
    return { ...position, nextRise: position.isAboveHorizon ? null : getNextMoonrise(latitude, longitude, now) }
  }, [state, now])
  useEffect(() => {
    if (moon?.isAboveHorizon) navigate('/calibration', { replace: true })
  }, [moon?.isAboveHorizon, navigate])
  return (
    <main className="mw-screen mw-home">
      <section className="mw-home-content mw-waiting-content" aria-labelledby="app-title">
        <p className="mw-home-brand">MOON WALKER</p>
        {mode === 'fixed' && <p>テスト日時で表示中（2026年10月11日 10:00 日本時間）</p>}
        <h1 id="app-title">スマホで月を探すWebアプリ</h1>
        <p className="mw-description">現在地・時刻・スマートフォンの向きから、今いる場所で月がどの方向にあるかを案内するWebアプリです。スマートフォンから、今いる場所で月を探せます。</p>
        <div className="mw-home-moon-result" role="status" aria-live="polite">
          {moon ? <>
            <p className="mw-home-moon-message">{moon.isAboveHorizon ? '月を探す準備に進みます' : '今は月が見えません'}</p>
            {!moon.isAboveHorizon && <div className="mw-waiting-next">
              <p className="mw-waiting-label">次に見えるのは</p>
              <p className="mw-waiting-time">{moon.nextRise ? formatMoonrise(moon.nextRise, now) : '今後30日以内の月の出はありません'}</p>
            </div>}
          </> : state.status !== 'error' && <p className="mw-home-moon-message">現在地の月を確認しています…</p>}
        </div>
        {state.status === 'error' && <p className="mw-location-error-help" role="alert">位置情報を取得できませんでした。ブラウザの設定で位置情報を許可して、もう一度お試しください。</p>}
        <LocationRefreshControl state={state} requestLocation={requestLocation} showSuccessMessage={false} showAccuracy={false} showTimestamp={false} />
        <AppLink to="/moon-info" navigate={navigate} className="mw-primary mw-waiting-link">月の情報を見る</AppLink>
        {!moon?.isAboveHorizon && <>
          <AppLink to="/experience" navigate={navigate} className="mw-secondary mw-waiting-experience-link">体験モードで星空を見る</AppLink>
          <p className="mw-waiting-experience-note">好きな日時で星空・12星座・風景を試せます（観測記録・LP対象外）</p>
        </>}
        {!moon?.isAboveHorizon && state.status === 'success' && <>
          <button
            type="button"
            className="mw-weather-toggle"
            aria-expanded={weatherVisible}
            aria-controls="home-weather"
            onClick={() => setWeatherVisible(visible => !visible)}
          >
            天気を{weatherVisible ? '閉じる' : '表示'}
          </button>
          <div id="home-weather" hidden={!weatherVisible}>
            {weatherVisible && <WeatherCard locationState={state} fixedObservationTime={mode === 'fixed'} />}
          </div>
        </>}
      </section>
    </main>
  )
}
