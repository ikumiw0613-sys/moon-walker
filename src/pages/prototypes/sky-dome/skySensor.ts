import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { isAbsoluteOrientation } from '../../../features/device-orientation/absoluteOrientation'
import { deviceOrientationToMatrix } from '../../../features/device-orientation/deviceRotation'
import { getNorthReferencedDeviceRotation } from '../../../features/device-orientation/northReferencedDevice'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'

export const DEFAULT_SENSOR_SMOOTHING = 55
export const SENSOR_TRANSITION_MS = 350
const TRANSITION_TAU_MS = 105
const SCREEN_Z = new Vector3(0, 0, 1)

export type SkySensorSettings = {
  enabled: boolean
  screenAngle: number
  smoothingMs: number
  northCorrection: number | null
  absoluteCalibration: boolean
}

export function sensorQuaternion(sample: RawOrientationEvent, northCorrection: number, screenAngle: number,
  target = new Quaternion(), basis = new Matrix4(), screen = new Quaternion()) {
  const { alpha, beta, gamma } = sample
  if (alpha === null || beta === null || gamma === null || ![alpha, beta, gamma, screenAngle].every(Number.isFinite)) return null
  const raw = deviceOrientationToMatrix(alpha, beta, gamma)
  const { correctedRotation: enu } = getNorthReferencedDeviceRotation(raw, northCorrection)
  if (!enu) return null
  // Device axes are right/up/out of screen. Camera forward is local -Z.
  // Transform each ENU basis column into Three's west/up/north axes.
  basis.set(
    -enu[0][0], -enu[0][1], -enu[0][2], 0,
    enu[2][0], enu[2][1], enu[2][2], 0,
    enu[1][0], enu[1][1], enu[1][2], 0,
    0, 0, 0, 1,
  )
  return target.setFromRotationMatrix(basis)
    .multiply(screen.setFromAxisAngle(SCREEN_Z, MathUtils.degToRad(-screenAngle)))
}

export function createSkySensor() {
  const target = new Quaternion()
  const basis = new Matrix4()
  const screen = new Quaternion()
  let settings: SkySensorSettings = {
    enabled: false, screenAngle: 0, smoothingMs: DEFAULT_SENSOR_SMOOTHING, northCorrection: null, absoluteCalibration: false,
  }
  let latest: RawOrientationEvent | null = null
  let processed: RawOrientationEvent | null = null
  let lastFrame: number | null = null
  let transitionStart = 0
  let appliedCorrection: number | null = null

  function setSample(sample: RawOrientationEvent | null) {
    latest = sample
    if (!sample) {
      processed = null
      lastFrame = null
      appliedCorrection = null
    }
  }

  return {
    get enabled() { return settings.enabled },
    get northCorrection() { return appliedCorrection },
    get compassAccuracy() { return latest?.webkitCompassAccuracy },
    setSample,
    configure(next: SkySensorSettings) {
      if (settings.enabled !== next.enabled) setSample(null)
      settings = next
      processed = null
    },
    advance(at: number, orientation: Quaternion) {
      if (!settings.enabled || !latest) return false
      if (latest !== processed) {
        const correction = isAbsoluteOrientation(latest) === settings.absoluteCalibration ? settings.northCorrection : null
        if (!sensorQuaternion(latest, correction ?? 0, settings.screenAngle, target, basis, screen)) {
          setSample(null)
          return false
        }
        appliedCorrection = correction
        processed = latest
      }
      if (lastFrame === null) transitionStart = at
      const elapsed = MathUtils.clamp(at - (lastFrame ?? at - 16), 0, 100)
      lastFrame = at
      const transition = MathUtils.clamp((SENSOR_TRANSITION_MS - (at - transitionStart)) / 120, 0, 1)
      const tau = Math.max(settings.smoothingMs, TRANSITION_TAU_MS * transition)
      orientation.slerp(target, tau > 0 ? 1 - Math.exp(-elapsed / tau) : 1)
      return true
    },
  }
}

export function readSkyOrientation(orientation: Quaternion, forward: Vector3, cameraUp: Vector3, right: Vector3, levelUp: Vector3) {
  forward.set(0, 0, -1).applyQuaternion(orientation)
  const altitude = MathUtils.radToDeg(Math.asin(MathUtils.clamp(forward.y, -1, 1)))
  const horizontal = Math.hypot(forward.x, forward.z)
  if (horizontal < 1e-6) return { azimuth: null, altitude, roll: null }
  const azimuth = MathUtils.euclideanModulo(MathUtils.radToDeg(Math.atan2(-forward.x, forward.z)), 360)
  right.set(-forward.z / horizontal, 0, forward.x / horizontal)
  levelUp.crossVectors(right, forward)
  cameraUp.set(0, 1, 0).applyQuaternion(orientation)
  const roll = MathUtils.radToDeg(Math.atan2(-cameraUp.dot(right), cameraUp.dot(levelUp)))
  return { azimuth, altitude, roll }
}
