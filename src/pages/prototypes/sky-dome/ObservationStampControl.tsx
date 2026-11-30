import { useState } from 'react'
import type { LunarRecord } from './lunarCollectionStore'
import './ObservationStampControl.css'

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
