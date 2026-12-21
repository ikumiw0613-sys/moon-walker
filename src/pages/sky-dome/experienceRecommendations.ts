import { Body, Equator, Horizon, Illumination, Observer } from 'astronomy-engine'

export type RecommendedSkySite = {
  latitude: number
  longitude: number
  altitudeMeters?: number
}

export type RecommendedSkyResult = {
  date: Date
  moonAltitude: number
  moonAzimuth: number
  moonFraction: number
  sunAltitude: number
  visibleConstellations: number
  usedFallback: boolean
  evaluatedCount: number
}

// Representative anchor coordinates (J2000 RA in hours, Dec in degrees) for our 12 constellations.
const CONSTELLATION_ANCHORS: readonly { id: string; ra: number; dec: number }[] = [
  { id: 'orion', ra: 5.58, dec: -1.2 },
  { id: 'taurus', ra: 4.60, dec: 16.5 },
  { id: 'gemini', ra: 7.58, dec: 28.0 },
  { id: 'leo', ra: 10.14, dec: 12.0 },
  { id: 'ursa-major', ra: 11.89, dec: 53.7 },
  { id: 'virgo', ra: 13.42, dec: -11.2 },
  { id: 'lyra', ra: 18.62, dec: 38.8 },
  { id: 'cygnus', ra: 20.69, dec: 45.3 },
  { id: 'scorpius', ra: 16.49, dec: -26.4 },
  { id: 'cassiopeia', ra: 0.95, dec: 60.7 },
  { id: 'pegasus', ra: 23.08, dec: 15.2 },
  { id: 'andromeda', ra: 1.16, dec: 35.6 },
]

export const RECOMMENDATION_LIMITS = {
  maxSearchDays: 29,
  coarseStepHours: 3,
  maxEvaluations: 260,
  minMoonAltitude: 15,
  maxMoonAltitude: 60,
  idealMoonAltitude: 35,
  maxSunAltitudeStrict: -12,
  maxSunAltitudeRelaxed: -6,
  minMoonFraction: 0.22,
} as const

type Candidate = {
  date: Date
  moonAltitude: number
  moonAzimuth: number
  moonFraction: number
  sunAltitude: number
  visibleConstellations: number
  score: number
  strict: boolean
}

function evaluateTime(date: Date, observer: Observer): Candidate {
  const sunEq = Equator(Body.Sun, date, observer, true, true)
  const sunHor = Horizon(date, observer, sunEq.ra, sunEq.dec, 'normal')
  const moonEq = Equator(Body.Moon, date, observer, true, true)
  const moonHor = Horizon(date, observer, moonEq.ra, moonEq.dec, 'normal')
  const moonFraction = Illumination(Body.Moon, date).phase_fraction

  const strict = sunHor.altitude <= RECOMMENDATION_LIMITS.maxSunAltitudeStrict
    && moonHor.altitude >= RECOMMENDATION_LIMITS.minMoonAltitude
    && moonHor.altitude <= RECOMMENDATION_LIMITS.maxMoonAltitude
    && moonFraction >= RECOMMENDATION_LIMITS.minMoonFraction

  let visibleConstellations = 0
  if (sunHor.altitude <= RECOMMENDATION_LIMITS.maxSunAltitudeRelaxed && moonHor.altitude > 5) {
    for (const anchor of CONSTELLATION_ANCHORS) {
      const hor = Horizon(date, observer, anchor.ra, anchor.dec, 'normal')
      if (hor.altitude >= 18 && hor.altitude <= 82) visibleConstellations += 1
    }
  }

  let score = 0
  // Prefer dark night sky (astronomical/nautical twilight).
  if (sunHor.altitude <= -18) score += 40
  else if (sunHor.altitude <= -12) score += 32
  else if (sunHor.altitude <= -6) score += 14
  else score -= 40 + sunHor.altitude * 2

  // Prefer Moon comfortably visible in 15°..60°, peaking around ~35°.
  if (moonHor.altitude >= RECOMMENDATION_LIMITS.minMoonAltitude
    && moonHor.altitude <= RECOMMENDATION_LIMITS.maxMoonAltitude) {
    score += 36 - Math.abs(moonHor.altitude - RECOMMENDATION_LIMITS.idealMoonAltitude) * 0.55
  } else if (moonHor.altitude > 0) {
    score += 8 - Math.abs(moonHor.altitude - RECOMMENDATION_LIMITS.idealMoonAltitude) * 0.35
  } else {
    score -= 80
  }

  // Avoid near-new moon; favor waxing/waning gibbous and quarter moons with rich terminator relief.
  if (moonFraction >= RECOMMENDATION_LIMITS.minMoonFraction) {
    score += 24 - Math.abs(moonFraction - 0.68) * 18
  } else {
    score -= 30
  }

  // Reward having multiple representative constellations well positioned above the horizon.
  score += Math.min(visibleConstellations, 6) * 2.5

  return {
    date,
    moonAltitude: moonHor.altitude,
    moonAzimuth: moonHor.azimuth,
    moonFraction,
    sunAltitude: sunHor.altitude,
    visibleConstellations,
    score,
    strict,
  }
}

