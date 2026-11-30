import { lazy, Suspense, useState } from 'react'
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
import { ObservationCalibrationGate, ObservationLoadBoundary, ObservationLocationGate } from '../pages/observe/ObservationSetup'
import type { Navigate } from './navigation/AppNavigation'
import type { GeolocationAccess } from '../features/geolocation/types'
import type { ViewControlMode } from '../pages/prototypes/sky-dome/skyMode'

const SkyDomePage = lazy(() => import('../pages/prototypes/sky-dome/SkyDomePage'))

function MoonWalker({ route, navigate, location }: { route: string; navigate: Navigate; location: GeolocationAccess }) {
  const isDesktop = useDesktopViewport()
  const [preferredControlMode, setPreferredControlMode] = useState<ViewControlMode | null>(null)
  const debugEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG === 'true'
  const isDebugPage = debugEnabled && route === '/debug'
  const query = new URLSearchParams(window.location.search)
  const projectionDiagnostic = query.get('arDebug') === 'projection'

  let page
  switch (route) {
    case '/calibration':
      page = projectionDiagnostic ? <CalibrationPage navigate={navigate} />
        : query.get('from') === 'ar' ? <CalibrationPage navigate={navigate} completionPath="/ar/legacy" />
        : <ObservationLocationGate navigate={navigate} location={location}>
          <CalibrationPage navigate={navigate} production onProceed={() => setPreferredControlMode('sensor')} />
        </ObservationLocationGate>
      break
    case '/ar':
      // The new view uses the established /ar URL. Keep /observe links valid.
    case '/observe':
      page = route === '/ar' && projectionDiagnostic ? <ARPage navigate={navigate} {...location} />
        : <ObservationLocationGate navigate={navigate} location={location}>
        <ObservationCalibrationGate navigate={navigate}>
          <ObservationLoadBoundary navigate={navigate}>
            <Suspense fallback={<main role="status">3D天体観測を読み込んでいます…</main>}>
              <SkyDomePage
                key="observation"
                navigate={navigate}
                location={location}
                production
                skyMode="observation"
                isDesktop={isDesktop}
                onControlModeChange={setPreferredControlMode}
              />
            </Suspense>
          </ObservationLoadBoundary>
        </ObservationCalibrationGate>
      </ObservationLocationGate>
      break
    case '/experience':
      page = (
        <ObservationLoadBoundary navigate={navigate}>
          <Suspense fallback={<main role="status">体験モードを読み込んでいます…</main>}>
            <SkyDomePage
              key="experience"
              navigate={navigate}
              location={location}
              production
              skyMode="experience"
              isDesktop={isDesktop}
              initialControlMode={preferredControlMode}
              onControlModeChange={setPreferredControlMode}
            />
          </Suspense>
        </ObservationLoadBoundary>
      )
      break
    case '/ar/legacy':
      page = <ARPage navigate={navigate} {...location} />
      break
    case '/moon-info':
      page = <MoonInfoPage navigate={navigate} {...location} />
      break
    default:
      page = <HomePage navigate={navigate} {...location} />
  }

  if (isDesktop && route !== '/experience') {
    return (
      <>
        <DesktopGuide navigate={navigate} />
        <PWAUpdateNotice pathname="/" />
      </>
    )
  }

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

  return (
    <NorthCalibrationProvider location={location.state.status === 'success' ? location.state.location : null}>
      {route === '/prototypes/sky-dome' ? (
        <Suspense fallback={<main role="status">3D天球を読み込んでいます…</main>}>
          <SkyDomePage navigate={navigate} location={location} />
        </Suspense>
      ) : route === '/prototypes/sky-dome/calibration' ? (
        <CalibrationPage navigate={navigate} completionPath="/prototypes/sky-dome" />
      ) : <MoonWalker route={route} navigate={navigate} location={location} />}
    </NorthCalibrationProvider>
  )
}

export default App
