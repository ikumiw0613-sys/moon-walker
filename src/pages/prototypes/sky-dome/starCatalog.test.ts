/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { catalogStarColor, decodeStarCatalog } from './starCatalog'
import { DEMO_HORIZON_FROM_EQUATORIAL, equatorialDirection } from './starCoordinates'

it('maps RA hours to the equatorial axes and points the fixed meridian south', () => {
  function direction(ra: number, dec: number) {
    return new Vector3(...equatorialDirection(ra, dec))
  }
  expect(direction(0, 0).distanceTo(new Vector3(0, 0, -1))).toBeLessThan(1e-12)
  expect(direction(6, 0).distanceTo(new Vector3(-1, 0, 0))).toBeLessThan(1e-12)
  expect(direction(24, 0).distanceTo(direction(0, 0))).toBeLessThan(1e-12)
  const north = direction(0, 90).applyQuaternion(DEMO_HORIZON_FROM_EQUATORIAL)
  expect(north.distanceTo(new Vector3(0, Math.SQRT1_2, Math.SQRT1_2))).toBeLessThan(1e-12)
  const south = direction(8.5, 0).applyQuaternion(DEMO_HORIZON_FROM_EQUATORIAL)
  expect(south.distanceTo(new Vector3(0, Math.SQRT1_2, -Math.SQRT1_2))).toBeLessThan(1e-12)
})

it('validates the shipped HYG limits and known patterns', () => {
  const assets = new URL('../../../../public/sky-dome/hyg/', import.meta.url)
  const binary = Uint8Array.from(readFileSync(new URL('hyg-v41-mag8.bin', assets))).buffer
  const names = JSON.parse(readFileSync(new URL('hyg-v41-names.json', assets), 'utf8')) as Record<string, string>
  const ids = new Map(Object.entries(names).map(([id, name]) => [name, Number(id)]))
  const stars = decodeStarCatalog(binary)
  expect(stars.counts).toEqual({ 6: 5070, 7: 15598, 8: 41487 })
  const data = new DataView(binary)
  const directions = new Map<number, Vector3>()
  for (let i = 0; i < stars.counts[6]; i += 1) {
    const id = data.getUint32(8 + i * 20, true)
    expect(id).toBeGreaterThan(0)
    directions.set(id, new Vector3().fromArray(stars.positions, i * 3).normalize())
  }
  function named(name: string) {
    const direction = directions.get(ids.get(name) ?? -1)
    expect(direction, name).toBeDefined()
    return direction!
  }
  const polaris = named('Polaris')
  expect(Math.acos(polaris.y) * 180 / Math.PI).toBeLessThan(0.8)
  expect(named('Alnitak').angleTo(named('Alnilam'))).toBeLessThan(0.027)
  expect(named('Mintaka').angleTo(named('Alnilam'))).toBeLessThan(0.027)
  expect(named('Dubhe').angleTo(named('Merak')) * 180 / Math.PI).toBeCloseTo(5.4, 0)
  expect(named('Alkaid').angleTo(named('Dubhe')) * 180 / Math.PI).toBeGreaterThan(20)
  expect(catalogStarColor(NaN)).toEqual([1, 1, 1])
})
