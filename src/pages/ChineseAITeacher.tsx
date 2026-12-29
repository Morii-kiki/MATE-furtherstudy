import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { selectedCourse, labels } from "../utils/courses";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { db } from "../db/db";
import type {
  AiChannel,
  AiConversation,
  AiMessage,
  AiSubject,
} from "../db/types";
import { Badge, Button, Dialog, SegmentedControl } from "../components/ui";
import { compressImage } from "../utils/image";
import {
  askAiTeacher,
  fetchAiServiceStatus,
  getPreferredAiChannel,
  hasCompleteUserAiConfig,
  setPreferredAiChannel,
  type AiServiceStatus,
} from "../utils/aiTeacher";
import { isLoggedIn } from "../utils/sync";
import { useAdaptiveViewport } from "../utils/adaptiveViewportContext";
import { papers, loadDraft, paperQuestions, questionPoints, type ExamDraft } from "./zhExamStore";
import "./aiTeacherZh.css";

const EMPTY_MESSAGES: AiMessage[] = [];

const SUBJECTS = [
  { value: "auto" as const, label: "自动识别" },
  { value: "english" as const, label: "英语" },
  { value: "math" as const, label: "高数" },
  { value: "chinese" as const, label: "语文" },
];
const CHANNELS = [
  { value: "official" as const, label: "官方 API" },
  { value: "user" as const, label: "个人 API" },
];

