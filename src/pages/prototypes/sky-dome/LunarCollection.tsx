import { Component, createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { availablePoints, createBackup, earnedPoints, EMPTY_COLLECTION, parseBackup, restoreCollection, spentPoints } from './lunarCollectionStore'
import type { LunarCollection, LunarRecord, readCollection } from './lunarCollectionStore'
import { calendarMonth } from './lunarCalendar'
import type { ExperienceConstellationState } from './ConstellationCollection'
import type { LandscapeId } from './landscapeDefinitions'
import { LandscapeCollection } from './LandscapeCollection'
import type { SkyMode } from './skyMode'
import './LunarCollection.css'

export { ObservationStampControl } from './ObservationStampControl'
export type CollectionSection = 'records' | 'landscapes' | 'constellations'

export type ConstellationCollectionProps = {
  collection: LunarCollection
  refresh: () => void
  skyMode?: SkyMode
  experienceState?: ExperienceConstellationState
  onExperienceChange?: (next: ExperienceConstellationState) => void
  debugOverride?: boolean
  onDisableDebugOverride?: () => void
}

export type ConstellationLoaderFn = () => Promise<{ default: ComponentType<ConstellationCollectionProps> }>

const defaultConstellationLoader: ConstellationLoaderFn = () =>
  import('./ConstellationCollection').then(module => ({ default: module.ConstellationCollection }))

export type LunarCollectionDialogProps = {
  today: string
  snapshot: ReturnType<typeof readCollection>
  refresh: () => void
  close: () => void
  initialSection?: CollectionSection
  skyMode?: SkyMode
  experienceConstellations?: ExperienceConstellationState
  onExperienceConstellationsChange?: (next: ExperienceConstellationState) => void
  experienceLandscapeId?: LandscapeId
  onExperienceLandscapeSelect?: (id: LandscapeId) => void
  debugOverride?: boolean
  onDisableDebugOverride?: () => void
  constellationLoader?: ConstellationLoaderFn
}

function messageFor(error: unknown) {
  return error instanceof Error ? error.message : '操作を完了できませんでした。'
}

class SectionErrorBoundary extends Component<
  { fallback: (retry: () => void) => ReactNode; onRetry: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  private handleRetry = () => {
    this.setState({ failed: false })
    this.props.onRetry()
  }

  render() {
    if (this.state.failed) return this.props.fallback(this.handleRetry)
    return this.props.children
  }
}

type ConstellationLoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; component: ComponentType<ConstellationCollectionProps> }

function LazyConstellationPanel({
  loader = defaultConstellationLoader,
  onBack,
  ...props
}: ConstellationCollectionProps & {
  loader?: ConstellationLoaderFn
  onBack: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<ConstellationLoadState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    void loader().then(
      module => { if (!cancelled) setState({ status: 'ready', component: module.default }) },
      () => { if (!cancelled) setState({ status: 'error' }) },
    )
    return () => { cancelled = true }
  }, [loader, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt(count => count + 1)
  }

  function renderError(onRetry: () => void) {
    return (
      <div className="lunar-collection-fallback">
        <p className="lunar-alert" role="alert">
          星座コレクションを読み込めませんでした。通信状態を確認して再試行してください。
        </p>
        <div className="lunar-buttons">
          <button type="button" onClick={onRetry}>再試行</button>
          <button type="button" onClick={onBack}>観測記録に戻る</button>
        </div>
      </div>
    )
  }

  if (state.status === 'loading') {
    return <p role="status">星座コレクションを読み込んでいます…</p>
  }

  if (state.status === 'error') {
    return renderError(retry)
  }

  return (
    <SectionErrorBoundary onRetry={retry} fallback={renderError}>
      {createElement(state.component, props)}
    </SectionErrorBoundary>
  )
}

