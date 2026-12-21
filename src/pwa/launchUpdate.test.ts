// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { canAutoUpdateOnLaunch, LAUNCH_UPDATE_CHECK_TIMEOUT_MS, prepareLaunchUpdate } from './launchUpdate'
import { createServiceWorkerUpdates, UPDATE_ACTIVATION_TIMEOUT_MS } from './serviceWorkerUpdates'

class WorkerDouble extends EventTarget {
  state: ServiceWorkerState
  postMessage = vi.fn()
  constructor(state: ServiceWorkerState) { super(); this.state = state }
  change(state: ServiceWorkerState) { this.state = state; this.dispatchEvent(new Event('statechange')) }
  asWorker() { return this as unknown as ServiceWorker }
}

const cleanups: (() => void)[] = []
function fixture(waiting = true) {
  const previous = new WorkerDouble('activated')
  const candidate = new WorkerDouble(waiting ? 'installed' : 'installing')
  const container = Object.assign(new EventTarget(), { controller: previous.asWorker() })
  const registration = Object.assign(new EventTarget(), {
    waiting: waiting ? candidate.asWorker() : null,
    installing: waiting ? null : candidate.asWorker(),
    update: vi.fn().mockResolvedValue(undefined),
  })
  const reload = vi.fn()
  const updates = createServiceWorkerUpdates(() => container as unknown as ServiceWorkerContainer, reload)
  const register = vi.fn(async () => {
    cleanups.push(updates.observe(registration as unknown as ServiceWorkerRegistration))
    return registration as unknown as ServiceWorkerRegistration
  })
  const eligible = vi.fn(() => true)
  const onApplying = vi.fn()
  const start = () => prepareLaunchUpdate(register, updates, eligible, onApplying)
  const reply = (type: string) => container.dispatchEvent(new MessageEvent('message', { data: { type }, source: candidate.asWorker() }))
  return { previous, candidate, container, registration, reload, updates, register, eligible, onApplying, start, reply }
}

afterEach(() => {
  for (const dispose of cleanups.splice(0)) dispose()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
})

it('permits only the visible, online, already controlled standalone home launch', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: { controller: {} } })
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  history.replaceState(null, '', '/')
  expect(canAutoUpdateOnLaunch()).toBe(true)
  for (const route of ['/experience', '/ar', '/calibration', '/moon-info']) {
    history.replaceState(null, '', route)
    expect(canAutoUpdateOnLaunch()).toBe(false)
  }
  history.replaceState(null, '', '/')
  vi.mocked(window.matchMedia).mockReturnValue({ matches: false } as MediaQueryList)
  expect(canAutoUpdateOnLaunch()).toBe(false)
  vi.stubGlobal('navigator', { standalone: true, onLine: true, serviceWorker: { controller: {} } })
  expect(canAutoUpdateOnLaunch()).toBe(true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  expect(canAutoUpdateOnLaunch()).toBe(false)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.stubGlobal('navigator', { standalone: true, onLine: false, serviceWorker: { controller: {} } })
  expect(canAutoUpdateOnLaunch()).toBe(false)
  vi.stubGlobal('navigator', { standalone: true, onLine: true, serviceWorker: { controller: null } })
  expect(canAutoUpdateOnLaunch()).toBe(false)
})

it('automatically activates an already waiting update, and reloads only after switching controllers', async () => {
  vi.useFakeTimers()
  const f = fixture()
  const launch = f.start()
  await vi.advanceTimersByTimeAsync(0)
  expect(f.onApplying).toHaveBeenCalledOnce()
  expect(f.candidate.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ACTIVATE_UPDATE' })
  expect(f.reload).not.toHaveBeenCalled()
  f.container.controller = f.candidate.asWorker()
  f.container.dispatchEvent(new Event('controllerchange'))
  f.container.dispatchEvent(new Event('controllerchange'))
  expect(f.reload).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(UPDATE_ACTIVATION_TIMEOUT_MS + 1000)
  await launch
})

it('automatically activates an installation that finishes during the startup window', async () => {
  vi.useFakeTimers()
  const f = fixture(false)
  const launch = f.start()
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.candidate.postMessage).not.toHaveBeenCalled()
  f.registration.installing = null
  f.registration.waiting = f.candidate.asWorker()
  f.candidate.change('installed')
  await vi.advanceTimersByTimeAsync(0)
  expect(f.candidate.postMessage).toHaveBeenCalledOnce()
  f.reply('UPDATE_BLOCKED')
  await launch
  expect(f.updates.getSnapshot().status).toBe('error')
  expect(f.reload).not.toHaveBeenCalled()
})

it('opens the saved build after the startup deadline instead of activating a late update', async () => {
  vi.useFakeTimers()
  const f = fixture(false)
  const launch = f.start()
  await vi.advanceTimersByTimeAsync(LAUNCH_UPDATE_CHECK_TIMEOUT_MS)
  await launch
  f.candidate.change('installed')
  expect(f.updates.getSnapshot().status).toBe('available')
  expect(f.candidate.postMessage).not.toHaveBeenCalled()
  expect(f.onApplying).not.toHaveBeenCalled()
})

it('checks once and does not wait for the full deadline if no update exists', async () => {
  const f = fixture(false)
  f.registration.installing = null
  await f.start()
  expect(f.registration.update).toHaveBeenCalledOnce()
  expect(f.onApplying).not.toHaveBeenCalled()
})

it('does not apply a waiting update if the app becomes ineligible before activation', async () => {
  const f = fixture()
  f.eligible.mockReturnValueOnce(true).mockReturnValue(false)
  await f.start()
  expect(f.candidate.postMessage).not.toHaveBeenCalled()
  expect(f.updates.getSnapshot().status).toBe('available')
})

it('leaves non-standalone or offline launches unblocked and never activates automatically', async () => {
  const f = fixture()
  f.eligible.mockReturnValue(false)
  await f.start()
  expect(f.register).toHaveBeenCalledOnce()
  expect(f.candidate.postMessage).not.toHaveBeenCalled()
})

it('falls back when registration or an update check fails', async () => {
  const a = fixture(false)
  a.register.mockRejectedValueOnce(new Error('offline'))
  await a.start()
  expect(a.onApplying).not.toHaveBeenCalled()
  const b = fixture(false)
  b.registration.installing = null
  b.registration.update.mockRejectedValueOnce(new Error('offline'))
  await b.start()
  expect(b.onApplying).not.toHaveBeenCalled()
})

it('does not loop on a failed auto-activation and keeps the manual retry available', async () => {
  vi.useFakeTimers()
  const f = fixture()
  const launch = f.start()
  await vi.advanceTimersByTimeAsync(0)
  f.reply('UPDATE_BLOCKED')
  await launch
  expect(f.candidate.postMessage).toHaveBeenCalledOnce()
  expect(f.reload).not.toHaveBeenCalled()
  f.updates.apply()
  expect(f.candidate.postMessage).toHaveBeenCalledTimes(2)
  f.reply('UPDATE_FAILED')
})
