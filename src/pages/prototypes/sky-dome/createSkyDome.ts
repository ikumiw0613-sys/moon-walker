import { BufferAttribute, BufferGeometry, Color, MathUtils, PerspectiveCamera, Points, Scene, Vector3, WebGLRenderer } from 'three'
import { createPlaceholderStarData } from './starData'
import { createStarMaterial } from './starMaterial'
import type { StarAppearance } from './starMaterial'
import { DOME_RADIUS } from './starPositions'
import { createAtmosphereUniforms, updateAtmosphereUniforms } from './skyAtmosphere'
import type { SkyAtmosphereSettings } from './skyAtmosphere'
import { createSkyPanorama } from './skyPanorama'
import type { PanoramaStatus } from './skyPanorama'
import { createOceanLandscape, createSkyLandscape, DEFAULT_LANDSCAPE } from './skyLandscape'
import { createSkyClouds } from './skyClouds'
import type { LandscapeSettings } from './skyLandscape'
import type { LandscapeId } from './landscapeDefinitions'
import { loadStarCatalog } from './starCatalog'
import type { CatalogStatus, MagnitudeLimit } from './starCatalog'
import type { createConstellationLines } from './constellationLines'
import type { createConstellationArt } from './constellationArt'
import type { ConstellationSettings } from './constellationSettings'
import { DEMO_HORIZON_FROM_EQUATORIAL } from './starCoordinates'
import { createSkyMoon, moonSizeFactor } from './skyMoon'
import type { MoonTextureStatus } from './skyMoon'
import type { MoonAppearance, MoonObservation } from './moonObservation'
import { createSkySensor, readSkyOrientation } from './skySensor'
import type { SkySensorSettings } from './skySensor'
import type { RawOrientationEvent } from '../../../features/device-orientation/useDeviceOrientation'
import { readMoonGuide } from './lunarHudGuidance'
import type { MoonGuide } from './lunarHudGuidance'
import { INITIAL_MOON_DISCOVERY, MOON_MAX_FRAME_GAP_MS, MOON_RELEASE_DEGREES, moonProjectionReason, moonSensorReason, resetMoonDiscovery, updateMoonDiscovery } from './moonDiscovery'
import type { DiscoveryReason, MoonDiscovery } from './moonDiscovery'
import { advanceMoonCaptureGlow, INITIAL_CAPTURE_GLOW_STATE } from './moonGlowEffect'
import { interpolateMoonMagnification } from './moonPresentation'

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
  p95: number | null
  points: number
  fov: number
  yaw: number
  pitch: number
  moonLimbAngle: number | null
  azimuth: number | null
  altitude: number
  roll: number | null
  angleToMoon: number | null
  moonVerticalNdc: number | null
  moonMagnification: number
  awaitingRelease: boolean
  moonGuide: MoonGuide | null
  northCorrection: number | null
  compassAccuracy: number | undefined
}

