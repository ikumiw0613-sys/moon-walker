// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CONSTELLATION_BY_ID, CONSTELLATIONS, TOTAL_CONSTELLATION_COST } from './constellationCatalog'
import type { ConstellationId } from './constellationCatalog'
import { LANDSCAPES } from './landscapeDefinitions'
import {
  addObservation, availablePoints, COLLECTION_KEY, constellationSpentPoints, createBackup, earnedPoints,
  EMPTY_COLLECTION, EMPTY_CONSTELLATIONS, getCollectionWriteMode, isConstellationUnlocked, isConstellationVisible,
  isLandscapeUnlocked, landscapeSpentPoints, localDate, localObservationTime, MAX_BACKUP_BYTES, OBSERVATION_POINTS,
  parseBackup, readCollection, restoreCollection, selectLandscape, setCollectionWriteMode, setConstellationDisplay,
  setConstellationVisible, spentPoints, unlockConstellation, unlockLandscape,
} from './lunarCollectionStore'
import type { LunarRecord } from './lunarCollectionStore'
import { calendarMonth } from './lunarCalendar'

function record(date = new Date()): LunarRecord {
  return { date: localDate(date), observedAt: localObservationTime(date), fraction: 0.25, phaseDegrees: 60, points: OBSERVATION_POINTS }
}

function backup(payload: unknown) {
  return new File([JSON.stringify(payload)], 'backup.json', { type: 'application/json' })
}

const observations = (count: number) => Array.from({ length: count }, (_, index) => record(new Date(2024, 0, index + 1, 12)))

beforeEach(() => {
  setCollectionWriteMode('observation')
  localStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2024, 1, 28, 23, 59, 59))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('persists one award per local day, including the day after midnight', async () => {
  const first = record()
  expect(await Promise.all([addObservation(first, () => true), addObservation(first, () => true)])).toEqual([true, false])
  expect(readCollection().collection?.observations).toEqual([first])
  vi.advanceTimersByTime(1000)
  await expect(addObservation(first, () => true)).rejects.toThrow('観測条件')
  await expect(addObservation(record(), () => false)).rejects.toThrow('観測条件')
  await expect(addObservation(record(), () => true)).resolves.toBe(true)
  expect(earnedPoints(readCollection().collection!)).toBe(20)
})

it('rejects quota failures and keeps the saved record', async () => {
  await addObservation(record(), () => true)
  const before = readCollection()
  vi.advanceTimersByTime(1000)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(addObservation(record(), () => true)).rejects.toThrow('保存できません')
  await expect(restoreCollection(EMPTY_COLLECTION, before.raw)).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(before)
})

it('round trips records, landscape progress, and constellation progress, and protects against stale replacement', async () => {
  const initial = readCollection()
  const data = {
    ...EMPTY_COLLECTION,
    observations: observations(6),
    landscapes: { purchases: [{ id: 'ocean' as const, points: 30 }], selected: 'ocean' as const },
    constellations: {
      purchases: [{ id: 'orion' as const, points: 20 }],
      visible: ['orion' as const],
      enabled: true,
      artEnabled: false,
    },
  }
  const exported = createBackup(data)
  expect(exported.name).toBe('moon-walker-2024-02-28.json')
  const restored = await parseBackup(new File([exported.json], exported.name))
  expect(restored).toEqual(data)
  await restoreCollection(restored, initial.raw)
  expect(readCollection().collection).toEqual(data)
  await expect(restoreCollection(EMPTY_COLLECTION, initial.raw)).rejects.toThrow('更新されました')
  expect(readCollection().collection).toEqual(data)
})

