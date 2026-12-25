import { dailyPresets } from "../utils/studyGuide";
import { parseVolunteerGoal } from "../utils/volunteerGoal";
import { isMathTrackCategory } from "../utils/learningPath";
import LearningAnalytics from "../components/LearningAnalytics";
import TodayLearningStatus from "../components/TodayLearningStatus";
import { useExamEvidence } from "../utils/useExamEvidence";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/db";
import { calcStreak } from "../utils/date";
import { XP } from "../utils/xp";
import { initXp, useAppStore } from "../store/appStore";
import {
  Badge,
  Button,
  Card,
  Dialog,
  Page,
  SegmentedControl,
  fieldClass,
  labelClass,
} from "../components/ui";
import { subjectMeta } from "../data/subjectMeta";
import { unlockAchievement } from "../utils/achievements";
import { syncQuiet } from "../utils/sync";
import { completeTask } from "../utils/tasks";
import { useRecurringCalendar } from "../utils/useRecurringCalendar";

const SESSION_CATEGORY_LABELS: Record<string, string> = {
  study: "学习",
  practice: "练习",
  review: "复习",
  exam: "考试",
};

const CHECKIN_PROMPTS = [
  "用一句话夸夸今天的自己",
  "此刻的心情是什么颜色？",
  "离目标院校又近了多少米？",
  "今天学到的最有趣的一个知识点是？",
  "如果给今天的努力打个分，你打几分？",
];

const CHECKIN_CHEERS = [
  "打卡成功！今天也是了不起的一天。",
  "坚持 +1，好习惯正在悄悄发芽。",
  "记下一笔，今天的你已经赢过昨天的你。",
  "不错，你的打卡日记又厚了一页。",
  "收到！带着这句话继续加油吧。",
  "今天的句号画得很漂亮，明天见。",
];

