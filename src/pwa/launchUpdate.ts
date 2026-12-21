import { serviceWorkerUpdates, UPDATE_ACTIVATION_TIMEOUT_MS } from './serviceWorkerUpdates'
import { registerServiceWorker } from './registerServiceWorker'

export const LAUNCH_UPDATE_CHECK_TIMEOUT_MS = 4000

type Updates = Pick<typeof serviceWorkerUpdates, 'getSnapshot' | 'subscribe' | 'apply'>

export function canAutoUpdateOnLaunch() {
  // The installed PWA launches at /. Never interrupt a direct observation or a browser tab.
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return Boolean(standalone && window.location.pathname === '/'
    && document.visibilityState === 'visible' && navigator.onLine !== false
    && 'serviceWorker' in navigator && navigator.serviceWorker.controller)
}

/**
 * Give an installed, already controlled app a short startup window to prepare a new
 * build. Once this window closes, later candidates use the existing manual notice.
 * The caller must not mount the interactive app until this promise completes.
 */
export async function prepareLaunchUpdate(
  register: () => Promise<ServiceWorkerRegistration | null> = registerServiceWorker,
  updates: Updates = serviceWorkerUpdates,
  eligible: () => boolean = canAutoUpdateOnLaunch,
  onApplying: () => void = () => {},
) {
  if (!eligible()) { void register(); return }

  const ready = await new Promise<boolean>(resolve => {
    let done = false
    const finish = (value: boolean) => {
      if (done) return
      done = true
      clearTimeout(timer)
      unsubscribe()
      resolve(value)
    }
    const timer = setTimeout(() => finish(false), LAUNCH_UPDATE_CHECK_TIMEOUT_MS)
    const check = () => {
      if (updates.getSnapshot().status === 'available') finish(true)
    }
    const unsubscribe = updates.subscribe(check)
    void register().then(registration => {
      if (done) return
      if (!registration) { finish(false); return }
      check()
      if (done || registration.installing) return
      // register() may return the old worker before the browser finishes checking.
      return registration.update().then(() => {
        check()
        if (!registration.installing && !registration.waiting) finish(false)
      })
    }).catch(() => finish(false))
  })

  // A hidden app or a departure from the home route during preparation is not safe to update.
  if (!ready || !eligible() || updates.getSnapshot().status !== 'available') return

  onApplying()
  await new Promise<void>(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      unsubscribe()
      resolve()
    }
    // Successful activation reloads the document; failures return to the saved app.
    const timer = setTimeout(finish, UPDATE_ACTIVATION_TIMEOUT_MS + 1000)
    const unsubscribe = updates.subscribe(() => {
      if (updates.getSnapshot().status === 'error') finish()
    })
    updates.apply()
    if (updates.getSnapshot().status !== 'updating') finish()
  })
}