it('rejects malformed backups and retains corrupted storage until explicit restoration', async () => {
  const base = JSON.parse(createBackup(EMPTY_COLLECTION).json)
  const entry = record()
  for (const payload of [
    { ...base, version: 4 }, { ...base, exportedAt: 'invalid' }, { ...base, observations: [entry, entry] },
    { ...base, observations: [{ ...entry, points: 20 }] }, { ...base, observations: [{ ...entry, fraction: -1 }] },
    { ...base, observations: [{ ...entry, phaseDegrees: 360 }] },
    { ...base, observations: [{ ...entry, date: '2024-02-30', observedAt: entry.observedAt.replace('02-28', '02-30') }] },
    { ...base, landscapes: { unlocked: [], selected: 'mountain' } },
    { ...base, constellations: null },
  ]) await expect(parseBackup(backup(payload))).rejects.toThrow()
  await expect(parseBackup(new File(['{'], 'broken.json'))).rejects.toThrow('JSON')
  await expect(parseBackup(new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], 'huge.json'))).rejects.toThrow('1 MiB')
  localStorage.setItem(COLLECTION_KEY, '{')
  const broken = readCollection()
  expect(broken.collection).toBeNull()
  await expect(addObservation(entry, () => true)).rejects.toThrow('JSON')
  await expect(unlockConstellation('orion')).rejects.toThrow('JSON')
  expect(localStorage.getItem(COLLECTION_KEY)).toBe('{')
  await restoreCollection(await parseBackup(backup(base)), broken.raw)
  expect(readCollection().collection).toEqual(EMPTY_COLLECTION)
})

it('requires 30 LP, charges once and switches for free for landscapes', async () => {
  expect(LANDSCAPES.ocean.price).toBe(30)
  const initial = readCollection()
  expect(initial.collection!.landscapes.selected).toBe('mountain')
  expect(isLandscapeUnlocked(initial.collection!, 'mountain')).toBe(true)
  await expect(selectLandscape('ocean')).rejects.toThrow('まだ解放されていません')
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(2) }, initial.raw)
  const insufficient = readCollection()
  await expect(unlockLandscape('ocean')).rejects.toThrow('解放に必要なLPが足りません')
  expect(readCollection()).toEqual(insufficient)
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(3) }, insufficient.raw)
  expect(await Promise.all([unlockLandscape('ocean'), unlockLandscape('ocean')])).toEqual([true, false])
  const unlocked = readCollection().collection!
  expect(unlocked.landscapes.purchases).toEqual([{ id: 'ocean', points: 30 }])
  expect(earnedPoints(unlocked)).toBe(30)
  expect(spentPoints(unlocked)).toBe(30)
  expect(availablePoints(unlocked)).toBe(0)
  await selectLandscape('ocean')
  const selected = readCollection().collection!
  expect(selected.landscapes.selected).toBe('ocean')
  const exported = createBackup(selected)
  const restored = await parseBackup(new File([exported.json], exported.name))
  expect(restored).toEqual(selected)
  await selectLandscape('mountain')
  expect(availablePoints(readCollection().collection!)).toBe(0)
  await restoreCollection(restored, readCollection().raw)
  expect(readCollection().collection).toEqual(selected)
})

it('starts with all 12 constellations locked and matches the 320 LP catalog pricing', () => {
  expect(CONSTELLATIONS).toHaveLength(12)
  expect(TOTAL_CONSTELLATION_COST).toBe(320)
  const initial = readCollection().collection!
  expect(initial.constellations).toEqual(EMPTY_CONSTELLATIONS)
  for (const entry of CONSTELLATIONS) {
    expect(isConstellationUnlocked(initial, entry.id)).toBe(false)
    expect(isConstellationVisible(initial, entry.id)).toBe(false)
  }
})

it('unlocks 20 LP and 30 LP constellations, allows exact-balance purchases, blocks duplicates and insufficient LP', async () => {
  // 20 LP balance: exact match for 20 LP Orion, insufficient for 30 LP Taurus.
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(2) }, null)
  await expect(unlockConstellation('taurus')).rejects.toThrow('解放に必要なLPが足りません')
  expect(readCollection().collection!.constellations.purchases).toEqual([])

  // Duplicate concurrent purchase calls (simulating rapid double-click) only charge once.
  expect(await Promise.all([unlockConstellation('orion'), unlockConstellation('orion')])).toEqual([true, false])
  let current = readCollection().collection!
  expect(current.constellations.purchases).toEqual([{ id: 'orion', points: 20 }])
  expect(current.constellations.visible).toEqual(['orion'])
  expect(isConstellationUnlocked(current, 'orion')).toBe(true)
  expect(isConstellationVisible(current, 'orion')).toBe(true)
  expect(availablePoints(current)).toBe(0)

  // Add 30 more LP (total 50 LP earned, 20 LP spent -> 30 LP available): exact match for 30 LP Ursa Major.
  await restoreCollection({ ...current, observations: observations(5) }, readCollection().raw)
  expect(await unlockConstellation('ursa-major')).toBe(true)
  current = readCollection().collection!
  expect(current.constellations.purchases).toEqual([
    { id: 'orion', points: 20 },
    { id: 'ursa-major', points: 30 },
  ])
  expect(current.constellations.visible).toEqual(['orion', 'ursa-major'])
  expect(constellationSpentPoints(current)).toBe(50)
  expect(availablePoints(current)).toBe(0)
  expect(await unlockConstellation('ursa-major')).toBe(false)

  // Unknown constellation ID is rejected.
  await expect(unlockConstellation('unknown' as ConstellationId)).rejects.toThrow('星座を確認できません')

  // Toggling individual, global, and art display is free and persists across reload reads.
  await setConstellationVisible('orion', false)
  await setConstellationDisplay({ enabled: false, artEnabled: false })
  const afterToggle = readCollection().collection!
  expect(afterToggle.constellations.visible).toEqual(['ursa-major'])
  expect(afterToggle.constellations.enabled).toBe(false)
  expect(afterToggle.constellations.artEnabled).toBe(false)
  expect(availablePoints(afterToggle)).toBe(0)

  // Cannot show a locked constellation.
  await expect(setConstellationVisible('leo', true)).rejects.toThrow('まだ解放されていません')
})

