import { useEffect, useState } from 'react'
import { subscribeVisibleTicks } from './useSkyObservation'
import type { useSkyObservation } from './useSkyObservation'

const localTimeFormat = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23', timeZoneName: 'short',
})
const statusMessages = {
  idle: '現在地を取得すると天体配置を同期します。',
  loading: '現在地を取得中です。',
  success: '現在地を取得しました。',
  denied: '位置情報の利用が拒否されました。手動観測も利用できます。',
  error: '現在地を取得できませんでした。手動観測も利用できます。',
}

function utcText(value: Date) {
  return `${value.toISOString().slice(0, 19).replace('T', ' ')} UTC`
}

function ObservationTimes({ live, observedAt, computedAt }: { live: boolean; observedAt?: Date; computedAt?: Date }) {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    if (live) return subscribeVisibleTicks(1000, () => setNow(new Date()))
  }, [live])
  const displayed = live ? now : observedAt

  return (
    <dl className="sky-dome-observation-times">
      <div><dt>{live ? '現在時刻（端末）' : '観測日時（端末の時間帯）'}</dt>
        <dd data-testid="sky-dome-local-time">{displayed ? localTimeFormat.format(displayed) : '—'}</dd></div>
      <div><dt>{live ? '現在時刻（UTC）' : '観測日時（UTC）'}</dt>
        <dd data-testid="sky-dome-utc-time">{displayed ? utcText(displayed) : '—'}</dd></div>
      {live && <div><dt>天体配置の観測日時</dt>
        <dd>{observedAt ? utcText(observedAt) : '—'}</dd></div>}
      <div><dt>天体計算の最終更新</dt>
        <dd data-testid="sky-dome-calculated-at">{computedAt ? utcText(computedAt) : '—'}</dd></div>
    </dl>
  )
}

export function SkyObservationControls({ mode, setMode, location, status, error, requestLocation, sample }:
  ReturnType<typeof useSkyObservation>) {
  return (
    <section className="sky-dome-observation">
      <label className="sky-dome-select">
        観測モード
        <select id="sky-dome-observation-mode" value={mode} onChange={event =>
          setMode(event.currentTarget.value === 'live' ? 'live' : 'manual')}>
          <option value="manual">Manual Observation（手動）</option>
          <option value="live">Live Observation（現在地）</option>
        </select>
      </label>
      {mode === 'live' && (
        <>
          <div className="sky-dome-location-actions">
            <p role="status">{statusMessages[status]}</p>
            <button id="sky-dome-refresh-location" type="button" disabled={status === 'loading'}
              onClick={() => void requestLocation('button')}>
              {status === 'idle' ? '現在地を取得' : '現在地を再取得'}
            </button>
          </div>
          {status === 'error' && error && <p>{error}</p>}
          {location && (
            <dl className="sky-dome-observation-times sky-dome-location-readout">
              <div><dt>緯度 / 経度</dt><dd>{location.latitude.toFixed(5)}° / {location.longitude.toFixed(5)}°</dd></div>
              <div><dt>取得精度</dt><dd>±{Math.round(location.accuracy)} m</dd></div>
              <div><dt>標高</dt><dd>{location.altitude == null ? '0 m（標高未取得のため近似）'
                : `${Math.round(location.altitude)} m（端末報告値）`}</dd></div>
            </dl>
          )}
        </>
      )}
      <ObservationTimes live={mode === 'live'} observedAt={sample?.conditions.date} computedAt={sample?.computedAt} />
    </section>
  )
}
