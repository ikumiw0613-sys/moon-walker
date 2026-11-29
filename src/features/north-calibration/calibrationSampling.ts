import { normalizeAzimuth, normalizeSignedAngle } from '../../shared/math/angles'
import { isAbsoluteOrientation } from '../device-orientation/absoluteOrientation'
import { deviceOrientationToMatrix } from '../device-orientation/deviceRotation'
import type { RawOrientationEvent } from '../device-orientation/useDeviceOrientation'
import { getHorizontalCalibration } from './horizontalCalibration'

export const CALIBRATION_SAMPLING_LIMITS = {
  durationMs: 1500,
  maximumDurationMs: 2200,
  minimumSamples: 12,
  sampleIntervalMs: 100,
  maximumGapMs: 500,
  settlingMs: 500,
  jumpDegrees: 5,
  candidateRangeDegrees: 3.5,
  headingRangeDegrees: 3.5,
  tiltRangeDegrees: 4,
  driftDegrees: 1.5,
  maximumAccuracyDegrees: 15,
  minimumHorizontalLength: 0.93,
  maximumRollSine: 0.26,
  minimumUprightSine: 0.9,
} as const

type Sample = { at: number; heading: number; beta: number; gamma: number; candidate: number }
export type CalibrationMeasurement = {
  phase: 'waiting' | 'settling' | 'collecting' | 'unstable' | 'accuracy' | 'complete'
  message: string
  progress: number
  northCorrection: number | null
}
export type CalibrationCollection = CalibrationMeasurement & {
  samples: Sample[]
  lastValid: Sample | null
  lastEventAt: number | null
  consecutiveJumps: number
  sourceKey: string | null
  screenAngle: number | null
  notBefore: number
}

/** Median on an unwrapped occupied arc; only a narrow arc can pass calibration. */
export function circularMedianAndRange(values: number[]) {
  if (!values.length || !values.every(Number.isFinite)) return null
  const angles = values.map(normalizeAzimuth).sort((a, b) => a - b)
  let largestGap = -1
  let start = angles[0]
  for (let i = 0; i < angles.length; i++) {
    const next = angles[(i + 1) % angles.length]
    const gap = (i === angles.length - 1 ? next + 360 : next) - angles[i]
    if (gap > largestGap) { largestGap = gap; start = next }
  }
  const unwrapped = angles.map(angle => normalizeAzimuth(angle - start)).sort((a, b) => a - b)
  const mid = Math.floor(unwrapped.length / 2)
  const median = unwrapped.length % 2 ? unwrapped[mid] : (unwrapped[mid - 1] + unwrapped[mid]) / 2
  return { median: normalizeSignedAngle(start + median), range: 360 - largestGap }
}

function hasAcceptableUprightPose(event: RawOrientationEvent, horizontalLength: number | null): boolean {
  const limits = CALIBRATION_SAMPLING_LIMITS
  if (horizontalLength === null || horizontalLength < limits.minimumHorizontalLength) return false
  if (event.alpha === null || event.beta === null || event.gamma === null) return false
  if (![event.alpha, event.beta, event.gamma].every(Number.isFinite)) return false
  const rotation = deviceOrientationToMatrix(event.alpha, event.beta, event.gamma)
  return rotation[2][1] >= limits.minimumUprightSine && Math.abs(rotation[2][0]) <= limits.maximumRollSine
}

function circularMean(values: number[]): number | null {
  let sinSum = 0
  let cosSum = 0
  for (const value of values) {
    const rad = value * Math.PI / 180
    sinSum += Math.sin(rad)
    cosSum += Math.cos(rad)
  }
  if (Math.hypot(sinSum, cosSum) < 1e-6) return null
  return Math.atan2(sinSum, cosSum) * 180 / Math.PI
}

function halfSplitDrift(values: number[]): number {
  const half = Math.floor(values.length / 2)
  if (half < 4) return 0
  const firstHalf = circularMean(values.slice(0, half))
  const secondHalf = circularMean(values.slice(-half))
  if (firstHalf === null || secondHalf === null) return Infinity
  return Math.abs(normalizeSignedAngle(secondHalf - firstHalf))
}

export function createCalibrationCollection(now: number, message = '向きを保ってください。測定の準備をしています。'): CalibrationCollection {
  return { phase: 'settling', message, progress: 0, northCorrection: null, samples: [],
    lastValid: null, lastEventAt: null, consecutiveJumps: 0, sourceKey: null, screenAngle: null,
    notBefore: now + CALIBRATION_SAMPLING_LIMITS.settlingMs }
}

function clearSamples(state: CalibrationCollection, phase: CalibrationMeasurement['phase'], message: string): CalibrationCollection {
  return { ...state, phase, message, progress: 0, northCorrection: null, samples: [], lastValid: null, consecutiveJumps: 0 }
}

