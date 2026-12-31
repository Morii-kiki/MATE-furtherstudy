import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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
  previewCourse,
  type TutorReply,
  fetchAiServiceStatus,
  getPreferredAiChannel,
  hasCompleteUserAiConfig,
  setPreferredAiChannel,
  type AiServiceStatus,
} from "../utils/aiTeacher";
import { isLoggedIn } from "../utils/sync";
import { useAdaptiveViewport } from "../utils/adaptiveViewportContext";
import "./aiWelcome.css";
import { accountStorageKey } from "../db/account";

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

const newConversation = async (subject: AiSubject, channel: AiChannel) => {
  const now = Date.now();
  const conversation: AiConversation = {
    id: crypto.randomUUID(),
    title: "新对话",
    subject,
    channel,
    createdAt: now,
    updatedAt: now,
  };
  await db.aiConversations.add(conversation);
  return conversation.id;
};

export default function AITeacher() {
  const scope = selectedCourse(useLocation().search);
  return <TeacherPanel key={scope} scope={scope} />;
}

function TeacherPanel({ scope }: { scope: ReturnType<typeof selectedCourse> }) {
  const saved = useLiveQuery(
    () => db.aiConversations.orderBy("updatedAt").reverse().toArray(),
    [],
    [],
  );
  const conversations = scope ? saved.filter((item) => item.subject === scope) : saved;
  const { search } = useLocation();
  const isChinese = scope === "chinese";
  const params = new URLSearchParams(search);
  const initialTopic = isChinese ? params.get("topic") || "" : "";
  const prefill = isChinese ? params.get("q") || "" : "";
  const [topicKey, setTopicKey] = useState(initialTopic);
  const [historySearch, setHistorySearch] = useState("");
  const historyRows = isChinese ? conversations.filter((item) =>
    [item.title, item.topicSummary, item.kind === "topic" ? "专题对话" : "自由对话"]
      .join(" ").toLowerCase().includes(historySearch.trim().toLowerCase())
  ) : conversations;
  const memoryKey = accountStorageKey("mate-zh-ai-review");
  const [memory] = useState<{ id?: string; text?: string; scroll?: number }>(() => {
    if (!isChinese || initialTopic || prefill) return {};
    try { return JSON.parse(sessionStorage.getItem(memoryKey) || "{}") || {}; } catch { return {}; }
  });
  const [activeId, setActiveId] = useState(memory.id || "");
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
  const messages: ThreadMessage[] = active
    ? (queriedMessages ?? []).filter((item) => item.conversationId === active.id)
    : [];
  const showWelcome = !active || (active.title === "新对话" && messages.length === 0);
  const [subject, setSubject] = useState<AiSubject>(scope || "auto");
  const [channel, setChannel] = useState<AiChannel>(() =>
    getPreferredAiChannel(),
  );
  const [text, setText] = useState(prefill || memory.text || "");
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [serviceStatus, setServiceStatus] = useState<AiServiceStatus | null>(
    null,
  );
  const [serviceError, setServiceError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mode, setMode] = useState<TeachingMode>("引导模式");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const shortViewport = useAdaptiveViewport().height < 500;
  const fileRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);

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
  useEffect(() => {
    if (active) {
      setSubject(active.subject);
      setChannel(active.channel);
      setActiveId(active.id);
    }
  }, [active]);
  const restored = useRef(false);
  const pendingScroll = useRef(memory.scroll);
  useEffect(() => {
    if (!isChinese) return;
    if (initialTopic && !restored.current) {
      const previous = conversations.find((item) => item.topicKey === initialTopic);
      if (previous && !activeId && topicKey) {
        setActiveId(previous.id);
        setText((draft) => draft === prefill ? "" : draft);
        restored.current = true;
      }
    }
  }, [activeId, conversations, initialTopic, isChinese, prefill, topicKey]);
  useEffect(() => {
    if (!isChinese) return;
    const pane = messageScrollRef.current;
    const save = () => {
      try {
        sessionStorage.setItem(memoryKey, JSON.stringify({ id: activeId, text, scroll: pane?.scrollTop }));
      } catch { /* storage is optional */ }
    };
    save();
    pane?.addEventListener("scrollend", save);
    return () => pane?.removeEventListener("scrollend", save);
  }, [activeId, text, isChinese, memoryKey, showWelcome]);
  const openConversation = (id: string) => {
    restored.current = true;
    pendingScroll.current = undefined;
    if (isChinese) {
      setTopicKey("");
      if (text === prefill) setText("");
    }
    setActiveId(id);
  };
  const scrollToLatest = () => {
    const pane = messageScrollRef.current;
    if (!pane) return;
    if (pendingScroll.current != null && pane.querySelector(".ai-turn")) {
      pane.scrollTop = pendingScroll.current;
      pendingScroll.current = undefined;
    } else pane.scrollTop = pane.scrollHeight;
  };
  const lastStatus = messages.at(-1)?.status;
  useEffect(scrollToLatest, [active?.id, messages.length, lastStatus]);
  useEffect(() => () => requestRef.current?.abort(), []);

  const userConfigured = hasCompleteUserAiConfig();
  const loggedIn = isLoggedIn();
  const getReadiness = (status: AiServiceStatus | null) => {
    if (serviceError)
      return {
        ready: false,
        tone: "rose",
        title: "AI 服务未连接",
        detail: serviceError,
      };
    if (!status)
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
      if (!status.officialAvailable)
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
        detail: `${status.officialProviders} 个后台接口；发送时检测实时可用性。`,
      };
    }
    if (!status.userGatewayAvailable)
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
  };
  const readiness = getReadiness(serviceStatus);

  const statusTone =
    readiness.tone === "emerald"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : readiness.tone === "rose"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : readiness.tone === "amber"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-slate-200 bg-slate-50 text-slate-600";

  const create = async () => {
    if (sending) return;
    setError("");
    if (settingsOpen) {
      openConversation(await newConversation(subject, channel));
      return;
    }
    if ((text.trim() || images.length) && !confirm("清空当前草稿并新建对话？")) return;
    openConversation("");
    setText("");
    setImages([]);
    setMode("引导模式");
    inputRef.current?.focus();
  };
  const remove = async (id: string) => {
    if (sending || !confirm("确认删除这段对话及图片？")) return;
    await db.transaction("rw", db.aiConversations, db.aiMessages, async () => {
      await db.aiMessages.where("conversationId").equals(id).delete();
      await db.aiConversations.delete(id);
    });
    if (activeId === id) openConversation("");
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
    if (!files?.length) return;
    setError("");
    const available = Math.max(0, 3 - images.length);
    const next: string[] = [];
    if (files.length > available) setError("每次最多添加 3 张图片。");
    for (const file of Array.from(files).slice(0, available)) {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5 * 1024 * 1024
      ) {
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
    setSending(true);
    setError("");
    const status = serviceStatus ?? (await checking.current);
    const simulated = !getReadiness(status).ready;
    let conversationId = active?.id;
    if (!conversationId)
      conversationId = await newConversation(subject, channel);
    const now = Date.now();
    const topic = active?.topicKey || topicKey;
    const heading = text.split("\n").find((line) => line.startsWith("题目：")) || text.split("\n")[0];
    const title = isChinese && topic
      ? (heading.replace(/^题目：/, "").trim() || "语文专题对话").slice(0, 28)
      : (text.trim() || "图片题目").slice(0, 28);
    const userMessage: ThreadMessage = {
      simulated,
      id: crypto.randomUUID(),
      conversationId,
      role: "user",
      text: text.trim(),
      images,
      status: "complete",
      createdAt: now,
    };
    const assistant: ThreadMessage = {
      simulated,
      id: crypto.randomUUID(),
      conversationId,
      role: "assistant",
      text: "",
      status: "pending",
      createdAt: now + 1,
    };
    await db.transaction("rw", db.aiMessages, db.aiConversations, async () => {
      await db.aiMessages.bulkAdd([userMessage, assistant]);
      await db.aiConversations.update(conversationId, {
        title:
          active?.title && active.title !== "新对话"
            ? active.title
            : title,
        ...(isChinese ? (topic
          ? { kind: "topic" as const, topicKey: topic, topicSummary: active?.topicSummary || title }
          : { kind: "free" as const }) : {}),
        subject,
        channel,
        updatedAt: now,
      });
    });
    restored.current = true;
    setActiveId(conversationId);
    setText("");
    setImages([]);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      let response: TutorReply;
      if (simulated) {
        const followUp = messages.some((item) => item.simulated);
        const canPreview = status?.tutorRuntime === "deepseek-harness" && !images.length && userMessage.text;
        const match = canPreview
          ? await previewCourse(subject, userMessage.text, mode === "专项训练", controller.signal)
          : null;
        if (!canPreview) await previewDelay(controller.signal);
        response = match?.text ? match : { text: previewReply(userMessage, mode, followUp) };
      } else {
        // Keep the mode instruction out of the saved question and demo turns out of real requests.
        const prompt = { ...userMessage, text: modes[mode] + "\n" + userMessage.text };
        response = await askAiTeacher(
          channel,
          subject,
          [...messages.filter((item) => !item.simulated), prompt],
          controller.signal,
        );
      }
      await db.aiMessages.update(assistant.id, {
        text: response.text,
        references: response.references,
        status: "complete",
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "AI 请求失败";
      await db.aiMessages.update(assistant.id, {
        text: message,
        status: "error",
      });
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      await db.aiConversations.update(conversationId, {
        updatedAt: Date.now(),
      });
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
  const conversationControls = (
    <>
      <Button disabled={sending} className="shrink-0" onClick={create}>
        + 新建对话
      </Button>
      <select
        aria-label="切换会话"
        className="min-h-11 min-w-0 flex-1 rounded-lg border p-2 text-base sm:text-sm"
        value={active?.id || ""}
        onChange={(event) => openConversation(event.target.value)}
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
  const attachments = images.length > 0 && (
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
  );
  const imagePicker = (
    <input
      ref={fileRef}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      className="hidden"
      onChange={(event) => {
        void addImages(event.currentTarget.files);
        event.currentTarget.value = "";
      }}
    />
  );
  const onQuestionKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      event.nativeEvent.keyCode !== 229
    ) {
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

  const tools = (
    <div className="ai-scene-tools">
      <button className="ai-pill" onClick={create} disabled={sending}>
        <Glyph name="plus" />新对话
      </button>
      <button
        className="ai-history"
        onClick={() => { setHistorySearch(""); setHistoryOpen(true); }}
        aria-haspopup="dialog"
        disabled={sending}
      >
        <Glyph name="history" />历史记录
      </button>
    </div>
  );

  const composer = (
    <div data-testid="ai-composer" className="ai-composer ai-start-box">
      {attachments}
      <textarea
        ref={inputRef}
        aria-label="给 AI 老师的问题"
        placeholder={showWelcome ? "输入问题，或粘贴一张题目截图…" : "继续提问…"}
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
        <button
          onClick={() => fileRef.current?.click()}
          disabled={sending}
          aria-label="上传题目图片"
          title="上传题目图片"
        >
          <Glyph name="picture" />
        </button>
        <ModePicker value={mode} onChange={setMode} />
        {sending ? (
          <button
            className="ai-submit"
            aria-label="停止"
            title="停止"
            onClick={() => requestRef.current?.abort()}
          >
            <span className="ai-stop" />
          </button>
        ) : (
          <button
            className="ai-submit"
            aria-label="发送"
            title="发送"
            onClick={send}
            disabled={!text.trim() && !images.length}
          >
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
          {composer}
          {error && <p className="ai-start-error" role="alert">{error}</p>}
          <div className="ai-shortcuts">
            <button className="ai-pill" onClick={() => fileRef.current?.click()} disabled={sending}>
              <Glyph name="camera" />拍题解答
            </button>
            <button className="ai-pill" onClick={() => fillPrompt(starters.explain)}>
              <Glyph name="book" />讲知识点
            </button>
            <button className="ai-pill" onClick={() => fillPrompt(starters.review)}>
              <Glyph name="wrong" />分析错题
            </button>
          </div>
        </div>
      </div>
    </section>
  );

  const renderChat = () => (
    <section className="ai-teacher-page ai-thread" aria-label="AI 老师辅导">
      {tools}
      <div
        ref={messageScrollRef}
        data-testid="ai-message-scroll"
        className="ai-message-scroll"
        role="log"
        aria-label="对话内容"
      >
        <div className="ai-thread-body">
          {messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "ai-question" : "ai-reply"}>
              {message.role === "assistant" && <span className="ai-avatar"><Spark /></span>}
              <div className="ai-turn" data-status={message.status}>
                {message.role === "assistant" && message.simulated && message.status === "complete" && (
                  <span className="ai-preview-label">{message.references?.length ? "课程示例 · 未调用模型" : "模拟回复"}</span>
                )}
                {message.images?.length ? (
                  <div className="ai-turn-images">
                    {message.images.map((image, index) => (
                      <img
                        key={index}
                        src={image}
                        alt={`题目附件 ${index + 1}`}
                        onLoad={scrollToLatest}
                      />
                    ))}
                  </div>
                ) : null}
                {message.status === "pending"
                  ? <span className="ai-typing" role="status" aria-label="正在回复"><i /><i /><i /></span>
                  : message.text}
                {message.references?.map((source) => (
                  <Link className="ai-lesson-link" key={source.lessonId} title={source.title}
                    to={'/lessons/' + encodeURIComponent(source.lessonId)}>
                    <Glyph name="book" />{source.topic}<span aria-hidden="true">→</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="ai-thread-footer">
        {error && <p className="ai-start-error" role="alert">{error}</p>}
        {composer}
      </div>
    </section>
  );
  return (
    <>
      <div className="ai-welcome" data-compact={shortViewport}>
        {showWelcome ? renderWelcome() : renderChat()}
      </div>
      {historyOpen && (
        <Dialog title="历史记录" onClose={() => setHistoryOpen(false)}>
          {isChinese && (
            <input type="search" aria-label="搜索语文对话" placeholder="搜索标题或专题"
              className="mb-3 w-full rounded-xl border border-slate-200 px-3 py-2"
              value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} />
          )}
          {historyRows.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">还没有对话记录</p>
          )}
          <ul className="divide-y divide-slate-100">
            {historyRows.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <button
                  className="min-w-0 flex-1 rounded-lg px-2 py-3 text-left hover:bg-slate-50"
                  onClick={() => {
                    openConversation(item.id);
                    setError("");
                    setHistoryOpen(false);
                  }}
                >
                  <span className="block truncate font-medium">{item.title}</span>
                  <time className="text-xs text-slate-500">
                    {isChinese && (item.kind === "topic" ? "专题对话 · " : "自由对话 · ")}
                    {new Date(item.updatedAt).toLocaleString("zh-CN")}
                  </time>
                </button>
                <button
                  className="p-2 text-sm text-slate-500 hover:text-rose-700"
                  aria-label={`删除对话：${item.title}`}
                  onClick={() => remove(item.id)}
                >
                  删除
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {settingsOpen && (
        <Dialog
          title="辅导设置"
          description="选择会话、学科和服务方式。"
          onClose={() => setSettingsOpen(false)}
          footer={<Button onClick={() => setSettingsOpen(false)}>完成</Button>}
        >
          <div data-testid="ai-settings-dialog" className="space-y-5">
            <section>
              <h2 className="mb-2 text-sm font-semibold">会话</h2>
              <div className="flex min-w-0 flex-wrap gap-2">
                {conversationControls}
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
              <p className="font-semibold">{readiness.title}</p>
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
    </>
  );
}
