import { BufferAttribute, BufferGeometry, Color, MathUtils, PerspectiveCamera, Points, Scene, WebGLRenderer } from 'three'
import { createPlaceholderStarData } from './starData'
import { createStarMaterial } from './starMaterial'
import type { StarAppearance } from './starMaterial'
import { DOME_RADIUS } from './starPositions'
import { createAtmosphereUniforms, updateAtmosphereUniforms } from './skyAtmosphere'
import type { SkyAtmosphereSettings } from './skyAtmosphere'
import { createSkyPanorama } from './skyPanorama'
import type { PanoramaStatus } from './skyPanorama'
import { createSkyLandscape, DEFAULT_LANDSCAPE } from './skyLandscape'
import type { LandscapeSettings } from './skyLandscape'
import { loadStarCatalog } from './starCatalog'
import type { CatalogStatus, MagnitudeLimit } from './starCatalog'
import { DEMO_HORIZON_FROM_EQUATORIAL } from './starCoordinates'
import { createSkyMoon } from './skyMoon'
import type { MoonTextureStatus } from './skyMoon'
import type { MoonAppearance, MoonObservation } from './moonObservation'

export const INITIAL_FOV = 60
export const INITIAL_PITCH = 12
export const MIN_FOV = 35
export const MIN_MOON_FOV = 8
export const MAX_FOV = 90
const MAX_PIXEL_RATIO = 2
const FPS_SAMPLE_MS = 400
const BACKGROUND = 0x070b16

function starGeometry(data: Pick<ReturnType<typeof createPlaceholderStarData>, 'positions' | 'brightness' | 'size' | 'linearColors'>) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3))
  geometry.setAttribute('aBrightness', new BufferAttribute(data.brightness, 1))
  geometry.setAttribute('aSize', new BufferAttribute(data.size, 1))
  geometry.setAttribute('aStarColor', new BufferAttribute(data.linearColors, 3))
  return geometry
}

export type SkyDomeReadout = {
  fps: number | null
  points: number
  fov: number
  yaw: number
  pitch: number
  moonLimbAngle: number | null
}

