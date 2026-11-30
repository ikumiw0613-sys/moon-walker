/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, Points, Vector3 } from 'three'
import { expect, it } from 'vitest'
import definitions from './constellationDefinitions.json'
import segments from './constellationSegments.json'
import { createConstellationLines, resolveConstellationSegments } from './constellationLines'
import { CONSTELLATION_MODE_SCALE, DEFAULT_CONSTELLATION_SETTINGS } from './constellationSettings'
import { decodeStarCatalog } from './starCatalog'
import { observeMoon } from './moonObservation'

const assets = new URL('../../../../public/sky-dome/hyg/hyg-v41-mag8.bin', import.meta.url)
const binary = Uint8Array.from(readFileSync(assets)).buffer

it('maps all twelve Modern figures to HYG records, including the three Orion belt stars', () => {
  const { ids } = decodeStarCatalog(binary, true)
  expect(ids).not.toBeNull()
  expect(decodeStarCatalog(binary).ids).toBeNull()
  const known = new Set(ids)
  expect(definitions.map(({ id }) => id)).toEqual(Object.keys(segments))
  expect(definitions).toHaveLength(12)
  for (const group of Object.values(segments)) {
    const expected = new Set(group.stars.map(([, id]) => id))
    expect(new Set(group.segments.flat())).toEqual(expected)
    expect([...expected].every(id => known.has(id))).toBe(true)
  }
  const orion = new Map(segments.orion.stars as [number, number][])
  const alnilam = orion.get(26311)
  for (const hip of [26727, 25930]) {
    expect(segments.orion.segments.some(edge => edge.includes(orion.get(hip)!) && edge.includes(alnilam!))).toBe(true)
  }
  expect(() => resolveConstellationSegments([[101, 999]], new Map([[101, 0]]))).toThrow('Unknown HYG constellation endpoint: 999')
})

