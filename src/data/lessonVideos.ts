export interface LessonVoiceOption {
  id: string
  label: string
}

export interface LessonVideoStudio {
  lessonId: string
  voices: LessonVoiceOption[]
}

export interface LessonVideo {
  src: string
  poster: string
  captions: string
  chapters: string
  voices?: Record<LessonVoiceId, string>
  /** 视频式教学：按场景同步中文配音音轨，支持音色与静音选择 */
  studio?: LessonVideoStudio
}

export const LESSON_VOICE_OPTIONS = [
  { id: 'male', label: '沉稳男声' },
  { id: 'warm', label: '温柔女声' },
  { id: 'bright', label: '清亮播报' },
  { id: 'original', label: '原版配音' },
] as const

export type LessonVoiceId = (typeof LESSON_VOICE_OPTIONS)[number]['id']
export const DEFAULT_LESSON_VOICE: LessonVoiceId = 'male'

// 神经配音版本：更新音轨后改动此值，强制浏览器跳过旧音频缓存。
const VOICE_VERSION = '20261228-neural'

const videoFor = (lessonId: string): LessonVideo => {
  const base = `/lesson-videos/051/${lessonId}`
  const voiceBase = `/lesson-videos/051/voices`
  const voiceUrl = (id: string) => `${voiceBase}/${id}/${lessonId}.mp4?v=${VOICE_VERSION}`
  return {
    src: `${base}.mp4`,
    poster: `${base}.jpg`,
    captions: `${base}.vtt`,
    chapters: `${base}.chapters.vtt`,
    voices: {
      male: voiceUrl('male'),
      warm: voiceUrl('warm'),
      bright: voiceUrl('bright'),
      original: `${base}.mp4`,
    },
  }
}

const studioFor = (lessonId: string): LessonVideo => ({
  src: '',
  poster: '',
  captions: '',
  chapters: '',
  studio: {
    lessonId,
    voices: [
      { id: 'xiaoxiao', label: '晓晓 · 女声（默认）' },
      { id: 'yunxi', label: '云希 · 男声' },
      { id: 'silent', label: '静音 · 只看字幕' },
    ],
  },
})

const LESSON_VIDEOS: Readonly<Record<string, LessonVideo>> = {
  'math-domain-constraints': videoFor('math-domain-constraints'),
  'english-sentence-core': videoFor('english-sentence-core'),
  'math-algebra-bridge': studioFor('math-algebra-bridge'),
  'math-function-composite': studioFor('math-function-composite'),
  'math-limit-existence': studioFor('math-limit-existence'),
  'math-limit-computation': studioFor('math-limit-computation'),
  'math-derivative-meaning': studioFor('math-derivative-meaning'),
  'math-derivative-rules': studioFor('math-derivative-rules'),
  'math-lhopital-mean': studioFor('math-lhopital-mean'),
  'math-monotonic-extrema': studioFor('math-monotonic-extrema'),
  'math-indefinite-integral': studioFor('math-indefinite-integral'),
  'math-definite-integral': studioFor('math-definite-integral'),
  'math-series': studioFor('math-series'),
  'math-ode': studioFor('math-ode'),
  'math-vector-geometry': studioFor('math-vector-geometry'),
}

export const getLessonVideo = (lessonId: string): LessonVideo | undefined => LESSON_VIDEOS[lessonId]
