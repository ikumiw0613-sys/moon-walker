import { expect, it } from 'vitest'
import { createPlaceholderStarData } from './starData'
import { createStarPositions, STAR_COUNT } from './starPositions'

it('retains the existing positions and reproduces the per-star data', () => {
  const stars = createPlaceholderStarData()
  expect(stars.positions).toEqual(createStarPositions())
  expect(stars).toEqual(createPlaceholderStarData())
  expect(stars.magnitudes).toHaveLength(STAR_COUNT)
  expect(stars.brightness).toHaveLength(STAR_COUNT)
  expect(stars.size).toHaveLength(STAR_COUNT)
})

it('generates many faint stars and sizes brighter stars larger within the footprint limit', () => {
  const { magnitudes, brightness, size } = createPlaceholderStarData()
  const brightCount = magnitudes.filter(value => value <= 2.5).length
  const faintCount = magnitudes.filter(value => value >= 5).length
  expect(brightCount).toBeGreaterThan(50)
  expect(brightCount).toBeLessThan(160)
  expect(faintCount).toBeGreaterThan(1800)
  expect(magnitudes.every(value => value >= 0.5 && value <= 6.4)).toBe(true)
  expect(brightness.every(value => value > 0 && value <= 1)).toBe(true)
  expect(size.every(value => value > 0 && value <= 1)).toBe(true)
  const brightest = brightness.indexOf(Math.max(...brightness))
  const faintest = brightness.indexOf(Math.min(...brightness))
  expect(size[brightest]).toBeGreaterThan(size[faintest])
})
