import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useDeviceOrientation } from '../../../features/device-orientation/useDeviceOrientation'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'
import { useScreenOrientationAngle } from '../../../features/device-orientation/useScreenOrientationAngle'
import { useNorthCalibration } from '../../../features/north-calibration/useNorthCalibration'
import type { createSkyDome } from './createSkyDome'
import type { ViewControlMode } from './skyMode'
import { DEFAULT_SENSOR_SMOOTHING } from './skySensor'

function browserSupportsOrientation(): boolean {
  return typeof window !== 'undefined' && window.DeviceOrientationEvent != null && window.isSecureContext
}

export function useSkySensor(
  view: RefObject<ReturnType<typeof createSkyDome>>,
  production = false,
  experience = false,
  initialControlMode: ViewControlMode | null = null,
  isDesktop = false,
) {
  const calibration = useNorthCalibration()
  const hasCalibration = calibration.calibrated && !calibration.needsRecalibration
    && calibration.northCorrection !== null && Number.isFinite(calibration.northCorrection)
  const correction = hasCalibration ? calibration.northCorrection : null
  const canUseSensor = !isDesktop && browserSupportsOrientation()
  const startWithSensor = production && (
    !experience
      ? true
      : !isDesktop && (initialControlMode !== null ? initialControlMode === 'sensor' : hasCalibration)
  )
  const [requested, setRequested] = useState(startWithSensor)
  const [smoothingMs, setSmoothingMs] = useState(DEFAULT_SENSOR_SMOOTHING)
  const latestSample = useRef<RawOrientationEvent | null>(null)
  const onSample = useCallback((sample: RawOrientationEvent | null) => {
    if (production) latestSample.current = sample
    view.current?.setSensorSample(sample)
  }, [production, view])
  const { state, requestPermission, retryConnection, stop } = useDeviceOrientation({
    autoStart: startWithSensor,
    requireAbsolute: hasCalibration && calibration.absoluteOrientation,
    requireRelative: production && hasCalibration && !calibration.absoluteOrientation,
    onSample,
  })
  const enabled = requested && (production
    ? state.status === 'active' && (experience || hasCalibration)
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

  const start = useCallback(() => {
    setRequested(true)
    void requestPermission()
  }, [requestPermission])

  const drag = useCallback(() => {
    setRequested(false)
    latestSample.current = null
    stop()
  }, [stop])

  return {
    enabled, requested, canUseSensor, smoothingMs, setSmoothingMs, correction, calibration,
    status: state.status, message: state.message, retryConnection, start, drag,
  }
}
