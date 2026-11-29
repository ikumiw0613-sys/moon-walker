import { describe, expect, it } from 'vitest'
import { INITIAL_MOON_DISCOVERY, MOON_HOLD_MS } from './moonDiscovery'
import type { MoonDiscovery } from './moonDiscovery'
import {
  advanceMoonCaptureGlow,
  CAPTURE_PULSE_END_MS,
  CAPTURE_PULSE_PEAK_MS,
  INITIAL_CAPTURE_GLOW_STATE,
} from './moonGlowEffect'

function stepSeries(
  initial: typeof INITIAL_CAPTURE_GLOW_STATE,
  startAt: number,
  steps: number,
  stepMs: number,
  angleToMoon: number | null,
  discovery: MoonDiscovery,
  viewing: boolean,
  multiplier = 1.65,
) {
  let result = advanceMoonCaptureGlow(initial, startAt, angleToMoon, discovery, viewing, true, multiplier)
  for (let index = 1; index <= steps; index++) {
    result = advanceMoonCaptureGlow(
      result.state, startAt + index * stepMs, angleToMoon, discovery, viewing, true, multiplier,
    )
  }
  return result
}

describe('advanceMoonCaptureGlow', () => {
  it('stays neutral when searching far from the moon or when multiplier is 1', () => {
    const far: MoonDiscovery = { ...INITIAL_MOON_DISCOVERY, phase: 'SEARCHING', reason: null }
    const result = stepSeries(INITIAL_CAPTURE_GLOW_STATE, 0, 10, 50, 25, far, false, 1.65)
    expect(result.strengthScale).toBe(1)
    expect(result.widthScale).toBe(1)
    expect(result.active).toBe(false)

    const natural = stepSeries(INITIAL_CAPTURE_GLOW_STATE, 0, 10, 50, 1, { ...far, phase: 'FOUND' }, false, 1)
    expect(natural.strengthScale).toBe(1)
    expect(natural.widthScale).toBe(1)
    expect(natural.active).toBe(false)
  })

  it('ramps up smoothly on approach, strengthens during hold, pulses on capture, and settles back', () => {
    const searching: MoonDiscovery = { ...INITIAL_MOON_DISCOVERY, phase: 'SEARCHING', reason: null }
    const approaching = stepSeries(INITIAL_CAPTURE_GLOW_STATE, 0, 20, 50, 5, searching, false)
    expect(approaching.strengthScale).toBeGreaterThan(1.05)
    expect(approaching.strengthScale).toBeLessThan(1.3)
    expect(approaching.widthScale).toBeGreaterThan(1.02)

    const acquiring: MoonDiscovery = { ...searching, phase: 'ACQUIRING', elapsedMs: MOON_HOLD_MS * 0.8 }
    const holding = stepSeries(approaching.state, 1_000, 20, 50, 1.5, acquiring, false)
    expect(holding.strengthScale).toBeGreaterThan(approaching.strengthScale)
    expect(holding.widthScale).toBeGreaterThan(approaching.widthScale)

    const found: MoonDiscovery = { ...searching, phase: 'FOUND', elapsedMs: MOON_HOLD_MS, finds: 1 }
    const peak = stepSeries(holding.state, 2_000, Math.ceil(CAPTURE_PULSE_PEAK_MS / 50), 50, 1, found, false)
    expect(peak.strengthScale).toBeGreaterThan(holding.strengthScale)
    expect(peak.strengthScale).toBeLessThanOrEqual(1.65)
    expect(peak.widthScale).toBeGreaterThan(holding.widthScale)
    expect(peak.active).toBe(true)

    const settled = stepSeries(
      peak.state, 2_000 + CAPTURE_PULSE_PEAK_MS, Math.ceil((CAPTURE_PULSE_END_MS + 2_500) / 50), 50, 1, found, false,
    )
    expect(settled.strengthScale).toBe(1)
    expect(settled.widthScale).toBe(1)
    expect(settled.active).toBe(false)
  })

  it('smoothly returns to baseline when entering viewing mode', () => {
    const found: MoonDiscovery = { ...INITIAL_MOON_DISCOVERY, phase: 'FOUND', elapsedMs: MOON_HOLD_MS, reason: null, finds: 1 }
    const peak = stepSeries(INITIAL_CAPTURE_GLOW_STATE, 0, 14, 50, 1, found, false)
    expect(peak.strengthScale).toBeGreaterThan(1.4)

    const mid = advanceMoonCaptureGlow(peak.state, 750, 1, found, true, true, 1.65)
    expect(mid.strengthScale).toBeLessThan(peak.strengthScale)
    expect(mid.strengthScale).toBeGreaterThan(1)
    expect(mid.active).toBe(true)

    const done = stepSeries(mid.state, 750, 60, 50, 1, found, true)
    expect(done.strengthScale).toBe(1)
    expect(done.widthScale).toBe(1)
    expect(done.active).toBe(false)
  })
})
