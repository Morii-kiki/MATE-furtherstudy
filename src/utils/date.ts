import { format, parseISO, subDays, differenceInCalendarDays, startOfDay } from 'date-fns'

export const todayStr = () => format(new Date(), 'yyyy-MM-dd')

export const fmtDate = (d: string | Date) =>
  format(typeof d === 'string' ? parseISO(d) : d, 'yyyy-MM-dd')

export const daysBetween = (from: string, to: string) =>
  differenceInCalendarDays(parseISO(to), parseISO(from))

export const dateList = (from: string, to: string): string[] => {
  const list: string[] = []
  let cur = parseISO(from)
  const end = parseISO(to)
  while (cur <= end) {
    list.push(format(cur, 'yyyy-MM-dd'))
    cur = subDays(cur, -1)
  }
  return list
}

export const isToday = (d: string) => d === todayStr()

export const weekdayCN = (d: string | Date) => {
  const w = parseISO(typeof d === 'string' ? d : format(d, 'yyyy-MM-dd')).getDay()
  return ['日', '一', '二', '三', '四', '五', '六'][w]
}

export const lastDays = (n: number, end = new Date()): string[] => {
  const list: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    list.push(format(subDays(startOfDay(end), i), 'yyyy-MM-dd'))
  }
  return list
}

export const calcStreak = (checkedDates: Set<string>): number => {
  let streak = 0
  let cur = startOfDay(new Date())
  if (!checkedDates.has(format(cur, 'yyyy-MM-dd'))) {
    cur = subDays(cur, 1)
  }
  while (checkedDates.has(format(cur, 'yyyy-MM-dd'))) {
    streak++
    cur = subDays(cur, 1)
  }
  return streak
}
