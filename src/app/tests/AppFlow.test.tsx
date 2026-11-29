// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { LocationState } from '../../features/geolocation/types'

const requestLocation = vi.fn()
const mocks = vi.hoisted(() => ({ state: { status: 'idle' } as LocationState, above: false }))
vi.mock('../../features/geolocation/useGeolocation', () => ({ useGeolocation: () => ({ state: mocks.state, requestLocation }) }))
vi.mock('../../features/moon/astronomy', () => ({
  getMoonPosition: () => ({ azimuth: 180, altitude: mocks.above ? 30 : -30, isAboveHorizon: mocks.above }),
  getNextMoonrise: () => new Date(2026, 9, 11, 18, 30),
}))
vi.mock('../../pages/debug/DebugPage', () => ({ DebugPage: () => <main>DEBUG_PAGE</main> }))

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    current: { time: 1794207600, temperature_2m: 15, cloud_cover: 20, weather_code: 1 },
  }) }))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  requestLocation.mockClear()
  mocks.state = { status: 'idle' }
  mocks.above = false
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root.render(<App />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function clickLink(path: string) {
  const link = container.querySelector<HTMLAnchorElement>(`a[href="${path}"]`)!
  expect(link).not.toBeNull()
  await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
}

async function updateMoon(above: boolean) {
  mocks.above = above
  mocks.state = { status: 'success', location: { latitude: 35, longitude: 139, accuracy: 10, timestamp: 0 } }
  await act(async () => root.render(<App />))
}

describe('frontend prototype navigation', () => {
  it('準備中はARへ進めず、ARの直接アクセスでも北基準の準備を案内する', async () => {
    expect(container.textContent).toContain('現在地の月を確認しています')
    await updateMoon(true)
    expect(window.location.pathname).toBe('/')
    expect(container.querySelector('a[href="/calibration"]')?.textContent).toBe('月を探す')
    await clickLink('/calibration')
    expect(window.location.pathname).toBe('/calibration')
    expect(container.textContent).toContain('向きセンサー')
    expect(container.querySelector('a[href="/ar"]')).toBeNull()
    await act(async () => {
      window.history.replaceState(null, '', '/ar')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(window.location.pathname).toBe('/ar')
    expect(container.textContent).not.toContain('月まで')
    expect(container.textContent).toContain('月を探す準備ができていません')
    expect(container.querySelector('video')).toBeNull()
    expect(requestLocation).toHaveBeenCalledTimes(1)
  })

  it('月の観測データをナビゲーションから開ける', async () => {
    await clickLink('/moon-info')
    expect(container.textContent).toContain('観測日時')
    for (const label of ['方位角', '高度', '月齢', '照明率']) expect(container.textContent).toContain(label)
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('月の情報')
    // モックの状態はidleのままなので、月の情報画面でも取得を要求する。
    expect(requestLocation).toHaveBeenCalledTimes(2)
  })

  it('popstateによる履歴移動と直接URLの表示に対応する', async () => {
    await act(async () => {
      window.history.replaceState(null, '', '/calibration')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await act(async () => {
      window.history.replaceState(null, '', '/moon-info/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(container.textContent).toContain('観測日時')
    await act(async () => {
      window.history.replaceState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(container.textContent).toContain('現在地の月を確認しています')
  })

  it('月の情報では地平線の下にある間は探しに行けず、月が出ると準備画面に進める', async () => {
    await updateMoon(false)
    await clickLink('/moon-info')
    expect(container.querySelector('a[href="/calibration"]')).toBeNull()
    const button = container.querySelector<HTMLButtonElement>('button[aria-describedby="moon-search-unavailable"]')!
    expect(button.disabled).toBe(true)
    expect(container.textContent).toContain('月が地平線の下にあるため、今は探せません。')
    await act(async () => button.click())
    expect(window.location.pathname).toBe('/moon-info')

    await updateMoon(true)
    expect(container.querySelector('#moon-search-unavailable')).toBeNull()
    await clickLink('/calibration')
    expect(window.location.pathname).toBe('/calibration')
  })

  it('月が出ていない間はホームで待機し、10秒ごとの更新で月を探すボタンが使える', async () => {
    vi.useFakeTimers()
    // Remount so the waiting page's interval uses the fake clock.
    await act(async () => root.unmount())
    root = createRoot(container)
    await updateMoon(false)
    expect(window.location.pathname).toBe('/')
    expect(container.textContent).toContain('今は月が見えません')
    expect(container.textContent).toContain('次に見えるのは')
    expect(container.querySelector('a[href="/calibration"]')).toBeNull()
    const historyLength = window.history.length
    mocks.above = true
    await act(async () => vi.advanceTimersByTime(10000))
    expect(window.location.pathname).toBe('/')
    expect(window.history.length).toBe(historyLength)
    await clickLink('/calibration')
    expect(window.location.pathname).toBe('/calibration')
    expect(container.textContent).toContain('向きセンサー')
  })

  it('画面に戻ったときも月の状態を再判定する', async () => {
    await updateMoon(false)
    mocks.above = true
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(window.location.pathname).toBe('/')
    expect(container.querySelector('a[href="/calibration"]')?.textContent).toBe('月を探す')
  })

  it('観測画面の直接アクセスでは、現在地の再取得と方位補正を案内する', async () => {
    mocks.state = { status: 'error', message: '位置情報の利用が許可されていません。' }
    await act(async () => {
      window.history.replaceState(null, '', '/observe')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(container.textContent).toContain('位置情報の利用が許可されていません。')
    expect(container.querySelector('.sky-dome-surface')).toBeNull()
    await act(async () => container.querySelector<HTMLButtonElement>('.mw-location-refresh button')!.click())
    expect(requestLocation).toHaveBeenLastCalledWith('button')
    await updateMoon(true)
    expect(container.textContent).toContain('方位補正が必要です')
    expect(container.querySelector('.sky-dome-surface')).toBeNull()
    await clickLink('/calibration')
    expect(container.textContent).toContain('向きセンサー')
  })

  it('位置情報を取得できない場合は待機ページで再取得を案内する', async () => {
    mocks.state = { status: 'error', message: '位置情報を許可してください。' }
    await act(async () => root.render(<App />))
    expect(window.location.pathname).toBe('/')
    expect(container.textContent).toContain('位置情報を許可してください。')
    const retry = container.querySelector<HTMLButtonElement>('button')!
    await act(async () => retry.click())
    expect(requestLocation).toHaveBeenCalledTimes(2)
  })
})
