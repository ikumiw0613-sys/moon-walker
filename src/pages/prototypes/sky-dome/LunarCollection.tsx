import { useLayoutEffect, useRef, useState } from 'react'
import { availablePoints, createBackup, earnedPoints, parseBackup, restoreCollection, spentPoints } from './lunarCollectionStore'
import type { LunarCollection, LunarRecord, readCollection } from './lunarCollectionStore'
import { calendarMonth } from './lunarCalendar'
import { LandscapeCollection } from './LandscapeCollection'
import './LunarCollection.css'

function messageFor(error: unknown) {
  return error instanceof Error ? error.message : '操作を完了できませんでした。'
}

export function ObservationStampControl({ record, register, recorded, storageError, unavailableMessage }: {
  record: LunarRecord | null
  register: (record: LunarRecord) => Promise<boolean>
  recorded: boolean
  storageError: string
  unavailableMessage?: string
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [earned, setEarned] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    if (!record || busy) return
    setBusy(true)
    setError('')
    try {
      setEarned(await register(record))
      setConfirming(false)
    } catch (error) {
      setError(messageFor(error))
    } finally {
      setBusy(false)
    }
  }

  return <div className="lunar-registration">
    {recorded ? <p className="lunar-recorded" role="status">今日の観測は記録済み{earned && ` · +${record?.points} LP`}</p>
      : confirming && record && !storageError ? <>
        <p>今日の月を実際に肉眼で見ましたか？ 観測は自己申告で記録します。</p>
        <div className="lunar-buttons">
          <button type="button" disabled={busy} onClick={confirm}>肉眼で見た・登録</button>
          <button type="button" disabled={busy} onClick={() => { setConfirming(false); setError('') }}>キャンセル</button>
        </div>
      </> : <>
        <button type="button" disabled={!record || !!storageError} onClick={() => setConfirming(true)}>今日の月を観測した</button>
        {!record && <p>{unavailableMessage ?? '現在地の Live Observation と Sensor Mode で月を捕捉すると記録できます。'}</p>}
      </>}
    {(error || storageError) && <p className="lunar-alert" role="alert">{error || storageError}</p>}
  </div>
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

export function LunarCollectionDialog({ today, snapshot, refresh, close, initialSection = 'records' }: {
  today: string
  snapshot: ReturnType<typeof readCollection>
  refresh: () => void
  close: () => void
  initialSection?: 'records' | 'landscapes'
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [showLandscapes, setShowLandscapes] = useState(initialSection === 'landscapes')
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
  }, [showLandscapes])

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
    if (!pending || busy) return
    setBusy(true)
    setError('')
    try {
      await restoreCollection(pending.data, pending.raw)
      setPending(null)
      setStatus('観測記録と進捗を復元しました。')
    } catch (error) {
      setError(messageFor(error))
    } finally {
      refresh()
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="lunar-collection" aria-labelledby="lunar-collection-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="lunar-collection-header">
      <h2 id="lunar-collection-title" ref={heading} tabIndex={-1}>
        {showLandscapes ? 'LANDSCAPE COLLECTION' : 'LUNAR COLLECTION'}
      </h2>
      <button type="button" onClick={close}>閉じる</button>
    </header>
    {snapshot.error && <p className="lunar-alert" role="alert">{snapshot.error} 既存の保存データは保持されています。</p>}
    {showLandscapes ? <>
      <button type="button" className="lunar-landscape-back" onClick={() => setShowLandscapes(false)}>‹ 観測記録に戻る</button>
      {snapshot.collection && <LandscapeCollection collection={snapshot.collection} refresh={refresh} />}
    </> : <>
      <dl className="lunar-totals">
        <div><dt>累計観測日数</dt><dd>{snapshot.collection ? observations.length : '—'} <span>日</span></dd></div>
        <div><dt>累計獲得ポイント</dt><dd>{total} <span>LP</span></dd></div>
      </dl>
      <button type="button" className="lunar-landscape-link" disabled={busy} onClick={() => setShowLandscapes(true)}>風景コレクション</button>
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
            解放済み風景 {1 + pending.data.landscapes.purchases.length} 件が含まれます。</p>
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
