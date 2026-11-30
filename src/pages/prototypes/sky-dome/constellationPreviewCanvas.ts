import { Vector3 } from 'three'
import artDefinitions from './constellationArtDefinitions.json'
import type { ConstellationId } from './constellationCatalog'
import { loadStarCatalog } from './starCatalog'

export type ProjectedPreviewStar = {
  hyg: number
  u: number
  v: number
  brightness: number
  size: number
  color: string
}

export type ConstellationPreviewGeometry = {
  id: ConstellationId
  stars: ProjectedPreviewStar[]
  edges: [number, number][]
}

const ART_ASSET_BY_ID = artDefinitions as Record<ConstellationId, { asset: string }>

const OUTLINE_RGB: readonly [number, number, number] = [0xbc, 0xe4, 0xff]
const FILL_RGB: readonly [number, number, number] = [0x7c, 0xc0, 0xf4]
const GLOW_RGB: readonly [number, number, number] = [0x8b, 0xcb, 0xf8]

export type PreviewTone = 'locked' | 'unlocked' | 'confirm'

const TONE_PARAMS: Record<PreviewTone, {
  outline: number
  fill: number
  glow: number
  lineAlpha: number
  starScale: number
}> = {
  locked: { outline: 0.56, fill: 0.14, glow: 0.16, lineAlpha: 0.42, starScale: 0.85 },
  unlocked: { outline: 0.82, fill: 0.23, glow: 0.26, lineAlpha: 0.68, starScale: 1.05 },
  confirm: { outline: 0.88, fill: 0.25, glow: 0.30, lineAlpha: 0.72, starScale: 1.1 },
}

let geometryCache: Promise<Record<ConstellationId, ConstellationPreviewGeometry>> | null = null
const maskCache = new Map<string, Promise<ImageData | null>>()

function linearChannelToSrgb(value: number) {
  const clamped = Math.max(0, Math.min(1, value))
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055
  return Math.round(srgb * 255)
}

function starHexColor(r: number, g: number, b: number) {
  // Blend slightly toward crisp pale white to match the sky dome's bright-star color mix.
  const sr = Math.round(linearChannelToSrgb(r) * 0.65 + 255 * 0.35)
  const sg = Math.round(linearChannelToSrgb(g) * 0.65 + 255 * 0.35)
  const sb = Math.round(linearChannelToSrgb(b) * 0.65 + 255 * 0.35)
  return `rgb(${sr}, ${sg}, ${sb})`
}

export function loadConstellationPreviewGeometries(): Promise<Record<ConstellationId, ConstellationPreviewGeometry>> {
  if (geometryCache) return geometryCache
  const controller = new AbortController()
  geometryCache = Promise.all([
    loadStarCatalog(controller.signal, true),
    import('./constellationArt'),
    import('./constellationSegments.json'),
  ]).then(([catalog, { computeConstellationArtFrame, validateConstellationArtCatalog }, segmentsModule]) => {
    const validatedArt = validateConstellationArtCatalog(artDefinitions)
    const segments = segmentsModule.default
    const ids = catalog.ids
    if (!ids) throw new Error('Star catalog IDs unavailable')
    const wanted = new Set<number>()
    for (const group of Object.values(segments)) {
      for (const [, hyg] of group.stars) wanted.add(hyg)
    }
    const rowsByHyg = new Map<number, number>()
    ids.forEach((id, row) => { if (wanted.has(id)) rowsByHyg.set(id, row) })

    const result = {} as Record<ConstellationId, ConstellationPreviewGeometry>
    const dir = new Vector3()
    for (const [rawId, group] of Object.entries(segments)) {
      const id = rawId as ConstellationId
      const metadata = validatedArt[id]
      const starRows = group.stars.map(([, hyg]) => {
        const row = rowsByHyg.get(hyg)
        if (row === undefined) throw new Error(`Missing HYG star ${hyg} for ${id}`)
        return row
      })
      const frame = computeConstellationArtFrame(id, catalog.positions, starRows, metadata)
      const localIndexByHyg = new Map<number, number>()
      const stars: ProjectedPreviewStar[] = group.stars.map(([, hyg], index) => {
        localIndexByHyg.set(hyg, index)
        const row = starRows[index]
        dir.set(
          catalog.positions[row * 3],
          catalog.positions[row * 3 + 1],
          catalog.positions[row * 3 + 2],
        ).normalize()
        const depth = Math.max(1e-4, dir.dot(frame.center))
        const uNorm = (dir.dot(frame.right) / depth) / frame.halfSpan
        const vNorm = (dir.dot(frame.up) / depth) / frame.halfSpan
        return {
          hyg,
          // Matches WebGL flipY=true UV convention: s = (u+1)/2 (left->right), y = (1-v)/2 (top->bottom).
          u: uNorm * 0.5 + 0.5,
          v: 0.5 - vNorm * 0.5,
          brightness: catalog.brightness[row],
          size: catalog.size[row],
          color: starHexColor(
            catalog.linearColors[row * 3],
            catalog.linearColors[row * 3 + 1],
            catalog.linearColors[row * 3 + 2],
          ),
        }
      })
      const edges: [number, number][] = group.segments
        .map(([a, b]) => [localIndexByHyg.get(a), localIndexByHyg.get(b)] as const)
        .filter((pair): pair is [number, number] => pair[0] !== undefined && pair[1] !== undefined)
      result[id] = { id, stars, edges }
    }
    return result
  }).catch(error => {
    geometryCache = null
    throw error
  })
  return geometryCache
}

