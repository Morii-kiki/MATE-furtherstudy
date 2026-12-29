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
  /** 视频式教学：按场景同步中文配音音轨，支持音色与静音选择 */
  studio?: LessonVideoStudio
}

const videoFor = (lessonId: string): LessonVideo => {
  const base = `/lesson-videos/051/${lessonId}`
  return { src: `${base}.mp4`, poster: `${base}.jpg`, captions: `${base}.vtt`, chapters: `${base}.chapters.vtt` }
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
