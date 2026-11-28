import { expect, it } from 'vitest'
import { Points, Raycaster, Vector3 } from 'three'
import { createAtmosphereUniforms } from './skyAtmosphere'
import { createRidge, createSkyLandscape, DEFAULT_LANDSCAPE } from './skyLandscape'

it('generates repeatable, smooth, bounded ridgelines through the 360-degree seam', () => {
  const sample = createRidge(123, 6.4)
  const same = createRidge(123, 6.4)
  expect(sample(0)).toBe(sample(1))
  expect(Math.abs(sample(1 - 0.0001) - sample(0.0001))).toBeLessThan(0.01)
  const profile = Array.from({ length: 768 }, (_, i) => sample(i / 768))
  expect(profile).toEqual(profile.map((_, i) => same(i / 768)))
  expect(Math.min(...profile)).toBeGreaterThan(0)
  expect(Math.max(...profile)).toBeLessThan(6.4)
})

it('blocks rays below the horizon at every azimuth, including the nadir', () => {
  const landscape = createSkyLandscape(createAtmosphereUniforms())
  landscape.update(DEFAULT_LANDSCAPE)
  landscape.group.updateMatrixWorld(true)
  const mountains = landscape.group.children.slice(0, 3)
  const origin = new Vector3()
  for (const altitude of [-0.01, -0.5, -2, -20]) {
    for (let i = 0; i < 360; i += 10) {
      const theta = i * Math.PI / 180
      const direction = new Vector3(Math.sin(theta), altitude, -Math.cos(theta)).normalize()
      const hits = new Raycaster(origin, direction).intersectObjects(mountains)
      expect(hits[0]?.distance).toBeLessThan(100)
    }
  }
  expect(new Raycaster(origin, new Vector3(0, -1, 0)).intersectObjects(mountains)).not.toHaveLength(0)
  const lights = landscape.group.children[3] as Points
  const positions = lights.geometry.getAttribute('position')
  let visible = 0
  let hidden = 0
  for (let index = 0; index < positions.count; index += 1) {
    const location = new Vector3().fromBufferAttribute(positions, index)
    if (Math.abs(Math.atan2(location.x, -location.z)) > 0.26) continue
    const ray = new Raycaster(origin, location.clone().normalize(), 0, location.length())
    if (ray.intersectObjects(mountains).length > 0) hidden += 1
    else visible += 1
  }
  expect(visible).toBeGreaterThan(0)
  expect(hidden).toBeGreaterThan(0)
  landscape.dispose()
})