export function loadConstellationArtMask(id: ConstellationId, size = 320): Promise<ImageData | null> {
  const key = `${id}:${size}`
  const existing = maskCache.get(key)
  if (existing) return existing
  const metadata = ART_ASSET_BY_ID[id]
  const src = `${import.meta.env.BASE_URL}sky-dome/${metadata.asset}`
  const pending = new Promise<ImageData | null>(resolve => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      try {
        const scratch = document.createElement('canvas')
        scratch.width = size
        scratch.height = size
        const ctx = scratch.getContext('2d', { willReadFrequently: true })
        if (!ctx) { resolve(null); return }
        ctx.drawImage(image, 0, 0, size, size)
        resolve(ctx.getImageData(0, 0, size, size))
      } catch {
        resolve(null)
      }
    }
    image.onerror = () => {
      maskCache.delete(key)
      resolve(null)
    }
    image.src = src
  })
  maskCache.set(key, pending)
  return pending
}

function createCompositedArtCanvas(mask: ImageData, tone: PreviewTone): HTMLCanvasElement | null {
  const scratch = document.createElement('canvas')
  scratch.width = mask.width
  scratch.height = mask.height
  const ctx = scratch.getContext('2d')
  if (!ctx) return null
  const out = ctx.createImageData(mask.width, mask.height)
  const src = mask.data
  const dst = out.data
  const { outline, fill, glow } = TONE_PARAMS[tone]

  // Exact Porter-Duff "over" compositing matching constellationArt.ts:
  // R = crisp contour outline, G = delicate inner fill, B = tight outer glow.
  for (let i = 0; i < src.length; i += 4) {
    const mr = src[i] / 255
    const mg = src[i + 1] / 255
    const mb = src[i + 2] / 255
    if (mr <= 0.002 && mg <= 0.002 && mb <= 0.002) continue

    const aGlow = Math.min(1, mb * glow)
    const aFill = Math.min(1, mg * fill)
    const aOutline = Math.min(1, mr * outline)

    let pr = GLOW_RGB[0] * aGlow
    let pg = GLOW_RGB[1] * aGlow
    let pb = GLOW_RGB[2] * aGlow
    let alpha = aGlow

    const invFill = 1 - aFill
    pr = FILL_RGB[0] * aFill + pr * invFill
    pg = FILL_RGB[1] * aFill + pg * invFill
    pb = FILL_RGB[2] * aFill + pb * invFill
    alpha = aFill + alpha * invFill

    const invOutline = 1 - aOutline
    pr = OUTLINE_RGB[0] * aOutline + pr * invOutline
    pg = OUTLINE_RGB[1] * aOutline + pg * invOutline
    pb = OUTLINE_RGB[2] * aOutline + pb * invOutline
    alpha = aOutline + alpha * invOutline

    if (alpha <= 0.0005) continue
    dst[i] = Math.min(255, Math.round(pr / alpha))
    dst[i + 1] = Math.min(255, Math.round(pg / alpha))
    dst[i + 2] = Math.min(255, Math.round(pb / alpha))
    dst[i + 3] = Math.min(255, Math.round(alpha * 255))
  }
  ctx.putImageData(out, 0, 0)
  return scratch
}