export function createSkyDome(surface: HTMLDivElement, onRender: (readout: SkyDomeReadout) => void,
  onContextChange: (lost: boolean) => void, onPanoramaStatus: (status: PanoramaStatus) => void,
  onMoonStatus: (status: MoonTextureStatus) => void) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (!context) return null

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, context })
  } catch {
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }

  const scene = new Scene()
  scene.background = new Color(BACKGROUND)
  const camera = new PerspectiveCamera(INITIAL_FOV, 1, 0.1, DOME_RADIUS * 2)
  camera.rotation.order = 'YXZ'
  camera.rotation.x = MathUtils.degToRad(INITIAL_PITCH)
  const stars = createPlaceholderStarData()
  const geometry = starGeometry(stars)
  const atmosphere = createAtmosphereUniforms()
  const { material, uniforms } = createStarMaterial(atmosphere)
  const points = new Points(geometry, material)
  const { maxTextureSize } = renderer.capabilities
  const panorama = createSkyPanorama(points, renderer.capabilities, onPanoramaStatus, requestRender, atmosphere)
  const landscape = createSkyLandscape(atmosphere)
  landscape.update(DEFAULT_LANDSCAPE)
  panorama.setLandscapeVisible(DEFAULT_LANDSCAPE.terrain)
  const moon = createSkyMoon(maxTextureSize, onMoonStatus, requestRender)
  scene.add(panorama.mesh, points, landscape.group, moon.mesh)
  surface.append(canvas)

  const listeners = new AbortController()
  let catalog: { geometry: BufferGeometry; counts: Record<MagnitudeLimit, number> } | null = null
  let catalogLimit: MagnitudeLimit | null = null
  let onCatalogStatus: (status: CatalogStatus) => void = () => {}
  let catalogLoading = false
  let skyRotation = DEMO_HORIZON_FROM_EQUATORIAL
  let moonObservation: MoonObservation | null = null
  let moonEnabled = false

  function applyCatalog() {
    if (catalogLimit === null || !catalog) return
    points.geometry = catalog.geometry
    points.geometry.setDrawRange(0, catalog.counts[catalogLimit])
    points.quaternion.copy(skyRotation)
    panorama.setPointsAvailable(true)
    onCatalogStatus('ready')
  }

  function setCatalog(limit: MagnitudeLimit | null, onStatus: (status: CatalogStatus) => void) {
    catalogLimit = limit
    onCatalogStatus = onStatus
    if (limit === null) {
      points.geometry = geometry
      points.quaternion.identity()
      panorama.setPointsAvailable(true)
      onStatus('idle')
      return
    }
    if (catalog) {
      applyCatalog()
      return
    }
    panorama.setPointsAvailable(false)
    onStatus('loading')
    if (catalogLoading) return
    catalogLoading = true
    void loadStarCatalog(listeners.signal).then(data => {
      if (listeners.signal.aborted) return
      catalogLoading = false
      catalog = { geometry: starGeometry(data), counts: data.counts }
      applyCatalog()
    }, () => {
      catalogLoading = false
      if (!listeners.signal.aborted && catalogLimit !== null) onCatalogStatus('failed')
    })
  }
  const listenerOptions = { signal: listeners.signal }
  let frame: number | null = null
  let contextLost = false
  let drag: { id: number; x: number; y: number } | null = null
  let width = 0
  let height = 0
  let pixelRatio = 0
  let fps: number | null = null
  let sampleStart: number | null = null
  let lastDragFrame = 0
  let sampleFrames = 0

  function render(at: number) {
    frame = null
    // The opaque panorama covers the viewport when visible.
    renderer.autoClearColor = !panorama.mesh.visible
    renderer.autoClearDepth = points.visible || landscape.group.visible || moon.mesh.visible
    renderer.render(scene, camera)
    if (drag) {
      if (sampleStart === null || at - lastDragFrame > 250) {
        sampleStart = at
        sampleFrames = 0
      } else {
        sampleFrames += 1
        if (at - sampleStart >= FPS_SAMPLE_MS) {
          fps = Math.round(sampleFrames * 1000 / (at - sampleStart))
          sampleStart = at
          sampleFrames = 0
        }
      }
      lastDragFrame = at
    }
    onRender({
      fps, points: points.visible ? Math.min(points.geometry.drawRange.count, points.geometry.attributes.position.count) : 0, fov: camera.fov,
      yaw: MathUtils.radToDeg(camera.rotation.y), pitch: MathUtils.radToDeg(camera.rotation.x),
      moonLimbAngle: moon.angle(camera),
    })
  }

  function requestRender() {
    if (frame === null && !contextLost && !document.hidden) frame = window.requestAnimationFrame(render)
  }

  function cancelRender() {
    if (frame === null) return
    window.cancelAnimationFrame(frame)
    frame = null
  }

  function resize() {
    const nextWidth = Math.max(1, surface.clientWidth)
    const nextHeight = Math.max(1, surface.clientHeight)
    const nextPixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    if (nextWidth === width && nextHeight === height && nextPixelRatio === pixelRatio) return
    width = nextWidth
    height = nextHeight
    pixelRatio = nextPixelRatio
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    uniforms.uPixelRatio.value = pixelRatio
    landscape.setDpr(pixelRatio)
    renderer.setDrawingBufferSize(width, height, pixelRatio)
    requestRender()
  }

  function startDrag(event: PointerEvent) {
    if (drag || contextLost || event.button !== 0 || !event.isPrimary) return
    canvas.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    sampleStart = null
  }

  function moveDrag(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    const sensitivity = Math.PI / Math.max(320, Math.min(width, height))
    const yaw = camera.rotation.y + (event.clientX - drag.x) * sensitivity
    camera.rotation.y = MathUtils.euclideanModulo(yaw + Math.PI, 2 * Math.PI) - Math.PI
    const pitch = camera.rotation.x + (event.clientY - drag.y) * sensitivity
    camera.rotation.x = MathUtils.clamp(pitch, -Math.PI / 2, Math.PI / 2)
    drag.x = event.clientX
    drag.y = event.clientY
    requestRender()
  }

  function releaseDrag() {
    if (!drag) return
    const { id } = drag
    drag = null
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function endDrag(event: PointerEvent) {
    if (drag?.id === event.pointerId) releaseDrag()
  }

  function setFov(value: number) {
    if (!Number.isFinite(value)) return
    camera.fov = MathUtils.clamp(value, moonEnabled ? MIN_MOON_FOV : MIN_FOV, MAX_FOV)
    camera.updateProjectionMatrix()
    requestRender()
  }

  canvas.addEventListener('pointerdown', startDrag, listenerOptions)
  canvas.addEventListener('pointermove', moveDrag, listenerOptions)
  canvas.addEventListener('pointerup', endDrag, listenerOptions)
  canvas.addEventListener('pointercancel', endDrag, listenerOptions)
  canvas.addEventListener('lostpointercapture', endDrag, listenerOptions)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    contextLost = true
    releaseDrag()
    cancelRender()
    onContextChange(true)
  }, listenerOptions)
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    onContextChange(false)
    resize()
    requestRender()
  }, listenerOptions)
  window.addEventListener('resize', resize, listenerOptions)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      releaseDrag()
      cancelRender()
    } else {
      resize()
      requestRender()
    }
  }, listenerOptions)

  const observer = new ResizeObserver(resize)
  observer.observe(surface)
  resize()

  return {
    maxTextureSize,
    setPanorama: panorama.update,
    setCatalog,
    setMoon(observation: MoonObservation | null, appearance: MoonAppearance) {
      moonObservation = observation
      moonEnabled = appearance.visible
      skyRotation = observation?.skyRotation ?? DEMO_HORIZON_FROM_EQUATORIAL
      if (catalog && points.geometry === catalog.geometry) points.quaternion.copy(skyRotation)
      panorama.setEquatorialFrame(skyRotation)
      camera.rotation.z = MathUtils.degToRad(appearance.roll)
      if (!moonEnabled && camera.fov < MIN_FOV) setFov(MIN_FOV)
      moon.update(observation, appearance)
    },
    aimMoon() {
      if (!moonEnabled || !moonObservation || moonObservation.altitude < 0) return
      const direction = moonObservation.direction
      camera.rotation.x = MathUtils.degToRad(moonObservation.altitude)
      camera.rotation.y = Math.atan2(-direction.x, -direction.z)
      requestRender()
    },
    retryMoon: moon.retry,
    retryPanorama: panorama.retry,
    setLandscape(settings: LandscapeSettings) {
      landscape.update(settings)
      panorama.setLandscapeVisible(settings.terrain)
      requestRender()
    },
    setAtmosphere(settings: SkyAtmosphereSettings) {
      updateAtmosphereUniforms(atmosphere, settings)
      panorama.refreshAtmosphere()
    },
    setFov,
    setAppearance(appearance: StarAppearance) {
      uniforms.uBrightness.value = appearance.brightness
      uniforms.uMaxSize.value = appearance.maxSize
      uniforms.uMinimumSize.value = appearance.minimumSize
      uniforms.uGlow.value = appearance.glow
      uniforms.uDistribution.value = appearance.distribution
      uniforms.uColorStrength.value = appearance.colorStrength
      uniforms.uHaloStrength.value = appearance.haloStrength
      uniforms.uHaloWidth.value = appearance.haloWidth
      uniforms.uColorEnabled.value = Number(appearance.colorEnabled)
      requestRender()
    },
    reset() {
      camera.rotation.set(MathUtils.degToRad(INITIAL_PITCH), 0, 0)
      setFov(INITIAL_FOV)
    },
    dispose() {
      observer.disconnect()
      listeners.abort()
      releaseDrag()
      cancelRender()
      panorama.dispose()
      landscape.dispose()
      moon.dispose()
      geometry.dispose()
      catalog?.geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
