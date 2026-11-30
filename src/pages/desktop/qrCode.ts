import { encode } from 'uqr'

export interface QrSvgData {
  size: number
  path: string
  encodedUrl: string
}

function stripQueryAndHash(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return url.slice(0, 2000)
  }
}

function encodeMatrix(url: string) {
  try {
    return { encodedUrl: url, matrix: encode(url, { ecc: 'M', border: 3 }) }
  } catch {
    try {
      return { encodedUrl: url, matrix: encode(url, { ecc: 'L', border: 3 }) }
    } catch {
      const fallback = stripQueryAndHash(url)
      return { encodedUrl: fallback, matrix: encode(fallback, { ecc: 'L', border: 3 }) }
    }
  }
}

export function buildQrSvgData(url: string): QrSvgData {
  const { encodedUrl, matrix } = encodeMatrix(url)
  const segments: string[] = []
  for (let row = 0; row < matrix.size; row++) {
    let col = 0
    while (col < matrix.size) {
      if (!matrix.data[row][col]) {
        col++
        continue
      }
      const start = col
      while (col < matrix.size && matrix.data[row][col]) col++
      segments.push(`M${start} ${row}h${col - start}v1h-${col - start}z`)
    }
  }
  return { size: matrix.size, path: segments.join(''), encodedUrl }
}

export function formatDisplayUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const path = parsed.pathname === '/' && !parsed.search && !parsed.hash ? '' : parsed.pathname
    return `${parsed.host}${path}${parsed.search}${parsed.hash}`
  } catch {
    return url
  }
}
