export const DISCOVERY_LOCK_MS = 300
export const DISCOVERY_CONFIRM_MS = 1_200
export const DISCOVERY_APPROACH_START_MS = DISCOVERY_LOCK_MS + DISCOVERY_CONFIRM_MS
export const DISCOVERY_FADE_MS = 2_000
export const DISCOVERY_TOTAL_MS = DISCOVERY_APPROACH_START_MS + DISCOVERY_FADE_MS
export const VIEWING_MOON_MAGNIFICATION = 6

export function viewingMoonMagnification(exploration: number) {
  return Math.max(exploration, VIEWING_MOON_MAGNIFICATION)
}

export function interpolateMoonMagnification(from: number, to: number, progress: number) {
  const t = Math.max(0, Math.min(1, progress))
  return from + (to - from) * (t * t * (3 - 2 * t))
}

export type PresentationPhase = 'IDLE' | 'DISCOVERY_ANIMATION' | 'VIEWING'

export type MoonPresentation = {
  phase: PresentationPhase
  source: 'capture' | 'preview' | null
  enabled: boolean
  animationCount: number
  showHud: boolean
  magnification: number | null
}

export type PresentationAction =
  | { type: 'capture' | 'release' | 'cancel' | 'interrupt' | 'toggle-hud' }
  | { type: 'magnify'; value: number }
  | { type: 'preview'; phase: 'DISCOVERY_ANIMATION' | 'VIEWING' }
  | { type: 'finish'; animationCount: number }
  | { type: 'enable'; enabled: boolean }

export const INITIAL_MOON_PRESENTATION: MoonPresentation = {
  phase: 'IDLE', source: null, enabled: true, animationCount: 0, showHud: false, magnification: null,
}

function cancel(state: MoonPresentation): MoonPresentation {
  return state.phase === 'IDLE' ? state : { ...state, phase: 'IDLE', source: null, showHud: false, magnification: null }
}

export function updateMoonPresentation(state: MoonPresentation, action: PresentationAction): MoonPresentation {
  switch (action.type) {
    case 'capture':
      if (state.phase !== 'IDLE') return state
      return state.enabled
        ? { ...state, phase: 'DISCOVERY_ANIMATION', source: 'capture', animationCount: state.animationCount + 1 }
        : { ...state, phase: 'VIEWING', source: 'capture' }
    case 'preview':
      if (state.phase === action.phase && state.source === 'preview') return state
      return { ...state, phase: action.phase, source: 'preview',
        showHud: false, magnification: null,
        animationCount: state.animationCount + Number(action.phase === 'DISCOVERY_ANIMATION') }
    case 'release':
      return state.phase === 'DISCOVERY_ANIMATION' && state.source === 'capture' ? cancel(state) : state
    case 'interrupt':
      return state.phase === 'DISCOVERY_ANIMATION' ? cancel(state) : state
    case 'toggle-hud':
      return state.phase === 'VIEWING' ? { ...state, showHud: !state.showHud } : state
    case 'magnify':
      return state.phase === 'VIEWING' && Number.isFinite(action.value) ? { ...state, magnification: action.value } : state
    case 'cancel':
      return cancel(state)
    case 'finish':
      return state.phase === 'DISCOVERY_ANIMATION' && state.animationCount === action.animationCount
        ? { ...state, phase: 'VIEWING' } : state
    case 'enable':
      if (state.enabled === action.enabled) return state
      return { ...(state.phase === 'DISCOVERY_ANIMATION' ? cancel(state) : state), enabled: action.enabled }
  }
}
