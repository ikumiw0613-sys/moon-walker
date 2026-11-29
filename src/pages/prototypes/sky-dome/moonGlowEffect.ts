import { MOON_ACQUIRE_DEGREES, MOON_HOLD_MS } from './moonDiscovery'
import type { DiscoveryPhase, MoonDiscovery } from './moonDiscovery'

export const APPROACH_GLOW_START_DEGREES = 12
export const CAPTURE_PULSE_PEAK_MS = 700
export const CAPTURE_PULSE_END_MS = 2_200
const TAU_RISE_MS = 180
const TAU_FALL_MS = 420
const MAX_STEP_MS = 100
const SETTLE_EPSILON = 0.002

export type MoonCaptureGlowState = {
  intensity: number
  spread: number
  pulseAt: number | null
  lastAt: number | null
  lastPhase: DiscoveryPhase
}

export type MoonCaptureGlowOutput = {
  state: MoonCaptureGlowState
  strengthScale: number
  widthScale: number
  active: boolean
}

export const INITIAL_CAPTURE_GLOW_STATE: MoonCaptureGlowState = {
  intensity: 0,
  spread: 0,
  pulseAt: null,
  lastAt: null,
  lastPhase: 'SEARCHING',
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function approachSmooth(current: number, target: number, dt: number) {
  if (Math.abs(target - current) <= SETTLE_EPSILON) return target
  if (dt <= 0) return current
  const tau = target > current ? TAU_RISE_MS : TAU_FALL_MS
  const next = current + (target - current) * (1 - Math.exp(-dt / tau))
  return Math.abs(target - next) <= SETTLE_EPSILON ? target : next
}

export function advanceMoonCaptureGlow(
  current: MoonCaptureGlowState,
  at: number,
  angleToMoon: number | null,
  discovery: MoonDiscovery,
  viewing: boolean,
  moonVisible: boolean,
  multiplier: number,
): MoonCaptureGlowOutput {
  const effectiveMultiplier = Number.isFinite(multiplier) ? Math.max(1, multiplier) : 1
  if (effectiveMultiplier <= 1) {
    return {
      state: {
        intensity: 0,
        spread: 0,
        pulseAt: null,
        lastAt: Number.isFinite(at) ? at : null,
        lastPhase: discovery.phase,
      },
      strengthScale: 1,
      widthScale: 1,
      active: false,
    }
  }

  let pulseAt = current.pulseAt
  if (discovery.phase === 'FOUND' && !viewing) {
    if (current.lastPhase !== 'FOUND' || pulseAt === null) pulseAt = at
  } else {
    pulseAt = null
  }

  let targetIntensity = 0
  let targetSpread = 0
  let pulsePending = false

  if (moonVisible && !viewing && angleToMoon != null && Number.isFinite(angleToMoon)) {
    if (discovery.phase === 'FOUND' && pulseAt !== null) {
      const sinceFound = Math.max(0, at - pulseAt)
      if (sinceFound < CAPTURE_PULSE_PEAK_MS) {
        targetIntensity = 1
        targetSpread = 1
        pulsePending = true
      } else if (sinceFound < CAPTURE_PULSE_END_MS) {
        const decay = 1 - smoothstep(CAPTURE_PULSE_PEAK_MS, CAPTURE_PULSE_END_MS, sinceFound)
        targetIntensity = decay
        targetSpread = decay
        pulsePending = true
      }
    } else if (discovery.phase === 'ACQUIRING') {
      const hold = smoothstep(0, 1, clamp(discovery.elapsedMs / MOON_HOLD_MS, 0, 1))
      targetIntensity = 0.35 + 0.45 * hold
      targetSpread = 0.15 + 0.35 * hold
    } else if (discovery.phase === 'SEARCHING' && discovery.reason === null && angleToMoon < APPROACH_GLOW_START_DEGREES) {
      const proximity = smoothstep(APPROACH_GLOW_START_DEGREES, MOON_ACQUIRE_DEGREES, angleToMoon)
      targetIntensity = 0.35 * proximity
      targetSpread = 0.15 * proximity
    }
  }

  const rawDt = current.lastAt === null ? 0 : at - current.lastAt
  const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, MAX_STEP_MS) : 0
  const intensity = approachSmooth(current.intensity, targetIntensity, dt)
  const spread = approachSmooth(current.spread, targetSpread, dt)
  const active = pulsePending || intensity !== targetIntensity || spread !== targetSpread
  const gain = effectiveMultiplier - 1

  return {
    state: {
      intensity,
      spread,
      pulseAt,
      lastAt: Number.isFinite(at) ? at : null,
      lastPhase: discovery.phase,
    },
    strengthScale: 1 + gain * intensity,
    widthScale: 1 + gain * 0.45 * spread,
    active,
  }
}