export function createSkyDome(surface: HTMLDivElement, onRender: (readout: SkyDomeReadout) => void,
  onContextChange: (lost: boolean) => void, onPanoramaStatus: (status: PanoramaStatus) => void,
  onMoonStatus: (status: MoonTextureStatus) => void,
  onDiscovery: (state: MoonDiscovery, capture?: { context: string; moon: MoonObservation }) => void,
  allowConstellationLines = false) {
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
  let ocean: ReturnType<typeof createOceanLandscape> | null = null
  let clouds: ReturnType<typeof createSkyClouds> | null = null
  landscape.update(DEFAULT_LANDSCAPE)
  panorama.setLandscapeVisible(DEFAULT_LANDSCAPE.terrain)
  const moon = createSkyMoon(maxTextureSize, onMoonStatus, requestRender)
  scene.add(panorama.mesh, points, landscape.group, moon.mesh)
  surface.append(canvas)

  const listeners = new AbortController()
  let catalog: { geometry: BufferGeometry; counts: Record<MagnitudeLimit, number>; ids: Uint32Array | null } | null = null
  let catalogLimit: MagnitudeLimit | null = null
  let onCatalogStatus: (status: CatalogStatus) => void = () => {}
  let catalogLoading = false
  let constellationSettings: ConstellationSettings | null = null
  let constellationLayer: ReturnType<typeof createConstellationLines> | null = null
  let constellationLoading = false
  let constellationFailed = false
  let constellationArtLayer: ReturnType<typeof createConstellationArt> | null = null
  let constellationArtLoading = false
  let constellationArtFailed = false
  let onConstellationError: () => void = () => {}
  let hudVisible = true
  let skyRotation = DEMO_HORIZON_FROM_EQUATORIAL
  let moonObservation: MoonObservation | null = null
  let moonEnabled = false
  let hudGuidance = false
  let moonDiskTangent = 0
  let explorationMagnification = 1
  let magnificationOverride: number | null = null
  let approach: { from: number; target: number; startedAt: number; duration: number } | null = null
  let validMoon = false
  let automaticDiscovery = true
  let viewing = false
  let awaitingRelease = false
  let discoveryContext = ''
  let discovery = INITIAL_MOON_DISCOVERY
  let discoveryReason: DiscoveryReason | null = 'observation'
  let angleToMoon: number | null = null
  let captureGlowMultiplier = 1
  let captureGlow = INITIAL_CAPTURE_GLOW_STATE
  let sensorSampleAt: number | null = null
  let sensorSampleWallAt = 0
  let holdWallTime: number | null = null
  let manualRoll = 0
  const sensor = createSkySensor()
  const forward = new Vector3()
  const cameraUp = new Vector3()
  const right = new Vector3()
  const levelUp = new Vector3()
  const moonInView = new Vector3()

  function syncConstellationArt() {
    const settings = constellationSettings
    if (!settings?.artEnabled || catalogLimit === null || !catalog?.ids) {
      if (constellationArtLayer?.group.visible) {
        constellationArtLayer.group.visible = false
        requestRender()
      }
      return
    }
    if (constellationArtLayer) {
      constellationArtLayer.update(settings, viewing, hudVisible)
      requestRender()
      return
    }
    const anyLayerActive = (settings.artOutlineEnabled && settings.artOutlineOpacity > 0)
      || (settings.artFillEnabled && settings.artFillOpacity > 0)
      || (settings.artGlowEnabled && settings.artGlowStrength > 0)
    const wantsArt = anyLayerActive && settings.artSelected.some(id => settings.artUnlocked.includes(id))
    if (!wantsArt || constellationArtLoading || constellationArtFailed) return
    const { geometry, ids } = catalog
    constellationArtLoading = true
    void import('./constellationArt').then(({ createConstellationArt }) => {
      if (listeners.signal.aborted) return
      constellationArtLayer = createConstellationArt(geometry, ids, maxTextureSize, requestRender, failed => {
        if (failed) onConstellationError()
      })
      constellationArtLayer.setMoon(validMoon && moonEnabled && moonObservation && moonObservation.altitude >= 0
        ? moonObservation.direction : null)
      points.add(constellationArtLayer.group)
      constellationArtLoading = false
      syncConstellationArt()
    }).catch(() => {
      if (listeners.signal.aborted) return
      constellationArtLoading = false
      constellationArtFailed = true
      onConstellationError()
    })
  }

  function syncConstellationLines() {
    syncConstellationArt()
    const settings = constellationSettings
    if (!settings?.enabled || catalogLimit === null || !catalog?.ids) {
      if (constellationLayer?.mesh.visible) {
        constellationLayer.mesh.visible = false
        requestRender()
      }
      return
    }
    if (constellationLayer) {
      constellationLayer.update(settings, catalog.counts[catalogLimit], viewing)
      requestRender()
      return
    }
    const wantsStars = settings.starHighlight && (settings.coreBrightness > 1 || settings.haloStrength > 0)
    if (!settings.selected.length || (!settings.opacity && !wantsStars) || constellationLoading || constellationFailed) return
    const { geometry, ids } = catalog
    constellationLoading = true
    void import('./constellationLines').then(({ createConstellationLines }) => {
      if (listeners.signal.aborted) return
      constellationLayer = createConstellationLines(geometry, ids, uniforms)
      constellationLayer.setMoon(validMoon && moonEnabled && moonObservation && moonObservation.altitude >= 0
        ? moonObservation.direction : null)
      points.add(constellationLayer.mesh)
      constellationLoading = false
      syncConstellationLines()
    }).catch(() => {
      if (listeners.signal.aborted) return
      constellationLoading = false
      constellationFailed = true
      onConstellationError()
    })
  }

  function applyCatalog() {
    if (catalogLimit === null || !catalog) return
    points.geometry = catalog.geometry
    points.geometry.setDrawRange(0, catalog.counts[catalogLimit])
    points.quaternion.copy(skyRotation)
    panorama.setPointsAvailable(true)
    syncConstellationLines()
    onCatalogStatus('ready')
  }

  function setCatalog(limit: MagnitudeLimit | null, onStatus: (status: CatalogStatus) => void) {
    catalogLimit = limit
    onCatalogStatus = onStatus
    if (limit === null) {
      points.geometry = geometry
      points.quaternion.identity()
      panorama.setPointsAvailable(true)
      syncConstellationLines()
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
    void loadStarCatalog(listeners.signal, allowConstellationLines).then(data => {
      if (listeners.signal.aborted) return
      catalogLoading = false
      catalog = { geometry: starGeometry(data), counts: data.counts, ids: data.ids }
      applyCatalog()
    }, () => {
      catalogLoading = false
      if (!listeners.signal.aborted && catalogLimit !== null) onCatalogStatus('failed')
    })
  }
  const listenerOptions = { signal: listeners.signal }
  let frame: number | null = null
  let drawPending = false
  let contextLost = false
  let drag: { id: number; x: number; y: number } | null = null
  let width = 0
  let height = 0
  let pixelRatio = 0
  let fps: number | null = null
  let p95: number | null = null
  let sampleStart: number | null = null
  let lastMeasuredFrame: number | null = null
  const intervals: number[] = []

  function resetMeasurements() {
    sampleStart = null
    lastMeasuredFrame = null
    intervals.length = 0
    fps = null
    p95 = null
  }

  function publishDiscovery(next: MoonDiscovery) {
    if (next === discovery) return
    discovery = next
    onDiscovery(next, next.phase === 'FOUND' && sensor.enabled && moonObservation
      ? { context: discoveryContext, moon: moonObservation } : undefined)
  }

  function advanceDiscovery(at: number) {
    if (!automaticDiscovery) return
    if (awaitingRelease) {
      const released = discoveryReason === 'offscreen' || discoveryReason === 'behind'
        || (discoveryReason === null && angleToMoon != null && angleToMoon > MOON_RELEASE_DEGREES)
      if (!released) {
        publishDiscovery(resetMoonDiscovery(discovery, discoveryReason ?? 'rearm'))
        return
      }
      awaitingRelease = false
    }
    // Some browsers pause the monotonic clock in system sleep. Wall time may
    // invalidate a hold across that gap, but never contributes to its duration.
    const now = discovery.phase === 'ACQUIRING' ? Date.now() : null
    const wallGap = now !== null && holdWallTime !== null ? now - holdWallTime : 0
    const previous = wallGap < 0 || wallGap > MOON_MAX_FRAME_GAP_MS ? resetMoonDiscovery(discovery, 'suspended') : discovery
    publishDiscovery(updateMoonDiscovery(previous, at, angleToMoon, discoveryReason))
    holdWallTime = discovery.phase === 'ACQUIRING' ? now ?? Date.now() : null
    if (discovery.phase === 'ACQUIRING') scheduleFrame()
  }

  function readDiscoveryReason(sensorRunning: boolean): DiscoveryReason | null {
    if (sensor.enabled) {
      // Also reject a sample that aged while the monotonic clock was asleep.
      const age = sensorSampleAt == null ? null
        : Math.max(performance.now() - sensorSampleAt, Date.now() - sensorSampleWallAt)
      const reason = moonSensorReason(sensorRunning, age)
      if (reason) return reason
    }
    const cameraNorm = camera.quaternion.lengthSq()
    if (!Number.isFinite(cameraNorm) || cameraNorm <= 0) return 'camera'
    if (!moonObservation) return 'observation'
    if (!validMoon) return 'moon'
    if (moonObservation.altitude < 0) return 'horizon'
    if (!moon.mesh.visible) return 'hidden'
    const projection = camera.projectionMatrix.elements
    return moonProjectionReason(moonInView.x, moonInView.y, moonInView.z, projection[0], projection[5])
  }

  function updateCaptureGlow(at: number) {
    const next = advanceMoonCaptureGlow(
      captureGlow, at, angleToMoon, discovery, viewing, validMoon && moon.mesh.visible, captureGlowMultiplier,
    )
    const changed = next.state.intensity !== captureGlow.intensity || next.state.spread !== captureGlow.spread
    captureGlow = next.state
    moon.setCaptureGlow(next.strengthScale, next.widthScale)
    return next.active || changed
  }

  function render(at: number) {
    frame = null
    if (!drawPending) {
      // A stationary Drag Mode view only needs the hold clock and HUD progress.
      advanceDiscovery(at)
      if (updateCaptureGlow(at)) requestRender()
      return
    }
    drawPending = false
    if (approach) {
      const progress = (at - approach.startedAt) / approach.duration
      magnificationOverride = interpolateMoonMagnification(approach.from, approach.target, progress)
      moonDiskTangent = moon.setMagnification(magnificationOverride)
      if (progress >= 1) approach = null
    }
    const sensorRunning = sensor.advance(at, camera.quaternion)
    if (constellationArtLayer?.group.visible) {
      constellationArtLayer.setCameraForward(forward.set(0, 0, -1).applyQuaternion(camera.quaternion))
    }
    const glowActive = updateCaptureGlow(at)
    // The opaque panorama covers the viewport when visible.
    renderer.autoClearColor = !panorama.mesh.visible
    renderer.autoClearDepth = points.visible || landscape.group.visible || ocean?.mesh.visible === true
      || moon.mesh.visible || clouds?.mesh.visible === true
    renderer.render(scene, camera)
    if (drag || sensorRunning) {
      if (sampleStart === null || lastMeasuredFrame === null || (!sensorRunning && at - lastMeasuredFrame > 250)) {
        sampleStart = at
        intervals.length = 0
      } else {
        intervals.push(at - lastMeasuredFrame)
        if (at - sampleStart >= FPS_SAMPLE_MS) {
          fps = Math.round(intervals.length * 1000 / (at - sampleStart))
          intervals.sort((a, b) => a - b)
          p95 = intervals[Math.ceil(intervals.length * 0.95) - 1]
          sampleStart = at
          intervals.length = 0
        }
      }
      lastMeasuredFrame = at
    }
    const orientation = readSkyOrientation(camera.quaternion, forward, cameraUp, right, levelUp)
    angleToMoon = moonObservation ? MathUtils.radToDeg(forward.angleTo(moonObservation.direction)) : null
    const guideAvailable = moonObservation && moonEnabled && moonObservation.altitude >= 0
    const projectMoon = automaticDiscovery && validMoon && moon.mesh.visible
    const nearLock = validMoon && moon.mesh.visible && angleToMoon != null && angleToMoon <= MOON_RELEASE_DEGREES
    // Reuse the rendered camera basis, including its screen roll and projection.
    if (moonObservation && (projectMoon || nearLock || (hudGuidance && guideAvailable))) {
      moonInView.copy(moonObservation.direction).transformDirection(camera.matrixWorldInverse)
    }
    const projection = camera.projectionMatrix.elements
    const moonGuide = hudGuidance && guideAvailable
      ? readMoonGuide(moonInView, height * projection[5] / 2, moonDiskTangent) : null
    if (automaticDiscovery) {
      discoveryReason = readDiscoveryReason(sensorRunning)
      advanceDiscovery(at)
    }
    onRender({
      fps, p95, points: points.visible ? Math.min(points.geometry.drawRange.count, points.geometry.attributes.position.count) : 0, fov: camera.fov,
      yaw: MathUtils.radToDeg(camera.rotation.y), pitch: MathUtils.radToDeg(camera.rotation.x),
      moonLimbAngle: moon.angle(camera),
      ...orientation,
      angleToMoon,
      moonVerticalNdc: nearLock ? moonInView.y * projection[5] / -moonInView.z : null,
      moonMagnification: magnificationOverride ?? explorationMagnification,
      awaitingRelease,
      moonGuide,
      northCorrection: sensor.northCorrection, compassAccuracy: sensor.compassAccuracy,
    })
    if (sensorRunning || approach || glowActive) requestRender()
  }

  function scheduleFrame() {
    if (frame === null && !contextLost && !document.hidden) frame = window.requestAnimationFrame(render)
  }

  function requestRender() {
    drawPending = true
    scheduleFrame()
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
    if (sensor.enabled || drag || contextLost || event.button !== 0 || !event.isPrimary) return
    canvas.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    resetMeasurements()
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

  function suspendInput() {
    releaseDrag()
    sensor.setSample(null)
    resetMeasurements()
    cancelRender()
  }

  function suspendDiscovery() {
    suspendInput()
    approach = null
    sensorSampleAt = null
    captureGlow = INITIAL_CAPTURE_GLOW_STATE
    moon.setCaptureGlow(1, 1)
    publishDiscovery(resetMoonDiscovery(discovery, automaticDiscovery ? 'suspended' : viewing ? 'viewing' : 'preview'))
  }

  canvas.addEventListener('pointerdown', startDrag, listenerOptions)
  canvas.addEventListener('pointermove', moveDrag, listenerOptions)
  canvas.addEventListener('pointerup', endDrag, listenerOptions)
  canvas.addEventListener('pointercancel', endDrag, listenerOptions)
  canvas.addEventListener('lostpointercapture', endDrag, listenerOptions)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    contextLost = true
    suspendDiscovery()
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
    if (document.hidden) suspendDiscovery()
    else {
      resize()
      requestRender()
    }
  }, listenerOptions)
  window.addEventListener('pagehide', suspendDiscovery, listenerOptions)
  window.addEventListener('pageshow', requestRender, listenerOptions)

  const observer = new ResizeObserver(resize)
  observer.observe(surface)
  resize()

  return {
    maxTextureSize,
    setPanorama: panorama.update,
    setCatalog,
    setConstellationLines(settings: ConstellationSettings, onError: () => void) {
      if (!allowConstellationLines) return
      if (!settings.enabled) constellationFailed = false
      if (!settings.artEnabled) constellationArtFailed = false
      constellationSettings = settings
      onConstellationError = onError
      syncConstellationLines()
    },
    retryConstellations() {
      if (!allowConstellationLines) return
      constellationFailed = false
      constellationArtFailed = false
      constellationArtLayer?.retryFailed()
      syncConstellationLines()
    },
    setHudVisible(visible: boolean) {
      if (hudVisible === visible) return
      hudVisible = visible
      syncConstellationArt()
    },
    setSensorSettings(settings: SkySensorSettings) {
      if (sensor.enabled !== settings.enabled) {
        releaseDrag()
        resetMeasurements()
        sensorSampleAt = null
        const reason = settings.enabled ? 'sensor' : null
        publishDiscovery(resetMoonDiscovery(discovery, automaticDiscovery ? reason : viewing ? 'viewing' : 'preview'))
      }
      sensor.configure(settings)
      requestRender()
    },
    setSensorSample(sample: RawOrientationEvent | null) {
      if (!sensor.enabled) return
      sensor.setSample(sample)
      sensorSampleAt = sample ? performance.now() : null
      sensorSampleWallAt = sample?.receivedAt ?? 0
      if (!sample) resetMeasurements()
      requestRender()
    },
    setMoon(observation: MoonObservation | null, appearance: MoonAppearance) {
      moonObservation = observation
      const directionNorm = observation?.direction.lengthSq()
      validMoon = observation !== null && directionNorm != null && directionNorm > 0 && Number.isFinite(directionNorm)
        && Number.isFinite(observation.azimuth) && Number.isFinite(observation.altitude)
        && Number.isFinite(observation.angularRadius) && observation.angularRadius > 0
      moonEnabled = appearance.visible
      captureGlowMultiplier = appearance.lighting.captureGlowMultiplier
      if (captureGlowMultiplier <= 1) {
        captureGlow = INITIAL_CAPTURE_GLOW_STATE
        moon.setCaptureGlow(1, 1)
      }
      ocean?.setMoon(validMoon && moonEnabled ? observation : null)
      clouds?.setMoon(validMoon && moonEnabled ? observation : null)
      const moonDirForConstellations = validMoon && moonEnabled && observation && observation.altitude >= 0
        ? observation.direction : null
      constellationLayer?.setMoon(moonDirForConstellations)
      constellationArtLayer?.setMoon(moonDirForConstellations)
      explorationMagnification = moonSizeFactor(appearance)
      skyRotation = observation?.skyRotation ?? DEMO_HORIZON_FROM_EQUATORIAL
      if (catalog && points.geometry === catalog.geometry) points.quaternion.copy(skyRotation)
      panorama.setEquatorialFrame(skyRotation)
      if (!sensor.enabled && appearance.roll !== manualRoll) camera.rotation.z = MathUtils.degToRad(appearance.roll)
      manualRoll = appearance.roll
      if (!moonEnabled && camera.fov < MIN_FOV) setFov(MIN_FOV)
      moonDiskTangent = moon.update(observation, appearance, magnificationOverride ?? explorationMagnification)
    },
    setMoonMagnification(value: number | null, duration = 0) {
      const from = magnificationOverride ?? explorationMagnification
      approach = null
      if (value !== null && duration > 0 && value !== from) {
        approach = { from, target: value, startedAt: performance.now(), duration }
        requestRender()
        return
      }
      magnificationOverride = value
      const next = value ?? explorationMagnification
      if (from !== next) {
        moonDiskTangent = moon.setMagnification(next)
        requestRender()
      }
    },
    setDiscoveryContext(context: string, automatic: boolean, nextViewing = false) {
      const enabled = automatic && !nextViewing
      if (discoveryContext === context && automaticDiscovery === enabled && viewing === nextViewing) return
      // A manual return leaves the camera as-is. Require a fresh approach if it
      // is still pointed at the same moon.
      awaitingRelease = enabled && viewing && discoveryContext === context
      discoveryContext = context
      automaticDiscovery = enabled
      viewing = nextViewing
      syncConstellationLines()
      publishDiscovery(resetMoonDiscovery(discovery, viewing ? 'viewing' : enabled ? 'observation' : 'preview'))
      requestRender()
    },
    setHudGuidance(enabled: boolean) {
      if (hudGuidance === enabled) return
      hudGuidance = enabled
      if (enabled) requestRender()
    },
    aimMoon() {
      if (sensor.enabled || !moonEnabled || !moonObservation || moonObservation.altitude < 0) return
      const direction = moonObservation.direction
      camera.rotation.x = MathUtils.degToRad(moonObservation.altitude)
      camera.rotation.y = Math.atan2(-direction.x, -direction.z)
      requestRender()
    },
    retryMoon: moon.retry,
    retryPanorama: panorama.retry,
    setLandscape(settings: LandscapeSettings, id: LandscapeId) {
      if (id === 'ocean') {
        landscape.group.visible = false
        if (!ocean && settings.terrain) {
          ocean = createOceanLandscape(atmosphere)
          ocean.setMoon(validMoon && moonEnabled ? moonObservation : null)
          scene.add(ocean.mesh)
        }
        ocean?.update(settings)
      } else {
        if (ocean) ocean.mesh.visible = false
        landscape.update(settings)
      }
      panorama.setLandscapeVisible(settings.terrain)
      const opacity = settings.clouds ? settings.cloudDensity * (id === 'ocean' ? 0.35 : 0.24) : 0
      if (opacity > 0 && !clouds) {
        clouds = createSkyClouds()
        clouds.setMoon(validMoon && moonEnabled ? moonObservation : null)
        scene.add(clouds.mesh)
      }
      clouds?.setOpacity(opacity)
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
      if (sensor.enabled) return
      camera.rotation.set(MathUtils.degToRad(INITIAL_PITCH), 0, 0)
      setFov(INITIAL_FOV)
    },
    dispose() {
      observer.disconnect()
      listeners.abort()
      suspendInput()
      panorama.dispose()
      landscape.dispose()
      ocean?.dispose()
      clouds?.dispose()
      moon.dispose()
      constellationLayer?.dispose()
      constellationArtLayer?.dispose()
      geometry.dispose()
      catalog?.geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