/** 语文 AI 老师对话类型：新建前点选，决定辅导方式与对话标签。 */
const ZH_DIALOG_TYPES = [
  { key: "free", label: "自由提问", hint: "任意语文问题" },
  { key: "choice", label: "选择题", hint: "逐项排除、定位原文依据" },
  { key: "poem", label: "诗歌理解", hint: "意象、情感、手法与鉴赏" },
  { key: "reading", label: "现代文阅读", hint: "主旨、结构、词句赏析" },
  { key: "classical", label: "文言文", hint: "实词虚词、句式与翻译" },
  { key: "language", label: "语言文字运用", hint: "成语、病句、语病与衔接" },
  { key: "fill", label: "填空 / 简答", hint: "要点归纳与规范作答" },
  { key: "essay", label: "作文指导", hint: "立意、结构、素材与修改" },
] as const;
type ZhDialogType = (typeof ZH_DIALOG_TYPES)[number]["key"];
const zhDialogTypeLabel = (key: string) => ZH_DIALOG_TYPES.find(item => item.key === key)?.label || "自由提问";
/** 每种对话开场由 AI 老师先打招呼，内容与对话类型一一对应。 */
const ZH_GREETINGS: Record<ZhDialogType, string> = {
  free: "你好，有什么想要问的吗？可以把诗句、文言句或作文题目发给我，也可以上传题目图片。",
  choice: "你好，选择题我们一步步来。把题目或选项发给我，我会带你逐项排除、定位原文依据，先给思路再核对答案。",
  poem: "你好，我们一起读诗歌。把诗句或整首作品发给我，我从意象、情感、表现手法和鉴赏角度带你分析。",
  reading: "你好，现代文阅读按主旨、结构和词句赏析一步步拆。把文章片段或题目发给我吧。",
  classical: "你好，文言文里实词、虚词、句式或翻译拿不准，直接把原句发给我，我会逐字讲清并标出采分点。",
  language: "你好，成语、病句、语病与语言衔接都可以问我。把原句发来，我先帮你找问题在哪。",
  fill: "你好，填空和简答题我会帮你归纳要点、规范表述。把题目或你的作答发给我吧。",
  essay: "你好，作文我们先从立意、结构和素材聊起。把题目或草稿发给我，我帮你一起打磨。",
};
const ZH_QUICK_PROMPTS: Record<ZhDialogType, string[]> = {
  free: ["这句古文怎么断句？", "解释这个文言实词和用法", "翻译这句话并标出采分点", "分析表现手法与作文立意", "只给提示，先别公布答案"],
  choice: ["帮我逐项排除这道选择题", "这题的原文依据在哪里？", "这个选项错在什么地方？", "只给提示，先别公布答案"],
  poem: ["分析这首诗的意象和情感", "这首用了什么表现手法？", "帮我赏析这句诗", "只给提示，先别公布答案"],
  reading: ["这段文章的主旨是什么？", "分析这一段的结构作用", "赏析这句话的表达效果", "只给提示，先别公布答案"],
  classical: ["这句古文怎么断句？", "解释这个文言实词和用法", "翻译这句话并标出采分点", "这个虚词有哪几种用法？"],
  language: ["这个成语用得对吗？", "帮我修改这个病句", "这几句怎么衔接最自然？", "只给提示，先别公布答案"],
  fill: ["帮我归纳这道题的答题要点", "这句话怎么填更规范？", "对照我的答案指出遗漏", "只给提示，先别公布答案"],
  essay: ["帮我看看这个作文立意", "给我一个清晰的写作提纲", "这段论证怎么修改更好？", "给我几个可用素材"],
};
const DEFAULT_GREETING = "你好，有什么想要问的吗？输入问题，或上传题目和解题过程。";
const ZH_DIALOG_TYPE_KEY = "mate-zh-ai-dialog-type-v1";
const loadZhDialogType = (): ZhDialogType => {
  try {
    const raw = localStorage.getItem(ZH_DIALOG_TYPE_KEY);
    return ZH_DIALOG_TYPES.some(item => item.key === raw) ? raw as ZhDialogType : "free";
  } catch { return "free"; }
};
const saveZhDialogType = (value: ZhDialogType) => {
  try { localStorage.setItem(ZH_DIALOG_TYPE_KEY, value); } catch { /* storage unavailable */ }
};
/** 树形对话默认关闭；开启后同一会话内的消息可像项目目录一样分叉成多条支线。 */
const ZH_TREE_MODE_KEY = "mate-zh-ai-tree-mode-v1";
const loadZhTreeMode = () => {
  try { return localStorage.getItem(ZH_TREE_MODE_KEY) === "1"; } catch { return false; }
};
const saveZhTreeMode = (on: boolean) => {
  try { localStorage.setItem(ZH_TREE_MODE_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
};

const ZH_AI_MEMORY_KEY = "mate-zh-ai-memory-v1";
type ZhAiMemory = {
  activeId: string;
  text: string;
  scrollTop: number;
  subject: AiSubject;
  channel: AiChannel;
  sidebarCollapsed: boolean;
  dialogType?: ZhDialogType;
  answerYear?: number | null;
  useAnswer?: boolean;
  typesOpen?: boolean;
  typesHidden?: boolean;
};
const loadZhAiMemory = (): ZhAiMemory | null => {
  try {
    const raw = localStorage.getItem(ZH_AI_MEMORY_KEY);
    return raw ? (JSON.parse(raw) as ZhAiMemory) : null;
  } catch { return null; }
};
const saveZhAiMemory = (patch: Partial<ZhAiMemory>) => {
  try {
    const prev = loadZhAiMemory() || { activeId: "", text: "", scrollTop: 0, subject: "auto" as AiSubject, channel: "official" as AiChannel, sidebarCollapsed: false };
    localStorage.setItem(ZH_AI_MEMORY_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch { /* storage unavailable */ }
};

const newConversation = async (
  subject: AiSubject,
  channel: AiChannel,
  meta?: Pick<AiConversation, "title" | "kind" | "topicKey" | "topicSummary">,
) => {
  const now = Date.now();
  const conversation: AiConversation = {
    id: crypto.randomUUID(),
    title: meta?.title || "新对话",
    subject,
    channel,
    createdAt: now,
    updatedAt: now,
    ...(meta?.kind ? { kind: meta.kind, topicKey: meta.topicKey, topicSummary: meta.topicSummary } : {}),
  };
  await db.aiConversations.add(conversation);
  return conversation.id;
};

/** 语文 B 区 AI 老师辅导专用页：保留树形对话、8 种对话类型、答卷关联与行内删除确认。 */
export default function ChineseAITeacher() {
  const location = useLocation()
  const navigate = useNavigate()
  const scope = selectedCourse(location.search)
  const isChineseScope = true
  const initialZhMemoryRef = useRef(isChineseScope ? loadZhAiMemory() : null)
  const urlParams = new URLSearchParams(location.search)
  const prefill = isChineseScope ? urlParams.get("q") || "" : ""
  const zhTopicKey = isChineseScope ? urlParams.get("topic") || "" : ""
  const appliedPrefillRef = useRef(prefill)
  const saved = useLiveQuery(
    () => db.aiConversations.orderBy("updatedAt").reverse().toArray(),
    [],
    [],
  );
  const conversations = scope ? saved.filter(x=>x.subject===scope) : saved
  const [activeId, setActiveId] = useState(() => initialZhMemoryRef.current?.activeId || "");
  const active = isChineseScope
    ? conversations.find((item) => item.id === activeId)
    : conversations.find((item) => item.id === activeId) || conversations[0];
  const queriedMessages = useLiveQuery(
    (): Promise<AiMessage[]> =>
      active
        ? db.aiMessages
            .where("conversationId")
            .equals(active.id)
            .sortBy("createdAt")
        : Promise.resolve([]),
    [active?.id],
  );
  const messages = queriedMessages ?? EMPTY_MESSAGES;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const activeRef = useRef(active);
  activeRef.current = active;
  const [subject, setSubject] = useState<AiSubject>(scope || "auto");
  const [channel, setChannel] = useState<AiChannel>(() =>
    getPreferredAiChannel(),
  );
  const [text, setText] = useState(() => prefill || initialZhMemoryRef.current?.text || "");
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [serviceStatus, setServiceStatus] = useState<AiServiceStatus | null>(
    null,
  );
  const [serviceError, setServiceError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => Boolean(initialZhMemoryRef.current?.sidebarCollapsed));
  const [zhDialogType, setZhDialogType] = useState<ZhDialogType>(() => initialZhMemoryRef.current?.dialogType || loadZhDialogType());
  const [zhUseAnswer, setZhUseAnswer] = useState(() => initialZhMemoryRef.current?.useAnswer !== false);
  const [zhAnswerYear, setZhAnswerYear] = useState<number | null>(() => initialZhMemoryRef.current?.answerYear ?? null);
  const [treeMode, setTreeMode] = useState(loadZhTreeMode);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [zhTypesOpen, setZhTypesOpen] = useState(() => Boolean(initialZhMemoryRef.current?.typesOpen));
  const [zhTypesHidden, setZhTypesHidden] = useState(() => Boolean(initialZhMemoryRef.current?.typesHidden));
  const [zhMenuOpen, setZhMenuOpen] = useState(false);
  const [viewMessageId, setViewMessageId] = useState<string | null>(null);
  const migratedTreeRef = useRef<Set<string>>(new Set());
  const [zhSearch, setZhSearch] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const shortViewport = useAdaptiveViewport().height < 500;
  const fileRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const pendingScrollRef = useRef<number | null>(isChineseScope ? (initialZhMemoryRef.current?.scrollTop ?? null) : null);
  useEffect(() => {
    if (!pendingDeleteId) return;
    const cancel = (event: KeyboardEvent) => { if (event.key === "Escape") setPendingDeleteId("") };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [pendingDeleteId]);

  const refreshServiceStatus = async () => {
    setServiceError("");
    try {
      setServiceStatus(await fetchAiServiceStatus());
    } catch {
      setServiceStatus(null);
      setServiceError("无法连接本站 AI 服务");
    }
  };

  useEffect(() => {
    refreshServiceStatus();
  }, []);
  useEffect(() => {
    if (!isChineseScope || !zhTopicKey) return;
    let active = true;
    void db.aiConversations.toArray().then((all) => {
      if (!active) return;
      const existing = all.find((item) => item.kind === "topic" && item.topicKey === zhTopicKey && item.subject === "chinese");
      if (existing) {
        setActiveId(existing.id);
        setText("");
        appliedPrefillRef.current = "";
        saveZhAiMemory({ activeId: existing.id, text: "" });
      } else {
        setActiveId("");
        saveZhAiMemory({ activeId: "" });
      }
    });
    return () => { active = false; };
  }, [isChineseScope, zhTopicKey]);
  useEffect(() => {
    const value = isChineseScope ? new URLSearchParams(location.search).get("q") || "" : "";
    if (value && value !== appliedPrefillRef.current) {
      appliedPrefillRef.current = value;
      setText(value);
    }
  }, [isChineseScope, location.search]);
  const clearPrefill = () => {
    if (!isChineseScope) return;
    const params = new URLSearchParams(location.search);
    if (!params.has("q") && !params.has("topic")) return;
    params.delete("q");
    params.delete("topic");
    const qs = params.toString();
    navigate(location.pathname + (qs ? "?" + qs : ""), { replace: true });
  };
  useEffect(() => {
    const recover = () => {
      void db.aiMessages
        .where("status")
        .equals("pending")
        .and((message) => message.createdAt < Date.now() - 120000)
        .modify({ status: "error", text: "上次请求已中断，请重新发送问题。" });
    };
    recover();
    const timer = setInterval(recover, 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!active) return;
    setSubject(active.subject);
    setChannel(active.channel);
    // 只在没有选中会话时补默认，避免新建对话后旧会话把 activeId 覆盖回去。
    setActiveId(prev => prev || active.id);
  }, [active]);
  useEffect(() => { setViewMessageId(null); }, [active?.id]);
  useEffect(() => {
    if (!isChineseScope) return;
    saveZhTreeMode(treeMode);
    if (treeMode && active?.id) void db.aiConversations.update(active.id, { treeMode: true });
  }, [isChineseScope, treeMode, active?.id]);
  // 开启树模式时，把旧线性对话按时间连成一条链，之后即可从任意消息分叉。
  useEffect(() => {
    if (!treeMode || !isChineseScope || !active?.id || migratedTreeRef.current.has(active.id)) return;
    const roots = messagesRef.current.filter(item => !item.parentId);
    if (roots.length <= 1) { migratedTreeRef.current.add(active.id); return; }
    void db.transaction('rw', db.aiMessages, async () => {
      for (let i = 1; i < roots.length; i++) await db.aiMessages.update(roots[i].id, { parentId: roots[i - 1].id });
    }).then(() => { migratedTreeRef.current.add(active.id); });
  }, [treeMode, isChineseScope, active?.id, messages.length]);
  useEffect(() => {
    const pane = messageScrollRef.current;
    if (!pane) return;
    if (pendingScrollRef.current !== null) {
      const target = pendingScrollRef.current;
      if (target > 0 && messages.length === 0) {
        if (!activeRef.current) { pendingScrollRef.current = null; pane.scrollTop = 0; }
        return;
      }
      pane.scrollTop = target;
      pendingScrollRef.current = null;
      return;
    }
    pane.scrollTop = pane.scrollHeight;
  }, [active?.id, messages.length]);
  useEffect(() => {
    if (!isChineseScope) return;
    const pane = messageScrollRef.current;
    if (!pane) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; saveZhAiMemory({ scrollTop: Math.round(pane.scrollTop) }); });
    };
    pane.addEventListener("scroll", onScroll, { passive: true });
    return () => { pane.removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [isChineseScope]);
  useEffect(() => {
    if (isChineseScope) saveZhAiMemory({ activeId, text, channel, subject, sidebarCollapsed, typesOpen: zhTypesOpen, typesHidden: zhTypesHidden });
  }, [isChineseScope, activeId, text, channel, subject, sidebarCollapsed, zhTypesOpen, zhTypesHidden]);
  useEffect(() => {
    if (!zhTypesOpen) return;
    const dismiss = (event: Event) => {
      const node = event.target as Node;
      if (!(node instanceof Element) || !node.closest(".zh-qwen-type-wrap")) setZhTypesOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setZhTypesOpen(false); };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [zhTypesOpen]);
  useEffect(() => () => requestRef.current?.abort(), []);

  const userConfigured = hasCompleteUserAiConfig();
  const loggedIn = isLoggedIn();
  const readiness = (() => {
    if (serviceError)
      return {
        ready: false,
        tone: "rose",
        title: "AI 服务未连接",
        detail: serviceError,
      };
    if (!serviceStatus)
      return {
        ready: false,
        tone: "slate",
        title: "正在检查服务",
        detail: "确认本站 AI 接口状态…",
      };
    if (channel === "official") {
      if (!loggedIn)
        return {
          ready: false,
          tone: "amber",
          title: "官方 API 需要登录",
          detail: "登录云存档账号后即可使用后台模型。",
        };
      if (!serviceStatus.officialAvailable)
        return {
          ready: false,
          tone: "amber",
          title: "官方 API 尚未配置",
          detail: "请联系管理员在后台配置模型服务商。",
        };
      return {
        ready: true,
        tone: "emerald",
        title: "官方 API 已配置",
        detail: `${serviceStatus.officialProviders} 个后台接口；发送时检测实时可用性。`,
      };
    }
    if (!serviceStatus.userGatewayAvailable)
      return {
        ready: false,
        tone: "amber",
        title: "个人 API 中转不可用",
        detail: "本站服务尚未启用个人 API 中转。",
      };
    if (!userConfigured)
      return {
        ready: false,
        tone: "amber",
        title: "个人 API 尚未配置",
        detail: "填写接口地址、模型和 API Key 后即可发送。",
      };
    return {
      ready: true,
      tone: "emerald",
      title: "个人 API 已就绪",
      detail: "请求通过本站安全中转，不受浏览器跨域限制。",
    };
  })();

  const statusTone =
    readiness.tone === "emerald"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : readiness.tone === "rose"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : readiness.tone === "amber"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-slate-200 bg-slate-50 text-slate-600";
  /** 语文模式明确标出「服务未就绪」，避免未配置 / 断网时误以为白屏；非语文分支文案不变。 */
  const readinessLabel = isChineseScope && !readiness.ready ? `服务未就绪 · ${readiness.title}` : readiness.title;

  /** 直接读取本机语文真题答卷，供 AI 老师针对性辅导；模拟考试进行中不附参考答案。 */
  const answerDrafts = useMemo(() => {
    if (!isChineseScope) return [] as { year: number; draft: ExamDraft; answered: number }[];
    return papers.map(paper => {
      const draft = loadDraft(paper.year);
      if (!draft) return null;
      const answered = Object.keys(draft.answers).filter(no => Boolean(draft.answers[Number(no)]?.trim())).length;
      return answered > 0 ? { year: paper.year, draft, answered } : null;
    }).filter((item): item is { year: number; draft: ExamDraft; answered: number } => Boolean(item))
      .sort((a, b) => (b.draft.startedAt || 0) - (a.draft.startedAt || 0));
  }, [isChineseScope]);
  const activeAnswer = answerDrafts.find(item => item.year === zhAnswerYear) || answerDrafts[0] || null;
  const answerContext = (() => {
    if (!isChineseScope || !zhUseAnswer || !activeAnswer) return "";
    const { year, draft } = activeAnswer;
    const canShowRef = draft.mode === "practice" || draft.stage === "result";
    const lines = paperQuestions(year)
      .filter(q => (draft.answers[q.number] || "").trim() || draft.ratings[q.number] !== undefined)
      .map(q => {
        const mine = (draft.answers[q.number] || "").trim().slice(0, 160) || "（已自评，无文字答案）";
        const ref = canShowRef && q.answer ? `；参考答案：${q.answer.slice(0, 120)}` : "";
        return `第 ${q.number} 题（${q.section}，${questionPoints(q)} 分）：我的答案「${mine}」${ref}`;
      });
    return `【本机读取的 ${year} 年大学语文答卷｜${draft.mode === "exam" ? "模拟考试" : "自由练习"}｜已记录 ${lines.length} 题，满分 150 分】\n${lines.join("\n")}\n请结合这份答卷针对性讲解；优先给提示与思路，用户明确要求完整解答时再给完整过程。`;
  })();

  const doCreate = async () => {
    const zhOn = isChineseScope;
    const nextId = await newConversation(
      zhOn ? "chinese" : subject,
      channel,
      zhOn ? {
        title: `${zhDialogTypeLabel(zhDialogType)} · 新对话`,
        kind: "topic",
        topicKey: `dialog-type:${zhDialogType}`,
        topicSummary: zhDialogTypeLabel(zhDialogType),
      } : undefined,
    );
    setActiveId(nextId);
    setText("");
    setImages([]);
    setError("");
    if (zhOn) saveZhAiMemory({ activeId: nextId, text: "", scrollTop: 0 });
  };
  const create = () => { void doCreate(); };
  const chooseZhDialogType = (value: ZhDialogType) => {
    setZhDialogType(value);
    saveZhDialogType(value);
    if (isChineseScope) saveZhAiMemory({ dialogType: value });
  };
  const remove = async (id: string) => {
    if (sending) return;
    setPendingDeleteId("");
    await db.transaction("rw", db.aiConversations, db.aiMessages, async () => {
      await db.aiMessages.where("conversationId").equals(id).delete();
      await db.aiConversations.delete(id);
    });
    if (activeId === id) {
      setActiveId("");
      if (isChineseScope) saveZhAiMemory({ activeId: "" });
    }
  };
  const updateConversation = async (
    patch: Partial<Pick<AiConversation, "subject" | "channel">>,
  ) => {
    if (!active) return;
    await db.aiConversations.update(active.id, {
      ...patch,
      updatedAt: Date.now(),
    });
  };
  const changeChannel = (value: AiChannel) => {
    setChannel(value);
    setPreferredAiChannel(value);
    setError("");
    updateConversation({ channel: value });
  };
  const addImages = async (files: FileList | null) => {
    if (!files) return;
    const available = Math.max(0, 3 - images.length);
    const next: string[] = [];
    for (const file of Array.from(files).slice(0, available)) {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5 * 1024 * 1024
      )
        continue;
      const image = await compressImage(file, 1600);
      next.push(image.dataUrl);
    }
    setImages((items) => [...items, ...next]);
  };
  const sendCore = async () => {
    if (sending || (!text.trim() && !images.length)) return;
    if (!readiness.ready) {
      setError(`${readinessLabel}：${readiness.detail}`);
      return;
    }
    setSending(true);
    setError("");
    const zhOn = (scope || subject) === "chinese";
    const zhTitle = (() => {
      if (zhTopicKey) {
        const line = text.split("\n").find((item) => item.startsWith("题目：")) || text.split("\n")[0] || "";
        return (line.replace(/^题目：/, "").trim() || "语文专题对话").slice(0, 28);
      }
      const first = text.split(/[。！？\n]/)[0].trim();
      return (first || (images.length ? "图片题目" : "新对话")).slice(0, 28);
    })();
    let conversationId = active?.id;
    if (!conversationId)
      conversationId = await newConversation(zhOn ? "chinese" : subject, channel, zhOn ? {
        title: `${zhDialogTypeLabel(zhDialogType)} · 新对话`,
        kind: "topic",
        topicKey: `dialog-type:${zhDialogType}`,
        topicSummary: zhDialogTypeLabel(zhDialogType),
      } : undefined);
    const now = Date.now();
    const parentId = treeMode ? (effectiveViewId || undefined) : undefined;
    const userMessage: AiMessage = {
      id: crypto.randomUUID(),
      conversationId,
      role: "user",
      text: text.trim(),
      images,
      status: "complete",
      createdAt: now,
      ...(parentId ? { parentId } : {}),
    };
    const assistant: AiMessage = {
      id: crypto.randomUUID(),
      conversationId,
      role: "assistant",
      text: "",
      status: "pending",
      createdAt: now + 1,
      ...(treeMode ? { parentId: userMessage.id } : {}),
    };
    const prior = treeMode
      ? pathToMessage(effectiveViewId)
      : (conversationId === active?.id ? messages : []);
    await db.transaction("rw", db.aiMessages, db.aiConversations, async () => {
      await db.aiMessages.bulkAdd([userMessage, assistant]);
      await db.aiConversations.update(conversationId, {
        title:
          active?.title && active.title !== "新对话"
            ? active.title
            : zhOn
              ? zhTitle
              : (userMessage.text || "图片题目").slice(0, 28),
        subject: zhOn ? "chinese" : subject,
        channel,
        ...(zhOn ? { kind: zhTopicKey ? "topic" : "free", ...(zhTopicKey ? { topicKey: zhTopicKey, topicSummary: zhTitle } : {}) } : {}),
        ...(treeMode ? { treeMode: true } : {}),
        updatedAt: now,
      });
    });
    setActiveId(conversationId);
    if (treeMode) setViewMessageId(assistant.id);
    setText("");
    setImages([]);
    clearPrefill();
    const controller = new AbortController();
    requestRef.current = controller;
    const zhContext: AiMessage[] = [];
    if (zhOn) {
      const parts: string[] = [];
      const typeInfo = ZH_DIALOG_TYPES.find(item => item.key === effectiveZhDialogType);
      if (typeInfo && typeInfo.key !== "free")
        parts.push(`【本次辅导类型：${typeInfo.label}】请围绕「${typeInfo.hint}」引导学生，先给思路与提示，明确要求完整解答时再给完整过程。`);
      if (answerContext) parts.push(answerContext);
      if (parts.length) zhContext.push({
        id: crypto.randomUUID(),
        conversationId,
        role: "user",
        text: parts.join("\n\n"),
        status: "complete",
        createdAt: now - 1,
      });
    }
    try {
      const response = await askAiTeacher(
        channel,
        subject,
        [...prior, ...zhContext, userMessage],
        controller.signal,
      );
      await db.aiMessages.update(assistant.id, {
        text: response,
        status: "complete",
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "AI 请求失败";
      await db.aiMessages.update(assistant.id, {
        text: message,
        status: "error",
      });
      setError(message);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setSending(false);
      await db.aiConversations.update(conversationId, {
        updatedAt: Date.now(),
      });
    }
  };

  const send = async () => {
    try {
      await sendCore();
    } catch (cause) {
      setError("未能保存或发送消息：" + (cause as Error).message);
    } finally {
      setSending(false);
    }
  };
  const conversationControls = (
    <>
      {isChineseScope && <select
        aria-label="选择对话类型"
        title="选择对话类型（新建时生效）"
        value={zhDialogType}
        onChange={event => chooseZhDialogType(event.target.value as ZhDialogType)}
        className="zh-ai-inline-type xl:hidden">
        {ZH_DIALOG_TYPES.map(type => <option key={type.key} value={type.key}>{type.label}</option>)}
      </select>}
      <Button disabled={sending} className="shrink-0" onClick={create}>
        + 新建对话
      </Button>
      <select
        aria-label="切换会话"
        className="min-h-11 min-w-0 flex-1 rounded-lg border p-2 text-base sm:text-sm"
        value={active?.id || ""}
        onChange={(event) => setActiveId(event.target.value)}
      >
        <option value="">选择会话</option>
        {conversations.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title}
          </option>
        ))}
      </select>
    </>
  );
  const treeToggle = isChineseScope ? <button
    type="button"
    data-testid="ai-tree-toggle"
    aria-pressed={treeMode}
    onClick={() => setTreeMode(value => !value)}
    title="开启后对话内容像项目目录一样形成分支树，可从任意消息分出新支线"
    className={`zh-ai-tree-toggle ${treeMode ? 'active' : ''}`}
  >树形对话：{treeMode ? '开' : '关'}</button> : null;
  const tutoringControls = (
    <>
      {!scope && <SegmentedControl
        value={subject}
        options={SUBJECTS}
        onChange={(value) => {
          setSubject(value);
          updateConversation({ subject: value });
        }}
      />}
      <SegmentedControl
        value={channel}
        options={CHANNELS}
        onChange={changeChannel}
      />
    </>
  );
  const serviceActions = (
    <>
      {channel === "official" && !loggedIn && (
        <Link to="/login" className="font-semibold underline">
          立即登录
        </Link>
      )}
      {channel === "user" && !userConfigured && (
        <Link to="/settings#ai" className="font-semibold underline">
          前往配置
        </Link>
      )}
      {serviceError && (
        <button
          onClick={refreshServiceStatus}
          className="font-semibold underline"
        >
          重新检查
        </button>
      )}
    </>
  );
  /** 当前会话自身的对话类型优先，保证续聊旧对话时开场问候与快捷提问不变。 */
  const activeZhDialogType = (() => {
    const key = active?.topicKey?.startsWith("dialog-type:")
      ? active.topicKey.slice("dialog-type:".length)
      : null;
    return key && ZH_DIALOG_TYPES.some(item => item.key === key) ? key as ZhDialogType : null;
  })();
  const effectiveZhDialogType = activeZhDialogType || zhDialogType;
  const greeting = isChineseScope
    ? activeZhDialogType
      ? ZH_GREETINGS[activeZhDialogType]
      : active?.kind === "topic"
        ? `你好，我们一起来看「${active.topicSummary || "这一专题"}」。把你的问题或想法发给我吧。`
        : ZH_GREETINGS[zhDialogType]
    : DEFAULT_GREETING;
  const quickPrompts = ZH_QUICK_PROMPTS[effectiveZhDialogType];
  const messageById = new Map(messages.map(item => [item.id, item]));
  const childrenMap = new Map<string | null, AiMessage[]>();
  for (const item of messages) {
    const key = item.parentId || null;
    const list = childrenMap.get(key) || [];
    list.push(item);
    childrenMap.set(key, list);
  }
  for (const list of childrenMap.values()) list.sort((a, b) => a.createdAt - b.createdAt);
  const pathToMessage = (id: string | null): AiMessage[] => {
    const path: AiMessage[] = [];
    const seen = new Set<string>();
    let cursor = id ? messageById.get(id) : undefined;
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      path.unshift(cursor);
      cursor = cursor.parentId ? messageById.get(cursor.parentId) : undefined;
    }
    return path;
  };
  const effectiveViewId = treeMode
    ? (viewMessageId && messageById.has(viewMessageId) ? viewMessageId : (messages.length ? messages[messages.length - 1].id : null))
    : null;
  const visibleMessages = treeMode && effectiveViewId ? pathToMessage(effectiveViewId) : messages;
  const branchPoints = [...childrenMap.values()].filter(list => list.length > 1).length;
  const forkTarget = treeMode && effectiveViewId ? messageById.get(effectiveViewId) : null;
  const forkFrom = (id: string) => {
    setViewMessageId(id);
    const pane = messageScrollRef.current;
    if (pane) requestAnimationFrame(() => { pane.scrollTop = 0; });
  };
  const renderTreeNode = (parentId: string | null, depth: number): ReactNode =>
    (childrenMap.get(parentId) || []).map(node => {
      const children = childrenMap.get(node.id) || [];
      const selected = effectiveViewId === node.id;
      const summary = node.text.replace(/\s+/g, " ").trim() || (node.status === "pending" ? "正在分析题目…" : "图片题目");
      return <div key={node.id} className="zh-ai-tree-branch">
        <div className={`zh-ai-tree-node ${selected ? 'active' : ''}`} style={{ paddingLeft: 6 + depth * 14 }}>
          <button type="button" onClick={() => forkFrom(node.id)} title="切换到这条消息所在的分支">
            <span className={`zh-ai-tree-role ${node.role === 'user' ? 'user' : 'ai'}`}>{node.role === 'user' ? '我' : '师'}</span>
            <span className="zh-ai-tree-text">{summary.slice(0, 36)}</span>
            {children.length > 1 && <span className="zh-ai-tree-count">{children.length} 分支</span>}
          </button>
          <button type="button" className="zh-ai-tree-fork" title="从这条消息分出新支线" aria-label={`从这条消息分叉：${summary.slice(0, 20)}`} onClick={() => forkFrom(node.id)}>⑂</button>
        </div>
        {children.length > 0 && renderTreeNode(node.id, depth + 1)}
      </div>;
    });
  const zhQueryLower = zhSearch.trim().toLowerCase();
  const matchesZh = (conversation: AiConversation) => !zhQueryLower
    || `${conversation.title} ${conversation.topicSummary || ''} ${conversation.kind === 'topic' ? '专题对话 专题' : '自由对话 自由'}`.toLowerCase().includes(zhQueryLower);
  const zhHistory = conversations.filter((item) => item.id !== active?.id && matchesZh(item));
  const renderDeleteControl = (id: string) => pendingDeleteId === id ? (
    <span role="group" aria-label="删除确认" className="mr-2 flex shrink-0 items-center gap-1">
      <button type="button" disabled={sending} aria-label="确认删除对话" onClick={() => void remove(id)} className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-40">确认删除</button>
      <button type="button" aria-label="取消删除对话" onClick={() => setPendingDeleteId("")} className="rounded px-1.5 py-1 text-[11px] text-slate-500 hover:bg-slate-100">取消</button>
    </span>
  ) : (
    <button type="button" disabled={sending} aria-label="删除对话" title="删除对话" onClick={() => setPendingDeleteId(id)} className="mr-2 rounded px-2 py-1 text-xs text-slate-300 opacity-0 hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100 disabled:opacity-40">删除</button>
  );
  const renderZhItem = (conversation: AiConversation, isCurrent: boolean) => (
    <div key={conversation.id} className={`group mb-1 flex items-center rounded-lg ${isCurrent ? 'bg-white shadow-sm ring-1 ring-blue-200' : 'hover:bg-white/70'}`}>
      <button onClick={() => setActiveId(conversation.id)} className="min-w-0 flex-1 px-3 py-3 text-left">
        <span className="block truncate text-sm font-medium text-slate-800">{conversation.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
          <span className={`zh-ai-kind ${conversation.kind === 'topic' ? 'topic' : 'free'}`}>{conversation.kind === 'topic' ? '专题对话' : '自由对话'}</span>
          {conversation.treeMode && <span className="zh-ai-kind tree">树形</span>}
          <span>{conversation.channel === "official" ? "官方" : "个人 API"}</span>
        </span>
      </button>
      {renderDeleteControl(conversation.id)}
    </div>
  );
  return (
    <div className={`ai-teacher-page grid h-full min-h-0 min-w-0 grid-cols-1 bg-white ${isChineseScope && sidebarCollapsed ? 'zh-ai-collapsed' : ''} ${isChineseScope ? 'zh-ai-scope' : ''}`}>
      <aside className={`ai-conversations-sidebar hidden min-h-0 flex-col border-r border-slate-200 bg-slate-50/80 xl:flex ${isChineseScope ? 'zh-ai-sidebar' : ''}`}>
        {isChineseScope ? (sidebarCollapsed ? (
          <div className="zh-ai-rail">
            <button type="button" className="zh-ai-rail-btn" aria-label="展开侧边栏" title="展开侧边栏" onClick={() => setSidebarCollapsed(false)}>»</button>
            <button type="button" className="zh-ai-rail-btn" aria-label="新建对话" title="新建对话" onClick={create}>＋</button>
          </div>
        ) : <>
          <div className="zh-qwen-side-head">
            <span className="zh-qwen-brand">语文 AI 老师</span>
            <button type="button" className="zh-qwen-icon" aria-label="收起侧边栏" title="收起侧边栏" onClick={() => setSidebarCollapsed(true)}>«</button>
          </div>
          <div className="zh-qwen-side-top">
            <button type="button" className="zh-qwen-new" onClick={create}><span aria-hidden="true">＋</span> 新对话</button>
            <input aria-label="搜索历史对话" value={zhSearch} onChange={(event) => setZhSearch(event.target.value)} placeholder="搜索对话…" className="zh-ai-search" />
          </div>
          {!zhTypesHidden ? <div className="zh-qwen-fold">
            <div className="zh-qwen-fold-head">
              <span className="zh-qwen-fold-tip">对话类型 · {zhDialogTypeLabel(zhDialogType)}（在下方输入框选择）</span>
              <button type="button" aria-label="隐藏对话类型" title="隐藏对话类型" onClick={() => { setZhTypesHidden(true); setZhTypesOpen(false); }}>隐藏</button>
            </div>
          </div> : <button type="button" className="zh-qwen-restore-types" onClick={() => { setZhTypesHidden(false); setZhTypesOpen(true); }}>显示对话类型</button>}
          {answerDrafts.length > 0 && <details className="zh-qwen-fold zh-qwen-answer">
            <summary>关联我的答卷</summary>
            <div className="zh-ai-answer-box">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-[#245476]">
                <input type="checkbox" checked={zhUseAnswer} onChange={event => {
                  setZhUseAnswer(event.target.checked);
                  if (isChineseScope) saveZhAiMemory({ useAnswer: event.target.checked });
                }} />
                直接读取我的答卷
              </label>
              {zhUseAnswer && <>
                <select aria-label="选择带入的答卷年份" value={activeAnswer?.year ?? ''}
                  onChange={event => {
                    const year = Number(event.target.value);
                    setZhAnswerYear(year);
                    if (isChineseScope) saveZhAiMemory({ answerYear: year });
                  }}
                  className="zh-ai-answer-select">
                  {answerDrafts.map(item => <option key={item.year} value={item.year}>{item.year} 年真题 · 已答 {item.answered} 题</option>)}
                </select>
                <p className="mt-1 text-[11px] leading-4 text-[#506078]">提问时自动附带这份答卷的作答内容，模拟考试进行中不附参考答案。</p>
              </>}
            </div>
          </details>}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="zh-ai-group-label">最近对话</div>
            {active && matchesZh(active) && renderZhItem(active, true)}
            {zhHistory.length ? zhHistory.map((item) => renderZhItem(item, false)) : <p className="zh-ai-empty">{zhSearch ? '没有匹配的对话' : '还没有历史对话'}</p>}
          </div>
          <div className="zh-qwen-side-foot">对话保存在本机，登录后自动云同步</div>
        </>) : (
          <>
        <div className="border-b border-slate-200 p-4">
          <Button className="w-full" onClick={create}>
            + 新建对话
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {conversations.map((conversation) => (
            <div
              key={conversation.id}
              className={`group mb-1 flex items-center rounded-lg ${active?.id === conversation.id ? "bg-white shadow-sm ring-1 ring-slate-200" : "hover:bg-white/70"}`}
            >
              <button
                onClick={() => setActiveId(conversation.id)}
                className="min-w-0 flex-1 px-3 py-3 text-left"
              >
                <span className="block truncate text-sm font-medium text-slate-800">
                  {conversation.title}
                </span>
                <span className="mt-1 block text-xs text-slate-400">
                  {conversation.subject === "math"
                    ? "高等数学"
                    : conversation.subject === "english"
                      ? "英语"
                      : conversation.subject==="chinese" ? "语文" : "自动识别"}{" "}
                  · {conversation.channel === "official" ? "官方" : "个人 API"}
                </span>
              </button>
              {renderDeleteControl(conversation.id)}
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200 p-4 text-xs leading-5 text-slate-400">
          登录后，对话和图片自动保存到服务器；未登录仅此设备。
          <Link to="/settings#ai" className="ml-1 text-blue-600">
            API 设置
          </Link>
        </div>
          </>
        )}
      </aside>

      <main className="flex min-h-0 min-w-0 flex-col bg-canvas">
        {!shortViewport && (
          <div className="ai-conversation-switcher flex shrink-0 gap-2 border-b bg-white px-3 py-2 xl:hidden">
            {conversationControls}
          </div>
        )}
        {isChineseScope ? (
          <header className="zh-qwen-topbar shrink-0 border-b border-slate-200 bg-white px-4 py-2 sm:px-6">
            <button type="button" className="zh-qwen-model" aria-haspopup="menu" aria-expanded={zhMenuOpen}
              onClick={() => setZhMenuOpen(value => !value)}>
              语文辅导 · {zhDialogTypeLabel(effectiveZhDialogType)} <span aria-hidden="true">⌄</span>
            </button>
            <div className="zh-qwen-top-actions">
              {treeToggle}
              {shortViewport && (
                <Button data-testid="ai-compact-settings" variant="secondary" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
                  辅导设置
                </Button>
              )}
              <button type="button" className="zh-qwen-icon" aria-label="更多设置" aria-expanded={zhMenuOpen}
                onClick={() => setZhMenuOpen(value => !value)}>⋯</button>
            </div>
            {zhMenuOpen && <div className="zh-qwen-menu" role="menu">
              <div className="zh-qwen-menu-title">服务方式</div>
              <div className="zh-qwen-menu-row">
                {CHANNELS.map(item => <button key={item.value} type="button" role="menuitemradio" aria-checked={channel === item.value}
                  className={channel === item.value ? 'active' : ''} onClick={() => { changeChannel(item.value); setZhMenuOpen(false); }}>{item.label}</button>)}
              </div>
              <div className="zh-qwen-menu-title">对话类型</div>
              <button type="button" role="menuitem" className="zh-qwen-menu-link" onClick={() => {
                setZhTypesHidden(false); setZhTypesOpen(value => !value); setZhMenuOpen(false);
              }}>{zhDialogTypeLabel(effectiveZhDialogType)} · 展开 / 收起对话类型</button>
              <button type="button" role="menuitem" className="zh-qwen-menu-link" onClick={() => {
                setZhTypesHidden(true); setZhTypesOpen(false); setZhMenuOpen(false);
              }}>隐藏输入框对话类型</button>
              <div className={`zh-qwen-menu-status ${statusTone}`}>
                <span>● {readinessLabel} · {readiness.detail}</span>
                <span className="zh-qwen-menu-actions">{serviceActions}<Link to="/settings#ai">API 设置</Link></span>
              </div>
            </div>}
          </header>
        ) : (
          <header className="ai-teacher-header shrink-0 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="font-bold text-slate-950">AI 老师辅导</h1>
                {!shortViewport && (
                  <Badge color="bg-blue-50 text-blue-700">{scope ? labels[scope] : "全科"}</Badge>
                )}
              </div>
              {shortViewport ? (
                <Button
                  data-testid="ai-compact-settings"
                  variant="secondary"
                  aria-haspopup="dialog"
                  onClick={() => setSettingsOpen(true)}
                >
                  辅导设置
                </Button>
              ) : (
                <div className="ai-controls flex min-w-0 flex-wrap items-center gap-2">
                  {treeToggle}
                  {tutoringControls}
                </div>
              )}
            </div>
          </header>
        )}
        {(!isChineseScope || !readiness.ready) && (
          <div
            className={`ai-service-status ${isChineseScope ? 'zh-qwen-status' : ''} mx-4 mt-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-xs sm:mx-6 ${statusTone}`}
            role="status"
          >
            <span className="font-semibold">● {readinessLabel}</span>
            {!shortViewport && (
              <span className="ai-service-detail opacity-80">
                {readiness.detail}
              </span>
            )}
            {serviceActions}
          </div>
        )}
        <div
          ref={messageScrollRef}
          data-testid="ai-message-scroll"
          className={`ai-message-scroll @container min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-8 sm:py-6 ${isChineseScope && messages.length === 0 ? 'zh-qwen-scroll' : ''}`}
        >
          <div className="mx-auto max-w-[860px] space-y-6">
            {treeMode && isChineseScope && messages.length > 0 && (
              <section className="zh-ai-tree-panel" data-testid="ai-tree-panel">
                <div className="zh-ai-tree-head">
                  <span>对话树 · {messages.length} 条消息 · {branchPoints} 处分叉</span>
                  <button type="button" onClick={() => setTreeExpanded(value => !value)}>{treeExpanded ? '收起树' : '展开树'}</button>
                </div>
                {treeExpanded && <div className="zh-ai-tree-body">{renderTreeNode(null, 0)}</div>}
              </section>
            )}
            {isChineseScope && messages.length === 0 ? (
              <div data-testid="ai-greeting" className="zh-qwen-hero">
                <span className="zh-qwen-hero-mark" aria-hidden="true">师</span>
                <h2 className="zh-qwen-hero-title">你好，我是语文 AI 老师</h2>
                <p className="zh-qwen-hero-sub">{greeting}</p>
              </div>
            ) : !isChineseScope || messages.length === 0 ? (
              <div className="flex justify-start" data-testid="ai-greeting">
                <div className="flex max-w-[94%] items-start gap-2.5 @min-[640px]:max-w-[82%]">
                  <div className="min-w-0">
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">AI 老师</div>
                    <div className="whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm leading-7 text-slate-700 shadow-sm [overflow-wrap:anywhere] @min-[640px]:px-5 @min-[640px]:py-4">
                      {greeting}
                    </div>
                    {messages.length === 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {quickPrompts.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => setText(prompt)}
                            className="zh-ai-prompt-chip"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
            {visibleMessages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className="flex max-w-[94%] items-start gap-2.5 @min-[640px]:max-w-[82%]">
                  {isChineseScope && message.role === "assistant" && <span className="zh-ai-avatar" aria-hidden="true">师</span>}
                  <div className="min-w-0">
                    <div
                      className={`min-w-0 rounded-2xl px-4 py-3 text-sm leading-7 @min-[640px]:px-5 @min-[640px]:py-4 ${message.role === "user" ? "bg-blue-600 text-white" : message.status === "error" ? "border border-rose-200 bg-rose-50 text-rose-700" : "border border-slate-200 bg-white text-slate-700 shadow-sm"}`}
                    >
                      {message.images?.length ? (
                        <div className="mb-3 grid grid-cols-3 gap-2">
                          {message.images.map((image, index) => (
                            <img
                              key={index}
                              src={image}
                              alt={`题目附件 ${index + 1}`}
                              className="max-h-44 min-w-0 rounded-lg object-contain"
                            />
                          ))}
                        </div>
                      ) : null}
                      <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {message.status === "pending"
                          ? "正在分析题目…"
                          : message.text}
                      </div>
                    </div>
                    {treeMode && isChineseScope && (
                      <div className="mt-1 flex justify-end">
                        <button type="button" className="zh-ai-fork-msg" onClick={() => forkFrom(message.id)}>⑂ 从此分叉</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div
          data-testid="ai-composer"
          className={`ai-composer shrink-0 border-t border-slate-200 bg-white px-3 py-3 sm:px-8 ${isChineseScope ? 'zh-qwen-composer' : ''}`}
        >
          <div className="mx-auto max-w-[860px]">
            {treeMode && forkTarget && (
              <div className="zh-ai-fork-bar" data-testid="ai-fork-bar">
                <span>当前分支停在「{forkTarget.text.replace(/\s+/g, " ").trim().slice(0, 28) || "这条消息"}」，发送后从这里分出新支线</span>
                {viewMessageId && <button type="button" onClick={() => setViewMessageId(null)}>回到最新</button>}
              </div>
            )}
            {images.length > 0 && (
              <div
                className={`ai-composer-attachments flex gap-2 ${shortViewport ? "mb-2 overflow-x-auto pb-1 pt-2" : "mb-3 flex-wrap"}`}
              >
                {images.map((image, index) => (
                  <div key={index} className="relative shrink-0">
                    <img
                      src={image}
                      alt="待发送附件"
                      className={`${shortViewport ? "h-10 w-14" : "h-20 w-24"} rounded-lg border border-slate-200 object-cover`}
                    />
                    <button
                      aria-label={`移除待发送附件 ${index + 1}`}
                      onClick={() =>
                        setImages((items) =>
                          items.filter((_, i) => i !== index),
                        )
                      }
                      className="absolute -right-1 -top-1 grid h-8 w-8 place-items-center rounded-full bg-slate-900 text-sm text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {isChineseScope ? (
              <>
                <div className="zh-qwen-input">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(event) => addImages(event.target.files)}
                  />
                  <textarea
                    aria-label="给 AI 老师的问题"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing &&
                        event.nativeEvent.keyCode !== 229
                      ) {
                        event.preventDefault();
                        send();
                      }
                    }}
                    rows={shortViewport ? 1 : 2}
                    maxLength={8000}
                    placeholder="向语文 AI 老师提问…"
                    className={`${shortViewport ? "max-h-20" : "max-h-40"} min-h-12 w-full resize-none border-0 bg-transparent px-4 pt-4 text-base leading-6 text-slate-900 outline-none placeholder:text-slate-400 sm:text-sm`}
                  />
                  <div className="zh-qwen-input-bar">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={sending}
                      className="zh-qwen-input-icon"
                      aria-label="上传题目图片"
                      title="上传题目图片"
                    >＋</button>
                    {!zhTypesHidden && <div className="zh-qwen-type-wrap">
                      <button type="button" data-testid="ai-types-toggle" aria-expanded={zhTypesOpen}
                        className="zh-qwen-type-pill"
                        onClick={() => setZhTypesOpen(value => !value)}>
                        对话类型：{zhDialogTypeLabel(effectiveZhDialogType)} ⌄
                      </button>
                      {zhTypesOpen && <div className="zh-qwen-type-menu" role="group" aria-label="选择对话类型">
                        {ZH_DIALOG_TYPES.map(type => (
                          <button key={type.key} type="button" aria-label={type.label} title={type.hint}
                            aria-pressed={effectiveZhDialogType === type.key}
                            onClick={() => { chooseZhDialogType(type.key); setZhTypesOpen(false); }}
                            className={`zh-qwen-type-option ${effectiveZhDialogType === type.key ? 'active' : ''}`}>
                            <span>{type.label}</span>
                            <span aria-hidden="true" className="zh-qwen-type-hint">{type.hint}</span>
                          </button>
                        ))}
                      </div>}
                    </div>}
                    {messages.length === 0 && quickPrompts.slice(0, 2).map(prompt => (
                      <button key={prompt} type="button" onClick={() => setText(prompt)} className="zh-qwen-chip">{prompt}</button>
                    ))}
                    <span className="min-w-2 flex-1" />
                    {sending ? (
                      <button type="button" className="zh-qwen-send stop" onClick={() => requestRef.current?.abort()}>停止</button>
                    ) : (
                      <button type="button" className="zh-qwen-send" aria-label="发送"
                        onClick={send} disabled={!readiness.ready || (!text.trim() && !images.length)}>↑</button>
                    )}
                  </div>
                </div>
                {messages.length === 0 && quickPrompts.length > 2 && (
                  <div className="zh-qwen-more-prompts">
                    {quickPrompts.slice(2).map(prompt => (
                      <button key={prompt} type="button" onClick={() => setText(prompt)} className="zh-qwen-chip">{prompt}</button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-end gap-1.5 rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-blue-500 focus-within:shadow-[var(--focus-ring)]">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(event) => addImages(event.target.files)}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={sending}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                  aria-label="上传题目图片"
                >
                  +
                </button>
                <textarea
                  aria-label="给 AI 老师的问题"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing &&
                      event.nativeEvent.keyCode !== 229
                    ) {
                      event.preventDefault();
                      send();
                    }
                  }}
                  rows={shortViewport ? 1 : 2}
                  maxLength={8000}
                  placeholder="描述你的问题，Enter 发送，Shift+Enter 换行…"
                  className={`${shortViewport ? "max-h-20" : "max-h-40"} min-h-11 min-w-0 flex-1 resize-none border-0 px-1 py-2 text-base leading-6 outline-none sm:text-sm`}
                />
                {sending ? (
                  <Button
                    className="shrink-0"
                    variant="secondary"
                    onClick={() => requestRef.current?.abort()}
                  >
                    停止
                  </Button>
                ) : (
                  <Button
                    className="shrink-0"
                    onClick={send}
                    disabled={
                      !readiness.ready || (!text.trim() && !images.length)
                    }
                  >
                    发送
                  </Button>
                )}
              </div>
            )}
            {error && (
              <p
                className={`mt-2 text-xs text-rose-600 ${shortViewport ? "max-h-12 overflow-y-auto" : ""}`}
              >
                {error}
              </p>
            )}
            <p className="ai-composer-note mt-2 text-center text-[11px] text-slate-400">
              {isChineseScope ? 'AI 可能出错，请核对；每次请求最多保留 3 张图片。' : '每次请求保留最近 3 张图片，较早图片不再发送，需要时请重新附图。AI 可能出错，请核对。'}
            </p>
          </div>
        </div>
      </main>
      {settingsOpen && (
        <Dialog
          title="辅导设置"
          description="小屏或键盘打开时，这里保留会话、学科和 API 设置；关闭后继续输入，未发送内容不会丢失。"
          onClose={() => setSettingsOpen(false)}
          footer={<Button onClick={() => setSettingsOpen(false)}>完成</Button>}
        >
          <div data-testid="ai-settings-dialog" className="space-y-5">
            <section>
              <h2 className="mb-2 text-sm font-semibold">会话</h2>
              <div className="flex min-w-0 flex-wrap gap-2">
                {conversationControls}
                {treeToggle}
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-sm font-semibold">学科与服务方式</h2>
              <div className="flex min-w-0 flex-wrap gap-2">
                {tutoringControls}
              </div>
            </section>
            <section
              className={`rounded-xl border p-3 text-xs leading-6 ${statusTone}`}
            >
              <p className="font-semibold">{readinessLabel}</p>
              <p>{readiness.detail}</p>
              <div className="mt-1 flex flex-wrap gap-3">
                {serviceActions}
                <Link to="/settings#ai" className="font-semibold underline">
                  API 设置
                </Link>
              </div>
            </section>
          </div>
        </Dialog>
      )}
    </div>
  );
}
