/** Blackbody chromaticity from the Kang et al. approximation, then XYZ to linear sRGB. */
export function temperatureToLinearRgb(kelvin: number): [number, number, number] {
  const temperature = Number.isFinite(kelvin) ? Math.min(25_000, Math.max(2_500, kelvin)) : 6_500
  const t = 1_000 / temperature
  const cool = temperature <= 4_000
  const x = cool
    ? ((-0.2661239 * t - 0.2343580) * t + 0.8776956) * t + 0.179910
    : ((-3.0258469 * t + 2.1070379) * t + 0.2226347) * t + 0.240390
  const y = cool
    ? ((-0.9549476 * x - 1.37418593) * x + 2.09137015) * x - 0.16748867
    : ((3.0817580 * x - 5.87338670) * x + 3.75112997) * x - 0.37001483

  // Y is set to 1. Apparent brightness comes from the star's magnitude.
  const X = x / y
  const Z = (1 - x - y) / y
  const red = Math.max(0, 3.240970 * X - 1.537383 - 0.498611 * Z)
  const green = Math.max(0, -0.969244 * X + 1.875968 + 0.041555 * Z)
  const blue = Math.max(0, 0.055630 * X - 0.203977 + 1.056972 * Z)
  const peak = Math.max(red, green, blue)
  return [red / peak, green / peak, blue / peak]
}
