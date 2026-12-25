export const LEVELS = [
  { level: 1, name: '起步学徒', minXp: 0 },
  { level: 2, name: '晨读新兵', minXp: 200 },
  { level: 3, name: '刷题斗士', minXp: 500 },
  { level: 4, name: '词汇猎手', minXp: 1000 },
  { level: 5, name: '专注学者', minXp: 1800 },
  { level: 6, name: '高数先锋', minXp: 2800 },
  { level: 7, name: '自律达人', minXp: 4000 },
  { level: 8, name: '考场老兵', minXp: 5500 },
  { level: 9, name: '升本勇士', minXp: 7500 },
  { level: 10, name: '上岸王者', minXp: 10000 },
] as const

export interface LevelInfo {
  level: number
  name: string
  current: number
  next: number
  min: number
  progress: number
}

export const getLevel = (xp: number): LevelInfo => {
  let info: LevelInfo = {
    level: 1,
    name: LEVELS[0].name,
    current: 0,
    next: LEVELS[1].minXp,
    min: LEVELS[0].minXp,
    progress: 0,
  }
  for (let i = 0; i < LEVELS.length; i++) {
    const lv = LEVELS[i]
    if (xp >= lv.minXp) {
      const next = i + 1 < LEVELS.length ? LEVELS[i + 1].minXp : lv.minXp
      info = {
        level: lv.level,
        name: lv.name,
        current: xp,
        next,
        min: lv.minXp,
        progress: i + 1 < LEVELS.length
          ? Math.min(100, Math.round(((xp - lv.minXp) / (LEVELS[i + 1].minXp - lv.minXp)) * 100))
          : 100,
      }
    }
  }
  return info
}

export const XP = {
  checkin: 20,
  taskDone: 15,
  practiceQuestion: 2,
  practicePerfect: 10,
  examTaken: 30,
  wrongCorrected: 5,
}
