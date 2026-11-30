import { useEffect, useRef, useState } from 'react'
import {
  CONSTELLATION_BY_ID,
  CONSTELLATION_SEASONS,
  CONSTELLATIONS,
  CONSTELLATIONS_BY_SEASON,
} from './constellationCatalog'
import type { ConstellationId, ConstellationSeason } from './constellationCatalog'
import { ConstellationPreview } from './ConstellationPreview'
import {
  availablePoints,
  isConstellationUnlocked,
  isConstellationVisible,
  setConstellationDisplay,
  setConstellationVisible,
  spentPoints,
  unlockConstellation,
} from './lunarCollectionStore'
import type { LunarCollection } from './lunarCollectionStore'
import type { SkyMode } from './skyMode'
import './ConstellationCollection.css'

export type ExperienceConstellationState = {
  visible: ConstellationId[]
  enabled: boolean
  artEnabled: boolean
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export function ConstellationCollection({
  collection,
  refresh,
  skyMode = 'observation',
  experienceState,
  onExperienceChange,
  debugOverride = false,
  onDisableDebugOverride,
}: {
  collection: LunarCollection
  refresh: () => void
  skyMode?: SkyMode
  experienceState?: ExperienceConstellationState
  onExperienceChange?: (next: ExperienceConstellationState) => void
  debugOverride?: boolean
  onDisableDebugOverride?: () => void
}) {
  const experience = skyMode === 'experience'
  const [season, setSeason] = useState<ConstellationSeason>('春')
  const [confirmingId, setConfirmingId] = useState<ConstellationId | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState({ error: '', status: '' })
  const inFlight = useRef(false)
  const confirmRef = useRef<HTMLElement>(null)

  const balance = availablePoints(collection)
  const spent = spentPoints(collection)
  const totalCount = CONSTELLATIONS.length
  const unlockedCount = collection.constellations.purchases.length
  const progressPercent = Math.round((unlockedCount / totalCount) * 100)
  const globalEnabled = experience
    ? (experienceState?.enabled ?? true)
    : collection.constellations.enabled
  const artEnabled = experience
    ? (experienceState?.artEnabled ?? true)
    : collection.constellations.artEnabled
  const experienceVisibleSet = experience
    ? new Set<ConstellationId>(experienceState?.visible ?? [])
    : null
  const confirming = !experience && confirmingId ? CONSTELLATION_BY_ID[confirmingId] : null

  useEffect(() => {
    if (confirmingId && !experience) {
      confirmRef.current?.focus({ preventScroll: true })
    }
  }, [confirmingId, experience])

  async function runExclusive(action: () => Promise<void>, fallbackError: string) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setFeedback({ error: '', status: '' })
    try {
      await action()
    } catch (error) {
      setFeedback({ error: errorMessage(error, fallbackError), status: '' })
    } finally {
      refresh()
      inFlight.current = false
      setBusy(false)
    }
  }

  function handleConfirmUnlock(id: ConstellationId) {
    if (experience) return
    const entry = CONSTELLATION_BY_ID[id]
    void runExclusive(async () => {
      const unlocked = await unlockConstellation(id, skyMode)
      setConfirmingId(null)
      setFeedback({
        error: '',
        status: unlocked
          ? `「${entry.ja}」を解放し、夜空に表示しました。`
          : `「${entry.ja}」はすでに解放済みです。`,
      })
    }, '星座を解放できませんでした。')
  }

  function handleToggleVisibility(id: ConstellationId, nextVisible: boolean) {
    const entry = CONSTELLATION_BY_ID[id]
    if (experience) {
      if (!experienceState || !onExperienceChange) return
      const nextList = nextVisible
        ? (experienceState.visible.includes(id) ? experienceState.visible : [...experienceState.visible, id])
        : experienceState.visible.filter(item => item !== id)
      onExperienceChange({ ...experienceState, visible: nextList })
      setFeedback({
        error: '',
        status: nextVisible
          ? `「${entry.ja}」を夜空に表示しました（体験モード）。`
          : `「${entry.ja}」を夜空から非表示にしました（体験モード）。`,
      })
      return
    }
    void runExclusive(async () => {
      await setConstellationVisible(id, nextVisible, skyMode)
      setFeedback({
        error: '',
        status: nextVisible
          ? `「${entry.ja}」を夜空に表示しました。`
          : `「${entry.ja}」を夜空から非表示にしました。`,
      })
    }, '表示状態を保存できませんでした。')
  }

  function handleDisplaySetting(patch: { enabled?: boolean; artEnabled?: boolean }) {
    if (experience) {
      if (!experienceState || !onExperienceChange) return
      onExperienceChange({
        ...experienceState,
        enabled: patch.enabled ?? experienceState.enabled,
        artEnabled: patch.artEnabled ?? experienceState.artEnabled,
      })
      if (patch.enabled !== undefined) {
        setFeedback({
          error: '',
          status: patch.enabled ? '夜空への星座表示をONにしました（体験モード）。' : '夜空への星座表示をOFFにしました（体験モード）。',
        })
      } else if (patch.artEnabled !== undefined) {
        setFeedback({
          error: '',
          status: patch.artEnabled ? '星座イラストの表示をONにしました（体験モード）。' : '星座イラストのみOFFにしました（体験モード）。',
        })
      }
      return
    }
    void runExclusive(async () => {
      await setConstellationDisplay(patch, skyMode)
      if (patch.enabled !== undefined) {
        setFeedback({
          error: '',
          status: patch.enabled ? '夜空への星座表示をONにしました。' : '夜空への星座表示をOFFにしました。',
        })
      } else if (patch.artEnabled !== undefined) {
        setFeedback({
          error: '',
          status: patch.artEnabled ? '星座イラストの表示をONにしました。' : '星座イラストのみOFFにしました。',
        })
      }
    }, '表示設定を保存できませんでした。')
  }

  if (confirming) {
    const alreadyUnlocked = isConstellationUnlocked(collection, confirming.id)
    const missing = Math.max(0, confirming.price - balance)
    const remaining = balance - confirming.price
    return (
      <section
        ref={confirmRef}
        tabIndex={-1}
        className="constellation-confirm"
        aria-labelledby="constellation-confirm-title"
      >
        <p className="constellation-confirm-eyebrow">UNLOCK CONFIRMATION</p>
        <h3 id="constellation-confirm-title">「{confirming.ja}」を解放しますか？</h3>
        <p className="constellation-confirm-en">{confirming.en} · {confirming.season}の星座</p>
        <div className="constellation-confirm-preview">
          <ConstellationPreview id={confirming.id} tone="confirm" width={480} height={320} />
        </div>
        <dl className="constellation-confirm-ledger">
          <div>
            <dt>現在の保有LP</dt>
            <dd>{balance} <span>LP</span></dd>
          </div>
          <div>
            <dt>消費LP</dt>
            <dd className="constellation-cost">-{confirming.price} <span>LP</span></dd>
          </div>
          <div>
            <dt>解放後の残高</dt>
            <dd data-insufficient={missing > 0}>{missing > 0 ? `不足（あと ${missing} LP）` : `${remaining} LP`}</dd>
          </div>
        </dl>
        <p className="constellation-confirm-note">
          解放すると星座線・星座イラスト・構成恒星の強調が永続的に利用でき、夜空に表示ONになります。
        </p>
        {alreadyUnlocked && (
          <p className="constellation-status" role="status">この星座はすでに解放済みです。</p>
        )}
        {!alreadyUnlocked && missing > 0 && (
          <p className="constellation-needed" role="alert">
            ポイントが不足しています。解放まであと {missing} LP 必要です。
          </p>
        )}
        {feedback.error && <p className="lunar-alert" role="alert">{feedback.error}</p>}
        <div className="lunar-buttons constellation-confirm-actions">
          <button
            type="button"
            className="constellation-confirm-submit"
            disabled={busy || alreadyUnlocked || missing > 0}
            onClick={() => handleConfirmUnlock(confirming.id)}
          >
            解放する
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setConfirmingId(null); setFeedback({ error: '', status: '' }) }}
          >
            キャンセル
          </button>
        </div>
      </section>
    )
  }

  const seasonEntries = CONSTELLATIONS_BY_SEASON[season]

  return (
    <div className="constellation-collection">
      <p className="constellation-subtitle">
        {experience ? '星座コレクション（体験モード · 全12星座 試用可能）' : '星座コレクション'}
      </p>

      {experience ? (
        <div className="constellation-experience-banner" role="note">
          <strong>EXPERIENCE MODE · 体験中</strong>
          <p>
            体験モードでは全12星座を自由に試用できます。ここでの表示変更は通常観測データへ保存されません。
            通常の観測モードでは、月を観測してLPを貯めて解放できます。
          </p>
          <div className="constellation-experience-counts">
            <span>試用可能：{totalCount} / {totalCount}</span>
            <span>夜空に表示ON：{experienceVisibleSet?.size ?? 0} / {totalCount}</span>
          </div>
        </div>
      ) : (
        <>
          <dl className="lunar-totals constellation-summary">
            <div>
              <dt>保有LP</dt>
              <dd data-testid="constellation-balance">{balance} <span>LP</span></dd>
            </div>
            <div>
              <dt>解放済み星座</dt>
              <dd data-testid="constellation-unlocked-count">{unlockedCount} <span>/ {totalCount}</span></dd>
            </div>
          </dl>

          <div className="constellation-progress">
            <div className="constellation-progress-head">
              <span>コレクション進捗</span>
              <span className="constellation-progress-meta">{progressPercent}% · 累計消費 {spent} LP</span>
            </div>
            <div
              className="constellation-progress-track"
              role="progressbar"
              aria-label="星座コレクション進捗"
              aria-valuemin={0}
              aria-valuemax={totalCount}
              aria-valuenow={unlockedCount}
              aria-valuetext={`${totalCount}星座中 ${unlockedCount}星座解放済み`}
            >
              <div className="constellation-progress-fill" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>
        </>
      )}

      <section className="constellation-display-controls" aria-label="夜空への星座表示設定">
        <label className="constellation-switch">
          <input
            id="constellation-global-enabled"
            type="checkbox"
            checked={globalEnabled}
            disabled={busy}
            onChange={event => handleDisplaySetting({ enabled: event.currentTarget.checked })}
          />
          <span>夜空に星座を表示（全体ON/OFF）</span>
        </label>
        <label className="constellation-switch">
          <input
            id="constellation-art-enabled"
            type="checkbox"
            checked={artEnabled}
            disabled={busy || !globalEnabled}
            onChange={event => handleDisplaySetting({ artEnabled: event.currentTarget.checked })}
          />
          <span>星座イラストを重ねて表示</span>
        </label>
        <p className="constellation-display-hint">
          {experience
            ? '体験中は全12星座のON/OFFとイラスト単体のON/OFFを自由に切り替えられます。'
            : '解放済み星座の表示切り替えは無料です。イラストだけをOFFにして星座線と星強調のみ表示することもできます。'}
        </p>
        {!experience && debugOverride && onDisableDebugOverride && (
          <div className="constellation-debug-notice" role="status">
            <span>現在、設定パネルのデバッグ仮表示が有効です。</span>
            <button type="button" onClick={onDisableDebugOverride}>通常表示に戻す</button>
          </div>
        )}
      </section>

      {feedback.error && <p className="lunar-alert" role="alert">{feedback.error}</p>}
      {feedback.status && <p className="constellation-status" role="status">{feedback.status}</p>}

      <div className="constellation-seasons" role="tablist" aria-label="季節別の星座">
        {CONSTELLATION_SEASONS.map(entrySeason => {
          const items = CONSTELLATIONS_BY_SEASON[entrySeason]
          const seasonCount = experience
            ? items.filter(item => experienceVisibleSet?.has(item.id)).length
            : items.filter(item => isConstellationUnlocked(collection, item.id)).length
          const selected = entrySeason === season
          return (
            <button
              key={entrySeason}
              type="button"
              role="tab"
              id={`constellation-tab-${entrySeason}`}
              aria-selected={selected}
              aria-controls={`constellation-panel-${entrySeason}`}
              className="constellation-season-tab"
              onClick={() => setSeason(entrySeason)}
            >
              <span>{entrySeason}</span>
              <span className="constellation-season-count">{seasonCount}/{items.length}</span>
            </button>
          )
        })}
      </div>
      <p className="constellation-season-note">
        {experience
          ? '季節分類は日本での代表的な観測時期の目安です。体験モードでは季節に関係なくすべて試用できます。'
          : '季節分類は日本での代表的な観測時期の目安です。季節に関係なくどの星座も解放できます。'}
      </p>

      <div
        id={`constellation-panel-${season}`}
        role="tabpanel"
        aria-labelledby={`constellation-tab-${season}`}
        className="constellation-cards"
      >
        {seasonEntries.map(entry => {
          const unlocked = experience ? false : isConstellationUnlocked(collection, entry.id)
          const visible = experience
            ? (experienceVisibleSet?.has(entry.id) ?? false)
            : isConstellationVisible(collection, entry.id)
          const canToggle = experience || unlocked
          const visibleOnSky = canToggle && globalEnabled && visible
          const missing = Math.max(0, entry.price - balance)
          const skyLabel = !canToggle
            ? '未解放（非表示）'
            : !globalEnabled
              ? '全体表示OFF'
              : visible
                ? '夜空に表示中'
                : '夜空で非表示'

          return (
            <article
              key={entry.id}
              className="constellation-card"
              data-constellation={entry.id}
              data-unlocked={unlocked}
              data-trial={experience}
              data-visible={visibleOnSky}
              aria-labelledby={`constellation-name-${entry.id}`}
            >
              <div className="constellation-card-hero">
                <ConstellationPreview id={entry.id} tone={canToggle ? 'unlocked' : 'locked'} />
                <div className="constellation-card-badges">
                  <span className="constellation-badge" data-state={experience ? 'trial' : unlocked ? 'unlocked' : 'locked'}>
                    {experience ? '体験中 · 試用可能' : unlocked ? '✓ 解放済み' : '未解放'}
                  </span>
                  {canToggle && (
                    <span className="constellation-badge" data-state={visibleOnSky ? 'active' : 'muted'}>
                      {skyLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="constellation-card-body">
                <div className="constellation-card-head">
                  <div>
                    <h3 id={`constellation-name-${entry.id}`}>{entry.ja}</h3>
                    <p className="constellation-en">{entry.en}</p>
                  </div>
                  <span className="constellation-price">
                    {experience ? '試用可能' : `${entry.price} LP`}
                  </span>
                </div>

                <div className="constellation-card-footer">
                  {canToggle ? (
                    <>
                      <span className="constellation-sky-label">表示状態：{skyLabel}</span>
                      <button
                        type="button"
                        className="constellation-toggle-btn"
                        aria-pressed={visible}
                        disabled={busy}
                        onClick={() => handleToggleVisibility(entry.id, !visible)}
                      >
                        {visible ? '非表示にする' : '夜空に表示する'}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className={missing > 0 ? 'constellation-needed' : 'constellation-ready'}>
                        {missing > 0 ? `LP不足 · あと ${missing} LP 必要` : '解放可能'}
                      </span>
                      <button
                        type="button"
                        className="constellation-unlock-btn"
                        disabled={busy || missing > 0}
                        onClick={() => {
                          setFeedback({ error: '', status: '' })
                          setConfirmingId(entry.id)
                        }}
                      >
                        解放する
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
