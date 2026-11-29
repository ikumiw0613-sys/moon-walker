import { useEffect, useMemo, useState } from 'react'
import type { GeolocationAccess, LocationState } from '../../../features/geolocation/types'
import { DEFAULT_MOON_SITE, observeMoon, parseManualObservation } from './moonObservation'
import type { ObservationConditions } from './moonObservation'

export type ObservationMode = 'manual' | 'live'
const CELESTIAL_INTERVAL_MS = 10_000

// Browsers throttle timers while hidden. Resume with a fresh wall-clock sample.
export function subscribeVisibleTicks(interval: number, tick: () => void) {
  let timer: number | undefined
  function sync() {
    window.clearInterval(timer)
    if (document.hidden) return
    tick()
    timer = window.setInterval(tick, interval)
  }
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pageshow', sync)
  sync()
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', sync)
    window.removeEventListener('pageshow', sync)
  }
}

export function useSkyObservation({ state, diagnostics, requestLocation }: GeolocationAccess) {
  const [mode, setMode] = useState<ObservationMode>('manual')
  const [manualSite, setManualSite] = useState(DEFAULT_MOON_SITE)
  const location = mode === 'live' && state.status === 'success' ? state.location : null
  const source = useMemo(() => {
    if (mode === 'manual') return parseManualObservation(manualSite)
    if (!location || !Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90
      || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180
      || (location.altitude != null && !Number.isFinite(location.altitude))) return null
    return location
  }, [mode, location, manualSite])
  const [sample, setSample] = useState<{
    source: typeof source; conditions: ObservationConditions; computedAt: Date;
    observation: ReturnType<typeof observeMoon>;
  } | null>(null)

  useEffect(() => {
    if (!source) return
    const current = source
    function compute() {
      const computedAt = new Date()
      const conditions = 'date' in current ? current : {
        date: computedAt, latitude: current.latitude, longitude: current.longitude,
        altitudeMeters: current.altitude ?? 0,
      }
      setSample({ source: current, conditions, computedAt, observation: observeMoon(conditions) })
    }
    if ('date' in current) compute()
    else return subscribeVisibleTicks(CELESTIAL_INTERVAL_MS, compute)
  }, [source])

  const denied = (state.status === 'error' && diagnostics?.lastError?.code === 1)
    || (state.status === 'idle' && diagnostics?.permission === 'denied')
  const status: LocationState['status'] | 'denied' = denied ? 'denied' : state.status
  return {
    mode, setMode, manualSite, setManualSite, location, status,
    error: state.status === 'error' ? state.message : '',
    requestLocation, sample: sample?.source === source ? sample : null,
  }
}
