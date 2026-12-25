import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { selectedCourse, labels } from "../utils/courses";
import { Link, useLocation } from "react-router-dom";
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
  const scope=selectedCourse(useLocation().search)
  const saved = useLiveQuery(
    () => db.aiConversations.orderBy("updatedAt").reverse().toArray(),
    [],
    [],
  );
  const conversations = scope ? saved.filter(x=>x.subject===scope) : saved
  const [activeId, setActiveId] = useState("");
  const active =
    conversations.find((item) => item.id === activeId) || conversations[0];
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
  const messages = queriedMessages ?? [];
  const [subject, setSubject] = useState<AiSubject>(scope || "auto");
  const [channel, setChannel] = useState<AiChannel>(() =>
    getPreferredAiChannel(),
  );
  const [text, setText] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [serviceStatus, setServiceStatus] = useState<AiServiceStatus | null>(
    null,
  );
  const [serviceError, setServiceError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const shortViewport = useAdaptiveViewport().height < 500;
  const fileRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);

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
  useEffect(() => {
    const pane = messageScrollRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [active?.id, messages.length]);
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

  const create = async () =>
    setActiveId(await newConversation(subject, channel));
  const remove = async (id: string) => {
    if (sending || !confirm("确认删除这段对话及图片？")) return;
    await db.transaction("rw", db.aiConversations, db.aiMessages, async () => {
      await db.aiMessages.where("conversationId").equals(id).delete();
      await db.aiConversations.delete(id);
    });
    if (activeId === id) setActiveId("");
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
      setError(`${readiness.title}：${readiness.detail}`);
      return;
    }
    setSending(true);
    setError("");
    let conversationId = active?.id;
    if (!conversationId)
      conversationId = await newConversation(subject, channel);
    const now = Date.now();
    const userMessage: AiMessage = {
      id: crypto.randomUUID(),
      conversationId,
      role: "user",
      text: text.trim(),
      images,
      status: "complete",
      createdAt: now,
    };
    const assistant: AiMessage = {
      id: crypto.randomUUID(),
      conversationId,
      role: "assistant",
      text: "",
      status: "pending",
      createdAt: now + 1,
    };
    const prior = conversationId === active?.id ? messages : [];
    await db.transaction("rw", db.aiMessages, db.aiConversations, async () => {
      await db.aiMessages.bulkAdd([userMessage, assistant]);
      await db.aiConversations.update(conversationId, {
        title:
          active?.title && active.title !== "新对话"
            ? active.title
            : (userMessage.text || "图片题目").slice(0, 28),
        subject,
        channel,
        updatedAt: now,
      });
    });
    setActiveId(conversationId);
    setText("");
    setImages([]);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const response = await askAiTeacher(
        channel,
        subject,
        [...prior, userMessage],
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
  return (
    <div className="ai-teacher-page grid h-full min-h-0 min-w-0 grid-cols-1 bg-white xl:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="ai-conversations-sidebar hidden min-h-0 flex-col border-r border-slate-200 bg-slate-50/80 xl:flex">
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
              <button
                aria-label="删除对话"
                onClick={() => remove(conversation.id)}
                className="mr-2 rounded px-2 py-1 text-xs text-slate-300 opacity-0 hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
              >
                删除
              </button>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200 p-4 text-xs leading-5 text-slate-400">
          登录后，对话和图片自动保存到服务器；未登录仅此设备。
          <Link to="/settings#ai" className="ml-1 text-blue-600">
            API 设置
          </Link>
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-col bg-canvas">
        {!shortViewport && (
          <div className="ai-conversation-switcher flex shrink-0 gap-2 border-b bg-white px-3 py-2 xl:hidden">
            {conversationControls}
          </div>
        )}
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
                {tutoringControls}
              </div>
            )}
          </div>
        </header>
        <div
          className={`ai-service-status mx-4 mt-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5 text-xs sm:mx-6 ${statusTone}`}
          role="status"
        >
          <span className="font-semibold">● {readiness.title}</span>
          {!shortViewport && (
            <span className="ai-service-detail opacity-80">
              {readiness.detail}
            </span>
          )}
          {serviceActions}
        </div>
        <div
          ref={messageScrollRef}
          data-testid="ai-message-scroll"
          className="ai-message-scroll @container min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-8 sm:py-6"
        >
          <div className="mx-auto max-w-[860px] space-y-6">
            {messages.length === 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 @min-[640px]:p-8">
                <h2 className="mt-2 text-xl font-bold text-slate-950 @min-[640px]:text-2xl">
                  这道题哪里没看懂？
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  输入问题，或上传题目和解题过程。
                </p>
                <div className="mt-5 grid gap-3 @min-[640px]:grid-cols-3">
                  {[
                    scope==='chinese'?'这句古文怎么断句？':scope==='english'?'帮我分析这个长句':'分析这道题的考点',
                    scope==='chinese'?'解释这个文言实词':scope==='math'?'检查我的推导过程':'帮我修改英语作文',
                    "只给提示，先别公布答案",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => setText(prompt)}
                      className="min-h-11 rounded-xl border border-slate-200 p-3 text-left text-sm text-slate-600 hover:border-blue-300 hover:bg-blue-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`min-w-0 max-w-[94%] rounded-2xl px-4 py-3 text-sm leading-7 @min-[640px]:max-w-[82%] @min-[640px]:px-5 @min-[640px]:py-4 ${message.role === "user" ? "bg-blue-600 text-white" : message.status === "error" ? "border border-rose-200 bg-rose-50 text-rose-700" : "border border-slate-200 bg-white text-slate-700 shadow-sm"}`}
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
              </div>
            ))}
          </div>
        </div>
        <div
          data-testid="ai-composer"
          className="ai-composer shrink-0 border-t border-slate-200 bg-white px-3 py-3 sm:px-8"
        >
          <div className="mx-auto max-w-[860px]">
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
            {error && (
              <p
                className={`mt-2 text-xs text-rose-600 ${shortViewport ? "max-h-12 overflow-y-auto" : ""}`}
              >
                {error}
              </p>
            )}
            <p className="ai-composer-note mt-2 text-center text-[11px] text-slate-400">
              每次请求保留最近 3 张图片，较早图片不再发送，需要时请重新附图。AI
              可能出错，请核对。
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
    </div>
  );
}
