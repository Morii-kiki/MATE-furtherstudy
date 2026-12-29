import { DEFAULT_LESSON_VOICE, LESSON_VOICE_OPTIONS, type LessonVoiceId } from '../data/lessonVideos'

const VOICE_STORAGE_KEY = 'mate_lesson_voice'

export const savedLessonVoice = (): LessonVoiceId => {
  try {
    const value = localStorage.getItem(VOICE_STORAGE_KEY)
    if (LESSON_VOICE_OPTIONS.some((option) => option.id === value)) return value as LessonVoiceId
  } catch { /* storage may be unavailable */ }
  return DEFAULT_LESSON_VOICE
}

export const saveLessonVoice = (voice: LessonVoiceId) => {
  try { localStorage.setItem(VOICE_STORAGE_KEY, voice) } catch { /* storage may be unavailable */ }
}
