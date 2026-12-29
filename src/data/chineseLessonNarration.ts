import type { LessonVoiceId } from './lessonVideos'

export type ChineseNarrationVoice = Exclude<LessonVoiceId, 'original'>

export interface ChineseSceneNarration {
  src: string
  duration: number
}

// 替换讲解音频后更新版本号，让浏览器跳过旧缓存。
const NARRATION_VERSION = '20261229-v1'

const SCENE_DURATIONS: Record<string, Record<ChineseNarrationVoice, number>> = {
  'chinese-words-scene-0': { male: 19.713, warm: 21.061, bright: 18.333 },
  'chinese-words-scene-1': { male: 19.133, warm: 20.811, bright: 17.818 },
  'chinese-words-scene-2': { male: 18.837, warm: 20.788, bright: 17.78 },
  'chinese-words-scene-3': { male: 22.662, warm: 25.228, bright: 21.425 },
  'chinese-syntax-scene-0': { male: 23.762, warm: 26.111, bright: 22.302 },
  'chinese-syntax-scene-1': { male: 23.417, warm: 25.433, bright: 21.873 },
  'chinese-syntax-scene-2': { male: 24.003, warm: 26.9, bright: 22.645 },
  'chinese-syntax-scene-3': { male: 26.727, warm: 29.544, bright: 24.661 },
}

export const DEFAULT_CHINESE_NARRATION_VOICE: ChineseNarrationVoice = 'male'

export const resolveChineseNarrationVoice = (voice: LessonVoiceId): ChineseNarrationVoice =>
  voice === 'original' ? DEFAULT_CHINESE_NARRATION_VOICE : voice

export const getChineseSceneNarration = (lessonId: string, sceneId: string, voice: LessonVoiceId): ChineseSceneNarration | undefined => {
  if (!lessonId.startsWith('chinese-')) return undefined
  const durations = SCENE_DURATIONS[sceneId]
  if (!durations) return undefined
  const resolved = resolveChineseNarrationVoice(voice)
  return {
    src: `/lesson-audio/chinese/${resolved}/${sceneId}.m4a?v=${NARRATION_VERSION}`,
    duration: durations[resolved],
  }
}

export const hasChineseLessonNarration = (lessonId: string) => lessonId.startsWith('chinese-')
