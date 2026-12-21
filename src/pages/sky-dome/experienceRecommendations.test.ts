import { describe, expect, it } from 'vitest'
import { findRecommendedExperienceDate, RECOMMENDATION_LIMITS } from './experienceRecommendations'
import {
  applyLocalDateInput,
  applyLocalTimeInput,
  formatExperienceDateTime,
  formatLocalDateInput,
  formatLocalTimeInput,
} from './experienceTime'

describe('findRecommendedExperienceDate', () => {
  it('picks a dark night epoch with visible non-new Moon for Tokyo from a daytime reference', () => {
    const reference = new Date('2026-11-30T03:00:00Z') // 12:00 JST (midday)
    const result = findRecommendedExperienceDate({ latitude: 35.68, longitude: 139.76, altitudeMeters: 0 }, reference)

    expect(result.usedFallback).toBe(false)
    expect(result.evaluatedCount).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxEvaluations)
    expect(result.sunAltitude).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxSunAltitudeStrict)
    expect(result.moonAltitude).toBeGreaterThanOrEqual(RECOMMENDATION_LIMITS.minMoonAltitude)
    expect(result.moonAltitude).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxMoonAltitude)
    expect(result.moonFraction).toBeGreaterThanOrEqual(RECOMMENDATION_LIMITS.minMoonFraction)
    expect(result.visibleConstellations).toBeGreaterThan(0)
  })

  it('advances past New Moon to find an illuminated Moon within the bounded lunar cycle', () => {
    // 2026-11-09 is near New Moon
    const reference = new Date('2026-11-09T12:00:00Z')
    const result = findRecommendedExperienceDate({ latitude: 35.68, longitude: 139.76 }, reference)

    expect(result.usedFallback).toBe(false)
    expect(result.evaluatedCount).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxEvaluations)
    expect(result.moonFraction).toBeGreaterThanOrEqual(RECOMMENDATION_LIMITS.minMoonFraction)
    expect(result.moonAltitude).toBeGreaterThanOrEqual(RECOMMENDATION_LIMITS.minMoonAltitude)
    expect(result.date.getTime()).toBeGreaterThan(reference.getTime())
  })

  it('works cleanly for Southern Hemisphere observers (Sydney)', () => {
    const reference = new Date('2026-07-15T02:00:00Z')
    const result = findRecommendedExperienceDate({ latitude: -33.87, longitude: 151.21 }, reference)

    expect(result.usedFallback).toBe(false)
    expect(result.evaluatedCount).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxEvaluations)
    expect(result.sunAltitude).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxSunAltitudeStrict)
    expect(result.moonAltitude).toBeGreaterThanOrEqual(RECOMMENDATION_LIMITS.minMoonAltitude)
    expect(result.moonAltitude).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxMoonAltitude)
  })

  it('returns a bounded deterministic fallback under polar midnight-sun conditions', () => {
    // Svalbard (78°N) near June solstice: Sun stays above the horizon all month.
    const reference = new Date('2026-06-21T12:00:00Z')
    const result = findRecommendedExperienceDate({ latitude: 78.22, longitude: 15.63 }, reference)

    expect(result.usedFallback).toBe(true)
    expect(result.evaluatedCount).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxEvaluations + 1)
    expect(Number.isFinite(result.date.getTime())).toBe(true)
  })

  it('handles non-finite coordinates safely without throwing', () => {
    const reference = new Date('2026-11-30T03:00:00Z')
    const result = findRecommendedExperienceDate({ latitude: Number.NaN, longitude: Number.POSITIVE_INFINITY }, reference)
    expect(Number.isFinite(result.date.getTime())).toBe(true)
    expect(result.evaluatedCount).toBeLessThanOrEqual(RECOMMENDATION_LIMITS.maxEvaluations + 1)
  })
})

describe('experienceTime helpers', () => {
  it('formats and applies local date/time inputs and rejects invalid calendar dates', () => {
    const base = new Date(2026, 10, 30, 22, 15, 0, 0)
    expect(formatLocalDateInput(base)).toBe('2026-11-30')
    expect(formatLocalTimeInput(base)).toBe('22:15')
    expect(formatExperienceDateTime(base)).toBe('2026/11/30 22:15')

    const changedDate = applyLocalDateInput(base, '2026-12-05')!
    expect(formatLocalDateInput(changedDate)).toBe('2026-12-05')
    expect(formatLocalTimeInput(changedDate)).toBe('22:15')

    const changedTime = applyLocalTimeInput(changedDate, '01:40')!
    expect(formatExperienceDateTime(changedTime)).toBe('2026/12/05 01:40')

    // Invalid calendar date (Feb 30) and malformed time are rejected.
    expect(applyLocalDateInput(base, '2026-02-30')).toBeNull()
    expect(applyLocalTimeInput(base, '25:00')).toBeNull()

    // Midnight crossing via minute offset (±12h slider math) advances/rewinds local calendar date.
    const nextDay = new Date(base.getTime() + 180 * 60_000)
    expect(formatExperienceDateTime(nextDay)).toBe('2026/12/01 01:15')
    const prevDay = new Date(new Date(2026, 11, 1, 1, 15).getTime() - 180 * 60_000)
    expect(formatExperienceDateTime(prevDay)).toBe('2026/11/30 22:15')
  })
})
