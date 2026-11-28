import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { getMoonDeviceState } from '../../../features/moon-guide/moonDeviceNavigation'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'
import { createSkySensor, readSkyOrientation, sensorQuaternion } from './skySensor'

function sample(alpha: number, beta = 90, gamma = 0): RawOrientationEvent {
  return { alpha, beta, gamma, absolute: false, eventType: 'deviceorientation', receivedAt: 0,
    webkitCompassHeading: 120, webkitCompassAccuracy: 10 }
}

function read(pose: Quaternion) {
  return readSkyOrientation(pose, new Vector3(), new Vector3(), new Vector3(), new Vector3())
}

describe('sensor camera coordinates', () => {
  it.each([0, 90, 180, 270])('looks along bearing %s° for an upright device', azimuth => {
    const angles = read(sensorQuaternion(sample((360 - azimuth) % 360), 0, 0)!)
    expect(angles.azimuth).toBeCloseTo(azimuth, 8)
    expect(angles.altitude).toBeCloseTo(0, 8)
    expect(angles.roll).toBeCloseTo(0, 8)
  })

  it('matches the AR Moon direction in device coordinates with a single shared north correction', () => {
    const input = sample(25, 110, -24)
    const moon = { azimuth: 312, altitude: 20, isAboveHorizon: true }
    const ar = getMoonDeviceState(input, -18, moon, 120)
    const enu = ar.moonWorld!
    const local = new Vector3(-enu.x, enu.z, enu.y).applyQuaternion(sensorQuaternion(input, -18, 0)!.invert())
    expect(local.distanceTo(new Vector3(ar.moonInDevice!.x, ar.moonInDevice!.y, ar.moonInDevice!.z))).toBeLessThan(1e-10)
  })

  it('keeps the viewing direction when the screen rotates, and changes its up axis', () => {
    const portrait = sensorQuaternion(sample(0, 115), 0, 0)!
    const landscape = sensorQuaternion(sample(0, 115), 0, 90)!
    const a = read(portrait)
    const b = read(landscape)
    expect(a.altitude).toBeCloseTo(25, 8)
    expect(b.azimuth).toBeCloseTo(a.azimuth!, 8)
    expect(b.altitude).toBeCloseTo(a.altitude, 8)
    expect(b.roll).toBeCloseTo(-90, 8)
  })

  it('stays finite at the zenith and continuous across 360°', () => {
    const zenith = sensorQuaternion(sample(217, 180), 0, -90)!
    expect(read(zenith)).toMatchObject({ azimuth: null, roll: null })
    expect(read(zenith).altitude).toBeCloseTo(90, 5)
    expect(zenith.length()).toBeCloseTo(1, 10)
    const left = sensorQuaternion(sample(359), 0, 0)!
    const right = sensorQuaternion(sample(1), 0, 0)!
    expect(left.angleTo(right)).toBeCloseTo(2 * Math.PI / 180, 8)
    expect(sensorQuaternion({ ...sample(0), gamma: null }, 0, 0)).toBeNull()
  })
})

it('smooths by elapsed time, preserves the last pose when suspended and eases in without an alignment offset', () => {
  function run(step: number) {
    const controller = createSkySensor()
    const pose = sensorQuaternion(sample(270), 0, 0)!
    controller.configure({ enabled: true, screenAngle: 0, smoothingMs: 55, northCorrection: 5, absoluteCalibration: false })
    controller.setSample(sample(0))
    controller.advance(0, pose)
    expect(read(pose).azimuth).toBeGreaterThan(50)
    for (let at = step; at <= 320; at += step) controller.advance(at, pose)
    const halfway = pose.clone()
    for (let at = 340; at <= 900; at += 20) controller.advance(at, pose)
    expect(controller.northCorrection).toBe(5)
    expect(pose.angleTo(sensorQuaternion(sample(0), 5, 0)!)).toBeLessThan(0.001)
    controller.setSample(null)
    const before = pose.clone()
    expect(controller.advance(1000, pose)).toBe(false)
    expect(pose.equals(before)).toBe(true)
    controller.setSample({ ...sample(0), absolute: true, webkitCompassHeading: undefined })
    controller.advance(1100, pose)
    expect(controller.northCorrection).toBeNull()
    return halfway
  }
  expect(run(16).angleTo(run(32))).toBeLessThan(0.006)

  const controller = createSkySensor()
  const reference = sensorQuaternion(sample(0), 0, 0)!
  const pose = reference.clone()
  controller.configure({ enabled: true, screenAngle: 0, smoothingMs: 55, northCorrection: null, absoluteCalibration: false })
  controller.setSample(sample(0))
  controller.advance(0, pose)
  controller.advance(400, pose)
  for (let i = 1; i <= 32; i += 1) {
    controller.setSample(sample(i % 2 ? 359 : 1))
    controller.advance(400 + i * 16, pose)
    if (i > 10) expect(pose.angleTo(reference)).toBeLessThan(0.18 * Math.PI / 180)
  }
  controller.setSample(sample(330))
  for (let i = 1; i <= 8; i += 1) controller.advance(912 + i * 16, pose)
  const moved = sensorQuaternion(sample(330), 0, 0)!
  expect(pose.angleTo(moved)).toBeLessThan(3.2 * Math.PI / 180)
})
