export function calendarMonth(year: number, month: number) {
  const start = new Date(0)
  start.setUTCFullYear(year, month, 1)
  const end = new Date(start)
  end.setUTCMonth(start.getUTCMonth() + 1, 0)
  return { year: start.getUTCFullYear(), month: start.getUTCMonth(), firstWeekday: start.getUTCDay(), days: end.getUTCDate() }
}
