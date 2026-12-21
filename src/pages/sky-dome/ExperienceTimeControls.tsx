import {
  applyLocalDateInput,
  applyLocalTimeInput,
  formatExperienceDateTime,
  formatLocalDateInput,
  formatLocalTimeInput,
} from './experienceTime'
import './ExperienceTimeControls.css'

function formatOffsetMinutes(minutes: number) {
  if (minutes === 0) return '基準時刻'
  const sign = minutes > 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  if (h === 0) return `${sign}${m}分`
  if (m === 0) return `${sign}${h}時間`
  return `${sign}${h}時間${m}分`
}

export function ExperienceTimeControls({
  date,
  sliderOffsetMinutes,
  sampleLocationLabel,
  onSetDate,
  onSlideOffset,
  onResetNow,
  onResetRecommended,
  onClose,
}: {
  date: Date
  sliderOffsetMinutes: number
  sampleLocationLabel: string | null
  onSetDate: (next: Date) => void
  onSlideOffset: (offsetMinutes: number) => void
  onResetNow: () => void
  onResetRecommended: () => void
  onClose: () => void
}) {
  return (
    <section
      id="experience-time-panel"
      className="experience-time-panel"
      aria-labelledby="experience-time-title"
    >
      <header className="experience-time-header">
        <div>
          <p className="experience-time-eyebrow">EXPERIENCE TIME</p>
          <h2 id="experience-time-title">日時を変更</h2>
        </div>
        <button type="button" onClick={onClose}>閉じる</button>
      </header>

      <p className="experience-time-current" data-testid="experience-current-datetime">
        表示中の日時：<strong>{formatExperienceDateTime(date)}</strong>
      </p>
      {sampleLocationLabel && (
        <p className="experience-time-site">{sampleLocationLabel}の空を表示しています。</p>
      )}

      <div className="experience-time-fields">
        <label className="experience-time-field">
          <span>観測日付</span>
          <input
            id="experience-date"
            type="date"
            value={formatLocalDateInput(date)}
            onChange={event => {
              const next = applyLocalDateInput(date, event.currentTarget.value)
              if (next) onSetDate(next)
            }}
          />
        </label>
        <label className="experience-time-field">
          <span>観測時刻</span>
          <input
            id="experience-time"
            type="time"
            value={formatLocalTimeInput(date)}
            onChange={event => {
              const next = applyLocalTimeInput(date, event.currentTarget.value)
              if (next) onSetDate(next)
            }}
          />
        </label>
      </div>

      <div className="experience-time-slider-wrap">
        <label htmlFor="experience-time-slider">時刻スライダー（±12時間 · 日付またぎ対応）</label>
        <output htmlFor="experience-time-slider">{formatOffsetMinutes(sliderOffsetMinutes)}</output>
        <input
          id="experience-time-slider"
          type="range"
          min={-720}
          max={720}
          step={10}
          value={sliderOffsetMinutes}
          onInput={event => onSlideOffset(event.currentTarget.valueAsNumber)}
          onChange={event => onSlideOffset(event.currentTarget.valueAsNumber)}
        />
      </div>

      <div className="experience-time-actions">
        <button type="button" onClick={onResetRecommended}>おすすめの星空に戻す</button>
        <button type="button" onClick={onResetNow}>現在日時に戻す</button>
      </div>
      <p className="experience-time-note">※ 体験モードの操作は通常観測データやLPに影響しません。</p>
    </section>
  )
}
