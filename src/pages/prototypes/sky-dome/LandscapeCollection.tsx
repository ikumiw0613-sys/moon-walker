import { useState } from 'react'
import { LANDSCAPES, LANDSCAPE_IDS } from './landscapeDefinitions'
import type { LandscapeId } from './landscapeDefinitions'
import { availablePoints, isLandscapeUnlocked, selectLandscape, spentPoints, unlockLandscape } from './lunarCollectionStore'
import type { LunarCollection } from './lunarCollectionStore'
import type { SkyMode } from './skyMode'
import './LandscapeCollection.css'

const previews: Record<LandscapeId, string> = {
  mountain: '/sky-dome/landscapes/mountain.webp',
  ocean: '/sky-dome/landscapes/ocean.webp',
}

export function LandscapeCollection({
  collection,
  refresh,
  skyMode = 'observation',
  experienceSelected,
  onExperienceSelect,
}: {
  collection: LunarCollection
  refresh: () => void
  skyMode?: SkyMode
  experienceSelected?: LandscapeId
  onExperienceSelect?: (id: LandscapeId) => void
}) {
  const experience = skyMode === 'experience'
  const [confirming, setConfirming] = useState<LandscapeId | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState({ error: '', status: '' })
  const balance = availablePoints(collection)

  async function change(id: LandscapeId, purchase: boolean) {
    if (experience) {
      if (!onExperienceSelect) return
      onExperienceSelect(id)
      setFeedback({ error: '', status: `${LANDSCAPES[id].name}に切り替えました（体験モード）。` })
      return
    }
    if (busy) return
    setBusy(true)
    setFeedback({ error: '', status: '' })
    try {
      if (purchase) {
        const unlocked = await unlockLandscape(id, skyMode)
        setFeedback({ error: '', status: unlocked
          ? `${LANDSCAPES[id].name}を解放しました。` : `${LANDSCAPES[id].name}は解放済みです。` })
        setConfirming(null)
      } else {
        await selectLandscape(id, skyMode)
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
    {experience ? (
      <div className="landscape-experience-banner" role="note">
        <strong>EXPERIENCE MODE · 体験中</strong>
        <p>
          「静寂の山岳」と「月光の海」をLP消費なしで自由に試用できます。通常の観測モードでは「月光の海」を {LANDSCAPES.ocean.price} LP で解放できます。
        </p>
      </div>
    ) : (
      <dl className="lunar-totals">
        <div><dt>保有LP</dt><dd>{balance} <span>LP</span></dd></div>
        <div><dt>消費LP</dt><dd>{spentPoints(collection)} <span>LP</span></dd></div>
      </dl>
    )}
    <p className="landscape-note">風景は演出用です。実際の観測地点の地形は反映していません。</p>
    <div className="landscape-cards">
      {LANDSCAPE_IDS.map(id => {
        const { name, description, price } = LANDSCAPES[id]
        const unlocked = experience || isLandscapeUnlocked(collection, id)
        const selected = experience
          ? id === (experienceSelected ?? 'mountain')
          : id === collection.landscapes.selected
        const missing = Math.max(0, price - balance)
        const badgeState = experience
          ? (selected ? 'active' : 'trial')
          : (selected ? 'active' : unlocked ? 'unlocked' : 'locked')
        const badgeLabel = experience
          ? (selected ? '体験中 · 選択中' : '体験中 · 試用可能')
          : (selected ? '✓ 選択中' : unlocked ? '✓ 解放済み' : '未解放')
        return <section key={id} className="landscape-card" data-landscape={id} data-selected={selected} data-unlocked={unlocked} aria-labelledby={`landscape-name-${id}`}>
          <div className="landscape-card-hero">
            <img className="landscape-preview" src={previews[id]} alt="" width="640" height="216" />
            <div className="landscape-card-badges">
              <span className="landscape-state" data-state={badgeState} data-selected={selected}>{badgeLabel}</span>
            </div>
          </div>
          <div className="landscape-card-body">
            <div className="landscape-card-title">
              <h3 id={`landscape-name-${id}`}>{name}</h3>
              <span className="landscape-price">{experience ? '試用可能' : price === 0 ? '無料' : `${price} LP`}</span>
            </div>
            <p className="landscape-desc">{description}</p>
            <div className="landscape-card-action">
              {unlocked ? (
                <>
                  <span className="landscape-status-hint">{selected ? '現在表示中' : '表示に切り替え可能'}</span>
                  <button type="button" className="landscape-select-btn" aria-pressed={selected} disabled={busy || selected} onClick={() => change(id, false)}>
                    {selected ? '選択中' : 'この風景に切り替え'}
                  </button>
                </>
              ) : (
                <>
                  <span className={missing > 0 ? 'landscape-needed' : 'landscape-ready'}>
                    {missing > 0 ? `LP不足 · あと ${missing} LP 必要` : '解放可能'}
                  </span>
                  <button type="button" className="landscape-unlock-btn" disabled={busy || missing > 0 || confirming === id}
                    onClick={() => { setConfirming(id); setFeedback({ error: '', status: '' }) }}>解放する</button>
                </>
              )}
            </div>
            {!experience && !unlocked && confirming === id && <div className="lunar-restore">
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
