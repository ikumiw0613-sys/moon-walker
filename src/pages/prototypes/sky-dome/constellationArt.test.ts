/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, NoColorSpace, Points, Texture, TextureLoader, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import artDefinitions from './constellationArtDefinitions.json'
import {
  ART_DOME_RADIUS,
  ART_HUD_INNER_DEG,
  ART_HUD_MIN_FACTOR,
  ART_HUD_OUTER_DEG,
  ART_MOON_INNER_DEG,
  ART_MOON_MIN_FACTOR,
  ART_MOON_OUTER_DEG,
  computeEffectiveArtLayers,
  computeHudReticleFactor,
  computeMoonProximityFactor,
  createConstellationArt,
  validateConstellationArtCatalog,
  validateConstellationArtMetadata,
} from './constellationArt'
import { CONSTELLATION_ART_IDS, DEFAULT_CONSTELLATION_SETTINGS } from './constellationSettings'
import { observeMoon } from './moonObservation'
import { decodeStarCatalog } from './starCatalog'

const catalogUrl = new URL('../../../../public/sky-dome/hyg/hyg-v41-mag8.bin', import.meta.url)
const binary = Uint8Array.from(readFileSync(catalogUrl)).buffer
const MOON_DOME_RADIUS = 84

afterEach(() => {
  vi.restoreAllMocks()
})

