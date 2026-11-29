export const MOON_ACQUIRE_DEGREES = 3
export const MOON_RELEASE_DEGREES = 5
export const MOON_HOLD_MS = 1_000
export const MOON_MAX_FRAME_GAP_MS = 350
export const MOON_SENSOR_MAX_AGE_MS = 1_500

export type DiscoveryPhase = 'SEARCHING' | 'ACQUIRING' | 'FOUND'
export const discoveryReasons = {
  observation: '有効な観測地点・日時を待っています',
  moon: '月の位置データが無効です',
  camera: 'カメラ姿勢が無効です',
  angle: '月までの角度差が無効です',
  sensor: '有効なセンサー値を待っています',
  stale: 'センサー値が古くなりました',
  horizon: '月は地平線の下にあります',
  hidden: '月の描画を待っています（非表示を含む）',
  behind: '月はカメラの背後にあります',
  offscreen: '月は画面の外にあります',
  suspended: '描画の再開を待っています',
  preview: '手動プレビュー中です',
  viewing: '観賞中は自動捕捉を休止します',
  rearm: '月から視線を外すと自動捕捉を再開します',
}
export type DiscoveryReason = keyof typeof discoveryReasons

export type MoonDiscovery = {
  phase: DiscoveryPhase
  elapsedMs: number
  lastFrameAt: number | null
  reason: DiscoveryReason | null
  finds: number
}

export const INITIAL_MOON_DISCOVERY: MoonDiscovery = {
  phase: 'SEARCHING', elapsedMs: 0, lastFrameAt: null, reason: 'observation', finds: 0,
}

export function resetMoonDiscovery(current: MoonDiscovery, reason: DiscoveryReason | null): MoonDiscovery {
  if (current.phase === 'SEARCHING' && current.reason === reason) return current
  return { ...INITIAL_MOON_DISCOVERY, finds: current.finds, reason }
}

export function updateMoonDiscovery(current: MoonDiscovery, at: number, angle: number | null,
  reason: DiscoveryReason | null): MoonDiscovery {
  if (reason) return resetMoonDiscovery(current, reason)
  if (angle == null || !Number.isFinite(angle) || angle < 0 || angle > 180) return resetMoonDiscovery(current, 'angle')
  if (!Number.isFinite(at)) return resetMoonDiscovery(current, 'suspended')
  if (current.phase === 'FOUND') {
    return angle > MOON_RELEASE_DEGREES ? resetMoonDiscovery(current, null) : current
  }
  if (angle > MOON_ACQUIRE_DEGREES) return resetMoonDiscovery(current, null)

  const gap = current.lastFrameAt == null ? Infinity : at - current.lastFrameAt
  const elapsedMs = gap >= 0 && gap <= MOON_MAX_FRAME_GAP_MS ? current.elapsedMs + gap : 0
  if (elapsedMs >= MOON_HOLD_MS) {
    return { phase: 'FOUND', elapsedMs: MOON_HOLD_MS, lastFrameAt: null, reason: null, finds: current.finds + 1 }
  }
  return { phase: 'ACQUIRING', elapsedMs, lastFrameAt: at, reason: null, finds: current.finds }
}

export function moonDiscoveryProgress(discovery: MoonDiscovery) {
  return Math.floor(100 * discovery.elapsedMs / MOON_HOLD_MS)
}

export function moonSensorReason(usable: boolean, ageMs: number | null): DiscoveryReason | null {
  if (!usable || ageMs == null || !Number.isFinite(ageMs) || ageMs < 0) return 'sensor'
  return ageMs > MOON_SENSOR_MAX_AGE_MS ? 'stale' : null
}

// The camera is centered at the observer and uses a symmetric perspective frustum.
// Test the center of the drawn lunar disk, before perspective division.
export function moonProjectionReason(x: number, y: number, z: number, scaleX: number, scaleY: number): DiscoveryReason | null {
  if (!Number.isFinite(x + y + z + scaleX + scaleY) || scaleX <= 0 || scaleY <= 0) return 'camera'
  if (z >= 0) return 'behind'
  if (Math.abs(x * scaleX) > -z || Math.abs(y * scaleY) > -z) return 'offscreen'
  return null
}
