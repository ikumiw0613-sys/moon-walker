const TRANSITION_BRIDGE_MS = 3000
let bridgeTimer: number | null = null
let bridgeActive = false
const noopOrientationListener = () => {}

function onBridgeVisibilityChange() {
  if (document.visibilityState === 'hidden') releaseOrientationBridge()
}

export function releaseOrientationBridge() {
  if (bridgeTimer !== null) {
    window.clearTimeout(bridgeTimer)
    bridgeTimer = null
  }
  if (!bridgeActive) return
  bridgeActive = false
  window.removeEventListener('deviceorientation', noopOrientationListener)
  document.removeEventListener('visibilitychange', onBridgeVisibilityChange)
  window.removeEventListener('pagehide', releaseOrientationBridge)
}

/** Keep the relative DeviceOrientation session alive across page transitions. */
export function holdOrientationDuringTransition(durationMs = TRANSITION_BRIDGE_MS) {
  if (typeof window === 'undefined' || document.visibilityState === 'hidden') return
  if (!bridgeActive) {
    bridgeActive = true
    window.addEventListener('deviceorientation', noopOrientationListener)
    document.addEventListener('visibilitychange', onBridgeVisibilityChange)
    window.addEventListener('pagehide', releaseOrientationBridge)
  }
  if (bridgeTimer !== null) window.clearTimeout(bridgeTimer)
  bridgeTimer = window.setTimeout(releaseOrientationBridge, durationMs)
}
