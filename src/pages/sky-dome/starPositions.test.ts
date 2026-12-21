import { expect, it } from 'vitest'
import { createStarPositions, DOME_RADIUS, STAR_COUNT } from './starPositions'

it('reproduces 3,000 positions on a spherical shell with comparable density in each octant', () => {
  const positions = createStarPositions()
  expect(positions).toEqual(createStarPositions())
  expect(positions).toHaveLength(STAR_COUNT * 3)

  const octants = Array.from({ length: 8 }, () => 0)
  let maximumRadiusError = 0
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3)
    maximumRadiusError = Math.max(maximumRadiusError, Math.abs(Math.hypot(x, y, z) - DOME_RADIUS))
    const octant = (x >= 0 ? 4 : 0) + (y >= 0 ? 2 : 0) + (z >= 0 ? 1 : 0)
    octants[octant] += 1
  }

  expect(maximumRadiusError).toBeLessThan(0.00001)
  expect(Math.min(...octants)).toBeGreaterThan(STAR_COUNT / 8 * 0.85)
  expect(Math.max(...octants)).toBeLessThan(STAR_COUNT / 8 * 1.15)
})
