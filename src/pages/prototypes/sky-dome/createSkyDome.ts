import { BufferAttribute, BufferGeometry, Color, MathUtils, PerspectiveCamera, Points, Scene, WebGLRenderer } from 'three'
import { createPlaceholderStarData } from './starData'
import { createStarMaterial } from './starMaterial'
import type { StarAppearance } from './starMaterial'
import { DOME_RADIUS } from './starPositions'

export const INITIAL_FOV = 60
export const MIN_FOV = 35
export const MAX_FOV = 90
const MAX_PIXEL_RATIO = 2
const FPS_SAMPLE_MS = 400
const BACKGROUND = 0x070b16

export type SkyDomeReadout = {
  fps: number | null
  points: number
  fov: number
  yaw: number
  pitch: number
}

export function createSkyDome(surface: HTMLDivElement, onRender: (readout: SkyDomeReadout) => void,
  onContextChange: (lost: boolean) => void) {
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
  const stars = createPlaceholderStarData()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(stars.positions, 3))
  geometry.setAttribute('aBrightness', new BufferAttribute(stars.brightness, 1))
  geometry.setAttribute('aSize', new BufferAttribute(stars.size, 1))
  geometry.setAttribute('aStarColor', new BufferAttribute(stars.linearColors, 3))
  const { material, uniforms } = createStarMaterial()
  scene.add(new Points(geometry, material))
  surface.append(canvas)

  const listeners = new AbortController()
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
      fps, points: renderer.info.render.points, fov: camera.fov,
      yaw: MathUtils.radToDeg(camera.rotation.y), pitch: MathUtils.radToDeg(camera.rotation.x),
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
    camera.fov = MathUtils.clamp(value, MIN_FOV, MAX_FOV)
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
    setFov,
    setAppearance(appearance: StarAppearance) {
      uniforms.uBrightness.value = appearance.brightness
      uniforms.uMaxSize.value = appearance.maxSize
      uniforms.uGlow.value = appearance.glow
      uniforms.uDistribution.value = appearance.distribution
      uniforms.uColorStrength.value = appearance.colorStrength
      uniforms.uHaloStrength.value = appearance.haloStrength
      uniforms.uHaloWidth.value = appearance.haloWidth
      uniforms.uColorEnabled.value = Number(appearance.colorEnabled)
      requestRender()
    },
    reset() {
      camera.rotation.set(0, 0, 0)
      setFov(INITIAL_FOV)
    },
    dispose() {
      observer.disconnect()
      listeners.abort()
      releaseDrag()
      cancelRender()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