it('shares the LP balance across landscapes and constellations', async () => {
  // 50 LP earned: unlock ocean (30 LP) + leo (20 LP) = 50 LP spent -> 0 LP remaining.
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(5) }, null)
  expect(await unlockLandscape('ocean')).toBe(true)
  expect(availablePoints(readCollection().collection!)).toBe(20)
  expect(await unlockConstellation('leo')).toBe(true)
  const combined = readCollection().collection!
  expect(landscapeSpentPoints(combined)).toBe(30)
  expect(constellationSpentPoints(combined)).toBe(20)
  expect(spentPoints(combined)).toBe(50)
  expect(availablePoints(combined)).toBe(0)

  // Next 20 LP constellation fails because combined balance is 0 LP.
  await expect(unlockConstellation('lyra')).rejects.toThrow('解放に必要なLPが足りません')
  expect(readCollection().collection).toEqual(combined)
})

it('serializes cross-tab concurrent constellation purchases through Web Locks without double-spending', async () => {
  // Simulate an asynchronous cross-tab Web Lock queue so two tabs race for the last 20 LP.
  let chain = Promise.resolve()
  const request = vi.fn(<T,>(_name: string, callback: () => T | Promise<T>): Promise<T> => {
    const run = chain.then(() => callback())
    chain = run.then(() => undefined, () => undefined)
    return run
  })
  vi.stubGlobal('navigator', { ...navigator, locks: { request } })

  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(2) }, null)
  // Two tabs attempt to buy two different 20 LP constellations with only 20 LP available.
  const results = await Promise.allSettled([
    unlockConstellation('orion'),
    unlockConstellation('leo'),
  ])
  expect(request).toHaveBeenCalled()
  expect(results[0]).toEqual({ status: 'fulfilled', value: true })
  expect(results[1].status).toBe('rejected')
  const finalState = readCollection().collection!
  expect(finalState.constellations.purchases).toEqual([{ id: 'orion', points: 20 }])
  expect(availablePoints(finalState)).toBe(0)
})

it('keeps observations, LP, landscape, and constellation state on failed writes', async () => {
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(6) }, null)
  const before = readCollection()
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(unlockLandscape('ocean')).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(before)
  write.mockRestore()

  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(unlockConstellation('orion')).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(before)

  await unlockLandscape('ocean')
  await unlockConstellation('orion')
  const after = readCollection()

  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(selectLandscape('ocean')).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(after)

  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(setConstellationVisible('orion', false)).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(after)

  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(setConstellationDisplay({ enabled: false })).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(after)
})

it('keeps previous free landscape unlocks in saved data and backups', async () => {
  await restoreCollection({
    ...EMPTY_COLLECTION, observations: observations(3),
    landscapes: { purchases: [{ id: 'ocean', points: 0 }], selected: 'ocean' },
  }, null)
  const collection = readCollection().collection!
  expect(isLandscapeUnlocked(collection, 'ocean')).toBe(true)
  expect(await unlockLandscape('ocean')).toBe(false)
  expect(spentPoints(collection)).toBe(0)
  expect(availablePoints(collection)).toBe(30)
  // Can still spend the 30 LP on a constellation while retaining the free ocean unlock.
  expect(await unlockConstellation('taurus')).toBe(true)
  const updated = readCollection().collection!
  expect(updated.landscapes).toEqual({ purchases: [{ id: 'ocean', points: 0 }], selected: 'ocean' })
  expect(spentPoints(updated)).toBe(30)
  expect(availablePoints(updated)).toBe(0)
  const exported = createBackup(updated)
  expect(await parseBackup(new File([exported.json], exported.name))).toEqual(updated)
})

