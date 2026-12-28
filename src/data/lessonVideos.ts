export interface LessonVideo {
  src: string
  poster: string
  captions: string
  chapters: string
  voices: Record<LessonVoiceId, string>
}

export const LESSON_VOICE_OPTIONS = [
  { id: 'male', label: '沉稳男声' },
  { id: 'warm', label: '温柔女声' },
  { id: 'bright', label: '清亮播报' },
  { id: 'original', label: '原版配音' },
] as const

export type LessonVoiceId = (typeof LESSON_VOICE_OPTIONS)[number]['id']
export const DEFAULT_LESSON_VOICE: LessonVoiceId = 'male'

const videoFor = (lessonId: string): LessonVideo => {
  const base = `/lesson-videos/051/${lessonId}`
  const voiceBase = `/lesson-videos/051/voices`
  return {
    src: `${base}.mp4`,
    poster: `${base}.jpg`,
    captions: `${base}.vtt`,
    chapters: `${base}.chapters.vtt`,
    voices: {
      male: `${voiceBase}/male/${lessonId}.mp4`,
      warm: `${voiceBase}/warm/${lessonId}.mp4`,
      bright: `${voiceBase}/bright/${lessonId}.mp4`,
      original: `${base}.mp4`,
    },
  }
}

const LESSON_VIDEOS: Readonly<Record<string, LessonVideo>> = {
  'math-domain-constraints': videoFor('math-domain-constraints'),
  'english-sentence-core': videoFor('english-sentence-core'),
}

export const getLessonVideo = (lessonId: string): LessonVideo | undefined => LESSON_VIDEOS[lessonId]
