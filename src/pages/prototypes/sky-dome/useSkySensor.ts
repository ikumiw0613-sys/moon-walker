import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useDeviceOrientation } from '../../../features/device-orientation/useDeviceOrientation'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'
import { useScreenOrientationAngle } from '../../../features/device-orientation/useScreenOrientationAngle'
import { useNorthCalibration } from '../../../features/north-calibration/useNorthCalibration'
import type { createSkyDome } from './createSkyDome'
import { DEFAULT_SENSOR_SMOOTHING } from './skySensor'

export function useSkySensor(view: RefObject<ReturnType<typeof createSkyDome>>, production = false, experience = false) {
  const calibration = useNorthCalibration()
  const correction = calibration.calibrated && !calibration.needsRecalibration ? calibration.northCorrection : null
  const startWithSensor = production && (!experience || (correction !== null && Number.isFinite(correction)))
  const [requested, setRequested] = useState(startWithSensor)
  const [smoothingMs, setSmoothingMs] = useState(DEFAULT_SENSOR_SMOOTHING)
  const latestSample = useRef<RawOrientationEvent | null>(null)
  const onSample = useCallback((sample: RawOrientationEvent | null) => {
    if (production) latestSample.current = sample
    view.current?.setSensorSample(sample)
  }, [production, view])
  const { state, requestPermission, retryConnection, stop } = useDeviceOrientation({
    autoStart: startWithSensor,
    requireAbsolute: calibration.absoluteOrientation,
    requireRelative: production && !calibration.absoluteOrientation,
    onSample,
  })
  const enabled = requested && (production
    ? state.status === 'active' && correction !== null && Number.isFinite(correction)
    : !['unsupported', 'denied', 'error'].includes(state.status))
  const screenAngle = useScreenOrientationAngle({ legacyFallback: true, enabled }) ?? 0

  useEffect(() => {
    view.current?.setSensorSettings({
      enabled, screenAngle, smoothingMs, northCorrection: correction, absoluteCalibration: calibration.absoluteOrientation,
    })
    // Absolute events can stop while the device is still. Forward the first
    // fresh event again once the renderer has switched from waiting to Sensor Mode.
    if (production && enabled) view.current?.setSensorSample(latestSample.current)
  }, [view, production, enabled, screenAngle, smoothingMs, correction, calibration.absoluteOrientation])

  return {
    enabled, requested, smoothingMs, setSmoothingMs, correction, calibration, status: state.status, message: state.message, retryConnection,
    start() {
      setRequested(true)
      void requestPermission()
    },
    drag() {
      setRequested(false)
      latestSample.current = null
      stop()
    },
  }
}