describe('constellation layered line-art silhouettes', () => {
  it('validates all 12 3-layer WebP assets and rejects unknown IDs or incomplete metadata', () => {
    const validated = validateConstellationArtCatalog(artDefinitions)
    expect(Object.keys(validated)).toEqual([
      'leo', 'ursa-major', 'virgo',
      'lyra', 'cygnus', 'scorpius',
      'cassiopeia', 'pegasus', 'andromeda',
      'orion', 'taurus', 'gemini',
    ])
    for (const [id, entry] of Object.entries(validated)) {
      const assetPath = new URL(`../../../../public/sky-dome/${entry.asset}`, import.meta.url)
      const bytes = readFileSync(assetPath)
      // Verify WebP RIFF container magic bytes
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
      expect(bytes.byteLength).toBeGreaterThan(5000)
      expect(entry.size).toBe(1024)
      expect(CONSTELLATION_ART_IDS).toContain(id)
    }

    expect(() => validateConstellationArtMetadata('unknown-constellation', artDefinitions.orion))
      .toThrow('Unknown constellation art ID: unknown-constellation')
    expect(() => validateConstellationArtMetadata('orion', null))
      .toThrow('Missing constellation art metadata for: orion')
    expect(() => validateConstellationArtMetadata('orion', { ...artDefinitions.orion, asset: '' }))
      .toThrow('Missing constellation art asset path for: orion')
    expect(() => validateConstellationArtMetadata('orion', { ...artDefinitions.orion, padding: undefined }))
      .toThrow('Missing or invalid constellation art metadata "padding" for: orion')
    expect(() => validateConstellationArtMetadata('orion', { ...artDefinitions.orion, scale: 0 }))
      .toThrow('Non-positive constellation art dimensions for: orion')
  })

  it('places spherical art patches behind the Moon disk, loads linear channel masks, and follows date, site, and camera orientation', async () => {
    const { ids, positions } = decodeStarCatalog(binary, true)
    const points = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)))
    const requestRender = vi.fn()
    const loadedTextures: Texture<HTMLImageElement>[] = []
    vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => {
      const texture = new Texture<HTMLImageElement>()
      loadedTextures.push(texture)
      return texture
    })

    const layer = createConstellationArt(points.geometry, ids!, 2048, requestRender)
    points.add(layer.group)

    // Verify all vertices sit strictly on ART_DOME_RADIUS behind the Moon (84), use depth testing, and compute bounding spheres for frustum culling.
    expect(layer.slots.size).toBe(12)
    for (const slot of layer.slots.values()) {
      expect(slot.mesh.renderOrder).toBeLessThan(-0.5)
      expect(slot.mesh.frustumCulled).toBe(true)
      expect(slot.mesh.geometry.boundingSphere).not.toBeNull()
      expect(slot.mesh.material.depthTest).toBe(true)
      expect(slot.mesh.material.depthWrite).toBe(false)
      expect(slot.mesh.material.fragmentShader).toContain('if (dir.y <= 0.0) discard;')
      const pos = slot.mesh.geometry.getAttribute('position') as BufferAttribute
      const v = new Vector3()
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
        expect(v.length()).toBeCloseTo(ART_DOME_RADIUS, 4)
        expect(v.length()).toBeGreaterThan(MOON_DOME_RADIUS)
      }
    }

    // Follows skyRotation across different dates & locations (same parent transform as stars).
    const orionMesh = layer.slots.get('orion')!.mesh
    const sampleLocal = new Vector3().fromBufferAttribute(orionMesh.geometry.getAttribute('position') as BufferAttribute, 0)
    for (const conditions of [
      { date: new Date('2026-01-18T16:30:00Z'), latitude: 35.68, longitude: 139.76, altitudeMeters: 0 },
      { date: new Date('2026-07-20T10:00:00Z'), latitude: -33.86, longitude: 151.20, altitudeMeters: 0 },
    ]) {
      points.quaternion.copy(observeMoon(conditions).skyRotation)
      points.updateMatrixWorld(true)
      const expectedWorld = points.localToWorld(sampleLocal.clone())
      expect(orionMesh.localToWorld(sampleLocal.clone()).distanceTo(expectedWorld)).toBeLessThan(1e-10)
    }

    // Standalone art display works even when constellation lines are OFF, and respects unlocked list.
    layer.update({
      ...DEFAULT_CONSTELLATION_SETTINGS,
      enabled: false,
      artEnabled: true,
      artSelected: ['orion', 'leo'],
      artUnlocked: ['orion'],
    }, false, true)
    await Promise.resolve()
    await Promise.resolve()

    expect(layer.group.visible).toBe(true)
    expect(layer.slots.get('orion')!.mesh.visible).toBe(true)
    expect(layer.slots.get('leo')!.mesh.visible).toBe(false)
    expect(layer.slots.get('cassiopeia')!.mesh.visible).toBe(false)
    expect(loadedTextures[0]?.colorSpace).toBe(NoColorSpace)
    expect(requestRender).toHaveBeenCalled()

    // Camera forward updates (shared path for both Drag Mode and Sensor Mode).
    const forward = new Vector3(0.3, 0.4, -0.866).normalize()
    layer.setCameraForward(forward)
    expect(layer.sharedUniforms.uCameraForward.value.distanceTo(forward)).toBeLessThan(1e-10)

    // Individual toggle and global OFF.
    layer.update({
      ...DEFAULT_CONSTELLATION_SETTINGS,
      artEnabled: true,
      artSelected: ['leo'],
      artUnlocked: CONSTELLATION_ART_IDS,
    }, true, false)
    await Promise.resolve()
    await Promise.resolve()
    expect(layer.slots.get('orion')!.mesh.visible).toBe(false)
    expect(layer.slots.get('leo')!.mesh.visible).toBe(true)

    layer.update({ ...DEFAULT_CONSTELLATION_SETTINGS, artEnabled: false }, true, false)
    expect(layer.group.visible).toBe(false)

    layer.dispose()
    expect(points.children).toHaveLength(0)
  })

  it('controls outline, fill, and glow layers independently and attenuates across modes, moon, and HUD', () => {
    const { ids, positions } = decodeStarCatalog(binary, true)
    const points = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)))
    vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture())

    const layer = createConstellationArt(points.geometry, ids!, 2048, vi.fn())
    const active = { ...DEFAULT_CONSTELLATION_SETTINGS, artEnabled: true }

    // Search mode vs Viewing mode across all 3 layers.
    const searchLayers = computeEffectiveArtLayers(active, false)
    const viewingLayers = computeEffectiveArtLayers(active, true)
    expect(searchLayers.outline).toBeCloseTo(active.artOutlineOpacity * active.artSearchFactor)
    expect(searchLayers.fill).toBeCloseTo(active.artFillOpacity * active.artSearchFactor)
    expect(searchLayers.glow).toBeCloseTo(active.artGlowStrength * active.artSearchFactor)
    expect(viewingLayers.outline).toBeCloseTo(active.artOutlineOpacity * active.artViewingFactor)
    expect(viewingLayers.fill).toBeCloseTo(active.artFillOpacity * active.artViewingFactor)
    expect(viewingLayers.glow).toBeCloseTo(active.artGlowStrength * active.artViewingFactor)
    expect(searchLayers.outline).toBeLessThan(viewingLayers.outline)

    layer.update(active, false, true)
    expect(layer.sharedUniforms.uOutlineOpacity.value).toBeCloseTo(searchLayers.outline)
    expect(layer.sharedUniforms.uFillOpacity.value).toBeCloseTo(searchLayers.fill)
    expect(layer.sharedUniforms.uGlowStrength.value).toBeCloseTo(searchLayers.glow)
    expect(layer.sharedUniforms.uHudAttenuation.value).toBe(1)

    // Individual layer toggles (e.g., outline only, fill OFF, glow OFF).
    layer.update({ ...active, artFillEnabled: false, artGlowEnabled: false }, true, false)
    expect(layer.sharedUniforms.uOutlineOpacity.value).toBeCloseTo(viewingLayers.outline)
    expect(layer.sharedUniforms.uFillOpacity.value).toBe(0)
    expect(layer.sharedUniforms.uGlowStrength.value).toBe(0)
    expect(layer.sharedUniforms.uHudAttenuation.value).toBe(0)

    // All three layers disabled hides the art group cleanly.
    layer.update({
      ...active,
      artOutlineEnabled: false,
      artFillEnabled: false,
      artGlowEnabled: false,
    }, true, false)
    expect(layer.group.visible).toBe(false)

    // Moon proximity attenuation toggle and smooth curve.
    layer.setMoon(new Vector3(0, 0.5, 0.866))
    expect(layer.sharedUniforms.uMoonActive.value).toBe(1)
    layer.update({ ...active, artMoonAttenuation: false }, true, false)
    expect(layer.sharedUniforms.uMoonActive.value).toBe(0)
    layer.update({ ...active, artMoonAttenuation: true }, true, false)
    expect(layer.sharedUniforms.uMoonActive.value).toBe(1)
    layer.setMoon(null)
    expect(layer.sharedUniforms.uMoonActive.value).toBe(0)

    expect(computeMoonProximityFactor(ART_MOON_INNER_DEG, true)).toBeCloseTo(ART_MOON_MIN_FACTOR)
    expect(computeMoonProximityFactor(ART_MOON_OUTER_DEG, true)).toBeCloseTo(1)
    expect(computeMoonProximityFactor((ART_MOON_INNER_DEG + ART_MOON_OUTER_DEG) / 2, true))
      .toBeCloseTo((ART_MOON_MIN_FACTOR + 1) / 2)
    expect(computeMoonProximityFactor(0, false)).toBe(1)

    expect(computeHudReticleFactor(ART_HUD_INNER_DEG, true)).toBeCloseTo(ART_HUD_MIN_FACTOR)
    expect(computeHudReticleFactor(ART_HUD_OUTER_DEG, true)).toBeCloseTo(1)
    expect(computeHudReticleFactor(0, false)).toBe(1)

    layer.dispose()
  })

  it('reports texture load failures without crashing and recovers via retryFailed', async () => {
    const { ids, positions } = decodeStarCatalog(binary, true)
    const points = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)))
    const requestRender = vi.fn()
    const onStatusChange = vi.fn()
    let fail = true
    const loadSpy = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => {
      if (fail) throw new Error('Network offline')
      return new Texture<HTMLImageElement>()
    })

    const layer = createConstellationArt(points.geometry, ids!, 2048, requestRender, onStatusChange)
    layer.update({
      ...DEFAULT_CONSTELLATION_SETTINGS,
      artEnabled: true,
      artSelected: ['orion'],
      artUnlocked: ['orion'],
    }, true, false)
    await Promise.resolve()
    await Promise.resolve()

    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(layer.slots.get('orion')!.status).toBe('failed')
    expect(layer.slots.get('orion')!.mesh.visible).toBe(false)
    expect(onStatusChange).toHaveBeenLastCalledWith(true)

    fail = false
    layer.retryFailed()
    await Promise.resolve()
    await Promise.resolve()

    expect(loadSpy).toHaveBeenCalledTimes(2)
    expect(layer.slots.get('orion')!.status).toBe('ready')
    expect(layer.slots.get('orion')!.mesh.visible).toBe(true)
    expect(onStatusChange).toHaveBeenLastCalledWith(false)
    expect(requestRender).toHaveBeenCalled()
    layer.dispose()
  })
})
