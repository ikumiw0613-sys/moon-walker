// @vitest-environment jsdom
import { BackSide, Points, Raycaster, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { createSkyPanorama, DEFAULT_PANORAMA_SETTINGS } from './skyPanorama'
import { createAtmosphereUniforms } from './skyAtmosphere'
import { DEMO_HORIZON_FROM_EQUATORIAL, equatorialDirection } from './starCoordinates'

afterEach(() => vi.restoreAllMocks())

const supported = { maxTextureSize: 4096, getMaxAnisotropy: () => 16 }

function textureAt(width: number) {
  return new Texture(new Image(width, width / 2))
}

it('keeps showing Points during load and combines or hides them according to the selected mode', async () => {
  const texture = textureAt(1024)
  const dispose = vi.spyOn(texture, 'dispose')
  const load = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockResolvedValue(texture)
  const points = new Points()
  const status = vi.fn()
  const render = vi.fn()
  const layer = createSkyPanorama(points, supported, status, render, createAtmosphereUniforms())
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'texture' })
  expect(status).toHaveBeenLastCalledWith('loading')
  expect(points.visible).toBe(true)
  expect(layer.mesh.visible).toBe(false)
  await Promise.resolve()
  expect(status).toHaveBeenLastCalledWith('ready')
  expect(points.visible).toBe(false)
  expect(layer.mesh.visible).toBe(true)
  expect(texture.colorSpace).toBe(SRGBColorSpace)
  expect(texture.anisotropy).toBe(8)
  expect(render).toHaveBeenCalled()

  layer.update(DEFAULT_PANORAMA_SETTINGS)
  expect(points.visible).toBe(true)
  expect(layer.mesh.visible).toBe(true)
  expect(load).toHaveBeenCalledTimes(1)
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'points' })
  expect(layer.mesh.visible).toBe(false)
  expect(dispose).toHaveBeenCalledOnce()
  layer.dispose()
})

it('falls back to Points for a size over the limit or a failed load and allows retry', async () => {
  const load = vi.spyOn(TextureLoader.prototype, 'loadAsync')
    .mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(textureAt(1024))
  const points = new Points()
  const status = vi.fn()
  const layer = createSkyPanorama(points, { ...supported, maxTextureSize: 2048 }, status, vi.fn(), createAtmosphereUniforms())
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'texture', resolution: 4096 })
  expect(status).toHaveBeenLastCalledWith('unsupported')
  expect(load).not.toHaveBeenCalled()
  expect(points.visible).toBe(true)
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'texture' })
  await Promise.resolve()
  expect(status).toHaveBeenLastCalledWith('failed')
  expect(points.visible).toBe(true)
  layer.retry()
  await Promise.resolve()
  expect(status).toHaveBeenLastCalledWith('ready')
  expect(points.visible).toBe(false)
  layer.dispose()
})

it('disposes late textures after resolution changes and unmount', async () => {
  type ResolveTexture = (texture: ReturnType<typeof textureAt>) => void
  const pending: ResolveTexture[] = []
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(() => new Promise(resolve => pending.push(resolve)))
  const layer = createSkyPanorama(new Points(), supported, vi.fn(), vi.fn(), createAtmosphereUniforms())
  layer.update(DEFAULT_PANORAMA_SETTINGS)
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, resolution: 4096 })
  const stale = textureAt(1024)
  const disposeStale = vi.spyOn(stale, 'dispose')
  pending[0](stale)
  await Promise.resolve()
  expect(disposeStale).toHaveBeenCalledOnce()
  expect(layer.mesh.visible).toBe(false)

  const geometry = vi.spyOn(layer.mesh.geometry, 'dispose')
  const material = vi.spyOn(layer.mesh.material, 'dispose')
  layer.dispose()
  const late = textureAt(4096)
  const disposeLate = vi.spyOn(late, 'dispose')
  pending[1](late)
  await Promise.resolve()
  expect(disposeLate).toHaveBeenCalledOnce()
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
})

it('shows the interior without mirroring the galactic axes', () => {
  const layer = createSkyPanorama(new Points(), supported, vi.fn(), vi.fn(), createAtmosphereUniforms())
  const { mesh } = layer
  mesh.updateMatrixWorld()
  function uvAt(localDirection: Vector3) {
    const direction = localDirection.normalize().transformDirection(mesh.matrixWorld)
    return new Raycaster(new Vector3(), direction).intersectObject(mesh)[0].uv!
  }
  expect(mesh.material.side).toBe(BackSide)
  expect(mesh.material.depthWrite).toBe(false)
  expect(uvAt(new Vector3(1, 0, 0)).x).toBeCloseTo(0.5)
  // Longitude increases to the left of the source image, and latitude increases upwards.
  expect(uvAt(new Vector3(1, 0, -1)).x).toBeCloseTo(0.375)
  expect(uvAt(new Vector3(1, 0, 1)).x).toBeCloseTo(0.625)
  expect(uvAt(new Vector3(1, 1, 0)).y).toBeCloseTo(0.75)
  layer.dispose()
})

it('switches the airlight without allocating or reloading a texture', async () => {
  const load = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockResolvedValue(textureAt(2048))
  const atmosphere = createAtmosphereUniforms()
  const points = new Points()
  const layer = createSkyPanorama(points, supported, vi.fn(), vi.fn(), atmosphere)
  const geometry = layer.mesh.geometry
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, resolution: 2048, mode: 'texture' })
  await Promise.resolve()
  expect(load).toHaveBeenCalledWith(expect.stringContaining('milky-way-2048.webp'))
  expect(points.visible).toBe(false)

  atmosphere.uAtmosphereEnabled.value = true
  layer.refreshAtmosphere()
  expect(points.visible).toBe(false)
  expect(layer.mesh.geometry).toBe(geometry)
  expect(load).toHaveBeenCalledOnce()
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'points' })
  expect(points.visible).toBe(true)
  expect(layer.mesh.visible).toBe(true)
  expect(layer.mesh.material.uniforms.uPanoramaVisible.value).toBe(false)
  atmosphere.uAtmosphereEnabled.value = false
  layer.refreshAtmosphere()
  expect(layer.mesh.visible).toBe(false)
  layer.dispose()
})
it('keeps east, north and the central meridian aligned with the catalog', () => {
  const layer = createSkyPanorama(new Points(), supported, vi.fn(), vi.fn(), createAtmosphereUniforms())
  layer.update({ ...DEFAULT_PANORAMA_SETTINGS, mode: 'points', source: 'equatorial' })
  layer.mesh.updateMatrixWorld(true)
  for (const [ra, dec] of [[0, 0], [3, 0], [0, 45], [21, -45]]) {
    const ray = new Vector3(...equatorialDirection(ra, dec)).applyQuaternion(DEMO_HORIZON_FROM_EQUATORIAL)
    const uv = new Raycaster(new Vector3(), ray).intersectObject(layer.mesh)[0].uv!
    expect(uv.x).toBeCloseTo((1.5 - ra / 24) % 1)
    expect(uv.y).toBeCloseTo(0.5 + dec / 180)
  }
  layer.dispose()
})
