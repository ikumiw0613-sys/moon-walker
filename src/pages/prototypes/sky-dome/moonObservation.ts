import {
  Body, GeoVector, KM_PER_AU, Observer, ObserverVector, RotateVector, Rotation_EQJ_HOR,
  RotationAxis, Vector,
} from 'astronomy-engine'
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { DEFAULT_MOON_LIGHTING } from './moonLighting'
import type { MoonLighting } from './moonLighting'

export type MoonSite = { utc: string; latitude: string; longitude: string }
export type ObservationConditions = { date: Date; latitude: number; longitude: number; altitudeMeters: number }
export type MoonAppearance = {
  visible: boolean
  size: 'actual' | 'enhanced'
  magnification: number
  lighting: MoonLighting
  roll: number
  debug: boolean
  debugFraction: number
  debugAngle: number
}

export const DEFAULT_MOON_SITE: MoonSite = {
  utc: '2026-11-24T14:53', latitude: '35.68', longitude: '139.76',
}
export const DEFAULT_MOON_APPEARANCE: MoonAppearance = {
  visible: true, size: 'enhanced', magnification: 4, lighting: DEFAULT_MOON_LIGHTING, roll: 0,
  debug: false, debugFraction: 0.5, debugAngle: 0,
}
const MOON_RADIUS_KM = 1737.4
const MIN_PROJECTED_LIGHT = 1e-4

export function parseManualObservation(site: MoonSite): ObservationConditions | null {
  const date = new Date(`${site.utc}Z`)
  const latitude = Number(site.latitude)
  const longitude = Number(site.longitude)
  if (!Number.isFinite(date.getTime()) || !site.latitude.trim() || !site.longitude.trim()
    || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null

  return { date, latitude, longitude, altitudeMeters: 0 }
}

export function observeMoon({ date, latitude, longitude, altitudeMeters }: ObservationConditions) {
  const observer = new Observer(latitude, longitude, altitudeMeters)
  const moon = GeoVector(Body.Moon, date, false)
  const sun = GeoVector(Body.Sun, date, false)
  const eye = ObserverVector(date, observer, false)
  const rotation = Rotation_EQJ_HOR(date, observer)
  // Astronomy Engine's horizon basis is north, west, up. The sky dome uses west, up, north.
  function horizon(x: number, y: number, z: number) {
    const local = RotateVector(rotation, new Vector(x, y, z, moon.t))
    return new Vector3(local.y, local.z, local.x)
  }

  const displacement = horizon(moon.x - eye.x, moon.y - eye.y, moon.z - eye.z)
  const distanceKm = displacement.length() * KM_PER_AU
  const direction = displacement.normalize()
  const sunDirection = horizon(sun.x - eye.x, sun.y - eye.y, sun.z - eye.z).normalize()
  const moonToSun = horizon(sun.x - moon.x, sun.y - moon.y, sun.z - moon.z).normalize()
  const moonToObserver = direction.clone().negate()
  const phaseCosine = MathUtils.clamp(moonToSun.dot(moonToObserver), -1, 1)
  const axis = RotationAxis(Body.Moon, date).north
  const lunarNorth = horizon(axis.x, axis.y, axis.z).normalize()
  // Keep the sub-observer longitude at zero. The sub-observer latitude can still vary.
  const lunarPrime = moonToObserver.clone().addScaledVector(lunarNorth, -moonToObserver.dot(lunarNorth)).normalize()
  const lunarEast = new Vector3().crossVectors(lunarNorth, lunarPrime)
  // The star catalogue basis (west at RA 6h, north pole, anti-RA 0h) is also J2000.
  const skyRotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
    horizon(0, -1, 0), horizon(0, 0, 1), horizon(-1, 0, 0),
  ))

  return {
    direction, sunDirection, moonToSun, moonToObserver, distanceKm, lunarNorth, lunarPrime, lunarEast, skyRotation,
    azimuth: MathUtils.euclideanModulo(MathUtils.radToDeg(Math.atan2(-direction.x, direction.z)), 360),
    altitude: MathUtils.radToDeg(Math.asin(MathUtils.clamp(direction.y, -1, 1))),
    angularRadius: Math.asin(MOON_RADIUS_KM / distanceKm),
    phaseAngle: Math.acos(phaseCosine), fraction: (1 + phaseCosine) / 2,
  }
}

export type MoonObservation = NonNullable<ReturnType<typeof observeMoon>>

export function setDebugMoonLight(target: Vector3, fraction: number, angle: number) {
  const z = 2 * fraction - 1
  const radial = Math.sqrt(Math.max(0, 1 - z * z))
  const azimuth = MathUtils.degToRad(angle)
  target.set(radial * Math.cos(azimuth), radial * Math.sin(azimuth), z)
}

export function projectedLimbAngle(center: Vector3, sun: Vector3, worldToCamera: Quaternion,
  scratch: { center: Vector3; tangent: Vector3 }) {
  const tangent = scratch.tangent.copy(sun).addScaledVector(center, -sun.dot(center))
  if (tangent.lengthSq() < MIN_PROJECTED_LIGHT ** 2) return null
  tangent.applyQuaternion(worldToCamera)
  const p = scratch.center.copy(center).applyQuaternion(worldToCamera)
  if (p.z >= -1e-4) return null
  // Differentiate perspective division at the disk center. CSS viewport aspect cancels
  // camera projection aspect when converting from NDC to pixels.
  const x = -p.z * tangent.x + p.x * tangent.z
  const y = -p.z * tangent.y + p.y * tangent.z
  return MathUtils.euclideanModulo(MathUtils.radToDeg(Math.atan2(y, x)), 360)
}
