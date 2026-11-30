import definitions from './constellationDefinitions.json'

export type ConstellationSettings = { enabled: boolean; selected: readonly string[]; opacity: number }

export const CONSTELLATION_IDS = definitions.map(({ id }) => id)
export const DEFAULT_CONSTELLATION_SETTINGS: ConstellationSettings = {
  enabled: false,
  selected: CONSTELLATION_IDS,
  opacity: 0.45,
}
