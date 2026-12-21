import { createSeededRandom, createStarPositions, STAR_COUNT } from './starPositions'
import { temperatureToLinearRgb } from './starColor'

// Each array follows the same star order. Position and color use three values per star.
export type StarData = {
  positions: Float32Array
  magnitudes: Float32Array
  /** Linear flux relative to the brightest reference magnitude. */
  brightness: Float32Array
  /** Point diameter as a fraction of the selected maximum. */
  size: Float32Array
  temperatures: Float32Array
  linearColors: Float32Array
}

const APPEARANCE_SEED = 0x91e10da5
const TEMPERATURE_SEED = 0xa67bc951
const BRIGHTEST_MAGNITUDE = 0.5
const FAINTEST_MAGNITUDE = 6.4
const MAGNITUDE_SLOPE = 0.34

export function createPlaceholderStarData(): StarData {
  const random = createSeededRandom(APPEARANCE_SEED)
  const magnitudes = new Float32Array(STAR_COUNT)
  const brightness = new Float32Array(STAR_COUNT)
  const size = new Float32Array(STAR_COUNT)
  const temperatures = new Float32Array(STAR_COUNT)
  const linearColors = new Float32Array(STAR_COUNT * 3)
  const randomTemperature = createSeededRandom(TEMPERATURE_SEED)
  const magnitudeSpan = FAINTEST_MAGNITUDE - BRIGHTEST_MAGNITUDE
  const countScale = 10 ** (MAGNITUDE_SLOPE * magnitudeSpan) - 1

  for (let i = 0; i < STAR_COUNT; i += 1) {
    // The cumulative count grows exponentially towards fainter magnitudes.
    const magnitude = BRIGHTEST_MAGNITUDE + Math.log10(1 + countScale * random()) / MAGNITUDE_SLOPE
    const flux = 10 ** (-0.4 * (magnitude - BRIGHTEST_MAGNITUDE))
    magnitudes[i] = magnitude
    brightness[i] = flux
    size[i] = 0.35 + 0.65 * flux ** 0.32

    // Bias the synthetic sample towards cooler stars while keeping a hot tail.
    const kelvin = Math.round(3_400 + 10_600 * randomTemperature() ** 3.1)
    temperatures[i] = kelvin
    linearColors.set(temperatureToLinearRgb(kelvin), i * 3)
  }

  return { positions: createStarPositions(), magnitudes, brightness, size, temperatures, linearColors }
}
