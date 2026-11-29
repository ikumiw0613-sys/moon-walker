import { useEffect, useRef, useState } from 'react'
import { isAbsoluteOrientation } from './absoluteOrientation'
import { releaseOrientationBridge } from './orientationTransitionBridge'

type OrientationStatus = 'idle' | 'requesting' | 'waiting' | 'active' | 'unsupported' | 'denied' | 'unavailable' | 'error'

type OrientationState = {
  status: OrientationStatus
  alpha: number | null
  beta: number | null
  gamma: number | null
  absolute: boolean
  compassHeading: number | null
  message: string
}

type OrientationEventConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: (absolute?: boolean) => Promise<'granted' | 'denied'>
}

const NO_DATA_TIMEOUT_MS = 5000
const EMPTY_VALUES = { alpha: null, beta: null, gamma: null, absolute: false, compassHeading: null }
let permissionGranted = false

function canStartWithoutPermission(): boolean {
  return typeof window !== 'undefined' && getInitialState().status === 'idle'
    && (permissionGranted || typeof (window.DeviceOrientationEvent as OrientationEventConstructor).requestPermission !== 'function')
}

export type RawOrientationEvent = {
  sequence?: number
  alpha: number | null
  beta: number | null
  gamma: number | null
  absolute: boolean
  eventType: string
  receivedAt: number
  webkitCompassHeading: number | undefined
  webkitCompassAccuracy: number | undefined
}

function getInitialState(): OrientationState {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return { ...EMPTY_VALUES, status: 'unsupported', message: 'このブラウザは向きセンサーに対応していません。' }
  }
  if (!window.isSecureContext) {
    return { ...EMPTY_VALUES, status: 'unsupported', message: '向きセンサーの確認にはHTTPSで開いてください。' }
  }
  return { ...EMPTY_VALUES, status: 'idle', message: 'ボタンを押すと向きセンサーの確認を開始します。' }
}

