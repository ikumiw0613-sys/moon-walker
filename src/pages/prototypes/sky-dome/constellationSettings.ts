import artDefinitions from './constellationArtDefinitions.json'
import definitions from './constellationDefinitions.json'

export type ConstellationSettings = {
  enabled: boolean
  selected: readonly string[]
  opacity: number
  starHighlight: boolean
  coreBrightness: number
  haloStrength: number
  haloRadius: number
  artEnabled: boolean
  artSelected: readonly string[]
  artUnlocked: readonly string[]
  artOutlineEnabled: boolean
  artFillEnabled: boolean
  artGlowEnabled: boolean
  artOutlineOpacity: number
  artFillOpacity: number
  artGlowStrength: number
  artSearchFactor: number
  artViewingFactor: number
  artMoonAttenuation: boolean
}

export const CONSTELLATION_MODE_SCALE = {
  search: { star: 0.5, line: 0.65 },
  viewing: { star: 1, line: 1 },
} as const

export const CONSTELLATION_IDS = definitions.map(({ id }) => id)
export const CONSTELLATION_ART_IDS = Object.keys(artDefinitions)
export const DEFAULT_CONSTELLATION_SETTINGS: ConstellationSettings = {
  enabled: false,
  selected: CONSTELLATION_IDS,
  opacity: 0.55,
  starHighlight: true,
  coreBrightness: 1.9,
  haloStrength: 0.52,
  haloRadius: 0.62,
  artEnabled: false,
  artSelected: CONSTELLATION_ART_IDS,
  artUnlocked: CONSTELLATION_ART_IDS,
  artOutlineEnabled: true,
  artFillEnabled: true,
  artGlowEnabled: true,
  artOutlineOpacity: 0.22,
  artFillOpacity: 0.06,
  artGlowStrength: 0.04,
  artSearchFactor: 0.6,
  artViewingFactor: 1,
  artMoonAttenuation: true,
}
