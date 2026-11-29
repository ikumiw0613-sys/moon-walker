import { expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { compassHeading, compassUnavailable, directionSector, guidanceText, guideOpacity, placeMoonGuide, readMoonGuide } from './lunarHudGuidance'

it.each([
  [0, 1, 0], [1, 1, 45], [1, 0, 90], [1, -1, 135],
  [0, -1, 180], [-1, -1, -135], [-1, 0, -90], [-1, 1, -45],
])('uses camera-plane direction at x=%s, y=%s', (x, y, bearing) => {
  const front = readMoonGuide(new Vector3(x, y, -1).normalize(), 300, 0.02)
  const back = readMoonGuide(new Vector3(x, y, 1).normalize(), 300, 0.02)
  expect(front.bearing).toBeCloseTo(bearing)
  expect(back.bearing).toBeCloseTo(bearing)
  expect(back.near).toBe(Infinity)
})

it('follows screen roll and leaves clearance around the projected lunar disk', () => {
  const cameraRoll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
  const moon = new Vector3(1, 0, -4).normalize()
  expect(readMoonGuide(moon.clone().applyQuaternion(cameraRoll.invert()), 300, 0.02).bearing).toBeCloseTo(180)
  const { near, far } = readMoonGuide(moon, 252, 0.018)
  expect(near).toBeLessThan(63)
  expect(far).toBeGreaterThan(63)
  const { radius } = placeMoonGuide(near, far, 1)!
  expect(radius + 14).toBeLessThanOrEqual(near)
  expect(placeMoonGuide(42, 78, 1)).toEqual({ radius: 63, side: 32 })
  expect(placeMoonGuide(20, 130, 1)).toBeNull()
  expect(placeMoonGuide(Infinity, Infinity, 1)).toEqual({ radius: 63, side: 0 })
  expect(guideOpacity(1.5)).toBe(0)
  expect(guideOpacity(4)).toBeGreaterThan(0)
  expect(guideOpacity(6)).toBe(1)
})

it('stabilizes guide sectors and distinguishes turning the device from dragging the sky', () => {
  expect(directionSector(24, 0)).toBe(0)
  expect(directionSector(31, 0)).toBe(1)
  expect(directionSector(21, 1)).toBe(1)
  expect(directionSector(359, 0)).toBe(0)
  expect(guidanceText(1, false, false, false)).toBe('右上に向けてください')
  expect(guidanceText(5, true, true, false)).toBe('空を少し左下へドラッグしてください')
  expect(guidanceText(2, false, false, true)).toContain('背後')
})

it('wraps north and suppresses the heading around both vertical poles with hysteresis', () => {
  expect(compassHeading(Math.round(359.7))).toBe(0)
  expect(compassHeading(-1)).toBe(359)
  expect(compassUnavailable(86, 100, false)).toBe(false)
  expect(compassUnavailable(87, 100, false)).toBe(true)
  expect(compassUnavailable(86, 100, true)).toBe(true)
  expect(compassUnavailable(84, 100, true)).toBe(false)
  expect(compassUnavailable(-89, 100, false)).toBe(true)
  expect(compassUnavailable(90, null, false)).toBe(true)
})
