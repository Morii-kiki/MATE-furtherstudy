import type { Course } from '../db/types'
export const courses = ['chinese', 'math', 'english'] as const
export const labels = { chinese: '语文', math: '高数', english: '英语' }
export const captions = { chinese: 'CHINESE', math: 'MATHEMATICS', english: 'ENGLISH' }
export const studyUrl = (s: Course) => '/study?subject=' + s
export function selectedCourse(search: string) {
  const value = new URLSearchParams(search).get('subject')
  return courses.find(id => id === value)
}
export function routeCourse(path: string, search: string): Course | undefined {
  if (path.startsWith('/lessons/')) return path.startsWith('/lessons/chinese-') ? 'chinese' : path.includes('/math-') ? 'math' : 'english'
  if (path === '/dictation') return 'english'
  if (['/study', '/wrongbook'].includes(path)) return selectedCourse(search)
  if (['/vocabulary', '/lessons', '/ai-teacher', '/practice', '/exam'].includes(path)) return selectedCourse(search) || 'english'
}