it('migrates v1 and v2 browser data and backups while preserving observations and landscape history', async () => {
  const records = observations(5)
  const legacyV1 = { version: 1, observations: records, landscapes: { unlocked: [], selected: null } }
  const legacyV1Raw = JSON.stringify(legacyV1)
  localStorage.setItem(COLLECTION_KEY, legacyV1Raw)
  const expectedV1 = { ...EMPTY_COLLECTION, observations: records }
  expect(readCollection().collection).toEqual(expectedV1)
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(legacyV1Raw)
  expect(await parseBackup(backup({ ...legacyV1, exportedAt: new Date().toISOString() }))).toEqual(expectedV1)
  const legacyV1WithMountain = { ...legacyV1, landscapes: { unlocked: ['mountain'], selected: 'mountain' } }
  expect(await parseBackup(backup({ ...legacyV1WithMountain, exportedAt: new Date().toISOString() }))).toEqual(expectedV1)

  // v2 with 30 LP ocean unlock and selection migrates cleanly to v3.
  const legacyV2 = {
    version: 2,
    observations: records,
    landscapes: { purchases: [{ id: 'ocean', points: 30 }], selected: 'ocean' },
  }
  const legacyV2Raw = JSON.stringify(legacyV2)
  localStorage.setItem(COLLECTION_KEY, legacyV2Raw)
  const expectedV2 = {
    ...EMPTY_COLLECTION,
    observations: records,
    landscapes: { purchases: [{ id: 'ocean' as const, points: 30 }], selected: 'ocean' as const },
    constellations: EMPTY_CONSTELLATIONS,
  }
  expect(readCollection().collection).toEqual(expectedV2)
  // Reading alone must not mutate stored raw string.
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(legacyV2Raw)
  expect(await parseBackup(backup({ ...legacyV2, exportedAt: new Date().toISOString() }))).toEqual(expectedV2)

  // v2 with historical 0 LP free ocean unlock also migrates cleanly.
  const legacyV2Free = {
    version: 2,
    observations: observations(1),
    landscapes: { purchases: [{ id: 'ocean', points: 0 }], selected: 'ocean' },
  }
  expect(await parseBackup(backup({ ...legacyV2Free, exportedAt: new Date().toISOString() }))).toEqual({
    ...EMPTY_COLLECTION,
    observations: observations(1),
    landscapes: { purchases: [{ id: 'ocean', points: 0 }], selected: 'ocean' },
    constellations: EMPTY_CONSTELLATIONS,
  })

  // Next write persists as version 3 while keeping observations and ocean unlock intact.
  await unlockConstellation('orion')
  const stored = JSON.parse(localStorage.getItem(COLLECTION_KEY)!)
  expect(stored.version).toBe(3)
  expect(readCollection().collection!.observations).toEqual(records)
  expect(readCollection().collection!.landscapes).toEqual({ purchases: [{ id: 'ocean', points: 30 }], selected: 'ocean' })
  expect(readCollection().collection!.constellations.purchases).toEqual([{ id: 'orion', points: CONSTELLATION_BY_ID.orion.price }])
  expect(availablePoints(readCollection().collection!)).toBe(0)
})