function MoonStamp({ record }: { record: LunarRecord }) {
  const waxing = record.phaseDegrees < 180
  const phase = record.phaseDegrees === 0 ? '新月' : record.phaseDegrees === 180 ? '満月'
    : waxing ? '満ちていく月' : '欠けていく月'
  const radius = 10
  const terminator = radius * (1 - 2 * record.fraction)
  // The two half ellipses enclose a fraction of the circle equal to the stored illumination.
  return <svg className="lunar-stamp" viewBox="0 0 24 24" role="img"
    aria-label={`${phase}・輝面率 ${Math.round(record.fraction * 100)}%`}>
    <circle className="lunar-stamp-disc" cx="12" cy="12" r={radius} />
    {record.fraction === 1 ? <circle className="lunar-stamp-light" cx="12" cy="12" r={radius} />
      : record.fraction > 0 && <path className="lunar-stamp-light" transform={waxing ? undefined : 'translate(24 0) scale(-1 1)'}
        d={`M12 2 A10 10 0 0 1 12 22 A${Math.abs(terminator)} 10 0 0 ${terminator < 0 ? 1 : 0} 12 2 Z`} />}
  </svg>
}

const weekdays = ['日', '月', '火', '水', '木', '金', '土']

export function LunarCollectionDialog({
  today, snapshot, refresh, close, initialSection = 'records',
  skyMode = 'observation',
  experienceConstellations, onExperienceConstellationsChange,
  experienceLandscapeId, onExperienceLandscapeSelect,
  debugOverride = false, onDisableDebugOverride, constellationLoader,
}: LunarCollectionDialogProps) {
  const experience = skyMode === 'experience'
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [section, setSection] = useState<CollectionSection>(
    experience && initialSection === 'records' ? 'constellations' : initialSection,
  )
  const [calendar, setCalendar] = useState(() => calendarMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1))
  const [pending, setPending] = useState<{ data: LunarCollection; raw: typeof snapshot.raw } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const { year, month, firstWeekday, days } = calendar
  const monthPrefix = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}`
  const observations = snapshot.collection?.observations ?? []
  const byDate = new Map(observations.map(record => [record.date, record]))
  const total = snapshot.collection ? earnedPoints(snapshot.collection) : '—'

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0
    heading.current?.focus({ preventScroll: true })
  }, [section])

  async function exportBackup() {
    const { collection, error } = snapshot
    if (!collection) { setError(error); return }
    setError('')
    setStatus('')
    const { name, json } = createBackup(collection)
    const file = new File([json], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name })
      } else {
        const url = URL.createObjectURL(file)
        const link = document.createElement('a')
        link.href = url
        link.download = name
        document.body.append(link)
        link.click()
        link.remove()
        // Safari may start the download after the click handler returns.
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setError(messageFor(error))
    }
  }

  async function selectBackup(file: File) {
    setPending(null)
    setError('')
    setStatus('')
    setBusy(true)
    try {
      setPending({ data: await parseBackup(file), raw: snapshot.raw })
    } catch (error) {
      setError(messageFor(error))
    } finally {
      setBusy(false)
    }
  }

  async function restoreBackup() {
    if (experience || !pending || busy) return
    setBusy(true)
    setError('')
    try {
      await restoreCollection(pending.data, pending.raw, skyMode)
      setPending(null)
      setStatus('観測記録と進捗を復元しました。')
    } catch (error) {
      setError(messageFor(error))
    } finally {
      refresh()
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="lunar-collection" data-section={section} aria-labelledby="lunar-collection-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="lunar-collection-header">
      <h2 id="lunar-collection-title" ref={heading} tabIndex={-1}>
        {section === 'constellations' ? 'CONSTELLATION COLLECTION'
          : section === 'landscapes' ? 'LANDSCAPE COLLECTION'
            : 'LUNAR COLLECTION'}
      </h2>
      <button type="button" onClick={close}>閉じる</button>
    </header>
    <nav className="lunar-section-tabs" data-experience={experience} aria-label="コレクション切り替え">
      {!experience && <button type="button" aria-pressed={section === 'records'} disabled={busy}
        onClick={() => setSection('records')}>観測記録</button>}
      <button type="button" aria-pressed={section === 'landscapes'} disabled={busy}
        onClick={() => setSection('landscapes')}>風景</button>
      <button type="button" aria-pressed={section === 'constellations'} disabled={busy}
        onClick={() => setSection('constellations')}>星座</button>
    </nav>
    {!experience && snapshot.error && <p className="lunar-alert" role="alert">{snapshot.error} 既存の保存データは保持されています。</p>}
    {section === 'landscapes' ? (
      (experience || snapshot.collection) && <LandscapeCollection
        collection={snapshot.collection ?? EMPTY_COLLECTION}
        refresh={refresh}
        skyMode={skyMode}
        experienceSelected={experienceLandscapeId}
        onExperienceSelect={onExperienceLandscapeSelect}
      />
    ) : (experience || section === 'constellations') ? (
      (experience || snapshot.collection) && <LazyConstellationPanel
        collection={snapshot.collection ?? EMPTY_COLLECTION}
        refresh={refresh}
        skyMode={skyMode}
        experienceState={experienceConstellations}
        onExperienceChange={onExperienceConstellationsChange}
        debugOverride={!experience && debugOverride}
        onDisableDebugOverride={experience ? undefined : onDisableDebugOverride}
        loader={constellationLoader}
        onBack={() => setSection(experience ? 'landscapes' : 'records')}
      />
    ) : <>
      <dl className="lunar-totals">
        <div><dt>累計観測日数</dt><dd>{snapshot.collection ? observations.length : '—'} <span>日</span></dd></div>
        <div>
          <dt>累計獲得ポイント</dt>
          <dd>
            {total} <span>LP</span>
            {snapshot.collection && <small className="lunar-totals-sub">保有 {availablePoints(snapshot.collection)} LP</small>}
          </dd>
        </div>
      </dl>
      <section aria-label="月間カレンダー">
        <div className="lunar-month">
          <button type="button" aria-label="前月" disabled={year === 1 && month === 0}
            onClick={() => setCalendar(calendarMonth(year, month - 1))}>‹</button>
          <h3 aria-live="polite">{year}年 {month + 1}月</h3>
          <button type="button" aria-label="翌月" disabled={year === 9999 && month === 11}
            onClick={() => setCalendar(calendarMonth(year, month + 1))}>›</button>
        </div>
        <div className="lunar-calendar">
          {weekdays.map(day => <span className="lunar-weekday" key={day}>{day}</span>)}
          {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1
            const date = `${monthPrefix}-${String(day).padStart(2, '0')}`
            const record = byDate.get(date)
            return <div className="lunar-day" key={date} data-observed={!!record} aria-current={date === today ? 'date' : undefined}>
              <time dateTime={date}>{day}</time>
              {record ? <MoonStamp record={record} /> : <span className="lunar-empty-day" aria-label={snapshot.collection ? '未観測' : '記録を確認できません'}>–</span>}
            </div>
          })}
        </div>
      </section>
      <section className="lunar-backup" aria-labelledby="lunar-backup-title">
        <h3 id="lunar-backup-title">バックアップ</h3>
        <p>観測記録はこのブラウザに保存されます。ブラウザデータの削除や機種変更で失われることがあります。自動バックアップは行われないため、定期的にファイルを保存してください。</p>
        <div className="lunar-buttons lunar-backup-actions">
          <button type="button" disabled={!snapshot.collection} onClick={exportBackup}>JSONを保存</button>
          <label className="lunar-file">JSONを選択<input type="file" accept=".json,application/json" disabled={busy}
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void selectBackup(file)
            }} /></label>
        </div>
        {pending && <div className="lunar-restore">
          <p>復元するファイルには観測 {pending.data.observations.length} 日、累計 {earnedPoints(pending.data)} LP、
            消費 {spentPoints(pending.data)} LP、保有 {availablePoints(pending.data)} LP、
            解放済み風景 {1 + pending.data.landscapes.purchases.length} 件、
            解放済み星座 {pending.data.constellations.purchases.length} 件が含まれます。</p>
          <p>復元すると、現在このブラウザにある観測記録と進捗が置き換わります。</p>
          <div className="lunar-buttons">
            <button type="button" disabled={busy} onClick={restoreBackup}>置き換えて復元</button>
            <button type="button" disabled={busy} onClick={() => { setPending(null); setError('') }}>キャンセル</button>
          </div>
        </div>}
        {error && <p className="lunar-alert" role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
      </section>
    </>}
  </dialog>
}
