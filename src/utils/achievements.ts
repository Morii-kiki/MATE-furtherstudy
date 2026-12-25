export interface AchievementDef {
  key: string
  name: string
  desc: string
  icon: string
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: 'first_checkin', name: '初来乍到', desc: '完成第一次打卡', icon: '🌱' },
  { key: 'streak_3', name: '三日之约', desc: '连续打卡 3 天', icon: '🔥' },
  { key: 'streak_7', name: '一周成习', desc: '连续打卡 7 天', icon: '⚡' },
  { key: 'streak_14', name: '半月坚持', desc: '连续打卡 14 天', icon: '💪' },
  { key: 'streak_30', name: '满月达人', desc: '连续打卡 30 天', icon: '🏅' },
  { key: 'streak_60', name: '六十日征', desc: '连续打卡 60 天', icon: '🎖️' },
  { key: 'streak_100', name: '百日筑基', desc: '连续打卡 100 天', icon: '👑' },
  { key: 'first_task', name: '使命必达', desc: '完成第一个任务', icon: '✅' },
  { key: 'task_50', name: '任务狂人', desc: '累计完成 50 个任务', icon: '📋' },
  { key: 'task_200', name: '任务机器', desc: '累计完成 200 个任务', icon: '🤖' },
  { key: 'first_exam', name: '初试锋芒', desc: '完成第一次模拟考试', icon: '📝' },
  { key: 'exam_70', name: '稳步提升', desc: '单次模拟考正确率达到 70%', icon: '📈' },
  { key: 'exam_90', name: '高分选手', desc: '单次模考得分率 ≥ 90%', icon: '🏆' },
  { key: 'exam_10', name: '模考达人', desc: '累计完成 10 次模拟考试', icon: '🧠' },
  { key: 'wrong_10', name: '错题猎手', desc: '累计收录 10 道错题', icon: '🐛' },
  { key: 'wrong_review_10', name: '亡羊补牢', desc: '累计完成 10 次错题复习', icon: '🔄' },
  { key: 'wrong_review_50', name: '错题杀手', desc: '累计完成 50 次错题复习', icon: '🧹' },
  { key: 'practice_100', name: '刷题百炼', desc: '累计完成 100 道练习题目', icon: '🏃' },
  { key: 'all_tasks_today', name: '今日全勤', desc: '一天内完成 3 个以上全部任务', icon: '🎯' },
  { key: 'week_5days', name: '一周五天', desc: '近 7 天打卡满 5 天', icon: '📅' },
  { key: 'minutes_600', name: '十小时俱乐部', desc: '累计学习时长 10 小时', icon: '⏱️' },
  { key: 'minutes_1500', name: '二十五小时', desc: '累计学习时长达到 25 小时', icon: '🕰️' },
  { key: 'minutes_3000', name: '五十小时大佬', desc: '累计学习时长 50 小时', icon: '🚀' },
  { key: 'vocab_50', name: '词汇新手', desc: '完成 50 道词汇题', icon: '📖' },
  { key: 'vocab_200', name: '词汇大师', desc: '完成 200 道词汇题', icon: '📚' },
  { key: 'dictation_perfect', name: '听写高手', desc: '一次默写 5 词以上全部正确', icon: '✍️' },
  { key: 'math_50', name: '数学启蒙', desc: '完成 50 道数学题', icon: '➗' },
  { key: 'math_200', name: '数学高手', desc: '完成 200 道数学题', icon: '📐' },
  { key: 'wrong_50', name: '错题收藏家', desc: '累计答错 50 题——错着错着就对了', icon: '🎪' },
  { key: 'wrong_100', name: '常败将军', desc: '累计答错 100 题——失败是成功之母', icon: '🥴' },
  { key: 'perfect_miss', name: '完美错过', desc: '一次练习 5 题以上全部答错', icon: '🎳' },
  { key: 'night_owl', name: '夜猫子', desc: '深夜 23 点后打卡——注意身体', icon: '🦉' },
  { key: 'first_skip', name: '第一次划水', desc: '跳过了第一个任务', icon: '🏖️' },
  { key: 'all_skipped', name: '摆烂大师', desc: '累计跳过 5 个任务', icon: '🛋️' },
  { key: 'overdue_5', name: '拖延症早期', desc: '5 道错题逾期 2 天未复习', icon: '🕰️' },
  { key: 'exam_low', name: '折戟沉沙', desc: '单次模拟考正确率低于 40%', icon: '📉' },
  { key: 'overtime_exam', name: '时间不够用', desc: '考试超时自动交卷', icon: '⏰' },
  { key: 'grind_240', name: '肝帝', desc: '单日学习超过 4 小时——注意休息', icon: '💊' },
]

export const findAchievement = (key: string) => ACHIEVEMENTS.find((a) => a.key === key)

import { db } from '../db/db'
import { pushToast } from '../store/toastStore'

export const unlockAchievement = async (key: string): Promise<boolean> => {
  const existing = await db.achievements.get(key)
  if (existing) return false
  await db.achievements.put({ key, unlockedAt: Date.now() })
  const def = findAchievement(key)
  if (def) {
    pushToast({ icon: def.icon, title: '🏅 成就解锁', desc: `${def.name}：${def.desc}` })
  }
  return true
}
