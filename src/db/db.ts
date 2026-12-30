import Dexie, { type EntityTable } from 'dexie'
import { accountDatabaseName } from './account'
import { DATA_TABLES } from './snapshot'
import type {
  StudyTask,
  Checkin,
  StudySession,
  WrongQuestion,
  WrongReview,
  ExamResult,
  ExamAsset,
  ScoreRecord,
  Achievement,
  Setting,
  AiConversation,
  AiMessage,
  LessonProgress,
  LessonAttempt,
  PracticeSessionState,
} from './types'

export const db = new Dexie(accountDatabaseName) as Dexie & {
  tasks: EntityTable<StudyTask, 'id'>
  checkins: EntityTable<Checkin, 'date'>
  sessions: EntityTable<StudySession, 'id'>
  wrongQuestions: EntityTable<WrongQuestion, 'id'>
  wrongReviews: EntityTable<WrongReview, 'id'>
  examResults: EntityTable<ExamResult, 'id'>
  examAssets: EntityTable<ExamAsset, 'id'>
  scoreRecords: EntityTable<ScoreRecord, 'id'>
  achievements: EntityTable<Achievement, 'key'>
  settings: EntityTable<Setting, 'key'>
  aiConversations: EntityTable<AiConversation, 'id'>
  aiMessages: EntityTable<AiMessage, 'id'>
  lessonProgress: EntityTable<LessonProgress, 'lessonId'>
  lessonAttempts: EntityTable<LessonAttempt, 'id'>
  practiceSessions: EntityTable<PracticeSessionState, 'id'>
}

db.version(1).stores({
  tasks: '++id, date, subject, status',
  checkins: 'date',
  sessions: '++id, date, subject',
  wrongQuestions: '++id, subject, nextReviewAt',
  examResults: '++id, subject, date',
  achievements: 'key',
  settings: 'key',
})

db.version(2).stores({
  tasks: '++id, date, subject, status',
  checkins: 'date',
  sessions: '++id, date, subject',
  wrongQuestions: '++id, subject, nextReviewAt',
  examResults: '++id, subject, date',
  scoreRecords: '++id, subject, date',
  achievements: 'key',
  settings: 'key',
})

db.version(3).stores({
  tasks: '++id, date, subject, status',
  checkins: 'date',
  sessions: '++id, date, subject',
  wrongQuestions: '++id, subject, nextReviewAt',
  examResults: '++id, subject, date',
  examAssets: 'id, attemptId, [attemptId+questionNo], role',
  scoreRecords: '++id, subject, date',
  achievements: 'key',
  settings: 'key',
})

db.version(4).stores({
  tasks: '++id, date, subject, status',
  checkins: 'date',
  sessions: '++id, date, subject',
  wrongQuestions: '++id, subject, nextReviewAt',
  examResults: '++id, subject, date',
  examAssets: 'id, attemptId, [attemptId+questionNo], role',
  scoreRecords: '++id, subject, date',
  achievements: 'key',
  settings: 'key',
  aiConversations: 'id, updatedAt, subject, channel',
  aiMessages: 'id, conversationId, [conversationId+createdAt], createdAt, status',
})

db.version(5).stores({
  tasks: '++id, date, subject, status',
  checkins: 'date',
  sessions: '++id, date, subject',
  wrongQuestions: '++id, subject, nextReviewAt',
  wrongReviews: '++id, wrongQuestionId, subject, rating, reviewedAt, [wrongQuestionId+reviewedAt]',
  examResults: '++id, subject, date',
  examAssets: 'id, attemptId, [attemptId+questionNo], role',
  scoreRecords: '++id, subject, date',
  achievements: 'key',
  settings: 'key',
  aiConversations: 'id, updatedAt, subject, channel',
  aiMessages: 'id, conversationId, [conversationId+createdAt], createdAt, status',
})

db.version(6).stores({ examResults: '++id,&attemptId,subject,date', examAttempts: 'id, paperId, submittedAt', syncMeta: 'key', recoveryCopies: '++id, createdAt' })

db.version(7).stores({
  lessonProgress: 'lessonId, subject, status, nextReviewAt, updatedAt',
  lessonAttempts: 'id, lessonId, exerciseId, kind, reviewStage, createdAt, [lessonId+createdAt]',
})

// Session state for random practice is kept local and out of DATA_TABLES so it
// never changes the account sync snapshot schema (v7).
db.version(8).stores({
  practiceSessions: 'id, updatedAt',
})

// Every committed learning mutation schedules a save; callers cannot forget it.
const observedTransactions = new WeakSet<object>()
for (const name of DATA_TABLES) {
  const changed = (_a: unknown, _b: unknown, _c: unknown) => {
    const tx = Dexie.currentTransaction
    if (!tx || observedTransactions.has(tx)) return
    observedTransactions.add(tx)
    tx?.on('complete', () => window.dispatchEvent(new Event('mate-data-changed')))
  }
  db.table(name).hook('creating', function () { changed(null, null, null) })
  db.table(name).hook('updating', function () { changed(null, null, null) })
  db.table(name).hook('deleting', function () { changed(null, null, null) })
}
