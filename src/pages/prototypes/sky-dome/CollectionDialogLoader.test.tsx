// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LazyLunarCollectionDialog } from './CollectionDialogLoader'
import { LunarCollectionDialog } from './LunarCollection'
import { EMPTY_COLLECTION } from './lunarCollectionStore'

vi.mock('./constellationPreviewCanvas', () => ({
  loadConstellationArtMask: vi.fn().mockResolvedValue(null),
  loadConstellationPreviewGeometries: vi.fn().mockResolvedValue({}),
  renderConstellationPreview: vi.fn(),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('shows loading state, recovers from dialog lazy-chunk load failure via retry, and supports closing cleanly', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const close = vi.fn()
  const refresh = vi.fn()
  let attempt = 0
  const loader = vi.fn(async () => {
    attempt += 1
    if (attempt === 1) throw new Error('ChunkLoadError: network offline')
    return { default: LunarCollectionDialog }
  })

  await act(async () => {
    root.render(
      <LazyLunarCollectionDialog
        today="2026-01-18"
        snapshot={{ raw: null, collection: EMPTY_COLLECTION, error: '' }}
        refresh={refresh}
        close={close}
        initialSection="constellations"
        loader={loader}
      />,
    )
  })

  // First load fails cleanly into the fallback dialog without crashing.
  expect(loader).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('コレクション画面を読み込めませんでした')
  const buttons = [...container.querySelectorAll('button')]
  const retryBtn = buttons.find(button => button.textContent === '再試行')!
  const closeBtn = buttons.find(button => button.textContent === '閉じる')!
  expect(retryBtn).toBeDefined()
  expect(closeBtn).toBeDefined()

  // Clicking close works even in error state.
  await act(async () => closeBtn.click())
  expect(close).toHaveBeenCalledTimes(1)

  // Clicking retry triggers a fresh dynamic import and recovers cleanly.
  await act(async () => retryBtn.click())
  await act(async () => vi.dynamicImportSettled())
  expect(loader).toHaveBeenCalledTimes(2)
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('CONSTELLATION COLLECTION')
})

it('recovers from inner ConstellationCollection lazy-chunk failure without breaking Records or Landscapes tabs', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let attempt = 0
  const constellationLoader = vi.fn(async () => {
    attempt += 1
    if (attempt === 1) throw new Error('ChunkLoadError: constellation chunk offline')
    const mod = await import('./ConstellationCollection')
    return { default: mod.ConstellationCollection }
  })

  await act(async () => {
    root.render(
      <LunarCollectionDialog
        today="2026-01-18"
        snapshot={{ raw: null, collection: EMPTY_COLLECTION, error: '' }}
        refresh={vi.fn()}
        close={vi.fn()}
        initialSection="constellations"
        constellationLoader={constellationLoader}
      />,
    )
  })

  expect(constellationLoader).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('星座コレクションを読み込めませんでした')

  // Switching to Records tab remains fully functional even when constellation chunk failed.
  const backBtn = [...container.querySelectorAll('button')].find(button => button.textContent === '観測記録に戻る')!
  await act(async () => backBtn.click())
  expect(container.querySelector('#lunar-collection-title')?.textContent).toBe('LUNAR COLLECTION')

  // Return to Constellation tab -> second attempt succeeds cleanly.
  const constellationTab = [...container.querySelectorAll<HTMLButtonElement>('.lunar-section-tabs button')].find(button => button.textContent === '星座')!
  await act(async () => constellationTab.click())
  await act(async () => vi.dynamicImportSettled())
  expect(constellationLoader).toHaveBeenCalledTimes(2)
  expect(container.querySelector('[data-testid="constellation-unlocked-count"]')?.textContent).toContain('0')
})
