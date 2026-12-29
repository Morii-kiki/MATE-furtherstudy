import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { selectedCourse } from "../utils/courses";
import { Link, useLocation } from "react-router-dom";
import { db } from "../db/db";
import type {
  AiChannel,
  AiConversation,
  AiMessage,
  AiSubject,
} from "../db/types";
import { Button, Dialog, SegmentedControl } from "../components/ui";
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
import {
  ZH_DIALOG_TYPES, ZH_GREETINGS, ZH_QUICK_PROMPTS,
  zhDialogTypeLabel, zhDialogTypePrompt, loadZhAiMemory, saveZhAiMemory,
  type ZhDialogType,
} from "./zhAiTeacher";
import "./aiWelcome.css";
import "./aiTeacherZh.css";

const modes = {
  引导模式: "请用引导式教学，先给提示并提一个问题，暂不公布完整答案。",
  详细讲解: "请从基础知识开始逐步讲解，说明每一步的依据。",
  快速解答: "请简洁给出答案和关键步骤。",
  专项训练: "请围绕这个知识点出一道练习题，等我回答后再点评。",
};

// The existing gateway accepts up to 8,000 characters including the mode instruction.
const questionLimit = 8000 - Math.max(...Object.values(modes).map((hint) => hint.length)) - 1;
const starters = {
  explain: "请讲解这个知识点：",
  review: "请帮我分析这道错题，找出出错的原因：",
};

const symbols = {
  history: "M3 5v5h5 M3 10a9 9 0 1 1 0 5 M12 7v5l3 2",
  plus: "M4 12h16 M12 4v16",
  picture: "M5 3h14q3 0 3 3v12q0 3-3 3H5q-3 0-3-3V6q0-3 3-3Z M4 20l10-10 8 8 M10 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  up: "M12 21V3 M5 10l7-7 7 7",
  down: "m6 9 6 6 6-6",
  check: "M5 12l5 5L20 7",
  camera: "M3 7h4l2-3h6l2 3h4q1 0 1 2v10q0 1-1 1H3q-1 0-1-1V9q0-2 1-2Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  book: "M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15 M6 8l2 .5 M16 8.5l2-.5",
  wrong: "M6 2h13q2 0 2 2v16q0 2-2 2H6q-1 0-1-1V3q0-1 1-1 M2 7h5 M2 12h5 M2 17h5 M10 9l6 6 M10 15l6-6",
};

function Glyph({ name }: { name: keyof typeof symbols }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={symbols[name]} />
    </svg>
  );
}

type TeachingMode = keyof typeof modes;
type ThreadMessage = AiMessage & { simulated?: boolean };
const modeOptions = Object.keys(modes) as TeachingMode[];

function ModePicker({ value, onChange }: {
  value: TeachingMode;
  onChange: (value: TeachingMode) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const open = cursor !== null;

  // Render outside the scrollable scene so the rounded menu can flip up near the bottom.
  useLayoutEffect(() => {
    if (!open || !trigger.current || !list.current) return;
    const anchor = trigger.current;
    const menu = list.current;
    const position = () => {
      const box = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const below = top + (viewport?.height ?? window.innerHeight) - box.bottom - 16;
      const above = box.top - top - 16;
      const up = below < menu.scrollHeight + 2 && above > below;
      menu.style.maxHeight = Math.max(44, up ? above : below) + "px";
      menu.style.top = (up ? box.top - menu.offsetHeight - 8 : box.bottom + 8) + "px";
      menu.style.left = Math.max(left + 8, box.right - menu.offsetWidth) + "px";
    };
    const dismiss = (event: Event) => {
      const node = event.target as Node;
      if (!anchor.contains(node) && !menu.contains(node)) setCursor(null);
    };
    position();
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (cursor !== null) list.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const choose = (option: TeachingMode) => {
    onChange(option);
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const navigate = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const index = cursor ?? modeOptions.indexOf(value);
    const last = modeOptions.length - 1;
    switch (event.key) {
      case "ArrowDown": setCursor(open ? Math.min(index + 1, last) : index); break;
      case "ArrowUp": setCursor(open ? Math.max(0, index - 1) : index); break;
      case "Home": setCursor(0); break;
      case "End": setCursor(last); break;
      case "Enter":
      case " ":
        if (open) choose(modeOptions[index]);
        else setCursor(index);
        break;
      case "Escape": setCursor(null); break;
      case "Tab": setCursor(null); return;
      default: return;
    }
    event.preventDefault();
  };

  return (
    <>
      <button
        className="ai-mode-trigger"
        ref={trigger}
        role="combobox"
        aria-label="辅导模式"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + "-" + cursor : undefined}
        onClick={() => setCursor(open ? null : modeOptions.indexOf(value))}
        onKeyDown={navigate}
      >
        {value}<Glyph name="down" />
      </button>
      {open && createPortal(
        <ul className="ai-mode-list" role="listbox" id={id} ref={list} aria-label="辅导模式">
          {modeOptions.map((option, index) => (
            <li
              key={option}
              id={id + "-" + index}
              role="option"
              aria-selected={value === option}
              data-highlight={cursor === index}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setCursor(index)}
              onClick={() => choose(option)}
            >
              {option}{value === option && <Glyph name="check" />}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}

function Spark() {
  return (
    <svg className="ai-spark" aria-hidden="true" viewBox="0 0 44 44" fill="currentColor">
      <path d="M20 1C22 16 25 19 40 21C25 23 22 26 20 42C18 26 15 23 0 21C15 19 18 16 20 1Z" />
      <circle cx="38" cy="6" r="3.8" />
    </svg>
  );
}

// Local examples only. Preview turns never enter the context sent to a model.
function previewReply(question: AiMessage, mode: TeachingMode, followUp: boolean) {
  if (question.images?.length) {
    return "模拟对话暂时无法识别图片。把题干或你卡住的那一步写下来，我们可以接着讨论。";
  }
  if (/过去完成时|past perfect/i.test(question.text)) {
    const example = "When I arrived at the station, the train had already left.";
    if (mode === "专项训练") {
      return "试着填空。\n\nBy the time I reached the cinema, the film ____ (start).\n\n先判断哪个动作发生得更早，再写出动词的形式。";
    }
    if (mode === "快速解答") return "过去完成时表示在过去某个时间之前已经发生的动作，结构是 had + 过去分词。";
    const ending = mode === "引导模式"
      ? "火车离开和我到达车站，哪个动作发生得更早？"
      : "火车先离开，我后到站。到站用一般过去时 arrived，更早的动作就用过去完成时 had left。";
    return "先把句子里的两个动作放在同一条时间线上。\n\n" + example + "\n\n" + ending;
  }
  if (followUp) return "试着写出你的判断，再说说你用到了题目里的哪个条件。我们可以从这一步往下看。";
  switch (mode) {
    case "详细讲解": return "我们可以分三步来看。\n\n先明确题目要解决的问题，再找出已知条件，最后检查每一步推理的依据。\n\n你想先看哪一步？";
    case "快速解答": return "先圈出题目要求和最关键的条件。你希望核对最终答案，还是只看关键一步？";
    case "专项训练": return "先做一道热身题。试着用一句话概括这个知识点，再举一个适用的例子。";
    default: return "我们先从你最不确定的地方开始。\n\n你是没看懂题意，还是知道题目在问什么，但不知道第一步怎么做？";
  }
}

function previewDelay(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, 480);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new Error("已停止生成"));
    }, { once: true });
  });
}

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

const newConversation = async (
  subject: AiSubject,
  channel: AiChannel,
  meta?: Partial<Pick<AiConversation, "title" | "kind" | "topicKey" | "topicSummary" | "dialogType" | "treeMode">>,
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
    ...(meta?.dialogType ? { dialogType: meta.dialogType } : {}),
    ...(meta?.treeMode ? { treeMode: meta.treeMode } : {}),
  };
  await db.aiConversations.add(conversation);
  return conversation.id;
};

