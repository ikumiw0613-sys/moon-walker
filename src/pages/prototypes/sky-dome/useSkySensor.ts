import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { useDeviceOrientation } from '../../../features/device-orientation/useDeviceOrientation'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'
import { useScreenOrientationAngle } from '../../../features/device-orientation/useScreenOrientationAngle'
import { useNorthCalibration } from '../../../features/north-calibration/useNorthCalibration'
import type { createSkyDome } from './createSkyDome'
import { DEFAULT_SENSOR_SMOOTHING } from './skySensor'

export function useSkySensor(view: RefObject<ReturnType<typeof createSkyDome>>) {
  const [requested, setRequested] = useState(false)
  const [smoothingMs, setSmoothingMs] = useState(DEFAULT_SENSOR_SMOOTHING)
  const calibration = useNorthCalibration()
  const onSample = useCallback((sample: RawOrientationEvent | null) => view.current?.setSensorSample(sample), [view])
  const { state, requestPermission, retryConnection, stop } = useDeviceOrientation({
    requireAbsolute: calibration.absoluteOrientation,
    onSample,
  })
  const enabled = requested && !['unsupported', 'denied', 'error'].includes(state.status)
  const screenAngle = useScreenOrientationAngle({ legacyFallback: true, enabled }) ?? 0
  const correction = calibration.calibrated && !calibration.needsRecalibration ? calibration.northCorrection : null

  useEffect(() => {
    view.current?.setSensorSettings({
      enabled, screenAngle, smoothingMs, northCorrection: correction, absoluteCalibration: calibration.absoluteOrientation,
    })
  }, [view, enabled, screenAngle, smoothingMs, correction, calibration.absoluteOrientation])

  return {
    enabled, smoothingMs, setSmoothingMs, correction, calibration, status: state.status, message: state.message, retryConnection,
    start() {
      setRequested(true)
      void requestPermission()
    },
    drag() {
      setRequested(false)
      stop()
    },
  }
}
