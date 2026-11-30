// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  addObservation, availablePoints, COLLECTION_KEY, createBackup, earnedPoints, EMPTY_COLLECTION, isLandscapeUnlocked, localDate, localObservationTime,
  MAX_BACKUP_BYTES, OBSERVATION_POINTS, parseBackup, readCollection, restoreCollection,
  selectLandscape, spentPoints, unlockLandscape,
} from './lunarCollectionStore'
import type { LunarRecord } from './lunarCollectionStore'
import { calendarMonth } from './lunarCalendar'

function record(date = new Date()): LunarRecord {
  return { date: localDate(date), observedAt: localObservationTime(date), fraction: 0.25, phaseDegrees: 60, points: OBSERVATION_POINTS }
}

function backup(payload: unknown) {
  return new File([JSON.stringify(payload)], 'backup.json', { type: 'application/json' })
}

const observations = (count: number) => Array.from({ length: count }, (_, index) => record(new Date(2024, 1, index + 1, 12)))

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2024, 1, 28, 23, 59, 59))
})

afterEach(() => {
  vi.restoreAllMocks()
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

it('round trips records and landscape progress, and protects against stale replacement', async () => {
  const initial = readCollection()
  const data = { ...EMPTY_COLLECTION, observations: [record()] }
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
    { ...base, version: 3 }, { ...base, exportedAt: 'invalid' }, { ...base, observations: [entry, entry] },
    { ...base, observations: [{ ...entry, points: 20 }] }, { ...base, observations: [{ ...entry, fraction: -1 }] },
    { ...base, observations: [{ ...entry, phaseDegrees: 360 }] },
    { ...base, observations: [{ ...entry, date: '2024-02-30', observedAt: entry.observedAt.replace('02-28', '02-30') }] },
    { ...base, landscapes: { unlocked: [], selected: 'mountain' } },
  ]) await expect(parseBackup(backup(payload))).rejects.toThrow()
  await expect(parseBackup(new File(['{'], 'broken.json'))).rejects.toThrow('JSON')
  await expect(parseBackup(new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], 'huge.json'))).rejects.toThrow('1 MiB')
  localStorage.setItem(COLLECTION_KEY, '{')
  const broken = readCollection()
  expect(broken.collection).toBeNull()
  await expect(addObservation(entry, () => true)).rejects.toThrow('JSON')
  expect(localStorage.getItem(COLLECTION_KEY)).toBe('{')
  await restoreCollection(await parseBackup(backup(base)), broken.raw)
  expect(readCollection().collection).toEqual(EMPTY_COLLECTION)
})

it('requires 30 LP, charges once and switches for free', async () => {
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

it('keeps observations, LP, and landscape state on failed writes', async () => {
  await restoreCollection({ ...EMPTY_COLLECTION, observations: observations(4) }, null)
  const before = readCollection()
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(unlockLandscape('ocean')).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(before)
  write.mockRestore()
  await unlockLandscape('ocean')
  const after = readCollection()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('', 'QuotaExceededError') })
  await expect(selectLandscape('ocean')).rejects.toThrow('保存できません')
  expect(readCollection()).toEqual(after)
})

it('keeps previous free unlocks in saved data and backups', async () => {
  await restoreCollection({
    ...EMPTY_COLLECTION, observations: observations(1),
    landscapes: { purchases: [{ id: 'ocean', points: 0 }], selected: 'ocean' },
  }, null)
  const collection = readCollection().collection!
  expect(isLandscapeUnlocked(collection, 'ocean')).toBe(true)
  expect(await unlockLandscape('ocean')).toBe(false)
  expect(spentPoints(collection)).toBe(0)
  expect(availablePoints(collection)).toBe(10)
  const exported = createBackup(collection)
  expect(await parseBackup(new File([exported.json], exported.name))).toEqual(collection)
})

it('migrates v1 browser data and backups while preserving observation records', async () => {
  const records = observations(3)
  const legacy = { version: 1, observations: records, landscapes: { unlocked: [], selected: null } }
  const legacyRaw = JSON.stringify(legacy)
  localStorage.setItem(COLLECTION_KEY, legacyRaw)
  const expected = { ...EMPTY_COLLECTION, observations: records }
  expect(readCollection().collection).toEqual(expected)
  expect(localStorage.getItem(COLLECTION_KEY)).toBe(legacyRaw)
  const restored = await parseBackup(backup({ ...legacy, exportedAt: new Date().toISOString() }))
  expect(restored).toEqual(expected)
  const legacyWithMountain = { ...legacy, landscapes: { unlocked: ['mountain'], selected: 'mountain' } }
  expect(await parseBackup(backup({ ...legacyWithMountain, exportedAt: new Date().toISOString() }))).toEqual(expected)
  await unlockLandscape('ocean')
  expect(JSON.parse(localStorage.getItem(COLLECTION_KEY)!).version).toBe(2)
  expect(readCollection().collection!.observations).toEqual(records)
})

it('rejects invalid landscape IDs, amounts, duplicate purchases and a negative balance', async () => {
  const base = JSON.parse(createBackup({ ...EMPTY_COLLECTION, observations: observations(4) }).json)
  const ocean = { id: 'ocean', points: 30 }
  for (const [purchases, selected] of [
    [[{ ...ocean, id: 'unknown' }], 'mountain'], [[ocean, ocean], 'mountain'],
    [[{ ...ocean, points: -30 }], 'mountain'],
    [[{ ...ocean, points: 30.5 }], 'mountain'], [[{ ...ocean, points: 20 }], 'mountain'],
    [[{ id: 'mountain', points: 0 }], 'mountain'], [[], 'ocean'], [[ocean], 'toString'],
  ]) await expect(parseBackup(backup({ ...base, landscapes: { purchases, selected } }))).rejects.toThrow('風景')
  await expect(parseBackup(backup({ ...base, observations: observations(2),
    landscapes: { purchases: [ocean], selected: 'ocean' } }))).rejects.toThrow('風景')
})

it('computes Gregorian month lengths and rollover', () => {
  expect(calendarMonth(2024, 1)).toEqual({ year: 2024, month: 1, firstWeekday: 4, days: 29 })
  expect(calendarMonth(2025, 1).days).toBe(28)
  expect(calendarMonth(2024, 12)).toEqual({ year: 2025, month: 0, firstWeekday: 3, days: 31 })
  expect(calendarMonth(2025, -1)).toEqual({ year: 2024, month: 11, firstWeekday: 0, days: 31 })
})
