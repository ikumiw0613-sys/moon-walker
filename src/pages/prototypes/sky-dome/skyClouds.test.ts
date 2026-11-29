import { expect, it, vi } from 'vitest'
import { createSkyClouds } from './skyClouds'
import { DEFAULT_MOON_SITE, observeMoon, parseManualObservation } from './moonObservation'

it('keeps a sparse texture on a transparent horizon-fixed layer and reuses it across settings', () => {
  const clouds = createSkyClouds()
  const { mesh } = clouds
  const { uCloudMap, uMoonDirection, uMoonLight } = mesh.material.uniforms
  const map = uCloudMap.value
  const alpha = map.image.data as Uint8Array
  expect(alpha.some(value => value > 100)).toBe(true)
  expect(alpha.filter(value => value > 0).length).toBeLessThan(alpha.length / 2)
  expect(mesh.material.transparent).toBe(true)
  expect(mesh.material.depthWrite).toBe(false)
  expect(mesh.visible).toBe(false)
  const initialVersion = map.version
  clouds.setOpacity(0.24)
  expect(mesh.visible).toBe(true)
  const moon = observeMoon(parseManualObservation(DEFAULT_MOON_SITE)!)
  clouds.setMoon(moon)
  expect(uMoonLight.value).toBeGreaterThan(0)
  expect(uMoonDirection.value.equals(moon.direction)).toBe(true)
  clouds.setMoon({ ...moon, altitude: -1 })
  expect(uMoonLight.value).toBe(0)
  clouds.setOpacity(0)
  expect(mesh.visible).toBe(false)
  expect(uCloudMap.value).toBe(map)
  expect(map.version).toBe(initialVersion)
  const dispose = vi.spyOn(map, 'dispose')
  clouds.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})