export default function Dashboard() {
  const { today, error: recurringError } = useRecurringCalendar();
  const [checking, setChecking] = useState(false);
  const [checkinNote, setCheckinNote] = useState("");
  const [cheer, setCheer] = useState("");
  const [prompt] = useState(
    () => CHECKIN_PROMPTS[Math.floor(Math.random() * CHECKIN_PROMPTS.length)],
  );
  const [savingScore, setSavingScore] = useState(false);
  const [error, setError] = useState("");
  const [showScore, setShowScore] = useState(false);
  const [scoreSubject, setScoreSubject] = useState<"english" | "math">(
    "english",
  );
  const [scoreVal, setScoreVal] = useState("");
  const [scoreDate, setScoreDate] = useState(today);
  const [scoreNote, setScoreNote] = useState("");
  const addXp = useAppStore((s) => s.addXp);
  const settings = useAppStore((s) => s.settings);
  const homeStage = useAppStore((s) => s.homeStage);

  const category = parseVolunteerGoal(settings.volunteerGoalV1).category;
  const checkins = useLiveQuery(() => db.checkins.toArray(), [], []);
  const tasks = useLiveQuery(
    () => db.tasks.where("date").equals(today).toArray(),
    [today],
    [],
  );
  const { examResults } = useExamEvidence();
  const wrongQs = useLiveQuery(() => db.wrongQuestions.toArray(), [], []);
  const sessions = useLiveQuery(() => db.sessions.toArray(), [], []);
  const scoreRecords = useLiveQuery(() => db.scoreRecords.toArray(), [], []);

  const recordsOf = (subj: "english" | "math") =>
    [
      ...scoreRecords,
      ...examResults.map((r) => ({
        ...r,
        score: Math.round((r.score / r.total) * 1500) / 10,
        note: r.source,
      })),
    ]
      .filter((r) => r.subject === subj)
      .sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt,
      );
  const engRec = recordsOf("english")[0] ?? null;
  const mathRec = recordsOf("math")[0] ?? null;
  const engScore = engRec?.score ?? null;
  const mathScore = mathRec?.score ?? null;
  const totalScore =
    engScore !== null && mathScore !== null
      ? Math.round((engScore + mathScore) * 10) / 10
      : null;
  const targetScore = settings.targetScore
    ? Number(settings.targetScore)
    : null;
  const gap =
    totalScore !== null && targetScore
      ? Math.round((targetScore - totalScore) * 10) / 10
      : null;

  const avgOf = (list: { score: number }[]) =>
    list.length
      ? Math.round(list.reduce((s, r) => s + r.score, 0) / list.length)
      : 0;

  const submitScore = async () => {
    const v = Number(scoreVal);
    if (
      savingScore ||
      !scoreDate ||
      !scoreVal.trim() ||
      isNaN(v) ||
      v < 0 ||
      v > 150
    )
      return;
    setSavingScore(true);
    setError("");
    try {
      await db.scoreRecords.add({
        subject: scoreSubject,
        score: v,
        date: scoreDate,
        note: scoreNote.trim() || undefined,
        createdAt: Date.now(),
      });
      setShowScore(false);
      setScoreVal("");
      setScoreNote("");
      syncQuiet();
    } catch {
      setError("成绩未能保存，请检查可用空间后重试。");
    } finally {
      setSavingScore(false);
    }
  };

  const doneToday = checkins.some((checkin) => checkin.date === today);
  const todayNote =
    checkins.find((checkin) => checkin.date === today)?.note?.trim() ?? "";
  const doneTasks = tasks.filter((task) => task.status === "done");
  const planTasks = [...tasks]
    .filter((task) => task.status !== "done")
    .sort((a, b) => Number(b.status === "todo") - Number(a.status === "todo"));
  const todoCount = planTasks.filter((task) => task.status === "todo").length;
  const todaySessions = sessions.filter((session) => session.date === today);
  const todayMinutes = todaySessions.reduce(
    (sum, session) => sum + session.minutes,
    0,
  );
  const todaySubjects = (["chinese", "math", "english"] as const)
    .map((subject) => {
      const rows = todaySessions.filter(
        (session) => session.subject === subject,
      );
      const categoryMinutes: Record<string, number> = {};
      for (const row of rows)
        categoryMinutes[row.category] =
          (categoryMinutes[row.category] || 0) + row.minutes;
      return {
        subject,
        minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
        categories: Object.entries(categoryMinutes).map(([key, minutes]) => ({
          key,
          label: SESSION_CATEGORY_LABELS[key] || "学习",
          minutes,
        })),
      };
    })
    .filter((item) => item.minutes > 0);
  const dueReview = wrongQs.filter((q) => q.nextReviewAt <= Date.now()).length;

  const checkIn = async (note: string) => {
    if (doneToday || checking) return;
    setChecking(true);
    setError("");
    try {
      const checked = await db.transaction(
        "rw",
        db.checkins,
        db.settings,
        async () => {
          if (await db.checkins.get(today)) return false;
          const base = Number((await db.settings.get("xp"))?.value) || 0;
          await db.checkins.add({
            date: today,
            note: note.trim(),
            createdAt: Date.now(),
          });
          await db.settings.put({
            key: "xp",
            value: String(base + XP.checkin),
          });
          return true;
        },
      );
      await initXp();
      if (!checked) return;
      await unlockAchievement("first_checkin");
      const hour = new Date().getHours();
      if (hour >= 23 || hour < 5) await unlockAchievement("night_owl");
      const count = calcStreak(
        new Set(await db.checkins.toCollection().primaryKeys()),
      );
      if ([3, 7, 14, 30, 60, 100].includes(count))
        await unlockAchievement(`streak_${count}`);
      syncQuiet();
    } catch {
      setError("打卡状态更新失败，请核对今日记录后重试。");
    } finally {
      setChecking(false);
    }
  };

  const submitCheckin = async (e: FormEvent) => {
    e.preventDefault();
    const note = checkinNote.trim();
    if (!note || doneToday || checking) return;
    setCheckinNote("");
    setCheer(CHECKIN_CHEERS[Math.floor(Math.random() * CHECKIN_CHEERS.length)]);
    await checkIn(note);
  };

  const doTask = async (id: number) => {
    const task = tasks.find((t) => t.id === id);
    if (task) await completeTask(task, addXp);
  };

  const scoreStatus =
    gap === null
      ? "等待完整成绩"
      : gap === 0
        ? "已达到目标分"
        : gap > 0
          ? `距目标线 ${gap} 分`
          : `高于目标线 ${Math.abs(gap)} 分`;

  return (
    <Page width="wide" className="space-y-5">
      {recurringError && (
        <p
          role="alert"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800"
        >
          {recurringError}。已有任务不会被删除。
        </p>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mt-1 text-lg font-semibold text-slate-700">
            {new Date().toLocaleDateString("zh-CN", {
              month: "long",
              day: "numeric",
              weekday: "long",
            })}
          </p>
        </div>
        {doneToday ? (
          <div className="flex max-w-full flex-wrap items-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
            <span className="shrink-0 font-medium">✓ 今日已打卡</span>
            {todayNote && (
              <span className="truncate text-emerald-600">「{todayNote}」</span>
            )}
          </div>
        ) : (
          <form
            onSubmit={submitCheckin}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              value={checkinNote}
              onChange={(e) => setCheckinNote(e.target.value)}
              placeholder={prompt}
              maxLength={60}
              aria-label="今日打卡一句话"
              className="h-10 w-64 rounded-full border border-slate-300 bg-white px-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
            <Button
              type="submit"
              disabled={checking || !checkinNote.trim()}
              variant="secondary"
            >
              {checking ? "打卡中…" : `写下这句话 · +${XP.checkin} XP`}
            </Button>
          </form>
        )}
      </header>
      {error && !showScore && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {cheer && doneToday && (
        <p className="text-xs text-emerald-600">{cheer}</p>
      )}

      <Card
        title="待学计划"
        action={
          <div className="flex items-center gap-3">
            {todoCount > 0 && (
              <span className="text-xs text-slate-600">{todoCount} 项待学</span>
            )}
            <Link
              to="/planner"
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              管理计划 →
            </Link>
          </div>
        }
        padding="none"
      >
        {planTasks.length === 0 ? (
          <div className="px-5 pb-4">
            <p className="mb-2 text-sm text-slate-600">
              {tasks.length === 0
                ? "从一项每日任务开始"
                : "今天的待学任务已经完成，可以继续安排下一步。"}
            </p>
            {tasks.length === 0 &&
              dailyPresets
                .filter(
                  (item) =>
                    item.subject !== "math" ||
                    !category ||
                    isMathTrackCategory(category),
                )
                .map((item) => (
                  <Link
                    key={item.type}
                    to="/planner"
                    state={{ daily: item.type }}
                    className="flex min-h-12 items-center justify-between gap-2 rounded-xl border-b border-slate-100 px-2 text-sm hover:bg-blue-50"
                  >
                    <span className="font-medium text-slate-800">
                      {item.title}
                    </span>
                    <span className="shrink-0 text-xs text-blue-700">
                      {item.duration} 分钟　＋
                    </span>
                  </Link>
                ))}
            {tasks.length > 0 && (
              <Link
                to="/planner"
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                到计划任务安排下一步 →
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {planTasks.map((task, index) => (
              <div
                key={task.id}
                className={`group flex min-h-16 items-center gap-4 px-5 py-3 ${task.status === "skipped" ? "bg-slate-50/70" : "bg-white"}`}
              >
                <span className="w-5 text-xs font-semibold tabular-nums text-slate-300">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <button
                  aria-label={`完成任务：${task.title}`}
                  disabled={task.status !== "todo"}
                  onClick={() => task.status === "todo" && doTask(task.id!)}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs transition disabled:opacity-60 ${task.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 group-hover:border-blue-500"}`}
                >
                  {task.status === "done" && "✓"}
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className={`truncate text-sm font-medium ${task.status === "done" ? "text-slate-400 line-through" : "text-slate-800"}`}
                  >
                    {task.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {task.status === "skipped"
                      ? "本次已跳过 · 到计划页可恢复"
                      : `预计 ${task.duration} 分钟`}
                  </div>
                </div>
                <Badge color={subjectMeta[task.subject].color}>
                  {subjectMeta[task.subject].label}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      <TodayLearningStatus />

      <div className="dashboard-secondary-grid grid grid-cols-12 items-stretch gap-5">
        <Card title="今日学习内容" className="col-span-8 h-full">
          {todaySessions.length === 0 && doneTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center">
              <div className="text-2xl">📘</div>
              <p className="mt-2 text-sm text-slate-500">
                今天还没有学习记录，完成后会在这里统计内容和时长。
              </p>
            </div>
          ) : (
            <div className="grid items-start gap-5 md:grid-cols-[190px_minmax(0,1fr)]">
              <div className="rounded-2xl bg-blue-50 px-5 py-4">
                <span className="text-xs font-medium text-blue-700">
                  今日累计学习
                </span>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <strong className="text-4xl font-bold tabular-nums tracking-[-0.04em] text-slate-950">
                    {todayMinutes}
                  </strong>
                  <span className="text-xs text-slate-500">分钟</span>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-slate-500">
                  {todaySessions.length} 条学习记录 · 完成 {doneTasks.length}{" "}
                  项任务
                </p>
              </div>
              <div className="min-w-0 space-y-4">
                {todaySubjects.length > 0 && (
                  <div className="space-y-3">
                    {todaySubjects.map((item) => (
                      <div key={item.subject}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Badge color={subjectMeta[item.subject].color}>
                              {subjectMeta[item.subject].label}
                            </Badge>
                            <span className="min-w-0 truncate text-xs text-slate-500">
                              {item.categories
                                .map(
                                  (entry) =>
                                    `${entry.label} ${entry.minutes} 分钟`,
                                )
                                .join(" · ")}
                            </span>
                          </div>
                          <strong className="shrink-0 text-sm tabular-nums text-slate-800">
                            {item.minutes} 分钟
                          </strong>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-500"
                            style={{
                              width: `${Math.round((item.minutes / todayMinutes) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {doneTasks.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-[.1em] text-slate-400">
                      今日已完成
                    </h3>
                    <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {doneTasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center gap-3 px-3 py-2.5"
                        >
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-xs text-white">
                            ✓
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                            {task.title}
                          </span>
                          <Badge color={subjectMeta[task.subject].color}>
                            {subjectMeta[task.subject].label}
                          </Badge>
                          <span className="shrink-0 text-xs tabular-nums text-slate-400">
                            {task.duration} 分钟
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card
          title="快捷练习"
          className="col-span-4 flex h-full flex-col"
          bodyClassName="flex flex-1 flex-col justify-between"
        >
          <div className="space-y-3">
            <Link
              to={dueReview ? "/wrongbook" : "/practice"}
              className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 transition hover:border-blue-300 hover:bg-blue-50/50"
            >
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-rose-50 text-lg">
                ↺
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">
                  {dueReview
                    ? `复习 ${dueReview} 道到期错题`
                    : "开始一组随机练习"}
                </span>
                <span className="block text-xs text-slate-400">
                  {dueReview ? "优先清理薄弱知识点" : "保持今日练习手感"}
                </span>
              </span>
              <span className="text-slate-300">→</span>
            </Link>
            <Link
              to="/exam"
              className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 transition hover:border-blue-300 hover:bg-blue-50/50"
            >
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-blue-50 text-lg">
                ⌁
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">
                  进入历年真题
                </span>
                <span className="block text-xs text-slate-400">
                  完整计时或继续上次考试
                </span>
              </span>
              <span className="text-slate-300">→</span>
            </Link>
          </div>
          {homeStage === "junior" && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">当前志愿目标</span>
                <Link
                  to="/volunteer-goal"
                  className="font-medium text-blue-600"
                >
                  {settings.targetSchool
                    ? `${settings.targetSchool}${settings.targetMajor ? ` · ${settings.targetMajor}` : ""}`
                    : "去设定 →"}
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="成绩状态"
        action={
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              onClick={() => {
                setScoreSubject("english");
                setScoreDate(today);
                setShowScore(true);
              }}
            >
              录入成绩
            </Button>
            <Link
              to="/dashboard#analytics"
              className="text-xs font-medium text-blue-600"
            >
              查看趋势 →
            </Link>
          </div>
        }
      >
        <div className="dashboard-score-grid grid grid-cols-[1.2fr_1fr_1fr] divide-x divide-slate-200">
          <div className="pr-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                TOTAL SCORE
              </span>
              <Badge
                color={
                  gap !== null && gap <= 0
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-700"
                }
              >
                {scoreStatus}
              </Badge>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-5xl font-bold tabular-nums tracking-[-0.04em] text-slate-950">
                {totalScore ?? "--"}
              </span>
              <span className="text-sm text-slate-400">/ 300</span>
            </div>
            {targetScore && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${gap !== null && gap <= 0 ? "bg-emerald-500" : "bg-blue-500"}`}
                  style={{
                    width: `${Math.min(100, ((totalScore ?? 0) / targetScore) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
          {[
            {
              subject: "english" as const,
              label: "英语",
              score: engScore,
              record: engRec,
              color: "text-blue-600",
              bar: "bg-blue-500",
            },
            {
              subject: "math" as const,
              label: "数学",
              score: mathScore,
              record: mathRec,
              color: "text-emerald-600",
              bar: "bg-emerald-500",
            },
          ].map((item) => (
            <div key={item.subject} className="px-6 last:pr-0">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">
                  {item.label}
                </span>
                <button
                  onClick={() => {
                    setScoreSubject(item.subject);
                    setScoreDate(today);
                    setShowScore(true);
                  }}
                  className="text-xs text-blue-600 hover:underline"
                >
                  录入
                </button>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span
                  className={`text-3xl font-bold tabular-nums ${item.color}`}
                >
                  {item.score ?? "--"}
                </span>
                <span className="text-xs text-slate-400">/150</span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${item.bar}`}
                  style={{
                    width: `${Math.min(100, (item.score ?? 0) / 1.5)}%`,
                  }}
                />
              </div>
              <div className="mt-2 truncate text-xs text-slate-400">
                {item.record
                  ? `${recordsOf(item.subject).length} 次记录 · 平均 ${avgOf(recordsOf(item.subject))} 分${item.record.note ? ` · ${item.record.note}` : ""}`
                  : "暂无成绩记录"}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <section id="analytics" className="scroll-mt-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-950">
              数据统计
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              学习时长、科目占比、考试成绩和任务完成情况。
            </p>
          </div>
        </div>
        <LearningAnalytics />
      </section>

      {/* 录入成绩模态框 */}
      {showScore && (
        <Dialog
          title="录入成绩"
          description="记录一次真实考试、校内测试或自主模考成绩"
          onClose={() => setShowScore(false)}
          footer={
            <>
              <Button onClick={() => setShowScore(false)} variant="secondary">
                取消
              </Button>
              <Button
                onClick={submitScore}
                disabled={
                  savingScore ||
                  !scoreDate ||
                  !scoreVal ||
                  Number(scoreVal) < 0 ||
                  Number(scoreVal) > 150
                }
              >
                保存成绩
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
            <div>
              <div className={labelClass}>科目</div>
              <SegmentedControl
                value={scoreSubject}
                onChange={(value) => setScoreSubject(value)}
                options={[
                  { value: "english" as const, label: "📖 英语" },
                  { value: "math" as const, label: "📐 数学" },
                ]}
              />
            </div>
            <div>
              <label htmlFor="score-value" className={labelClass}>
                卷面得分（0-150）
              </label>
              <input
                id="score-value"
                type="number"
                value={scoreVal}
                onChange={(e) => setScoreVal(e.target.value)}
                min={0}
                max={150}
                placeholder="如：118"
                autoFocus
                className={fieldClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="score-date" className={labelClass}>
                  考试日期
                </label>
                <input
                  id="score-date"
                  type="date"
                  value={scoreDate}
                  onChange={(e) => setScoreDate(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="score-note" className={labelClass}>
                  备注（可选）
                </label>
                <input
                  id="score-note"
                  value={scoreNote}
                  onChange={(e) => setScoreNote(e.target.value)}
                  placeholder="如：2024真题"
                  className={fieldClass}
                />
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
