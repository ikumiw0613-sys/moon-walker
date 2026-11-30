const pad = (value: number) => String(value).padStart(2, '0')

export function formatLocalDateInput(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatLocalTimeInput(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatExperienceDateTime(date: Date) {
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function applyLocalDateInput(current: Date, value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const next = new Date(current.getTime())
  next.setFullYear(year, month, day)
  if (!Number.isFinite(next.getTime()) || next.getFullYear() !== year || next.getMonth() !== month || next.getDate() !== day) {
    return null
  }
  return next
}

export function applyLocalTimeInput(current: Date, value: string): Date | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  const next = new Date(current.getTime())
  next.setHours(hours, minutes, 0, 0)
  return Number.isFinite(next.getTime()) ? next : null
}
