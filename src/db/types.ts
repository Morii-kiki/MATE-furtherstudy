export type Subject = 'english' | 'math'
/** Legacy paper subjects remain limited to the two available archives. */
export type Course = Subject | 'chinese'
export type TaskStatus = 'todo' | 'done' | 'skipped'
export type TaskType = 'vocab' | 'grammar' | 'reading' | 'math' | 'exam' | 'review' | 'other'
export type QuestionType = 'single' | 'blank' | 'judge'
export type QuestionSource = 'historical' | 'simulation' | 'third-party' | 'generated'
export type PracticeSource = Exclude<QuestionSource, 'generated'> | 'lesson'
export type QuestionDifficulty = 'basic' | 'medium' | 'hard'
export type PracticeType =
  | 'english-reading-choice'
  | 'english-reading-match'
  | 'english-banked-cloze'
  | 'english-cloze'
  | 'english-short-answer'
  | 'english-cn-en'
  | 'english-en-cn'
  | 'english-writing'
  | 'math-choice'
  | 'math-fill'
  | 'math-calculation'
  | 'math-comprehensive'
  | 'chinese-choice'
  | 'chinese-fill'
  | 'chinese-reading'
  | 'chinese-writing'
export type WrongReviewRating = 'again' | 'hard' | 'good' | 'easy'

export interface StudyTask {
  id?: number
  date: string
  subject: Course
  title: string
  type: TaskType
  duration: number
  status: TaskStatus
  completedAt?: number
  createdAt: number
  /** Optional Schema 7 metadata. Rules live in account-synced settings. */
  recurrenceId?: string
  occurrenceDate?: string
}

export interface Checkin {
  date: string
  note?: string
  createdAt: number
}

export interface StudySession {
  id?: number
  date: string
  subject: Course
  minutes: number
  category: 'practice' | 'exam' | 'review' | 'study'
  createdAt: number
}

/** 同题多次做错的记录：每次做错追加一条，不新增错题条目 */
export interface WrongAttemptRecord {
  answer?: string
  wrongAt?: number
  /** 旧数据没有逐次记录，只保留较早的累计次数 */
  legacyCount?: number
}

export interface WrongQuestion {
  questionImageUrl?: string
  answerImageUrl?: string
  id?: number
  subject: Course
  sourceId?: string
  questionType?: QuestionType
  question: string
  options?: string[]
  answer: string
  analysis?: string
  tag?: string
  passage?: string
  sourceYear?: number
  sourceQuestionNo?: string
  /** 错题来源归类：真题练习 / 平常随机练习；旧记录按 sourceYear 推断 */
  origin?: 'practice' | 'exam'
  lastWrongAnswer?: string
  /** 每次做错的错答与时间，按先后顺序追加 */
  wrongHistory?: WrongAttemptRecord[]
  lastReviewAnswer?: string
  lastReviewRating?: WrongReviewRating
  wrongCount: number
  correctCount: number
  reviewCount: number
  mastery?: number
  consecutiveCorrect?: number
  lapseCount?: number
  nextReviewAt: number
  lastReviewAt?: number
  createdAt: number
}

export interface WrongReview {
  id?: number
  wrongQuestionId: number
  subject: Course
  rating: WrongReviewRating
  response?: string
  responseMatched?: boolean
  evidence?: 'choice' | 'self'
  masteryBefore: number
  masteryAfter: number
  intervalDays: number
  reviewedAt: number
  nextReviewAt: number
}

export interface ExamResult {
  attemptId?: string
  id?: number
  subject: Subject
  title: string
  score: number
  total: number
  durationMinutes: number
  date: string
  createdAt: number
  scoreSource?: 'self'
}

export interface ExamAsset {
  id: string
  attemptId: string
  questionNo: number
  role: 'answer-photo' | 'answer-drawing' | 'scratch' | 'scratch-note' | 'question-image' | 'pdf-scratch'
  dataUrl: string
  mime: string
  /** 文字思路草稿（role='scratch-note' 时存储） */
  text?: string
  updatedAt: number
}

export interface ScoreRecord {
  id?: number
  subject: Subject
  score: number
  date: string
  note?: string
  createdAt: number
}

export interface Achievement {
  key: string
  unlockedAt: number
}

export interface Setting {
  key: string
  value: string
}

export type AiSubject = 'auto' | Course
export type AiChannel = 'official' | 'user'

export interface AiConversation {
  id: string
  title: string
  subject: AiSubject
  channel: AiChannel
  createdAt: number
  updatedAt: number
  /** 语文模式：自由对话 / 专题对话；其它学科留空保持原行为 */
  kind?: 'free' | 'topic'
  /** 语文模式：专题对话对应的题目标识，用于同题复用会话 */
  topicKey?: string
  /** 语文模式：题目摘要，便于侧边栏搜索 */
  topicSummary?: string
  /** 语文 AI 老师对话类型（自由提问 / 诗歌理解等） */
  dialogType?: string
}

export interface AiMessage {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  text: string
  images?: string[]
  status: 'complete' | 'pending' | 'error'
  createdAt: number
}

// A lesson is learned only after independent work and delayed reviews; merely
// reaching the last scene is not evidence of mastery.
export type LessonStatus = 'in-progress' | 'awaiting-review' | 'needs-practice' | 'mastered'
export type LessonReviewStage = 0 | 1 | 2 | 3

export interface LessonProgress {
  lessonId: string
  contentVersion: string
  subject: Course
  status: LessonStatus
  currentSceneId?: string
  completedExerciseIds: string[]
  independentRound?: number
  reviewStage: LessonReviewStage
  nextReviewAt?: number
  independentPassedAt?: number
  completedAt?: number
  updatedAt: number
}

export interface LessonAttempt {
  id: string
  lessonId: string
  contentVersion: string
  exerciseId: string
  kind: 'checkpoint' | 'practice' | 'independent' | 'review'
  round?: number
  reviewStage?: LessonReviewStage
  response: string
  isCorrect: boolean | null
  createdAt: number
}

export interface Question {
  id: string
  subject: Course
  type: QuestionType
  question: string
  options?: string[]
  answer: string
  analysis: string
  tag?: string
  section?: string
  source?: QuestionSource
  sourceLabel?: string
  practiceType?: PracticeType
  difficulty?: QuestionDifficulty
  points?: number
  estimatedMinutes?: number
  groupId?: string
  sourceYear?: number
  sourceQuestionNo?: string
  sourcePaperUrl?: string
  sourceAnswerUrl?: string
  questionImageUrl?: string
  answerImageUrl?: string
  passage?: string
  /** 由「跟着学」讲课内容派生出来的配套练习题 */
  lessonId?: string
  moduleCode?: string
  lessonOrigin?: 'checkpoint' | 'independent' | 'review'
}

/** 随机练习的当前现场：逐题保存，离开页面后回到离开时的位置。 */
export interface PracticeSessionState {
  id: string
  route: string
  subject: Course
  phase: 'setup' | 'doing' | 'result'
  selectedTypes: PracticeType[]
  selectedSources: PracticeSource[]
  moduleCode: string
  lessonId: string
  count: number
  questions: Question[]
  answers: Record<string, string>
  drafts: Record<string, string>
  revealed: string[]
  current: number
  xpGained: number
  addedSet: string[]
  updatedAt: number
}
