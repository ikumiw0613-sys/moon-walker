import { lazy, Suspense, useCallback } from 'react'
import { HomePage } from '../pages/home/HomePage'
import { DebugPage } from '../pages/debug/DebugPage'
import { useGeolocation } from '../features/geolocation/useGeolocation'
import { NorthCalibrationProvider } from '../features/north-calibration/NorthCalibrationProvider'
import { CalibrationPage } from '../pages/calibration/CalibrationPage'
import { ARPage } from '../pages/ar/ARPage'
import { MoonInfoPage } from '../pages/moon-info/MoonInfoPage'
import { useNavigation } from './navigation/useNavigation'
import { ObservationTimeProvider } from '../shared/time/ObservationTimeProvider'
import { PWAUpdateNotice } from '../pwa/PWAUpdateNotice'
import { useDesktopViewport } from './useDesktopViewport'
import { DesktopGuide } from '../pages/desktop/DesktopGuide'
import type { Navigate } from './navigation/AppNavigation'
import type { GeolocationAccess } from '../features/geolocation/types'

const SkyDomePage = lazy(() => import('../pages/prototypes/sky-dome/SkyDomePage'))

function MoonWalker({ route, navigate, location }: { route: string; navigate: Navigate; location: GeolocationAccess }) {
  const isDesktop = useDesktopViewport()
  const debugEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG === 'true'
  const isDebugPage = debugEnabled && route === '/debug'

  const page = route === '/calibration' ? <CalibrationPage navigate={navigate} />
    : route === '/ar' ? <ARPage navigate={navigate} {...location} />
      : route === '/moon-info' ? <MoonInfoPage navigate={navigate} {...location} />
        : <HomePage navigate={navigate} {...location} />

  if (isDesktop) return <DesktopGuide />

  return (
    <ObservationTimeProvider>
      {isDebugPage ? <DebugPage {...location} /> : page}
      <PWAUpdateNotice pathname={route} />
    </ObservationTimeProvider>
  )
}

function App() {
  const { pathname, navigate } = useNavigation()
  const location = useGeolocation()
  const route = pathname.replace(/\/$/, '') || '/'
  const returnToSky: Navigate = useCallback((path, options) => {
    if (path === '/ar') navigate('/prototypes/sky-dome', { replace: true })
    else navigate(path, options)
  }, [navigate])

  return (
    <NorthCalibrationProvider location={location.state.status === 'success' ? location.state.location : null}>
      {route === '/prototypes/sky-dome' ? (
        <Suspense fallback={<main role="status">3D天球を読み込んでいます…</main>}>
          <SkyDomePage navigate={navigate} location={location} />
        </Suspense>
      ) : route === '/prototypes/sky-dome/calibration' ? (
        <CalibrationPage navigate={returnToSky} fromSkyDome />
      ) : <MoonWalker route={route} navigate={navigate} location={location} />}
    </NorthCalibrationProvider>
  )
}

export default App
