export interface LessonVideo {
  src: string
  poster: string
  captions: string
  chapters: string
}

const videoFor = (lessonId: string): LessonVideo => {
  const base = `/lesson-videos/051/${lessonId}`
  return { src: `${base}.mp4`, poster: `${base}.jpg`, captions: `${base}.vtt`, chapters: `${base}.chapters.vtt` }
}

const LESSON_VIDEOS: Readonly<Record<string, LessonVideo>> = {
  'math-domain-constraints': videoFor('math-domain-constraints'),
  'english-sentence-core': videoFor('english-sentence-core'),
}

export const getLessonVideo = (lessonId: string): LessonVideo | undefined => LESSON_VIDEOS[lessonId]
