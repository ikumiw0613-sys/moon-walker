import { equatorialDirection } from './starCoordinates'
import { temperatureToLinearRgb } from './starColor'
import { DOME_RADIUS } from './starPositions'

export type MagnitudeLimit = 6 | 7 | 8
export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'failed'
const HEADER_BYTES = 8
const STAR_BYTES = 20
const CATALOG_MAGIC = 0x31475948

export function catalogStarColor(bv: number): [number, number, number] {
  if (!Number.isFinite(bv)) return [1, 1, 1]
  const index = Math.max(-0.4, Math.min(2.3, bv))
  const kelvin = 4600 * (1 / (0.92 * index + 1.7) + 1 / (0.92 * index + 0.62))
  return temperatureToLinearRgb(kelvin)
}

export function decodeStarCatalog(buffer: ArrayBuffer, includeIds = false) {
  const input = new DataView(buffer)
  if (buffer.byteLength < HEADER_BYTES || input.getUint32(0, true) !== CATALOG_MAGIC) {
    throw new Error('Invalid star catalog header')
  }
  const count = input.getUint32(4, true)
  if (count === 0 || buffer.byteLength !== HEADER_BYTES + STAR_BYTES * count) {
    throw new Error('Invalid star catalog size')
  }
  const positions = new Float32Array(count * 3)
  const ids = includeIds ? new Uint32Array(count) : null
  const linearColors = new Float32Array(count * 3)
  const brightness = new Float32Array(count)
  const size = new Float32Array(count)
  const counts = { 6: 0, 7: 0, 8: count }
  const colors = new Map<number, [number, number, number]>()
  let previousMagnitude = -Infinity
  for (let i = 0; i < count; i += 1) {
    const offset = HEADER_BYTES + STAR_BYTES * i
    if (ids) ids[i] = input.getUint32(offset, true)
    const ra = input.getFloat32(offset + 4, true)
    const dec = input.getFloat32(offset + 8, true)
    const magnitude = input.getFloat32(offset + 12, true)
    if (!(ra >= 0 && ra < 24 && dec >= -90 && dec <= 90 && Number.isFinite(magnitude) &&
      magnitude >= previousMagnitude && magnitude <= 8)) throw new Error('Invalid star catalog record')
    previousMagnitude = magnitude
    const [x, y, z] = equatorialDirection(ra, dec)
    positions.set([x * DOME_RADIUS, y * DOME_RADIUS, z * DOME_RADIUS], i * 3)
    const flux = 10 ** (-0.4 * magnitude)
    brightness[i] = flux
    size[i] = 0.20 + 0.72 * Math.min(1.5, flux) ** 0.36
    const colorIndex = Math.round(input.getFloat32(offset + 16, true) * 100) / 100
    let color = colors.get(colorIndex)
    if (!color) {
      color = catalogStarColor(colorIndex)
      colors.set(colorIndex, color)
    }
    linearColors.set(color, i * 3)
    if (magnitude <= 6) counts[6] += 1
    if (magnitude <= 7) counts[7] += 1
  }
  return { positions, linearColors, brightness, size, counts, ids }
}

export async function loadStarCatalog(signal: AbortSignal, includeIds = false) {
  const response = await fetch(`${import.meta.env.BASE_URL}sky-dome/hyg/hyg-v41-mag8.bin`, { signal })
  if (!response.ok) throw new Error(`Star catalog request failed (${response.status})`)
  return decodeStarCatalog(await response.arrayBuffer(), includeIds)
}
