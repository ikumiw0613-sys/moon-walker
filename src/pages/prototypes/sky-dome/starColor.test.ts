import { expect, it } from 'vitest'
import { temperatureToLinearRgb } from './starColor'

it('converts warm, yellow-white, near-white and blue-white blackbodies to linear sRGB', () => {
  const warm = temperatureToLinearRgb(3400)
  const yellowWhite = temperatureToLinearRgb(5000)
  const white = temperatureToLinearRgb(6500)
  const blueWhite = temperatureToLinearRgb(12000)

  expect(warm[0]).toBeGreaterThan(warm[1])
  expect(warm[1]).toBeGreaterThan(warm[2])
  expect(yellowWhite[2]).toBeGreaterThan(warm[2])
  expect(Math.min(...white)).toBeGreaterThan(0.88)
  expect(blueWhite[2]).toBeGreaterThan(blueWhite[1])
  expect(blueWhite[1]).toBeGreaterThan(blueWhite[0])
})

it('keeps the output in the linear RGB range through the supported temperatures', () => {
  for (const temperature of [2500, 3400, 4000, 4001, 5000, 6500, 12000, 25000]) {
    const color = temperatureToLinearRgb(temperature)
    expect(color.every(channel => Number.isFinite(channel) && channel >= 0 && channel <= 1)).toBe(true)
    expect(Math.max(...color)).toBe(1)
  }
  expect(temperatureToLinearRgb(1000)).toEqual(temperatureToLinearRgb(2500))
  expect(temperatureToLinearRgb(50000)).toEqual(temperatureToLinearRgb(25000))
  expect(temperatureToLinearRgb(NaN)).toEqual(temperatureToLinearRgb(6500))
})