it('rejects invalid landscape and constellation IDs, amounts, duplicate purchases, locked visible items, and negative balances', async () => {
  const base = JSON.parse(createBackup({ ...EMPTY_COLLECTION, observations: observations(6) }).json)
  const ocean = { id: 'ocean', points: 30 }
  for (const [purchases, selected] of [
    [[{ ...ocean, id: 'unknown' }], 'mountain'], [[ocean, ocean], 'mountain'],
    [[{ ...ocean, points: -30 }], 'mountain'],
    [[{ ...ocean, points: 30.5 }], 'mountain'], [[{ ...ocean, points: 20 }], 'mountain'],
    [[{ id: 'mountain', points: 0 }], 'mountain'], [[], 'ocean'], [[ocean], 'toString'],
  ]) await expect(parseBackup(backup({ ...base, landscapes: { purchases, selected } }))).rejects.toThrow('風景')
  await expect(parseBackup(backup({
    ...base, observations: observations(2),
    landscapes: { purchases: [ocean], selected: 'ocean' },
  }))).rejects.toThrow('風景')

  const orion = { id: 'orion', points: 20 }
  for (const constellations of [
    { purchases: [{ id: 'unknown', points: 20 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'toString', points: 20 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [orion, orion], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'orion', points: -20 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'orion', points: 20.5 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'orion', points: 0 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'orion', points: 30 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [{ id: 'taurus', points: 20 }], visible: [], enabled: true, artEnabled: true },
    { purchases: [], visible: ['orion'], enabled: true, artEnabled: true },
    { purchases: [orion], visible: ['orion', 'orion'], enabled: true, artEnabled: true },
    { purchases: [orion], visible: ['leo'], enabled: true, artEnabled: true },
    { purchases: [orion], visible: ['orion'], enabled: 'yes', artEnabled: true },
    { purchases: [orion], visible: ['orion'], enabled: true, artEnabled: 1 },
  ]) {
    await expect(parseBackup(backup({ ...base, constellations }))).rejects.toThrow('星座')
  }

  // Combined negative balance: 40 LP earned, 30 LP ocean + 20 LP orion = 50 LP spent -> rejected!
  await expect(parseBackup(backup({
    ...base,
    observations: observations(4),
    landscapes: { purchases: [ocean], selected: 'ocean' },
    constellations: { purchases: [orion], visible: ['orion'], enabled: true, artEnabled: true },
  }))).rejects.toThrow('保有LPが不足')
})

it('computes Gregorian month lengths and rollover', () => {
  expect(calendarMonth(2024, 1)).toEqual({ year: 2024, month: 1, firstWeekday: 4, days: 29 })
  expect(calendarMonth(2025, 1).days).toBe(28)
  expect(calendarMonth(2024, 12)).toEqual({ year: 2025, month: 0, firstWeekday: 3, days: 31 })
  expect(calendarMonth(2025, -1)).toEqual({ year: 2024, month: 11, firstWeekday: 0, days: 31 })
})

it('blocks all store mutations in experience mode via both explicit mode parameter and active write mode guard', async () => {
  await restoreCollection({
    ...EMPTY_COLLECTION,
    observations: observations(6),
    landscapes: { purchases: [{ id: 'ocean', points: 30 }], selected: 'mountain' },
    constellations: {
      purchases: [{ id: 'orion', points: 20 }],
      visible: ['orion'],
      enabled: true,
      artEnabled: true,
    },
  }, null)
  const beforeRaw = localStorage.getItem(COLLECTION_KEY)
  expect(beforeRaw).not.toBeNull()

  // 1. Explicit mode='experience' parameter must block every single mutator even when global mode is 'observation'.
  expect(getCollectionWriteMode()).toBe('observation')
  await expect(addObservation(record(new Date(2024, 5, 1, 20)), () => true, 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(unlockLandscape('ocean', 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(selectLandscape('ocean', 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(unlockConstellation('leo', 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(setConstellationVisible('orion', false, 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(setConstellationDisplay({ enabled: false }, 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  await expect(restoreCollection(EMPTY_COLLECTION, beforeRaw, 'experience')).rejects.toThrow('体験モードでは通常観測データを変更できません')
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(beforeRaw)

  // 2. Global active write mode='experience' must block every mutator even if caller omits the mode parameter.
  setCollectionWriteMode('experience')
  expect(getCollectionWriteMode()).toBe('experience')
  try {
    await expect(addObservation(record(new Date(2024, 5, 1, 20)), () => true)).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(unlockLandscape('ocean')).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(selectLandscape('ocean')).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(unlockConstellation('leo')).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(setConstellationVisible('orion', false)).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(setConstellationDisplay({ artEnabled: false })).rejects.toThrow('体験モードでは通常観測データを変更できません')
    await expect(restoreCollection(EMPTY_COLLECTION, beforeRaw)).rejects.toThrow('体験モードでは通常観測データを変更できません')
  } finally {
    setCollectionWriteMode('observation')
  }

  // Raw localStorage payload must remain byte-for-byte identical.
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(beforeRaw)
})