export function useDeviceOrientation({ autoStart = false, requireAbsolute = false, requireRelative = false, onSample }: {
  autoStart?: boolean
  requireAbsolute?: boolean
  requireRelative?: boolean
  // Imperative consumers opt out of per-event React state and diagnostics.
  onSample?: (sample: RawOrientationEvent | null) => void
} = {}) {
  const [state, setState] = useState<OrientationState>(() => autoStart && canStartWithoutPermission()
    ? { ...EMPTY_VALUES, status: 'waiting', message: 'センサー値を待っています…' } : getInitialState())
  const [enabled, setEnabled] = useState(() => autoStart && canStartWithoutPermission())
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const [diagnostics, setDiagnostics] = useState<{
    lastReceived: RawOrientationEvent | null
    lastAccepted: RawOrientationEvent | null
  }>({ lastReceived: null, lastAccepted: null })
  const pending = useRef(false)
  const restartPending = useRef(false)
  const mounted = useRef(false)
  const requestId = useRef(0)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!enabled) return
    restartPending.current = false
    let receivedAbsolute = false
    let absoluteEventType: string | null = null
    let lastAcceptedAt: number | null = null
    let receivedSequence = 0
    let activePublished = false
    let timeout: number

    function markUnavailable(): void {
      activePublished = false
      onSample?.(null)
      // 古い姿勢を残すと案内に使われるため、停止時は角度と方位も消す。
      setState({ ...EMPTY_VALUES, status: 'unavailable', message: lastAcceptedAt === null
        ? 'センサー値が届いていません。端末・ブラウザの対応や許可設定を確認してください。'
        : '向きセンサーの更新が止まったため、月の案内を停止しています。値の受信が再開すると案内を再開します。' })
    }

    function armTimeout(): void {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(markUnavailable, NO_DATA_TIMEOUT_MS)
    }

    armTimeout()
    // バックグラウンド中にタイマーが遅延しても、復帰時に鮮度を確認する。
    function onVisibilityChange(): void {
      if (document.visibilityState === 'hidden' && (onSample || absoluteEventType !== null)) {
        if (onSample) window.clearTimeout(timeout)
        markUnavailable()
      } else if (document.visibilityState === 'visible' && onSample) armTimeout()
      else if (document.visibilityState === 'visible' && absoluteEventType === null
        && lastAcceptedAt !== null && performance.now() - lastAcceptedAt >= NO_DATA_TIMEOUT_MS) markUnavailable()
    }
    function onPageHide(): void {
      if (onSample) window.clearTimeout(timeout)
      if (onSample || absoluteEventType !== null) markUnavailable()
    }

    function handleOrientation(event: DeviceOrientationEvent): void {
      const webkitEvent = event as DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number }
      const rawEvent: RawOrientationEvent = {
        sequence: ++receivedSequence,
        alpha: event.alpha, beta: event.beta, gamma: event.gamma,
        absolute: event.absolute, eventType: event.type, receivedAt: Date.now(),
        webkitCompassHeading: webkitEvent.webkitCompassHeading,
        webkitCompassAccuracy: webkitEvent.webkitCompassAccuracy,
      }
      const absolute = isAbsoluteOrientation(rawEvent)
      const valid = (absolute || onSample)
        ? [event.alpha, event.beta, event.gamma].every(Number.isFinite)
        : [event.alpha, event.beta, event.gamma].some(Number.isFinite)
      const accepted = valid && (!requireAbsolute || absolute) && (!requireRelative || !absolute)
        && !(receivedAbsolute && !event.absolute) && document.visibilityState !== 'hidden'
      if (!onSample) setDiagnostics((previous) => ({
        lastReceived: rawEvent,
        lastAccepted: accepted ? rawEvent : previous.lastAccepted,
      }))
      if (!accepted) {
        if (absolute && !valid && absoluteEventType === event.type) markUnavailable()
        return
      }
      if (event.absolute) receivedAbsolute = true
      absoluteEventType = absolute ? event.type : null

      lastAcceptedAt = performance.now()
      // 標準の絶対方位イベントは、端末が静止している間は届かないことがある。
      if (absolute) window.clearTimeout(timeout)
      else armTimeout()
      onSample?.(rawEvent)
      if (onSample && activePublished) return
      activePublished = true
      const compass = rawEvent.webkitCompassHeading
      setState({
        status: 'active',
        alpha: event.alpha,
        beta: event.beta,
        gamma: event.gamma,
        absolute: event.absolute,
        compassHeading: typeof compass === 'number' && Number.isFinite(compass) && compass >= 0 ? compass : null,
        message: '取得中です。スマートフォンを傾けてみてください。',
      })
    }

    window.addEventListener('deviceorientation', handleOrientation)
    window.addEventListener('deviceorientationabsolute', handleOrientation)
    releaseOrientationBridge()
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('deviceorientation', handleOrientation)
      window.removeEventListener('deviceorientationabsolute', handleOrientation)
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, connectionAttempt, requireAbsolute, requireRelative, onSample])

  function stop() {
    requestId.current += 1
    pending.current = false
    restartPending.current = false
    setEnabled(false)
    setState(getInitialState())
    setDiagnostics({ lastReceived: null, lastAccepted: null })
  }

  function retryConnection(): void {
    if (!mounted.current || pending.current || restartPending.current || state.status !== 'unavailable') return
    // 許可済みの受信監視だけを作り直す。連打しても監視を重複させない。
    restartPending.current = true
    setState({ ...EMPTY_VALUES, status: 'waiting', message: '向きセンサーに再接続しています。センサー値を待っています…' })
    setDiagnostics({ lastReceived: null, lastAccepted: null })
    setConnectionAttempt(previous => previous + 1)
  }

  async function requestPermission(): Promise<void> {
    if (pending.current || enabled) return
    const initialState = getInitialState()
    if (initialState.status === 'unsupported') {
      setState(initialState)
      return
    }

    pending.current = true
    const attempt = ++requestId.current
    setState({ ...EMPTY_VALUES, status: 'requesting', message: 'センサーの利用許可を確認しています。' })
    try {
      const orientationEvent = window.DeviceOrientationEvent as OrientationEventConstructor
      // iPhoneの許可要求は、ボタン操作から直接呼び出す。
      if (!permissionGranted && typeof orientationEvent.requestPermission === 'function') {
        const permission = await orientationEvent.requestPermission(true)
        if (!mounted.current || attempt !== requestId.current) return
        if (permission !== 'granted') {
          setState({ ...EMPTY_VALUES, status: 'denied', message: '向きセンサーの利用が許可されませんでした。' })
          return
        }
        permissionGranted = true
      }
      if (!mounted.current || attempt !== requestId.current) return
      setState({ ...EMPTY_VALUES, status: 'waiting', message: 'センサー値を待っています…' })
      setEnabled(true)
    } catch {
      if (mounted.current && attempt === requestId.current) {
        setState({ ...EMPTY_VALUES, status: 'error', message: 'センサーを開始できませんでした。ブラウザの許可設定を確認してください。' })
      }
    } finally {
      if (attempt === requestId.current) pending.current = false
    }
  }

  return { state, requestPermission, retryConnection, diagnostics, stop }
}
