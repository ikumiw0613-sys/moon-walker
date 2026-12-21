import { MathUtils } from 'three'
import type { Vector3 } from 'three'

export type MoonGuide = {
  bearing: number
  near: number
  far: number
}

// The disk faces the observer. Its projected radial edges are theta ± its
// displayed angular radius, expressed here as ratios to avoid more trigonometry.
export function readMoonGuide(direction: Vector3, focalLength: number, diskTangent: number): MoonGuide {
  const radial = Math.hypot(direction.x, direction.y)
  const depth = -direction.z
  const inFront = depth > radial * diskTangent
  return {
    bearing: MathUtils.radToDeg(Math.atan2(direction.x, direction.y)),
    near: inFront ? focalLength * (radial - depth * diskTangent) / (depth + radial * diskTangent) : Infinity,
    far: inFront ? focalLength * (radial + depth * diskTangent) / (depth - radial * diskTangent) : Infinity,
  }
}

const directions = ['上', '右上', '右', '右下', '下', '左下', '左', '左上']

export function directionSector(bearing: number, previous: number | null) {
  if (previous !== null && Math.abs(MathUtils.euclideanModulo(bearing - previous * 45 + 180, 360) - 180) <= 30) {
    return previous
  }
  return MathUtils.euclideanModulo(Math.round(bearing / 45), 8)
}

export function guidanceText(turn: number, drag: boolean, slight: boolean, behind: boolean) {
  const amount = slight ? '少し' : ''
  const direction = directions[turn]
  const action = drag ? 'へドラッグしてください' : 'に向けてください'
  return `${behind ? '月は背後 · ' : ''}${drag ? '空を' : ''}${amount}${direction}${action}`
}

export function guideOpacity(angle: number) {
  return MathUtils.smoothstep(angle, 1.5, 6)
}

const preferredMarker = { radius: 63, side: 0 }

export function placeMoonGuide(near: number, far: number, scale: number) {
  // Radius of the marker's bounding circle, plus clearance for the bright limb.
  const clearance = 12 * scale + 2
  const preferred = preferredMarker.radius * scale
  if (preferred + clearance <= near || preferred - clearance >= far) return preferredMarker
  if (far + clearance <= 72 * scale) return { radius: (far + clearance) / scale, side: 0 }
  if (near - clearance >= 44 * scale) return { radius: (near - clearance) / scale, side: 0 }
  // Near the reticle, the projected radial half-width bounds the transverse
  // half-width. Move sideways while keeping the arrow pointed toward the Moon.
  const side = ((far - near) / 2 + clearance) / scale
  return side <= 37 ? { radius: preferredMarker.radius, side } : null
}

export function compassUnavailable(altitude: number | null, azimuth: number | null, wasUnavailable: boolean) {
  return azimuth == null || altitude == null || Math.abs(altitude) >= (wasUnavailable ? 85 : 87)
}

export function compassHeading(azimuth: number) {
  return MathUtils.euclideanModulo(azimuth, 360)
}
