import { Euler, Quaternion } from 'three'

export function equatorialDirection(raHours: number, decDegrees: number): [number, number, number] {
  const ra = raHours * Math.PI / 12
  const dec = decDegrees * Math.PI / 180
  return [-Math.sin(ra) * Math.cos(dec), Math.sin(dec), -Math.cos(ra) * Math.cos(dec)]
}

// Fixed demonstration sky: 45° north at local sidereal time 8h 30m.
// After this rotation, +Y is zenith, +Z is north, and -Z is south.
export const DEMO_HORIZON_FROM_EQUATORIAL = new Quaternion().setFromEuler(new Euler(
  Math.PI / 4, -8.5 * Math.PI / 12, 0, 'XYZ',
))

export const EQUATORIAL_PANORAMA_LOCAL_ROTATION = new Quaternion().setFromEuler(new Euler(0, Math.PI / 2, 0))
export const EQUATORIAL_PANORAMA_ORIENTATION = DEMO_HORIZON_FROM_EQUATORIAL.clone()
  .multiply(EQUATORIAL_PANORAMA_LOCAL_ROTATION)
