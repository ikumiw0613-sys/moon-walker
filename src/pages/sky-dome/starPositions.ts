export const STAR_COUNT = 3000
export const DOME_RADIUS = 100
const SEED = 0x6d2b79f5

export function createSeededRandom(initialSeed: number) {
  let seed = initialSeed
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 2 ** 32
  }
}

export function createStarPositions(): Float32Array {
  const random = createSeededRandom(SEED)
  const positions = new Float32Array(STAR_COUNT * 3)
  for (let i = 0; i < positions.length; i += 3) {
    // Equal bands of height on a sphere have equal surface area.
    const y = random() * 2 - 1
    const angle = random() * 2 * Math.PI
    const ringRadius = Math.sqrt(1 - y * y) * DOME_RADIUS
    positions[i] = Math.cos(angle) * ringRadius
    positions[i + 1] = y * DOME_RADIUS
    positions[i + 2] = Math.sin(angle) * ringRadius
  }
  return positions
}