function fallbackDate(referenceDate: Date): Date {
  // Next local 21:00 (or same-day 21:00 if before 21:00) as an intuitive evening fallback.
  const result = new Date(referenceDate.getTime())
  result.setSeconds(0, 0)
  if (result.getHours() >= 21) result.setDate(result.getDate() + 1)
  result.setHours(21, 0, 0, 0)
  return result
}

/**
 * Searches forward from `referenceDate` using Astronomy Engine under strict iteration caps
 * to pick a pleasant night-sky epoch with the Moon comfortably above the horizon (15°–60°),
 * low solar altitude, non-new phase, and representative constellations visible.
 */
export function findRecommendedExperienceDate(
  site: RecommendedSkySite,
  referenceDate: Date = new Date(),
): RecommendedSkyResult {
  const latitude = Number.isFinite(site.latitude) ? Math.max(-90, Math.min(90, site.latitude)) : 35.68
  const longitude = Number.isFinite(site.longitude) ? Math.max(-180, Math.min(180, site.longitude)) : 139.76
  const altitudeMeters = Number.isFinite(site.altitudeMeters) ? site.altitudeMeters! : 0
  const observer = new Observer(latitude, longitude, altitudeMeters)

  const base = new Date(referenceDate.getTime())
  base.setMinutes(0, 0, 0)

  const stepMs = RECOMMENDATION_LIMITS.coarseStepHours * 60 * 60 * 1000
  const maxCoarseSteps = Math.min(
    Math.floor((RECOMMENDATION_LIMITS.maxSearchDays * 24) / RECOMMENDATION_LIMITS.coarseStepHours),
    RECOMMENDATION_LIMITS.maxEvaluations - 6,
  )

  let evaluatedCount = 0
  let bestStrict: Candidate | null = null
  let bestAny: Candidate | null = null

  // Stage 1: Coarse scan across up to 29 days (full lunar cycle) with bounded iterations.
  for (let i = 0; i <= maxCoarseSteps && evaluatedCount < RECOMMENDATION_LIMITS.maxEvaluations - 5; i += 1) {
    const candidate = evaluateTime(new Date(base.getTime() + i * stepMs), observer)
    evaluatedCount += 1

    if (!bestAny || candidate.score > bestAny.score) bestAny = candidate
    if (candidate.strict && (!bestStrict || candidate.score > bestStrict.score)) {
      bestStrict = candidate
    }
    // Early exit once we've scanned at least 7 days and already found an excellent strict night.
    if (bestStrict && i >= Math.floor((7 * 24) / RECOMMENDATION_LIMITS.coarseStepHours) && bestStrict.score >= 95) {
      break
    }
  }

  let chosen = bestStrict ?? bestAny
  let usedFallback = !bestStrict

  // Stage 2: Fine refinement (±60 min in 30-min increments) around the best coarse candidate.
  if (chosen) {
    const centerMs = chosen.date.getTime()
    for (const offsetMinutes of [-60, -30, 30, 60]) {
      if (evaluatedCount >= RECOMMENDATION_LIMITS.maxEvaluations) break
      const refined = evaluateTime(new Date(centerMs + offsetMinutes * 60 * 1000), observer)
      evaluatedCount += 1
      if (chosen.strict) {
        if (refined.strict && refined.score > chosen.score) chosen = refined
      } else if (refined.strict || refined.score > chosen.score) {
        chosen = refined
        if (refined.strict) usedFallback = false
      }
    }
  }

  if (!chosen || chosen.moonAltitude <= 0) {
    const fb = evaluateTime(fallbackDate(referenceDate), observer)
    evaluatedCount += 1
    chosen = chosen && chosen.moonAltitude > fb.moonAltitude ? chosen : fb
    usedFallback = true
  }

  return {
    date: chosen.date,
    moonAltitude: chosen.moonAltitude,
    moonAzimuth: chosen.moonAzimuth,
    moonFraction: chosen.moonFraction,
    sunAltitude: chosen.sunAltitude,
    visibleConstellations: chosen.visibleConstellations,
    usedFallback,
    evaluatedCount,
  }
}
