import { lazy, Suspense } from 'react'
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

const SkyDomePage = lazy(() => import('../pages/prototypes/sky-dome/SkyDomePage'))

function MoonWalker({ route, navigate }: { route: string; navigate: Navigate }) {
  const isDesktop = useDesktopViewport()
  const location = useGeolocation()
  const debugEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG === 'true'
  const isDebugPage = debugEnabled && route === '/debug'

  const page = route === '/calibration' ? <CalibrationPage navigate={navigate} />
    : route === '/ar' ? <ARPage navigate={navigate} {...location} />
      : route === '/moon-info' ? <MoonInfoPage navigate={navigate} {...location} />
        : <HomePage navigate={navigate} {...location} />

  if (isDesktop) return <DesktopGuide />

  return (
    <NorthCalibrationProvider location={location.state.status === 'success' ? location.state.location : null}>
      <ObservationTimeProvider>
        {isDebugPage ? <DebugPage {...location} /> : page}
        <PWAUpdateNotice pathname={route} />
      </ObservationTimeProvider>
    </NorthCalibrationProvider>
  )
}

function App() {
  const { pathname, navigate } = useNavigation()
  const route = pathname.replace(/\/$/, '') || '/'
  if (route === '/prototypes/sky-dome') {
    return <Suspense fallback={<main role="status">3D天球を読み込んでいます…</main>}>
      <SkyDomePage navigate={navigate} />
    </Suspense>
  }
  return <MoonWalker route={route} navigate={navigate} />
}

export default App
