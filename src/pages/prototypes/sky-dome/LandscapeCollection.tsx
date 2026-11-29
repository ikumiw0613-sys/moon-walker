import { useState } from 'react'
import { LANDSCAPES, LANDSCAPE_IDS } from './landscapeDefinitions'
import type { LandscapeId } from './landscapeDefinitions'
import { availablePoints, isLandscapeUnlocked, selectLandscape, spentPoints, unlockLandscape } from './lunarCollectionStore'
import type { LunarCollection } from './lunarCollectionStore'
import './LandscapeCollection.css'

const previews: Record<LandscapeId, string> = {
  mountain: '/sky-dome/landscapes/mountain.webp',
  ocean: '/sky-dome/landscapes/ocean.webp',
}

export function LandscapeCollection({ collection, refresh }: { collection: LunarCollection; refresh: () => void }) {
  const [confirming, setConfirming] = useState<LandscapeId | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState({ error: '', status: '' })
  const balance = availablePoints(collection)

  async function change(id: LandscapeId, purchase: boolean) {
    if (busy) return
    setBusy(true)
    setFeedback({ error: '', status: '' })
    try {
      if (purchase) {
        const unlocked = await unlockLandscape(id)
        setFeedback({ error: '', status: unlocked
          ? `${LANDSCAPES[id].name}を解放しました。` : `${LANDSCAPES[id].name}は解放済みです。` })
        setConfirming(null)
      } else {
        await selectLandscape(id)
        setFeedback({ error: '', status: `${LANDSCAPES[id].name}に切り替えました。` })
      }
    } catch (error) {
      setFeedback({ error: error instanceof Error ? error.message : '風景を保存できませんでした。', status: '' })
    } finally {
      refresh()
      setBusy(false)
    }
  }

  return <>
    <dl className="lunar-totals">
      <div><dt>保有LP</dt><dd>{balance} <span>LP</span></dd></div>
      <div><dt>消費LP</dt><dd>{spentPoints(collection)} <span>LP</span></dd></div>
    </dl>
    <p className="landscape-note">風景は演出用です。実際の観測地点の地形は反映していません。</p>
    <div className="landscape-cards">
      {LANDSCAPE_IDS.map(id => {
        const { name, description, price } = LANDSCAPES[id]
        const unlocked = isLandscapeUnlocked(collection, id)
        const selected = id === collection.landscapes.selected
        const missing = Math.max(0, price - balance)
        return <section key={id} className="landscape-card" data-landscape={id} aria-labelledby={`landscape-name-${id}`}>
          <img className="landscape-preview" src={previews[id]} alt="" width="640" height="216" />
          <div className="landscape-card-body">
            <div className="landscape-card-title">
              <h3 id={`landscape-name-${id}`}>{name}</h3>
              <span className="landscape-state" data-selected={selected}>{selected ? '選択中' : unlocked ? '解放済み' : '未解放'}</span>
            </div>
            <p>{description}</p>
            <div className="landscape-card-action">
              <span>解放価格 <strong>{price === 0 ? '無料' : `${price} LP`}</strong></span>
              {unlocked
                ? <button type="button" disabled={busy || selected} onClick={() => change(id, false)}>この風景に切り替え</button>
                : <button type="button" disabled={busy || missing > 0 || confirming === id}
                  onClick={() => { setConfirming(id); setFeedback({ error: '', status: '' }) }}>解放する</button>}
            </div>
            {!unlocked && missing > 0 && <p className="landscape-needed">解放まであと {missing} LP</p>}
            {!unlocked && confirming === id && <div className="lunar-restore">
              <p>{price === 0 ? `「${name}」を無料で解放しますか？` : `${price} LPを使って「${name}」を解放しますか？`}</p>
              <div className="lunar-buttons">
                <button type="button" disabled={busy || missing > 0} onClick={() => change(id, true)}>
                  {price === 0 ? '無料で解放' : `${price} LPで解放`}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirming(null)}>キャンセル</button>
              </div>
            </div>}
          </div>
        </section>
      })}
    </div>
    {feedback.error && <p className="lunar-alert" role="alert">{feedback.error}</p>}
    {feedback.status && <p className="landscape-status" role="status">{feedback.status}</p>}
  </>
}
