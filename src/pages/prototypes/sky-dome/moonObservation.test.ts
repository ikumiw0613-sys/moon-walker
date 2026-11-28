import { Body, Equator, Horizon, Observer } from 'astronomy-engine'
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MOON_SITE, observeMoon, projectedLimbAngle, setDebugMoonLight } from './moonObservation'
import { equatorialDirection } from './starCoordinates'

const CENTER = new Vector3(0, 0, -1)
const scratch = { center: new Vector3(), tangent: new Vector3() }

describe('manual lunar observations', () => {
  it('matches an independent topocentric equatorial-to-horizon calculation for Moon and Sun', () => {
    const observation = observeMoon(DEFAULT_MOON_SITE)!
    const date = new Date(`${DEFAULT_MOON_SITE.utc}Z`)
    const observer = new Observer(35.68, 139.76, 0)
    const moon = Equator(Body.Moon, date, observer, true, false)
    const expected = Horizon(date, observer, moon.ra, moon.dec)
    expect(observation.altitude).toBeCloseTo(expected.altitude, 7)
    expect(observation.azimuth).toBeCloseTo(expected.azimuth, 7)
    expect(observation.distanceKm).toBeGreaterThan(350_000)
    expect(observation.distanceKm).toBeLessThan(410_000)
    expect(MathUtils.radToDeg(observation.angularRadius) * 2).toBeCloseTo(0.55, 1)
    const sun = Equator(Body.Sun, date, observer, true, false)
    const sunAltitude = Horizon(date, observer, sun.ra, sun.dec).altitude
    expect(MathUtils.radToDeg(Math.asin(observation.sunDirection.y))).toBeCloseTo(sunAltitude, 2)
    const moonJ2000 = Equator(Body.Moon, date, observer, false, false)
    const catalogueDirection = new Vector3(...equatorialDirection(moonJ2000.ra, moonJ2000.dec))
    expect(catalogueDirection.applyQuaternion(observation.skyRotation).distanceTo(observation.direction)).toBeLessThan(1e-8)
    expect(observation.lunarNorth.dot(observation.lunarPrime)).toBeCloseTo(0, 10)
    expect(observation.lunarEast.dot(observation.moonToObserver)).toBeCloseTo(0, 10)
  })

  // US Naval Observatory, https://aa.usno.navy.mil/calculated/moon/phases?year=2026
  it.each([
    ['2026-11-09T07:02', 0],
    ['2026-11-17T11:48', 0.5],
    ['2026-11-24T14:53', 1],
    ['2026-12-01T06:08', 0.5],
  ])('agrees with the USNO phase near %s UTC', (utc, fraction) => {
    const observation = observeMoon({ ...DEFAULT_MOON_SITE, utc })!
    expect(Math.abs(observation.fraction - fraction)).toBeLessThan(0.02)
  })

  it('moves the local sky with site and time, independently of the physical lunar pole', () => {
    const tokyo = observeMoon(DEFAULT_MOON_SITE)!
    const other = observeMoon({ ...DEFAULT_MOON_SITE, latitude: '-33', longitude: '-70' })!
    expect(tokyo.altitude).toBeGreaterThan(0)
    expect(other.altitude).toBeLessThan(0)
    expect(tokyo.lunarNorth.clone().applyQuaternion(tokyo.skyRotation.clone().invert())
      .distanceTo(other.lunarNorth.clone().applyQuaternion(other.skyRotation.clone().invert()))).toBeLessThan(1e-8)
    expect(observeMoon({ ...DEFAULT_MOON_SITE, utc: '2026-11-24T02:53' })!.altitude).toBeLessThan(0)
    expect(observeMoon({ ...DEFAULT_MOON_SITE, longitude: '' })).toBeNull()
    expect(observeMoon({ ...DEFAULT_MOON_SITE, latitude: '91' })).toBeNull()
  })
})

describe('bright side projection', () => {
  it('points toward the Sun on screen for an off-center crescent', () => {
    const observation = observeMoon({ utc: '2026-11-12T09:00', latitude: '35', longitude: '90' })!
    const camera = new PerspectiveCamera(60, 1.6, 0.1, 200)
    const target = observation.direction.clone().add(new Vector3(0.07, 0.12, 0))
    camera.lookAt(target)
    camera.rotateZ(MathUtils.degToRad(27))
    camera.updateMatrixWorld()
    const sun = observation.sunDirection.clone().project(camera)
    const disk = observation.direction.clone().project(camera)
    const expected = MathUtils.euclideanModulo(MathUtils.radToDeg(Math.atan2(
      sun.y - disk.y, (sun.x - disk.x) * camera.aspect,
    )), 360)
    const angle = projectedLimbAngle(observation.direction, observation.moonToSun,
      camera.quaternion.clone().invert(), scratch)
    expect(angle).toBeCloseTo(expected, 8)
  })

  it('projects the true tangent and rotates with the camera, without changing phase', () => {
    const light = new Vector3(0.8, 0, 0.6)
    const inverseRoll = new Quaternion().setFromAxisAngle(CENTER, Math.PI / 2)
    expect(projectedLimbAngle(CENTER, light, new Quaternion(), scratch)).toBe(0)
    expect(projectedLimbAngle(CENTER, light, inverseRoll, scratch)).toBeCloseTo(270, 8)
    expect(projectedLimbAngle(CENTER, CENTER, new Quaternion(), scratch)).toBeNull()
    expect(projectedLimbAngle(CENTER, CENTER.clone().negate(), new Quaternion(), scratch)).toBeNull()
  })

  it('gives debug light the specified fraction and disk direction', () => {
    const light = new Vector3()
    setDebugMoonLight(light, 0.25, 90)
    expect(light.length()).toBeCloseTo(1)
    expect(light.z).toBeCloseTo(-0.5)
    expect(light.x).toBeCloseTo(0)
    expect(light.y).toBeGreaterThan(0)
  })
})