it('uses one index buffer for visible stars and shares their sky position through date and site changes', () => {
  const { ids, positions, counts } = decodeStarCatalog(binary, true)
  const points = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)))
  const layer = createConstellationLines(points.geometry, ids!)
  points.add(layer.mesh)
  const { geometry } = layer.mesh
  const position = points.geometry.getAttribute('position') as BufferAttribute
  const definition = { ...DEFAULT_CONSTELLATION_SETTINGS, enabled: true, selected: definitions.map(({ id }) => id) }
  layer.update(definition, counts[8], true)
  expect(geometry.getAttribute('position')).toBe(position)
  expect(geometry.drawRange.count).toBe(284)
  expect(layer.mesh.visible).toBe(true)
  expect(layer.mesh.material.depthTest).toBe(true)
  expect(layer.mesh.material.depthWrite).toBe(false)
  expect(layer.mesh.material.uniforms.uOpacity.value).toBeCloseTo(0.55)
  expect(layer.stars.material.uniforms.uCoreBrightness.value).toBeCloseTo(1.9)
  expect(layer.stars.material.uniforms.uHaloStrength.value).toBeCloseTo(0.52)
  expect(layer.stars.material.uniforms.uHaloRadius.value).toBeCloseTo(0.62)
  expect(layer.stars.material.uniforms.uModeScale.value).toBe(CONSTELLATION_MODE_SCALE.viewing.star)

  // Moon proximity attenuation applies to constellation star boost when the Moon is visible.
  layer.setMoon(new Vector3(0, 0.5, 0.866))
  expect(layer.stars.material.uniforms.uMoonActive.value).toBe(1)
  layer.update({ ...definition, artMoonAttenuation: false }, counts[8], true)
  expect(layer.stars.material.uniforms.uMoonActive.value).toBe(0)
  layer.update({ ...definition, artMoonAttenuation: true }, counts[8], true)
  expect(layer.stars.material.uniforms.uMoonActive.value).toBe(1)
  layer.setMoon(null)
  expect(layer.stars.material.uniforms.uMoonActive.value).toBe(0)

  // Search mode scales down star highlight to 50% and softens constellation lines.
  layer.update(definition, counts[8], false)
  expect(layer.stars.material.uniforms.uModeScale.value).toBe(CONSTELLATION_MODE_SCALE.search.star)
  expect(layer.mesh.material.uniforms.uOpacity.value).toBeCloseTo(0.55 * CONSTELLATION_MODE_SCALE.search.line)

  // Shared stars across multiple constellations are deduplicated in the star glow index buffer.
  const uniqueExpected = new Set(Object.values(segments).flatMap(({ stars }) => stars.map(([, id]) => id)))
  expect(layer.stars.geometry.drawRange.count).toBe(uniqueExpected.size)
  layer.update(definition, counts[8], true)
  const activeIndex = geometry.index!.array.subarray(0, geometry.drawRange.count)
  for (let i = 0; i < activeIndex.length; i += 2) {
    const a = new Vector3().fromBufferAttribute(position, activeIndex[i])
    const b = new Vector3().fromBufferAttribute(position, activeIndex[i + 1])
    // Local chord, including edges near RA 0h. It remains behind the moon disk at radius 84.
    expect(a.clone().lerp(b, 0.5).length()).toBeGreaterThan(84)
  }
  for (const conditions of [
    { date: new Date('2026-01-20T10:00:00Z'), latitude: 35.68, longitude: 139.76, altitudeMeters: 0 },
    { date: new Date('2026-07-20T10:00:00Z'), latitude: -33.86, longitude: 151.20, altitudeMeters: 0 },
  ]) {
    points.quaternion.copy(observeMoon(conditions).skyRotation)
    const endpoint = new Vector3().fromBufferAttribute(position, activeIndex[0])
    const expected = points.localToWorld(endpoint.clone())
    expect(layer.mesh.localToWorld(endpoint).distanceTo(expected)).toBeLessThan(1e-10)
  }

  const cassiopeia = { ...definition, selected: ['cassiopeia'] }
  layer.update(cassiopeia, counts[6])
  expect(geometry.drawRange.count).toBe(8)
  expect(layer.stars.geometry.getAttribute('position')).toBe(position)
  expect(layer.stars.geometry.drawRange.count).toBe(5)
  expect(layer.stars.visible).toBe(true)
  expect(layer.stars.material.depthTest).toBe(true)
  expect(layer.stars.material.depthWrite).toBe(false)
  layer.update({ ...cassiopeia, opacity: 0, haloStrength: 0.3 }, counts[6])
  expect(layer.mesh.visible).toBe(true)
  expect(layer.stars.visible).toBe(true)
  layer.update({ ...cassiopeia, starHighlight: false }, counts[6])
  expect(layer.mesh.visible).toBe(true)
  expect(layer.stars.visible).toBe(false)
  layer.update({ ...cassiopeia, coreBrightness: 1, haloStrength: 0 }, counts[6])
  expect(layer.mesh.visible).toBe(true)
  expect(layer.stars.visible).toBe(false)
  layer.update(cassiopeia, 1)
  expect(layer.mesh.visible).toBe(false)
  expect(layer.stars.visible).toBe(false)
  layer.update({ ...definition, selected: [] }, counts[8])
  expect(geometry.drawRange.count).toBe(0)
  expect(layer.stars.geometry.drawRange.count).toBe(0)
  layer.update({ ...definition, enabled: false }, counts[8])
  expect(layer.mesh.visible).toBe(false)

  let disposed = false
  let starsDisposed = false
  geometry.addEventListener('dispose', () => { disposed = true })
  layer.stars.geometry.addEventListener('dispose', () => { starsDisposed = true })
  layer.dispose()
  expect(disposed).toBe(true)
  expect(starsDisposed).toBe(true)
  expect(points.children).toHaveLength(0)
  expect(points.geometry.getAttribute('position')).toBe(position)
})
