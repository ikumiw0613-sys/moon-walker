import { expect, it } from 'vitest'
import { INITIAL_MOON_PRESENTATION, interpolateMoonMagnification, updateMoonPresentation, viewingMoonMagnification } from './moonPresentation'

const initial = INITIAL_MOON_PRESENTATION
const capture = updateMoonPresentation(initial, { type: 'capture' })

it('presents a capture once and preserves the run count on entry to viewing', () => {
  expect(capture).toMatchObject({ phase: 'DISCOVERY_ANIMATION', source: 'capture', animationCount: 1 })
  expect(updateMoonPresentation(capture, { type: 'capture' })).toBe(capture)
  const viewing = updateMoonPresentation(capture, { type: 'finish', animationCount: 1 })
  expect(viewing).toMatchObject({ phase: 'VIEWING', source: 'capture', animationCount: 1 })
  expect(updateMoonPresentation(viewing, { type: 'capture' })).toBe(viewing)
})

it('keeps automatic viewing through release and suspension until a manual exit', () => {
  const viewing = updateMoonPresentation(capture, { type: 'finish', animationCount: 1 })
  expect(updateMoonPresentation(viewing, { type: 'release' })).toBe(viewing)
  expect(updateMoonPresentation(viewing, { type: 'interrupt' })).toBe(viewing)
  const withHud = updateMoonPresentation(viewing, { type: 'toggle-hud' })
  const zoomed = updateMoonPresentation(withHud, { type: 'magnify', value: 2.5 })
  expect(zoomed).toMatchObject({ phase: 'VIEWING', showHud: true, magnification: 2.5 })
  const released = updateMoonPresentation(zoomed, { type: 'cancel' })
  expect(released).toMatchObject({ phase: 'IDLE', source: null, animationCount: 1 })
  expect(released).toMatchObject({ showHud: false, magnification: null })
  expect(updateMoonPresentation(released, { type: 'capture' })).toMatchObject({
    phase: 'DISCOVERY_ANIMATION', animationCount: 2,
  })
})

it('eases from the exploration scale to at least six times the angular size', () => {
  expect(viewingMoonMagnification(1)).toBe(6)
  expect(viewingMoonMagnification(4)).toBe(6)
  expect(viewingMoonMagnification(7)).toBe(7)
  expect(interpolateMoonMagnification(4, 6, -0.1)).toBe(4)
  expect(interpolateMoonMagnification(4, 6, .25)).toBeCloseTo(4.3125)
  expect(interpolateMoonMagnification(4, 6, .5)).toBe(5)
  expect(interpolateMoonMagnification(4, 6, 1.1)).toBe(6)
})

it('ignores stale completions after a cancellation or a new run', () => {
  const released = updateMoonPresentation(capture, { type: 'release' })
  expect(updateMoonPresentation(released, { type: 'finish', animationCount: 1 })).toBe(released)
  const next = updateMoonPresentation(released, { type: 'capture' })
  expect(updateMoonPresentation(next, { type: 'finish', animationCount: 1 })).toBe(next)
})

it('opens viewing immediately with the automatic animation disabled', () => {
  const disabled = updateMoonPresentation(initial, { type: 'enable', enabled: false })
  expect(updateMoonPresentation(disabled, { type: 'capture' })).toMatchObject({
    phase: 'VIEWING', source: 'capture', animationCount: 0,
  })
  expect(updateMoonPresentation(capture, { type: 'enable', enabled: false })).toMatchObject({
    phase: 'IDLE', enabled: false, animationCount: 1,
  })
})

it('keeps presentation previews independent of automatic capture release', () => {
  const animation = updateMoonPresentation(initial, { type: 'preview', phase: 'DISCOVERY_ANIMATION' })
  expect(updateMoonPresentation(animation, { type: 'release' })).toBe(animation)
  const viewing = updateMoonPresentation(animation, { type: 'preview', phase: 'VIEWING' })
  expect(viewing).toMatchObject({ phase: 'VIEWING', source: 'preview', animationCount: 1 })
  expect(updateMoonPresentation(viewing, { type: 'cancel' })).toMatchObject({ phase: 'IDLE', source: null })
})