/** Use one accepted event for both pose and north reference. */
export function collectCalibrationEvent(
  previous: CalibrationCollection, event: RawOrientationEvent, now: number, screenAngle: number | null,
): CalibrationCollection {
  const limits = CALIBRATION_SAMPLING_LIMITS
  const age = now - event.receivedAt
  const fresh = Number.isFinite(age) && age >= 0 && age <= limits.maximumGapMs
  if (isAbsoluteOrientation(event) && fresh) {
    const horizontal = getHorizontalCalibration(event)
    const state = { ...createCalibrationCollection(now), screenAngle }
    // ブラウザが提供する絶対方位には、相対方位とコンパスの突き合わせが不要。
    return horizontal.canCalibrate && hasAcceptableUprightPose(event, horizontal.horizontalLength)
      ? { ...state, phase: 'complete', message: 'センサーの準備完了', progress: 1,
        northCorrection: horizontal.northCorrection }
      : clearSamples(state, 'waiting', 'スマホを縦にして、まっすぐ前に向けてください。')
  }
  const sourceKey = `${event.eventType}:${event.absolute}`
  if (previous.sourceKey !== null && (previous.sourceKey !== sourceKey || previous.screenAngle !== screenAngle)) {
    return { ...createCalibrationCollection(now, '取得条件が変わりました。向きを保って、もう一度測定します。'),
      sourceKey, screenAngle, lastEventAt: event.receivedAt }
  }
  if (previous.phase === 'complete') return previous
  if (!fresh) {
    return { ...createCalibrationCollection(now, '新しいセンサー値を待っています。向きを保ってください。'), sourceKey, screenAngle }
  }
  if (previous.lastEventAt !== null && event.receivedAt < previous.lastEventAt) {
    return { ...createCalibrationCollection(now, '測定時刻が変わりました。もう一度測定します。'), sourceKey, screenAngle }
  }
  if (event.receivedAt === previous.lastEventAt) return previous
  let state = { ...previous, sourceKey, screenAngle, lastEventAt: event.receivedAt }
  if (previous.lastValid && event.receivedAt - previous.lastValid.at > limits.maximumGapMs) {
    return { ...createCalibrationCollection(now, '測定が途切れました。向きを保って、もう一度測定します。'),
      sourceKey, screenAngle, lastEventAt: event.receivedAt }
  }
  if (event.receivedAt < state.notBefore) return state

  const horizontal = getHorizontalCalibration(event)
  const upright = hasAcceptableUprightPose(event, horizontal.horizontalLength)
  if (!horizontal.canCalibrate || !upright || horizontal.northCorrection === null || horizontal.compassHeading === null) {
    return clearSamples(state, 'waiting', !horizontal.isHorizontal || !upright
      ? 'スマホを縦にして、まっすぐ前に向けてください。向きを保つと測定を始めます。'
      : '北基準の方位を待っています。端末にコンパスがあり、ブラウザでモーションセンサーが許可されているか確認してください。')
  }
  const accuracy = event.webkitCompassAccuracy
  // Missing accuracy is unsupported, not "uncalibrated". Do not block such devices.
  if (accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > limits.maximumAccuracyDegrees)) {
    return clearSamples(state, 'accuracy', accuracy < 0
      ? 'コンパスが未校正です。端末をゆっくり動かしてから、向きを保ってください。'
      : 'コンパスの精度が低下しています。場所を変えて、もう一度測定してください。')
  }
  const sample: Sample = { at: event.receivedAt, heading: horizontal.compassHeading,
    beta: event.beta!, gamma: event.gamma!, candidate: horizontal.northCorrection }
  const last = previous.lastValid
  if (last && (['heading', 'beta', 'gamma', 'candidate'] as const).some(
    key => Math.abs(normalizeSignedAngle(sample[key] - last[key])) > limits.jumpDegrees,
  )) {
    const consecutiveJumps = previous.consecutiveJumps + 1
    if (consecutiveJumps >= 2) {
      return clearSamples(state, 'unstable', '向きが変わりました。静止して測り直します。')
    }
    // An isolated spike is excluded without making it the next comparison baseline.
    return { ...state, consecutiveJumps, phase: 'unstable', message: 'もう少し静止してください。急な変化を除いて測定しています。' }
  }
  state = { ...state, lastValid: sample, consecutiveJumps: 0 }
  const lastTaken = state.samples.at(-1)
  if (lastTaken && sample.at - lastTaken.at < limits.sampleIntervalMs) return state
  const samples = [...state.samples, sample]
  const elapsed = sample.at - samples[0].at
  const candidateValues = samples.map(value => value.candidate)
  const headingValues = samples.map(value => value.heading)
  const candidate = circularMedianAndRange(candidateValues)!
  const stable = candidate.range <= limits.candidateRangeDegrees
    && circularMedianAndRange(headingValues)!.range <= limits.headingRangeDegrees
    && (['beta', 'gamma'] as const).every(key => circularMedianAndRange(samples.map(value => value[key]))!.range <= limits.tiltRangeDegrees)
    && halfSplitDrift(candidateValues) <= limits.driftDegrees
    && halfSplitDrift(headingValues) <= limits.driftDegrees
  if (!stable) {
    // Restart the whole interval; a narrow tail cannot borrow time from an unstable prefix.
    return clearSamples(state, 'unstable', 'もう少し静止してください。向きのばらつきがあるため測り直します。')
  }
  if (elapsed >= limits.durationMs && samples.length >= limits.minimumSamples) {
    return { ...state, samples, phase: 'complete', message: 'センサーの準備完了', progress: 1,
      northCorrection: candidate.median }
  }
  if (elapsed >= limits.maximumDurationMs) {
    return clearSamples(state, 'waiting', '測定値が足りません。向きを保って、もう一度測定します。')
  }
  return { ...state, samples, phase: 'collecting', progress: Math.min(0.99, elapsed / limits.durationMs),
    message: '測定しています。向きを保ってください。' }
}
