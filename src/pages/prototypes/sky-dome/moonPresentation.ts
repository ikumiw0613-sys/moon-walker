export const DISCOVERY_LOCK_MS = 300
export const DISCOVERY_CONFIRM_MS = 1_200
export const DISCOVERY_FADE_MS = 1_000
export const DISCOVERY_TOTAL_MS = DISCOVERY_LOCK_MS + DISCOVERY_CONFIRM_MS + DISCOVERY_FADE_MS

export type PresentationPhase = 'IDLE' | 'DISCOVERY_ANIMATION' | 'VIEWING'

type MoonPresentation = {
  phase: PresentationPhase
  source: 'capture' | 'preview' | null
  enabled: boolean
  animationCount: number
}

type PresentationAction =
  | { type: 'capture' | 'release' | 'cancel' }
  | { type: 'preview'; phase: 'DISCOVERY_ANIMATION' | 'VIEWING' }
  | { type: 'finish'; animationCount: number }
  | { type: 'enable'; enabled: boolean }

export const INITIAL_MOON_PRESENTATION: MoonPresentation = {
  phase: 'IDLE', source: null, enabled: true, animationCount: 0,
}

function cancel(state: MoonPresentation): MoonPresentation {
  return state.phase === 'IDLE' ? state : { ...state, phase: 'IDLE', source: null }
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
        animationCount: state.animationCount + Number(action.phase === 'DISCOVERY_ANIMATION') }
    case 'release':
      return state.source === 'capture' ? cancel(state) : state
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
