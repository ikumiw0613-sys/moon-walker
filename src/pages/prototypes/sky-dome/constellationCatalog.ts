import rawDefinitions from './constellationDefinitions.json'

export type ConstellationSeason = '春' | '夏' | '秋' | '冬'

export type ConstellationId =
  | 'leo'
  | 'ursa-major'
  | 'virgo'
  | 'lyra'
  | 'cygnus'
  | 'scorpius'
  | 'cassiopeia'
  | 'pegasus'
  | 'andromeda'
  | 'orion'
  | 'taurus'
  | 'gemini'

export type ConstellationDefinition = {
  readonly id: ConstellationId
  readonly iau: string
  readonly ja: string
  readonly en: string
  readonly season: ConstellationSeason
  readonly price: number
  readonly pastPrices: readonly number[]
}

export const CONSTELLATION_SEASONS: readonly ConstellationSeason[] = ['春', '夏', '秋', '冬']

type RawConstellationEntry = {
  id: string
  iau: string
  ja: string
  en: string
  season: string
  price: number
  pastPrices?: number[]
}

// Single source of truth: constellationDefinitions.json.
// When changing a price in the future, preserve previous values in pastPrices for backup validation.
export const CONSTELLATIONS: readonly ConstellationDefinition[] = (rawDefinitions as RawConstellationEntry[]).map(entry => ({
  id: entry.id as ConstellationId,
  iau: entry.iau,
  ja: entry.ja,
  en: entry.en,
  season: entry.season as ConstellationSeason,
  price: entry.price,
  pastPrices: entry.pastPrices ?? [],
}))

export const CONSTELLATION_IDS: readonly ConstellationId[] = CONSTELLATIONS.map(({ id }) => id)

export const CONSTELLATION_BY_ID: Readonly<Record<ConstellationId, ConstellationDefinition>> = Object.fromEntries(
  CONSTELLATIONS.map(entry => [entry.id, entry]),
) as Record<ConstellationId, ConstellationDefinition>

export const CONSTELLATIONS_BY_SEASON: Readonly<Record<ConstellationSeason, readonly ConstellationDefinition[]>> = {
  春: CONSTELLATIONS.filter(entry => entry.season === '春'),
  夏: CONSTELLATIONS.filter(entry => entry.season === '夏'),
  秋: CONSTELLATIONS.filter(entry => entry.season === '秋'),
  冬: CONSTELLATIONS.filter(entry => entry.season === '冬'),
}

export const TOTAL_CONSTELLATION_COST = CONSTELLATIONS.reduce((sum, entry) => sum + entry.price, 0)

export function isConstellationId(value: unknown): value is ConstellationId {
  return typeof value === 'string' && Object.hasOwn(CONSTELLATION_BY_ID, value)
}
