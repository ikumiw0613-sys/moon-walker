// @vitest-environment jsdom
import { act, useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CONSTELLATION_SEASONS, CONSTELLATIONS, CONSTELLATIONS_BY_SEASON } from './constellationCatalog'
import { ConstellationCollection } from './ConstellationCollection'
import {
  availablePoints, COLLECTION_KEY, EMPTY_COLLECTION, localDate, localObservationTime,
  OBSERVATION_POINTS, readCollection, restoreCollection,
} from './lunarCollectionStore'
import type { LunarRecord } from './lunarCollectionStore'

vi.mock('./constellationPreviewCanvas', () => ({
  loadConstellationArtMask: vi.fn().mockResolvedValue(null),
  loadConstellationPreviewGeometries: vi.fn().mockResolvedValue({}),
  renderConstellationPreview: vi.fn(),
}))

function observations(count: number): LunarRecord[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(2024, 0, index + 1, 12)
    return {
      date: localDate(date),
      observedAt: localObservationTime(date),
      fraction: 0.5,
      phaseDegrees: 90,
      points: OBSERVATION_POINTS,
    }
  })
}

function Harness({ debugOverride = false, onDisableDebugOverride }: {
  debugOverride?: boolean
  onDisableDebugOverride?: () => void
}) {
  const [snapshot, setSnapshot] = useState(readCollection)
  const refresh = useCallback(() => setSnapshot(readCollection()), [])
  if (!snapshot.collection) return null
  return (
    <ConstellationCollection
      collection={snapshot.collection}
      refresh={refresh}
      debugOverride={debugOverride}
      onDisableDebugOverride={onDisableDebugOverride}
    />
  )
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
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

it('renders all 12 constellations across the 4 seasonal tabs with previews, prices, and non-color shortage cues', async () => {
  // 10 LP earned: insufficient for 20 LP and 30 LP constellations.
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(1) }, null)
  await act(async () => root.render(<Harness />))

  expect(container.querySelector('[data-testid="constellation-balance"]')?.textContent).toContain('10')
  expect(container.querySelector('[data-testid="constellation-unlocked-count"]')?.textContent).toContain('0')
  expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0')

  const seenIds = new Set<string>()
  for (const season of CONSTELLATION_SEASONS) {
    const tab = container.querySelector<HTMLButtonElement>(`#constellation-tab-${season}`)!
    await act(async () => tab.click())
    expect(tab.getAttribute('aria-selected')).toBe('true')
    const cards = [...container.querySelectorAll<HTMLElement>('.constellation-card')]
    expect(cards).toHaveLength(3)
    for (const expected of CONSTELLATIONS_BY_SEASON[season]) {
      const card = container.querySelector<HTMLElement>(`[data-constellation="${expected.id}"]`)!
      expect(card).not.toBeNull()
      seenIds.add(expected.id)
      expect(card.textContent).toContain(expected.ja)
      expect(card.textContent).toContain(expected.en)
      expect(card.textContent).toContain(`${expected.price} LP`)
      expect(card.textContent).toContain('未解放')
      expect(card.textContent).toContain(`あと ${expected.price - 10} LP 必要`)
      expect(card.querySelector('canvas[role="img"]')).not.toBeNull()
      expect(card.querySelector<HTMLButtonElement>('.constellation-unlock-btn')?.disabled).toBe(true)
    }
  }
  expect(seenIds.size).toBe(CONSTELLATIONS.length)
})

