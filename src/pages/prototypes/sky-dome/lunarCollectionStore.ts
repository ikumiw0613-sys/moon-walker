import { CONSTELLATION_BY_ID, isConstellationId } from './constellationCatalog'
import type { ConstellationId } from './constellationCatalog'
import { DEFAULT_LANDSCAPE_ID, isLandscapeId, LANDSCAPES } from './landscapeDefinitions'
import type { LandscapeId } from './landscapeDefinitions'
import type { SkyMode } from './skyMode'

export const COLLECTION_KEY = 'moon-walker.lunar-collection'
export const MAX_BACKUP_BYTES = 1024 * 1024
export const OBSERVATION_POINTS = 10
const VERSION = 3

const EXPERIENCE_WRITE_ERROR = '体験モードでは通常観測データを変更できません。'
let activeStoreWriteMode: SkyMode = 'observation'

export function setCollectionWriteMode(mode: SkyMode) {
  activeStoreWriteMode = mode
}

export function getCollectionWriteMode(): SkyMode {
  return activeStoreWriteMode
}

function assertObservationWritable(mode: SkyMode = 'observation') {
  if (mode !== 'observation' || activeStoreWriteMode !== 'observation') {
    throw new Error(EXPERIENCE_WRITE_ERROR)
  }
}

export type LunarRecord = {
  date: string
  observedAt: string
  fraction: number
  phaseDegrees: number
  points: typeof OBSERVATION_POINTS
}

export type ConstellationPurchase = {
  id: ConstellationId
  points: number
}

export type ConstellationProgress = {
  purchases: ConstellationPurchase[]
  visible: ConstellationId[]
  enabled: boolean
  artEnabled: boolean
}

export type LunarCollection = {
  version: typeof VERSION
  observations: LunarRecord[]
  landscapes: { purchases: { id: LandscapeId; points: number }[]; selected: LandscapeId }
  constellations: ConstellationProgress
}

export const EMPTY_CONSTELLATIONS: ConstellationProgress = {
  purchases: [],
  visible: [],
  enabled: true,
  artEnabled: true,
}

export const EMPTY_COLLECTION: LunarCollection = {
  version: VERSION,
  observations: [],
  landscapes: { purchases: [], selected: DEFAULT_LANDSCAPE_ID },
  constellations: EMPTY_CONSTELLATIONS,
}

const pad = (value: number) => String(value).padStart(2, '0')