export function renderConstellationPreview(
  canvas: HTMLCanvasElement,
  mask: ImageData | null,
  geometry: ConstellationPreviewGeometry | null,
  tone: PreviewTone,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const width = canvas.width
  const height = canvas.height
  const params = TONE_PARAMS[tone]

  // Deep navy celestial card backdrop aligned with the SF HUD palette.
  const bg = ctx.createRadialGradient(width * 0.5, height * 0.48, height * 0.05, width * 0.5, height * 0.5, width * 0.68)
  if (tone === 'locked') {
    bg.addColorStop(0, '#0d1b33')
    bg.addColorStop(0.62, '#081224')
    bg.addColorStop(1, '#050b16')
  } else {
    bg.addColorStop(0, '#132747')
    bg.addColorStop(0.6, '#091529')
    bg.addColorStop(1, '#050c19')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Subtle celestial chart crosshair framing (purely geometric, no fake stars).
  const inset = Math.round(Math.min(width, height) * 0.04)
  const squareSide = Math.min(width, height) - inset * 2
  const originX = (width - squareSide) * 0.5
  const originY = (height - squareSide) * 0.5

  ctx.save()
  ctx.strokeStyle = tone === 'locked' ? 'rgba(130, 172, 212, 0.10)' : 'rgba(154, 212, 248, 0.14)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(width * 0.5, height * 0.5, squareSide * 0.47, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = tone === 'locked' ? 'rgba(130, 172, 212, 0.06)' : 'rgba(154, 212, 248, 0.09)'
  ctx.beginPath()
  ctx.moveTo(width * 0.5, inset)
  ctx.lineTo(width * 0.5, height - inset)
  ctx.moveTo(inset, height * 0.5)
  ctx.lineTo(width - inset, height * 0.5)
  ctx.stroke()
  ctx.restore()

  // Layer 1: Shipped 3-layer WebP silhouette (exact same asset as the 3D sky dome).
  if (mask) {
    const composited = createCompositedArtCanvas(mask, tone)
    if (composited) {
      ctx.drawImage(composited, originX, originY, squareSide, squareSide)
    }
  }

  // Layer 2 & 3: Real Stellarium Modern constellation lines & HYG v4.1 constituent stars.
  if (geometry) {
    ctx.save()
    ctx.strokeStyle = `rgba(171, 215, 246, ${params.lineAlpha})`
    ctx.lineWidth = Math.max(1, squareSide / 260)
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (const [aIndex, bIndex] of geometry.edges) {
      const a = geometry.stars[aIndex]
      const b = geometry.stars[bIndex]
      ctx.moveTo(originX + a.u * squareSide, originY + a.v * squareSide)
      ctx.lineTo(originX + b.u * squareSide, originY + b.v * squareSide)
    }
    ctx.stroke()

    for (const star of geometry.stars) {
      const sx = originX + star.u * squareSide
      const sy = originY + star.v * squareSide
      const magWeight = Math.max(0.18, Math.min(1, Math.max(star.brightness, 0.0001) ** 0.36))
      const coreRadius = (1.1 + magWeight * 2.1) * params.starScale * (squareSide / 280)
      const haloRadius = coreRadius * (2.6 + magWeight * 1.4)

      const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, haloRadius)
      halo.addColorStop(0, star.color)
      halo.addColorStop(0.35, tone === 'locked' ? 'rgba(178, 220, 250, 0.34)' : 'rgba(196, 234, 255, 0.54)')
      halo.addColorStop(1, 'rgba(139, 203, 248, 0)')
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(sx, sy, haloRadius, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = star.color
      ctx.beginPath()
      ctx.arc(sx, sy, coreRadius, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}
