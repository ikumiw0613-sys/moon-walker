import { useEffect, useState } from 'react'

function readScreenAngle(legacyFallback: boolean) {
  return window.screen.orientation?.angle ?? (legacyFallback && Number.isFinite(window.orientation) ? window.orientation : undefined)
}

export function useScreenOrientationAngle({ legacyFallback = false, enabled = true } = {}) {
  const [screenAngle, setScreenAngle] = useState(() => readScreenAngle(legacyFallback))

  useEffect(() => {
    if (!enabled) return
    const screenOrientation = window.screen.orientation
    const updateScreenAngle = () => setScreenAngle(readScreenAngle(legacyFallback))
    updateScreenAngle()
    screenOrientation?.addEventListener('change', updateScreenAngle)
    window.addEventListener('orientationchange', updateScreenAngle)
    return () => {
      screenOrientation?.removeEventListener('change', updateScreenAngle)
      window.removeEventListener('orientationchange', updateScreenAngle)
    }
  }, [enabled, legacyFallback])
  return screenAngle
}
