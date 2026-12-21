import { expect, it } from 'vitest'
import { Mesh, Points, Raycaster, Vector3 } from 'three'
import { createAtmosphereUniforms } from './skyAtmosphere'
import { createOceanLandscape, createRidge, createSkyLandscape, DEFAULT_LANDSCAPE } from './skyLandscape'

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

it('places the ocean surface below the horizon at every azimuth and disposes its resources', () => {
  const ocean = createOceanLandscape(createAtmosphereUniforms())
  const origin = new Vector3()
  for (let degrees = 0; degrees < 360; degrees += 15) {
    const theta = degrees * Math.PI / 180
    for (const altitude of [-0.01, -0.5, -5, 0.01, 0.5]) {
      const direction = new Vector3(Math.sin(theta), altitude, -Math.cos(theta)).normalize()
      const hits = new Raycaster(origin, direction).intersectObject(ocean.mesh, false)
      expect(hits.length > 0).toBe(altitude < 0)
    }
  }
  const rocks = ocean.mesh.children[0] as Mesh
  expect(rocks).toBeInstanceOf(Mesh)
  // Coastal rocks rise naturally above the horizon at their outcrop azimuths.
  const rockRay = new Vector3(Math.sin(224 * Math.PI / 180), 0.03, -Math.cos(224 * Math.PI / 180)).normalize()
  expect(new Raycaster(origin, rockRay).intersectObject(rocks, false).length).toBeGreaterThan(0)
  expect(new Raycaster(origin, new Vector3(0, -1, 0)).intersectObject(ocean.mesh, false)).not.toHaveLength(0)
  ocean.update({ ...DEFAULT_LANDSCAPE, terrain: false })
  expect(ocean.mesh.visible).toBe(false)
  const disposed: string[] = []
  ocean.mesh.geometry.addEventListener('dispose', () => disposed.push('geometry'))
  ocean.mesh.material.addEventListener('dispose', () => disposed.push('material'))
  rocks.geometry.addEventListener('dispose', () => disposed.push('rocksGeometry'))
  ;(rocks.material as { addEventListener: (type: string, fn: () => void) => void })
    .addEventListener('dispose', () => disposed.push('rocksMaterial'))
  ocean.dispose()
  expect(disposed).toEqual(['geometry', 'material', 'rocksGeometry', 'rocksMaterial'])
})

it('uses the lunar bearing and altitude for moonlight and scales it with illumination', () => {
  const ocean = createOceanLandscape(createAtmosphereUniforms())
  const light = ocean.mesh.material.uniforms.uMoonlight.value
  const moon = { azimuth: 90, altitude: 30, fraction: 1 }
  ocean.setMoon(moon)
  expect(light.x).toBeCloseTo(-1)
  expect(light.y).toBeCloseTo(0)
  expect(light.z).toBeCloseTo(0.5)
  const full = light.w
  ocean.setMoon({ ...moon, azimuth: 270, altitude: 60, fraction: 0.5 })
  expect(light.x).toBeCloseTo(1)
  expect(light.z).toBeCloseTo(Math.sqrt(3) / 2)
  const quarter = light.w
  ocean.setMoon({ ...moon, fraction: 0.1 })
  expect(light.w).toBeGreaterThan(0)
  expect(light.w).toBeLessThan(quarter)
  expect(quarter).toBeLessThan(full)
  for (const invisible of [null, { ...moon, altitude: -0.01 }, { ...moon, altitude: 0 }, { ...moon, fraction: 0 }]) {
    ocean.setMoon(invisible)
    expect(light.w).toBe(0)
  }
  ocean.dispose()
})