export default function AITeacher() {
  const scope = selectedCourse(useLocation().search);
  return <TeacherPanel key={scope} scope={scope} />;
}

function TeacherPanel({ scope }: { scope: ReturnType<typeof selectedCourse> }) {
  const isChinese = scope === "chinese";
  const zhMemory = useRef(isChinese ? loadZhAiMemory() : null);
  const location = useLocation();
  const urlParams = new URLSearchParams(location.search);
  const prefill = isChinese ? urlParams.get("q") || "" : "";
  const zhTopicKey = isChinese ? urlParams.get("topic") || "" : "";

  const saved = useLiveQuery(
    () => db.aiConversations.orderBy("updatedAt").reverse().toArray(),
    [],
    [],
  );
  const conversations = isChinese
    ? saved.filter(item => item.subject === "chinese")
    : scope ? saved.filter((item) => item.subject === scope) : saved;
  const [activeId, setActiveId] = useState(isChinese ? (zhMemory.current?.activeId || "") : "");
  const active = conversations.find((item) => item.id === activeId);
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
  const messages = useMemo<ThreadMessage[]>(() => activeId
    ? (queriedMessages ?? []).filter((item) => item.conversationId === activeId)
    : [], [queriedMessages, activeId]);
  const showWelcome = isChinese
    ? !active || messages.length === 0
    : !active || (active.title === "新对话" && messages.length === 0);
  const [subject, setSubject] = useState<AiSubject>(scope || "auto");
  const [channel, setChannel] = useState<AiChannel>(() =>
    isChinese && zhMemory.current?.channel ? zhMemory.current.channel : getPreferredAiChannel(),
  );
  const [text, setText] = useState(isChinese ? (zhMemory.current?.text || "") : "");
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [serviceStatus, setServiceStatus] = useState<AiServiceStatus | null>(null);
  const [serviceError, setServiceError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mode, setMode] = useState<TeachingMode>("引导模式");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const shortViewport = useAdaptiveViewport().height < 500;
  const fileRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);

  // 语文专属状态：对话类型、树形对话、答卷关联、行内删除确认、侧栏
  const [zhDialogType, setZhDialogType] = useState<ZhDialogType>(() =>
    ZH_DIALOG_TYPES.some(item => item.key === zhMemory.current?.dialogType)
      ? zhMemory.current!.dialogType! : "free",
  );
  const [zhTypesOpen, setZhTypesOpen] = useState(false);
  const [zhTypesHidden, setZhTypesHidden] = useState(() => Boolean(zhMemory.current?.typesHidden));
  const [treeMode, setTreeMode] = useState(() => Boolean(zhMemory.current?.treeMode));
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [viewMessageId, setViewMessageId] = useState<string | null>(null);
  const [zhUseAnswer, setZhUseAnswer] = useState(() => Boolean(zhMemory.current?.useAnswer));
  const [zhAnswerYear, setZhAnswerYear] = useState<number | null>(() => zhMemory.current?.answerYear ?? null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [zhSearch, setZhSearch] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const appliedPrefillRef = useRef(prefill);
  const appliedTopicRef = useRef(zhTopicKey);

  const effectiveZhType: ZhDialogType = (() => {
    if (!isChinese) return "free";
    const raw = active?.dialogType;
    return raw && ZH_DIALOG_TYPES.some(item => item.key === raw) ? raw as ZhDialogType : zhDialogType;
  })();
  const greeting = isChinese
    ? active?.kind === "topic"
      ? `你好，我们一起来看「${active.topicSummary || "这一专题"}」。把你的问题或想法发给我吧。`
      : ZH_GREETINGS[effectiveZhType]
    : "你好，有什么想要问的吗？输入问题，或上传题目和解题过程。";
  const quickPrompts = isChinese ? ZH_QUICK_PROMPTS[effectiveZhType] : [];

  const answerDrafts = useLiveQuery(() => {
    if (!isChinese) return [] as { year: number; draft: ExamDraft; answered: number }[];
    return papers.map(paper => {
      const draft = loadDraft(paper.year);
      const answered = draft ? Object.values(draft.answers).filter(value => value.trim()).length : 0;
      return { year: paper.year, draft, answered };
    }).filter(item => item.draft && item.answered > 0);
  }, [isChinese, active?.id], []);
  const activeAnswer = answerDrafts.find(item => item.year === zhAnswerYear) || answerDrafts[0];
  const answerContext = (() => {
    const draft = activeAnswer?.draft;
    if (!isChinese || !zhUseAnswer || !draft) return "";
    const qs = paperQuestions(activeAnswer.year);
    const lines = qs.filter(q => draft.answers[q.number]?.trim())
      .slice(0, 24)
      .map(q => `第${q.number}题（${q.section}，${questionPoints(q)}分）：${draft.answers[q.number].trim().slice(0, 160)}`);
    return lines.length
      ? `\n\n【我 ${activeAnswer.year} 年真题答卷的已作答内容】\n${lines.join("\n")}\n（模拟考试进行中不附参考答案，请结合作答给建议）`
      : "";
  })();

  // 树形对话：按 parentId 形成分支路径，默认展示最后一条分支
  const visibleMessages = useMemo<ThreadMessage[]>(() => {
    if (!isChinese || !treeMode || !messages.length) return messages;
    const childrenMap = new Map<string | null, ThreadMessage[]>();
    for (const item of messages) {
      const key = item.parentId || null;
      childrenMap.set(key, [...(childrenMap.get(key) || []), item]);
    }
    let targetId: string | null = viewMessageId;
    if (!targetId || !messages.some(item => item.id === targetId)) {
      const leaves = messages.filter(item => !childrenMap.get(item.id)?.length);
      targetId = (leaves[leaves.length - 1] || messages[messages.length - 1]).id;
    }
    const path: ThreadMessage[] = [];
    let cursor: string | null = targetId;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor)) {
      guard.add(cursor);
      const node = messages.find(item => item.id === cursor);
      if (!node) break;
      path.unshift(node);
      cursor = node.parentId || null;
    }
    return path;
  }, [isChinese, treeMode, messages, viewMessageId]);
  const branchPoints = useMemo(() => {
    if (!isChinese || !treeMode) return 0;
    const counts = new Map<string, number>();
    for (const item of messages) {
      const key = item.parentId || "root";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.values()].filter(count => count > 1).length;
  }, [isChinese, treeMode, messages]);
  const forkTarget = treeMode && viewMessageId
    ? messages.find(item => item.id === viewMessageId) || null
    : null;

  const checking = useRef<Promise<AiServiceStatus | null> | null>(null);
  const refreshServiceStatus = () => {
    setServiceError("");
    checking.current = fetchAiServiceStatus().then(
      (status) => {
        setServiceStatus(status);
        return status;
      },
      () => {
        setServiceStatus(null);
        setServiceError("无法连接本站 AI 服务");
        return null;
      },
    );
  };

  useEffect(() => {
    refreshServiceStatus();
  }, []);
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
  const activeSubject = active?.subject;
  const activeChannel = active?.channel;
  useEffect(() => {
    if (activeSubject) setSubject(activeSubject);
    if (activeChannel) setChannel(activeChannel);
  }, [activeSubject, activeChannel]);
  useEffect(() => {
    if (!isChinese) return;
    saveZhAiMemory({
      activeId, text, channel, subject, dialogType: zhDialogType,
      typesHidden: zhTypesHidden, treeMode, useAnswer: zhUseAnswer, answerYear: zhAnswerYear,
    });
  }, [isChinese, activeId, text, channel, subject, zhDialogType, zhTypesHidden, treeMode, zhUseAnswer, zhAnswerYear]);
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
  useEffect(() => {
    if (!pendingDeleteId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setPendingDeleteId(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pendingDeleteId]);
  useEffect(() => {
    if (!isChinese || !prefill || appliedPrefillRef.current === prefill) return;
    appliedPrefillRef.current = prefill;
    setText(prefill);
    inputRef.current?.focus();
  }, [isChinese, prefill]);
  useEffect(() => {
    if (!isChinese || !zhTopicKey || appliedTopicRef.current === zhTopicKey) return;
    appliedTopicRef.current = zhTopicKey;
    const paper = papers.find(item => item.year === Number(zhTopicKey));
    void (async () => {
      const id = await newConversation("chinese", channel, {
        kind: "topic", topicKey: zhTopicKey, topicSummary: paper ? `${paper.year} 年语文真题` : zhTopicKey,
        dialogType: zhDialogType, treeMode,
      });
      setActiveId(id);
    })();
  }, [isChinese, zhTopicKey, channel, zhDialogType, treeMode]);

  const scrollToLatest = () => {
    const pane = messageScrollRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  };
  const lastStatus = messages.at(-1)?.status;
  useEffect(scrollToLatest, [active?.id, messages.length, lastStatus]);
  useEffect(() => () => requestRef.current?.abort(), []);

  const userConfigured = hasCompleteUserAiConfig();
  const loggedIn = isLoggedIn();
  const getReadiness = (status: AiServiceStatus | null) => {
    if (serviceError)
      return { ready: false, tone: "rose", title: "AI 服务未连接", detail: serviceError };
    if (!status)
      return { ready: false, tone: "slate", title: "正在检查服务", detail: "确认本站 AI 接口状态…" };
    if (channel === "official") {
      if (!loggedIn)
        return { ready: false, tone: "amber", title: "官方 API 需要登录", detail: "登录云存档账号后即可使用后台模型。" };
      if (!status.officialAvailable)
        return { ready: false, tone: "amber", title: "官方 API 尚未配置", detail: "请联系管理员在后台配置模型服务商。" };
      return { ready: true, tone: "emerald", title: "官方 API 已配置", detail: `${status.officialProviders} 个后台接口；发送时检测实时可用性。` };
    }
    if (!status.userGatewayAvailable)
      return { ready: false, tone: "amber", title: "个人 API 中转不可用", detail: "本站服务尚未启用个人 API 中转。" };
    if (!userConfigured)
      return { ready: false, tone: "amber", title: "个人 API 尚未配置", detail: "填写接口地址、模型和 API Key 后即可发送。" };
    return { ready: true, tone: "emerald", title: "个人 API 已就绪", detail: "请求通过本站安全中转，不受浏览器跨域限制。" };
  };
  const readiness = getReadiness(serviceStatus);
  const readinessLabel = isChinese && !readiness.ready ? `服务未就绪 · ${readiness.title}` : readiness.title;
  const statusTone =
    readiness.tone === "emerald"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : readiness.tone === "rose"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : readiness.tone === "amber"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-slate-200 bg-slate-50 text-slate-600";

  const chooseZhDialogType = (value: ZhDialogType) => {
    setZhDialogType(value);
    saveZhAiMemory({ dialogType: value });
    setZhTypesOpen(false);
    void (async () => {
      const id = await newConversation("chinese", channel, {
        title: `${zhDialogTypeLabel(value)} · 新对话`,
        dialogType: value,
        treeMode,
      });
      setActiveId(id);
      setText("");
      setImages([]);
      setViewMessageId(null);
    })();
  };

  const create = async () => {
    if (sending) return;
    setError("");
    if (isChinese) {
      setActiveId(await newConversation("chinese", channel, {
        title: `${zhDialogTypeLabel(zhDialogType)} · 新对话`,
        dialogType: zhDialogType,
        treeMode,
      }));
      setText("");
      setImages([]);
      setViewMessageId(null);
      setPendingDeleteId(null);
      inputRef.current?.focus();
      return;
    }
    if (settingsOpen) {
      setActiveId(await newConversation(subject, channel));
      return;
    }
    setActiveId("");
    setText("");
    setImages([]);
    setMode("引导模式");
    inputRef.current?.focus();
  };
  const remove = async (id: string) => {
    if (sending) return;
    await db.transaction("rw", db.aiConversations, db.aiMessages, async () => {
      await db.aiMessages.where("conversationId").equals(id).delete();
      await db.aiConversations.delete(id);
    });
    if (activeId === id) setActiveId("");
    setPendingDeleteId(null);
  };
  const renderDeleteControl = (id: string, title?: string) => {
    if (pendingDeleteId === id) return (
      <span role="group" aria-label="删除确认" className="zh-ai-delete-confirm">
        <button type="button" aria-label="确认删除对话" onClick={() => void remove(id)}>确认删除对话</button>
        <button type="button" aria-label="取消删除对话" onClick={() => setPendingDeleteId(null)}>取消删除对话</button>
      </span>
    );
    return (
      <button type="button" aria-label="删除对话" title={title ? `删除对话：${title}` : "删除对话"}
        onClick={() => setPendingDeleteId(id)} className="zh-ai-delete-btn">删除对话</button>
    );
  };
  const updateConversation = async (
    patch: Partial<Pick<AiConversation, "subject" | "channel">>,
  ) => {
    if (!active) return;
    await db.aiConversations.update(active.id, { ...patch, updatedAt: Date.now() });
  };
  const changeChannel = (value: AiChannel) => {
    setChannel(value);
    setPreferredAiChannel(value);
    setError("");
    updateConversation({ channel: value });
  };
  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setError("");
    const available = Math.max(0, 3 - images.length);
    const next: string[] = [];
    if (files.length > available) setError("每次最多添加 3 张图片。");
    for (const file of Array.from(files).slice(0, available)) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
        setError("请选择不超过 5 MB 的 JPG、PNG 或 WebP 图片。");
        continue;
      }
      try {
        const image = await compressImage(file, 1600);
        next.push(image.dataUrl);
      } catch {
        setError("图片读取失败，请换一张图片。");
      }
    }
    setImages((items) => [...items, ...next].slice(0, 3));
  };
  const sendCore = async () => {
    if (sending || (!text.trim() && !images.length)) return;
    if (isChinese && !readiness.ready) return;
    setSending(true);
    setError("");
    const status = serviceStatus ?? (await checking.current);
    const simulated = !isChinese && !getReadiness(status).ready;
    let conversationId = active?.id;
    if (!conversationId)
      conversationId = await newConversation(subject, channel,
        isChinese ? { title: `${zhDialogTypeLabel(effectiveZhType)} · 新对话`, dialogType: effectiveZhType, treeMode } : undefined);
    const now = Date.now();
    const userMessage: ThreadMessage = {
      simulated,
      id: crypto.randomUUID(),
      conversationId,
      role: "user",
      text: text.trim(),
      images,
      status: "complete",
      createdAt: now,
      ...(isChinese && treeMode && viewMessageId ? { parentId: viewMessageId } : {}),
    };
    const assistant: ThreadMessage = {
      simulated,
      id: crypto.randomUUID(),
      conversationId,
      role: "assistant",
      text: "",
      status: "pending",
      createdAt: now + 1,
      ...(isChinese && treeMode ? { parentId: userMessage.id } : {}),
    };
    await db.transaction("rw", db.aiMessages, db.aiConversations, async () => {
      await db.aiMessages.bulkAdd([userMessage, assistant]);
      await db.aiConversations.update(conversationId, {
        title:
          active?.title && active.title !== "新对话" && !/ · 新对话$/.test(active.title)
            ? active.title
            : (userMessage.text || "图片题目").slice(0, 28),
        subject,
        channel,
        ...(isChinese ? { dialogType: effectiveZhType, treeMode } : {}),
        updatedAt: now,
      });
    });
    setActiveId(conversationId);
    setText("");
    setImages([]);
    setViewMessageId(null);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      let response: string;
      if (simulated) {
        await previewDelay(controller.signal);
        response = previewReply(userMessage, mode, messages.some((item) => item.simulated));
      } else {
        const instruction = isChinese
          ? zhDialogTypePrompt(effectiveZhType) + answerContext
          : modes[mode];
        const prompt = { ...userMessage, text: instruction + "\n" + userMessage.text };
        response = await askAiTeacher(
          channel,
          subject,
          [...messages.filter((item) => !item.simulated), prompt],
          controller.signal,
        );
      }
      await db.aiMessages.update(assistant.id, { text: response, status: "complete" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "AI 请求失败";
      await db.aiMessages.update(assistant.id, { text: message, status: "error" });
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      await db.aiConversations.update(conversationId, { updatedAt: Date.now() });
    }
  };
  const send = async () => {
    if (sending) return;
    try {
      await sendCore();
    } catch (cause) {
      setError("未能保存或发送消息：" + (cause as Error).message);
    } finally {
      setSending(false);
    }
  };
  const forkFrom = (id: string) => {
    setViewMessageId(id);
    setTreeMode(true);
    saveZhAiMemory({ treeMode: true });
  };
  const renderTreeNode = (parentId: string | null, depth: number): React.ReactNode => {
    const children = messages.filter(item => (item.parentId || null) === parentId);
    return children.map(item => (
      <div key={item.id} className="zh-ai-tree-node" style={{ marginLeft: depth * 14 }}>
        <button type="button" onClick={() => setViewMessageId(item.id)}
          aria-current={visibleMessages.at(-1)?.id === item.id ? "true" : undefined}>
          <span className="zh-ai-tree-role">{item.role === "user" ? "问" : "答"}</span>
          <span className="zh-ai-tree-text">{item.text.replace(/\s+/g, " ").slice(0, 40) || "（图片）"}</span>
        </button>
        {renderTreeNode(item.id, depth + 1)}
      </div>
    ));
  };

  const conversationControls = (
    <>
      <Button disabled={sending} className="shrink-0" onClick={create}> + 新建对话</Button>
      <select
        aria-label="切换会话"
        className="min-h-11 min-w-0 flex-1 rounded-lg border p-2 text-base sm:text-sm"
        value={active?.id || ""}
        onChange={(event) => setActiveId(event.target.value)}
      >
        <option value="">选择会话</option>
        {conversations.map((item) => (
          <option key={item.id} value={item.id}>{item.title}</option>
        ))}
      </select>
    </>
  );
  const tutoringControls = (
    <>
      {!scope && <SegmentedControl value={subject} options={SUBJECTS} onChange={(value) => {
        setSubject(value);
        updateConversation({ subject: value });
      }} />}
      <SegmentedControl value={channel} options={CHANNELS} onChange={changeChannel} />
    </>
  );
  const serviceActions = (
    <>
      {channel === "official" && !loggedIn && <Link to="/login" className="font-semibold underline">立即登录</Link>}
      {channel === "user" && !userConfigured && <Link to="/settings#ai" className="font-semibold underline">前往配置</Link>}
      {serviceError && <button onClick={refreshServiceStatus} className="font-semibold underline">重新检查</button>}
    </>
  );
  const attachments = images.length > 0 && (
    <div className={`ai-composer-attachments flex gap-2 ${shortViewport ? "mb-2 overflow-x-auto pb-1 pt-2" : "mb-3 flex-wrap"}`}>
      {images.map((image, index) => (
        <div key={index} className="relative shrink-0">
          <img src={image} alt="待发送附件" className={`${shortViewport ? "h-10 w-14" : "h-20 w-24"} rounded-lg border border-slate-200 object-cover`} />
          <button aria-label={`移除待发送附件 ${index + 1}`}
            onClick={() => setImages((items) => items.filter((_, i) => i !== index))}
            className="absolute -right-1 -top-1 grid h-8 w-8 place-items-center rounded-full bg-slate-900 text-sm text-white">×</button>
        </div>
      ))}
    </div>
  );
  const imagePicker = (
    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden"
      onChange={(event) => { void addImages(event.currentTarget.files); event.currentTarget.value = ""; }} />
  );
  const onQuestionKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
      event.preventDefault();
      send();
    }
  };
  const fillPrompt = (prompt: string) => {
    const current = Object.values(starters).find((prefix) => text.startsWith(prefix));
    const question = current ? text.slice(current.length) : text;
    if (prompt.length + question.length <= questionLimit) setText(prompt + question);
    inputRef.current?.focus();
  };

  const treeToggle = isChinese ? (
    <button className="ai-pill" data-testid="ai-tree-toggle" aria-pressed={treeMode} onClick={() => {
      const next = !treeMode;
      setTreeMode(next);
      saveZhAiMemory({ treeMode: next });
    }}>树形对话</button>
  ) : null;

  const tools = (
    <div className="ai-scene-tools">
      <button className="ai-pill zh-qwen-new" onClick={create} disabled={sending}>
        <Glyph name="plus" />新对话
      </button>
      <button className="ai-history" onClick={() => setHistoryOpen(true)}
        aria-haspopup="dialog" disabled={sending}>
        <Glyph name="history" />历史记录
      </button>
      {treeToggle}
    </div>
  );

  const zhTypeControl = isChinese && !zhTypesHidden ? (
    <div className="zh-qwen-type-wrap">
      <button type="button" data-testid="ai-types-toggle" aria-expanded={zhTypesOpen}
        className="zh-qwen-type-pill" onClick={() => setZhTypesOpen(value => !value)}>
        对话类型：{zhDialogTypeLabel(effectiveZhType)} ⌄
      </button>
      {zhTypesOpen && <div className="zh-qwen-type-menu" role="group" aria-label="选择对话类型">
        {ZH_DIALOG_TYPES.map(type => (
          <button key={type.key} type="button" aria-label={type.label} title={type.hint}
            aria-pressed={effectiveZhType === type.key}
            onClick={() => chooseZhDialogType(type.key)}
            className={`zh-qwen-type-option ${effectiveZhType === type.key ? "active" : ""}`}>
            <span>{type.label}</span>
            <span aria-hidden="true" className="zh-qwen-type-hint">{type.hint}</span>
          </button>
        ))}
      </div>}
    </div>
  ) : null;

  const composer = (
    <div data-testid="ai-composer" className="ai-composer ai-start-box">
      {attachments}
      <textarea
        ref={inputRef}
        aria-label="给 AI 老师的问题"
        placeholder={isChinese ? "向语文 AI 老师提问…" : showWelcome ? "输入问题，或粘贴一张题目截图…" : "继续提问…"}
        rows={shortViewport ? 1 : 2}
        value={text}
        maxLength={questionLimit}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onQuestionKeyDown}
        onPaste={(event) => {
          if (event.clipboardData.files.length) {
            event.preventDefault();
            void addImages(event.clipboardData.files);
          }
        }}
      />
      <div className="ai-start-actions">
        <button
          data-testid="ai-compact-settings"
          disabled={sending}
          aria-label="辅导设置"
          aria-haspopup="dialog"
          title="辅导设置"
          onClick={() => setSettingsOpen(true)}
        >
          <Glyph name="plus" />
        </button>
        {imagePicker}
        <button onClick={() => fileRef.current?.click()} disabled={sending}
          aria-label="上传题目图片" title="上传题目图片"><Glyph name="picture" /></button>
        {isChinese ? zhTypeControl : <ModePicker value={mode} onChange={setMode} />}
        <span className="min-w-2 flex-1" />
        {sending ? (
          <button className="ai-submit" aria-label="停止" title="停止" onClick={() => requestRef.current?.abort()}>
            <span className="ai-stop" />
          </button>
        ) : (
          <button className="ai-submit" aria-label="发送" title="发送" onClick={send}
            disabled={(isChinese && !readiness.ready) || (!text.trim() && !images.length)}>
            <Glyph name="up" />
          </button>
        )}
      </div>
    </div>
  );

  const renderWelcome = () => (
    <section className="ai-scene" aria-label="AI 老师辅导">
      <div className="ai-scene-scroll" data-testid="ai-message-scroll">
        {tools}
        <div className="ai-start">
          <Spark />
          <h2>今天想弄懂什么？</h2>
          {isChinese && <p data-testid="ai-greeting" className="zh-qwen-welcome-greeting">{greeting}</p>}
          {composer}
          {isChinese && !readiness.ready && (
            <div className={`ai-service-status zh-qwen-status mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-xs ${statusTone}`} role="status">
              <span className="font-semibold">● {readinessLabel}</span>
              <span className="opacity-80">{readiness.detail}</span>
              {serviceActions}
            </div>
          )}
          {error && <p className="ai-start-error" role="alert">{error}</p>}
          <div className="ai-shortcuts">
            {isChinese ? quickPrompts.map(prompt => (
              <button key={prompt} className="ai-pill" onClick={() => setText(prompt)}>{prompt}</button>
            )) : (
              <>
                <button className="ai-pill" onClick={() => fileRef.current?.click()} disabled={sending}>
                  <Glyph name="camera" />拍题解答
                </button>
                <button className="ai-pill" onClick={() => fillPrompt(starters.explain)}>
                  <Glyph name="book" />讲知识点
                </button>
                <button className="ai-pill" onClick={() => fillPrompt(starters.review)}>
                  <Glyph name="wrong" />分析错题
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );

  const renderChat = () => (
    <section className="ai-teacher-page ai-thread" aria-label="AI 老师辅导">
      {tools}
      <div ref={messageScrollRef} data-testid="ai-message-scroll" className="ai-message-scroll" role="log" aria-label="对话内容">
        <div className="ai-thread-body">
          {isChinese && treeMode && messages.length > 0 && (
            <section className="zh-ai-tree-panel" data-testid="ai-tree-panel">
              <div className="zh-ai-tree-head">
                <span>对话树 · {messages.length} 条消息 · {branchPoints} 处分叉</span>
                <button type="button" onClick={() => setTreeExpanded(value => !value)}>{treeExpanded ? "收起树" : "展开树"}</button>
              </div>
              {treeExpanded && <div className="zh-ai-tree-body">{renderTreeNode(null, 0)}</div>}
            </section>
          )}
          {visibleMessages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "ai-question" : "ai-reply"}>
              {message.role === "assistant" && <span className="ai-avatar"><Spark /></span>}
              <div className="ai-turn" data-status={message.status}>
                {message.role === "assistant" && message.simulated && <span className="ai-preview-label">模拟回复</span>}
                {message.images?.length ? (
                  <div className="ai-turn-images">
                    {message.images.map((image, index) => (
                      <img key={index} src={image} alt={`题目附件 ${index + 1}`} onLoad={scrollToLatest} />
                    ))}
                  </div>
                ) : null}
                {message.status === "pending"
                  ? <span className="ai-typing" role="status" aria-label="正在回复"><i /><i /><i /></span>
                  : message.text}
              </div>
              {isChinese && treeMode && (
                <div className="mt-1 flex justify-end">
                  <button type="button" className="zh-ai-fork-msg" onClick={() => forkFrom(message.id)}>⑂ 从此分叉</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="ai-thread-footer">
        {isChinese && treeMode && forkTarget && (
          <div className="zh-ai-fork-bar" data-testid="ai-fork-bar">
            <span>当前分支停在「{forkTarget.text.replace(/\s+/g, " ").trim().slice(0, 28) || "这条消息"}」，发送后从这里分出新支线</span>
            {viewMessageId && <button type="button" onClick={() => setViewMessageId(null)}>回到最新</button>}
          </div>
        )}
        {error && <p className="ai-start-error" role="alert">{error}</p>}
        {composer}
      </div>
    </section>
  );

  const zhHistory = conversations.filter(item => !zhSearch ||
    item.title.includes(zhSearch) || (item.dialogType && zhDialogTypeLabel(item.dialogType).includes(zhSearch)));
  const matchesZh = (item: AiConversation) => !zhSearch || item.title.includes(zhSearch) ||
    (item.dialogType && zhDialogTypeLabel(item.dialogType).includes(zhSearch));

  const zhSidebar = isChinese ? (
    sidebarCollapsed ? (
      <div className="zh-ai-rail">
        <button type="button" className="zh-ai-rail-btn" aria-label="展开侧边栏" title="展开侧边栏" onClick={() => setSidebarCollapsed(false)}>»</button>
        <button type="button" className="zh-ai-rail-btn" aria-label="新建对话" title="新建对话" onClick={() => void create()}>＋</button>
      </div>
    ) : (
      <aside className="zh-ai-side">
        <div className="zh-qwen-side-head">
          <span className="zh-qwen-brand">语文 AI 老师</span>
          <button type="button" className="zh-qwen-icon" aria-label="收起侧边栏" title="收起侧边栏" onClick={() => setSidebarCollapsed(true)}>«</button>
        </div>
        <div className="zh-qwen-side-top">
          <input aria-label="搜索历史对话" value={zhSearch} onChange={(event) => setZhSearch(event.target.value)} placeholder="搜索对话…" className="zh-ai-search" />
        </div>
        {!zhTypesHidden ? <div className="zh-qwen-fold">
          <div className="zh-qwen-fold-head">
            <span className="zh-qwen-fold-tip">对话类型 · {zhDialogTypeLabel(effectiveZhType)}</span>
            <button type="button" aria-label="隐藏对话类型" title="隐藏对话类型" onClick={() => { setZhTypesHidden(true); setZhTypesOpen(false); }}>隐藏</button>
          </div>
        </div> : <button type="button" className="zh-qwen-restore-types" onClick={() => { setZhTypesHidden(false); setZhTypesOpen(true); }}>显示对话类型</button>}
        {answerDrafts.length > 0 && <details className="zh-qwen-fold zh-qwen-answer">
          <summary>关联我的答卷</summary>
          <div className="zh-ai-answer-box">
            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-[#245476]">
              <input type="checkbox" checked={zhUseAnswer} onChange={event => {
                setZhUseAnswer(event.target.checked);
                saveZhAiMemory({ useAnswer: event.target.checked });
              }} />
              直接读取我的答卷
            </label>
            {zhUseAnswer && <>
              <select aria-label="选择带入的答卷年份" value={activeAnswer?.year ?? ""}
                onChange={event => {
                  const year = Number(event.target.value);
                  setZhAnswerYear(year);
                  saveZhAiMemory({ answerYear: year });
                }} className="zh-ai-answer-select">
                {answerDrafts.map(item => <option key={item.year} value={item.year}>{item.year} 年真题 · 已答 {item.answered} 题</option>)}
              </select>
              <p className="mt-1 text-[11px] leading-4 text-[#506078]">提问时自动附带这份答卷的作答内容，模拟考试进行中不附参考答案。</p>
            </>}
          </div>
        </details>}
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          <div className="zh-ai-group-label">最近对话</div>
          {active && matchesZh(active) && <div className={`zh-ai-item ${active.id === activeId ? "active" : ""}`}>
            <button type="button" onClick={() => setActiveId(active.id)} className="zh-ai-item-title">{active.title}</button>
            {renderDeleteControl(active.id, active.title)}
          </div>}
          {zhHistory.filter(item => item.id !== active?.id).map(item => (
            <div key={item.id} className="zh-ai-item">
              <button type="button" onClick={() => setActiveId(item.id)} className="zh-ai-item-title">{item.title}</button>
              {renderDeleteControl(item.id, item.title)}
            </div>
          ))}
          {!zhHistory.length && <p className="zh-ai-empty">还没有历史对话</p>}
        </div>
        <div className="zh-qwen-side-foot">对话保存在本机，登录后自动云同步</div>
      </aside>
    )
  ) : null;

  return (
    <div className={`ai-welcome ${isChinese ? "zh-ai-scope" : ""}`} data-compact={shortViewport}>
      {zhSidebar}
      <div className="ai-welcome-main">
        {!isChinese && !shortViewport && (
          <div className="ai-conversation-switcher flex shrink-0 gap-2 border-b bg-white px-3 py-2 xl:hidden">
            {conversationControls}
          </div>
        )}
        {showWelcome ? renderWelcome() : renderChat()}
      </div>
      {historyOpen && (
        <Dialog title="历史记录" onClose={() => setHistoryOpen(false)}>
          {conversations.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">还没有对话记录</p>
          )}
          <ul className="divide-y divide-slate-100">
            {conversations.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <button className="min-w-0 flex-1 rounded-lg px-2 py-3 text-left hover:bg-slate-50" onClick={() => {
                  setActiveId(item.id);
                  setError("");
                  setHistoryOpen(false);
                }}>
                  <span className="block truncate font-medium">{item.title}</span>
                  <time className="text-xs text-slate-500">{new Date(item.updatedAt).toLocaleString("zh-CN")}</time>
                </button>
                {renderDeleteControl(item.id, item.title)}
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {settingsOpen && (
        <Dialog title="辅导设置" description="选择会话、学科和服务方式。" onClose={() => setSettingsOpen(false)}
          footer={<Button onClick={() => setSettingsOpen(false)}>完成</Button>}>
          <div data-testid="ai-settings-dialog" className="space-y-5">
            <section>
              <h2 className="mb-2 text-sm font-semibold">会话</h2>
              <div className="flex min-w-0 flex-wrap gap-2">{conversationControls}</div>
            </section>
            <section>
              <h2 className="mb-2 text-sm font-semibold">学科与服务方式</h2>
              <div className="flex min-w-0 flex-wrap gap-2">{tutoringControls}</div>
            </section>
            {isChinese && <section>
              <h2 className="mb-2 text-sm font-semibold">对话类型</h2>
              <select aria-label="选择对话类型" value={zhDialogType}
                onChange={event => chooseZhDialogType(event.target.value as ZhDialogType)}
                className="min-h-11 w-full rounded-lg border p-2 text-sm">
                {ZH_DIALOG_TYPES.map(type => <option key={type.key} value={type.key}>{type.label} · {type.hint}</option>)}
              </select>
              <div className="mt-2 flex flex-wrap gap-2">
                {zhTypesHidden
                  ? <button type="button" className="zh-qwen-restore-types" onClick={() => { setZhTypesHidden(false); setZhTypesOpen(true); }}>显示对话类型</button>
                  : <button type="button" aria-label="隐藏对话类型" title="隐藏对话类型" className="zh-qwen-restore-types" onClick={() => { setZhTypesHidden(true); setZhTypesOpen(false); }}>隐藏对话类型</button>}
              </div>
            </section>}
            <section className={`rounded-xl border p-3 text-xs leading-6 ${statusTone}`}>
              <p className="font-semibold">{readinessLabel}</p>
              <p>{readiness.detail}</p>
              <div className="mt-1 flex flex-wrap gap-3">
                {serviceActions}
                <Link to="/settings#ai" className="font-semibold underline">API 设置</Link>
              </div>
            </section>
          </div>
        </Dialog>
      )}
    </div>
  );
}