export function localDate(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function localObservationTime(date: Date) {
  const offset = -date.getTimezoneOffset()
  const absoluteOffset = Math.abs(offset)
  return `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    + `.${String(date.getMilliseconds()).padStart(3, '0')}${offset < 0 ? '-' : '+'}`
    + `${pad(Math.floor(absoluteOffset / 60))}:${pad(absoluteOffset % 60)}`
}

export function earnedPoints(collection: LunarCollection) {
  return collection.observations.reduce((total, record) => total + record.points, 0)
}

export function landscapeSpentPoints(collection: LunarCollection) {
  return collection.landscapes.purchases.reduce((total, purchase) => total + purchase.points, 0)
}

export function constellationSpentPoints(collection: LunarCollection) {
  return collection.constellations.purchases.reduce((total, purchase) => total + purchase.points, 0)
}

export function spentPoints(collection: LunarCollection) {
  return landscapeSpentPoints(collection) + constellationSpentPoints(collection)
}

export function availablePoints(collection: LunarCollection) {
  return earnedPoints(collection) - spentPoints(collection)
}

export function isLandscapeUnlocked(collection: LunarCollection, id: LandscapeId) {
  return id === DEFAULT_LANDSCAPE_ID || collection.landscapes.purchases.some(purchase => purchase.id === id)
}

export function isConstellationUnlocked(collection: LunarCollection, id: ConstellationId) {
  return collection.constellations.purchases.some(purchase => purchase.id === id)
}

export function isConstellationVisible(collection: LunarCollection, id: ConstellationId) {
  return isConstellationUnlocked(collection, id) && collection.constellations.visible.includes(id)
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validRecord(value: unknown): value is LunarRecord {
  if (!object(value) || !validDate(value.date) || typeof value.observedAt !== 'string'
    || value.observedAt.slice(0, 10) !== value.date
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(value.observedAt)
    || !Number.isFinite(Date.parse(value.observedAt))) return false
  return typeof value.fraction === 'number' && value.fraction >= 0 && value.fraction <= 1
    && typeof value.phaseDegrees === 'number' && value.phaseDegrees >= 0 && value.phaseDegrees < 360
    && value.points === OBSERVATION_POINTS
}

function decode(payload: unknown): LunarCollection {
  if (!object(payload)) throw new Error('観測データの形式が正しくありません。')
  if (payload.version !== 1 && payload.version !== 2 && payload.version !== VERSION) {
    throw new Error('観測データのバージョンに対応していません。')
  }
  const { observations, landscapes } = payload
  if (!Array.isArray(observations) || !observations.every(validRecord)
    || new Set(observations.map(record => record.date)).size !== observations.length) {
    throw new Error('観測記録に無効な値または日付の重複があります。')
  }
  const collection: LunarCollection = {
    version: VERSION,
    observations: observations.map(({ date, observedAt, fraction, phaseDegrees, points }) =>
      ({ date, observedAt, fraction, phaseDegrees, points })),
    landscapes: EMPTY_COLLECTION.landscapes,
    constellations: EMPTY_CONSTELLATIONS,
  }
  const invalid = '風景の進捗データが正しくありません。'
  if (!object(landscapes)) throw new Error(invalid)
  if (payload.version === 1) {
    // v1 shipped before purchases. Only the default scenery could be available.
    const { unlocked, selected } = landscapes
    if (!Array.isArray(unlocked) || unlocked.length > 1 || unlocked.some(id => id !== DEFAULT_LANDSCAPE_ID)
      || (selected !== null && (selected !== DEFAULT_LANDSCAPE_ID || !unlocked.includes(selected)))) throw new Error(invalid)
    return collection
  }
  const { purchases, selected } = landscapes
  if (!Array.isArray(purchases) || !isLandscapeId(selected)) throw new Error(invalid)
  const ids = new Set<LandscapeId>()
  const validated: LunarCollection['landscapes']['purchases'] = []
  for (const purchase of purchases) {
    if (!object(purchase) || !isLandscapeId(purchase.id) || purchase.id === DEFAULT_LANDSCAPE_ID
      || ids.has(purchase.id) || typeof purchase.points !== 'number' || !Number.isSafeInteger(purchase.points)
      || purchase.points < 0) throw new Error(invalid)
    const { id, points } = purchase
    const { price, pastPrices } = LANDSCAPES[id]
    if (points !== price && !pastPrices.includes(points)) throw new Error(invalid)
    ids.add(id)
    validated.push({ id, points })
  }
  collection.landscapes = { purchases: validated, selected }
  if (!isLandscapeUnlocked(collection, selected) || earnedPoints(collection) - landscapeSpentPoints(collection) < 0) {
    throw new Error(invalid)
  }
  if (payload.version === 2) {
    // v2 shipped before constellation purchases. Migrate cleanly with empty constellation state.
    return collection
  }

  const invalidConstellations = '星座の進捗データが正しくありません。'
  const { constellations } = payload
  if (!object(constellations)) throw new Error(invalidConstellations)
  const { purchases: rawConstellationPurchases, visible: rawVisible, enabled, artEnabled } = constellations
  if (!Array.isArray(rawConstellationPurchases) || !Array.isArray(rawVisible)
    || typeof enabled !== 'boolean' || typeof artEnabled !== 'boolean') {
    throw new Error(invalidConstellations)
  }
  const purchasedConstellations = new Set<ConstellationId>()
  const validatedConstellations: ConstellationPurchase[] = []
  for (const purchase of rawConstellationPurchases) {
    if (!object(purchase) || !isConstellationId(purchase.id) || purchasedConstellations.has(purchase.id)
      || typeof purchase.points !== 'number' || !Number.isSafeInteger(purchase.points)
      || purchase.points < 0) {
      throw new Error(invalidConstellations)
    }
    const { id, points } = purchase
    const { price, pastPrices } = CONSTELLATION_BY_ID[id]
    if (points !== price && !pastPrices.includes(points)) throw new Error(invalidConstellations)
    purchasedConstellations.add(id)
    validatedConstellations.push({ id, points })
  }
  const visibleIds = new Set<ConstellationId>()
  const validatedVisible: ConstellationId[] = []
  for (const id of rawVisible) {
    if (!isConstellationId(id) || visibleIds.has(id) || !purchasedConstellations.has(id)) {
      throw new Error(invalidConstellations)
    }
    visibleIds.add(id)
    validatedVisible.push(id)
  }
  collection.constellations = {
    purchases: validatedConstellations,
    visible: validatedVisible,
    enabled,
    artEnabled,
  }
  if (availablePoints(collection) < 0) {
    throw new Error('保有LPが不足しているため、風景と星座の進捗データに不整合があります。')
  }
  return collection
}

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('JSONの形式が正しくありません。')
  }
}

export function readCollection() {
  let raw: string | null
  try {
    raw = localStorage.getItem(COLLECTION_KEY)
  } catch {
    return { raw: undefined, collection: null, error: 'ブラウザの保存データを読み込めません。' }
  }
  try {
    return { raw, collection: raw === null ? EMPTY_COLLECTION : decode(parse(raw)), error: '' }
  } catch (error) {
    return { raw, collection: null, error: error instanceof Error ? error.message : '保存データを読み込めません。' }
  }
}

export function subscribeCollection(refresh: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === COLLECTION_KEY || event.key === null) refresh()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', refresh)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', refresh)
  }
}

function writeCollection(collection: LunarCollection) {
  const raw = JSON.stringify(collection)
  if (new Blob([raw]).size > MAX_BACKUP_BYTES - 128) throw new Error('観測データが保存できる容量を超えています。')
  try {
    localStorage.setItem(COLLECTION_KEY, raw)
  } catch {
    throw new Error('保存できませんでした。ブラウザの保存設定と空き容量を確認してください。')
  }
  if (readCollection().raw !== raw) throw new Error('保存結果を確認できませんでした。観測記録を開き直してください。')
}

// Web Locks serializes writes across tabs. The fallback keeps read and write
// adjacent in the same task, then verifies the result.
async function withWriteLock<T>(write: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(COLLECTION_KEY, write) : write()
}

export function addObservation(record: LunarRecord, eligible: () => boolean, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    if (!eligible() || localDate(new Date()) !== record.date) throw new Error('観測条件が変わりました。月をもう一度捕捉してください。')
    if (!validRecord(record)) throw new Error('観測記録の値が正しくありません。')
    const current = readCollection()
    if (!current.collection) throw new Error(current.error)
    if (current.collection.observations.some(existing => existing.date === record.date)) return false
    writeCollection({ ...current.collection, observations: [...current.collection.observations, record] })
    return true
  })
}

export function unlockLandscape(id: LandscapeId, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const { collection, error } = readCollection()
    if (!collection) throw new Error(error)
    if (!isLandscapeId(id)) throw new Error('風景を確認できません。')
    if (isLandscapeUnlocked(collection, id)) return false
    const points = LANDSCAPES[id].price
    if (availablePoints(collection) < points) throw new Error('解放に必要なLPが足りません。')
    writeCollection({ ...collection, landscapes: {
      ...collection.landscapes, purchases: [...collection.landscapes.purchases, { id, points }],
    } })
    return true
  })
}

export function selectLandscape(id: LandscapeId, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const { collection, error } = readCollection()
    if (!collection) throw new Error(error)
    if (!isLandscapeUnlocked(collection, id)) throw new Error('この風景はまだ解放されていません。')
    if (collection.landscapes.selected === id) return
    writeCollection({ ...collection, landscapes: { ...collection.landscapes, selected: id } })
  })
}

export function unlockConstellation(id: ConstellationId, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const { collection, error } = readCollection()
    if (!collection) throw new Error(error)
    if (!isConstellationId(id)) throw new Error('星座を確認できません。')
    if (isConstellationUnlocked(collection, id)) return false
    const points = CONSTELLATION_BY_ID[id].price
    if (availablePoints(collection) < points) throw new Error('解放に必要なLPが足りません。')
    const visible = collection.constellations.visible.includes(id)
      ? collection.constellations.visible
      : [...collection.constellations.visible, id]
    writeCollection({
      ...collection,
      constellations: {
        ...collection.constellations,
        purchases: [...collection.constellations.purchases, { id, points }],
        visible,
        enabled: true,
      },
    })
    return true
  })
}

export function setConstellationVisible(id: ConstellationId, visible: boolean, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const { collection, error } = readCollection()
    if (!collection) throw new Error(error)
    if (!isConstellationId(id)) throw new Error('星座を確認できません。')
    if (!isConstellationUnlocked(collection, id)) throw new Error('この星座はまだ解放されていません。')
    const currentlyVisible = collection.constellations.visible.includes(id)
    if (currentlyVisible === visible) return
    const nextVisible = visible
      ? [...collection.constellations.visible, id]
      : collection.constellations.visible.filter(item => item !== id)
    writeCollection({
      ...collection,
      constellations: { ...collection.constellations, visible: nextVisible },
    })
  })
}

export function setConstellationDisplay(patch: { enabled?: boolean; artEnabled?: boolean }, mode: SkyMode = 'observation') {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const { collection, error } = readCollection()
    if (!collection) throw new Error(error)
    const enabled = patch.enabled ?? collection.constellations.enabled
    const artEnabled = patch.artEnabled ?? collection.constellations.artEnabled
    if (enabled === collection.constellations.enabled && artEnabled === collection.constellations.artEnabled) return
    writeCollection({
      ...collection,
      constellations: { ...collection.constellations, enabled, artEnabled },
    })
  })
}

export function createBackup(collection: LunarCollection, now = new Date()) {
  return {
    name: `moon-walker-${localDate(now)}.json`,
    json: JSON.stringify({ ...collection, exportedAt: now.toISOString() }),
  }
}

export async function parseBackup(file: File) {
  if (file.size === 0 || file.size > MAX_BACKUP_BYTES) throw new Error('1 MiB以内のJSONファイルを選んでください。')
  const payload = parse(await file.text())
  const collection = decode(payload)
  if (!object(payload) || typeof payload.exportedAt !== 'string'
    || !Number.isFinite(Date.parse(payload.exportedAt))
    || new Date(payload.exportedAt).toISOString() !== payload.exportedAt
    || !validDate(payload.exportedAt.slice(0, 10))) {
    throw new Error('バックアップの出力日時が正しくありません。')
  }
  return collection
}

export function restoreCollection(
  collection: LunarCollection,
  expectedRaw: string | null | undefined,
  mode: SkyMode = 'observation',
) {
  return withWriteLock(() => {
    assertObservationWritable(mode)
    const current = readCollection()
    if (current.raw === undefined) throw new Error(current.error)
    if (current.raw !== expectedRaw) throw new Error('保存データが更新されました。ファイルを選び直してください。')
    writeCollection(decode(collection))
  })
}
