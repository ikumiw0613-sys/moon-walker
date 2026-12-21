export const DEFAULT_LANDSCAPE_ID = 'mountain'

// When changing a price, keep its previous value in pastPrices for backup validation.
export const LANDSCAPES = {
  mountain: {
    name: '静寂の山岳',
    description: '山並みの彼方に、小さな街明かりが灯る夜の風景。',
    price: 0,
    pastPrices: [] as readonly number[],
  },
  ocean: {
    name: '月光の海',
    description: '深い青の海面に、細かなさざ波と水平線が広がる夜の風景。',
    price: 30,
    pastPrices: [0] as readonly number[],
  },
}

export type LandscapeId = keyof typeof LANDSCAPES
export const LANDSCAPE_IDS = Object.keys(LANDSCAPES) as LandscapeId[]

export function isLandscapeId(value: unknown): value is LandscapeId {
  return typeof value === 'string' && Object.hasOwn(LANDSCAPES, value)
}