it('shows purchase confirmation with balance ledger, supports cancel, prevents rapid double-click, and toggles visibility for free', async () => {
  // 50 LP earned: enough for Orion (20 LP) + Leo (20 LP).
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(5) }, null)
  await act(async () => root.render(<Harness />))

  // Switch to Winter (no season restriction).
  await act(async () => container.querySelector<HTMLButtonElement>('#constellation-tab-冬')!.click())
  const orionCard = () => container.querySelector<HTMLElement>('[data-constellation="orion"]')!
  await act(async () => orionCard().querySelector<HTMLButtonElement>('.constellation-unlock-btn')!.click())

  // Verify confirmation content.
  const confirm = container.querySelector<HTMLElement>('.constellation-confirm')!
  expect(confirm).not.toBeNull()
  expect(confirm.textContent).toContain('オリオン座')
  expect(confirm.textContent).toContain('50 LP')
  expect(confirm.textContent).toContain('-20 LP')
  expect(confirm.textContent).toContain('30 LP')
  expect(confirm.querySelector('canvas[role="img"]')).not.toBeNull()

  // Cancel keeps state unchanged.
  const cancelBtn = [...confirm.querySelectorAll('button')].find(button => button.textContent === 'キャンセル')!
  await act(async () => cancelBtn.click())
  expect(container.querySelector('.constellation-confirm')).toBeNull()
  expect(availablePoints(readCollection().collection!)).toBe(50)

  // Open again and click confirm rapidly twice in one synchronous batch.
  await act(async () => orionCard().querySelector<HTMLButtonElement>('.constellation-unlock-btn')!.click())
  const submit = container.querySelector<HTMLButtonElement>('.constellation-confirm-submit')!
  await act(async () => {
    submit.click()
    submit.click()
  })

  expect(container.querySelector('.constellation-confirm')).toBeNull()
  expect(container.querySelector('[role="status"]')?.textContent).toContain('「オリオン座」を解放し、夜空に表示しました')
  expect(availablePoints(readCollection().collection!)).toBe(30)
  expect(container.querySelector('[data-testid="constellation-unlocked-count"]')?.textContent).toContain('1')
  expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('1')
  expect(orionCard().dataset.unlocked).toBe('true')
  expect(orionCard().dataset.visible).toBe('true')

  // Toggle Orion OFF and ON for free.
  await act(async () => orionCard().querySelector<HTMLButtonElement>('.constellation-toggle-btn')!.click())
  expect(orionCard().dataset.visible).toBe('false')
  expect(availablePoints(readCollection().collection!)).toBe(30)
  await act(async () => orionCard().querySelector<HTMLButtonElement>('.constellation-toggle-btn')!.click())
  expect(orionCard().dataset.visible).toBe('true')

  // Global ON/OFF and illustration-only OFF.
  const globalToggle = container.querySelector<HTMLInputElement>('#constellation-global-enabled')!
  const artToggle = container.querySelector<HTMLInputElement>('#constellation-art-enabled')!
  await act(async () => artToggle.click())
  expect(readCollection().collection!.constellations.artEnabled).toBe(false)
  expect(readCollection().collection!.constellations.enabled).toBe(true)
  await act(async () => globalToggle.click())
  expect(readCollection().collection!.constellations.enabled).toBe(false)
  expect(artToggle.disabled).toBe(true)
})

it('does not show unlock success or alter state when storage write fails during confirmation', async () => {
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(3) }, null)
  await act(async () => root.render(<Harness />))

  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="leo"] .constellation-unlock-btn')!.click())
  const beforeRaw = localStorage.getItem(COLLECTION_KEY)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('', 'QuotaExceededError')
  })
  await act(async () => container.querySelector<HTMLButtonElement>('.constellation-confirm-submit')!.click())

  expect(container.querySelector('.constellation-confirm')).not.toBeNull()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('保存できません')
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(beforeRaw)
  expect(readCollection().collection!.constellations.purchases).toEqual([])
})

it('re-validates balance on confirmation if another tab spent LP while the confirmation screen was open', async () => {
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(2) }, null)
  await act(async () => root.render(<Harness />))

  // Open confirmation for Leo (20 LP) while balance is 20 LP.
  await act(async () => container.querySelector<HTMLButtonElement>('[data-constellation="leo"] .constellation-unlock-btn')!.click())

  // Simulate another tab spending the 20 LP on Orion directly in localStorage before user taps confirm.
  const otherTab = {
    ...readCollection().collection!,
    constellations: { purchases: [{ id: 'orion' as const, points: 20 }], visible: ['orion' as const], enabled: true, artEnabled: true },
  }
  localStorage.setItem(COLLECTION_KEY, JSON.stringify(otherTab))

  await act(async () => container.querySelector<HTMLButtonElement>('.constellation-confirm-submit')!.click())
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('不足')
  expect(readCollection().collection!.constellations.purchases).toEqual([{ id: 'orion', points: 20 }])
  expect(availablePoints(readCollection().collection!)).toBe(0)
})
