import type { AiChannel, AiSubject } from "../db/types";

/** 语文 AI 老师对话类型：决定开场问候、快捷提问与教学提示。 */
export const ZH_DIALOG_TYPES = [
  { key: "free", label: "自由提问", hint: "任意语文问题", prompt: "请用语文辅导方式回答，先理清题意，再给出思路与依据。" },
  { key: "choice", label: "选择题", hint: "逐项排除、定位原文依据", prompt: "请用语文选择题辅导方式回答，逐项排除并指出原文依据，先给思路再核对答案。" },
  { key: "poem", label: "诗歌理解", hint: "意象、情感、手法与鉴赏", prompt: "请用诗歌鉴赏辅导方式回答，从意象、情感、表现手法与语言特色逐步分析。" },
  { key: "reading", label: "现代文阅读", hint: "主旨、结构、词句赏析", prompt: "请用现代文阅读辅导方式回答，按主旨、结构作用和词句赏析分层拆解。" },
  { key: "classical", label: "文言文", hint: "实词虚词、句式与翻译", prompt: "请用文言文辅导方式回答，逐字讲清实词虚词与句式，翻译时标出采分点。" },
  { key: "language", label: "语言文字运用", hint: "成语、病句、语病与衔接", prompt: "请用语言文字运用辅导方式回答，先指出问题所在，再说明修改依据。" },
  { key: "fill", label: "填空 / 简答", hint: "要点归纳与规范作答", prompt: "请用语文填空与简答题辅导方式回答，归纳答题要点并示范规范表述。" },
  { key: "essay", label: "作文指导", hint: "立意、结构、素材与修改", prompt: "请用作文辅导方式回答，从立意、结构、素材与语言表达给出可操作建议。" },
] as const;

export type ZhDialogType = (typeof ZH_DIALOG_TYPES)[number]["key"];
export const zhDialogTypeLabel = (key: string) =>
  ZH_DIALOG_TYPES.find(item => item.key === key)?.label || "自由提问";
export const zhDialogTypePrompt = (key: string) =>
  ZH_DIALOG_TYPES.find(item => item.key === key)?.prompt || ZH_DIALOG_TYPES[0].prompt;

/** 每种对话开场由 AI 老师先打招呼，内容与对话类型一一对应。 */
export const ZH_GREETINGS: Record<ZhDialogType, string> = {
  free: "你好，有什么想要问的吗？可以把诗句、文言句或作文题目发给我，也可以上传题目图片。",
  choice: "你好，选择题我们一步步来。把题目或选项发给我，我会带你逐项排除、定位原文依据，先给思路再核对答案。",
  poem: "你好，我们一起读诗歌。把诗句或整首作品发给我，我从意象、情感、表现手法和鉴赏角度带你分析。",
  reading: "你好，现代文阅读按主旨、结构和词句赏析一步步拆。把文章片段或题目发给我吧。",
  classical: "你好，文言文里实词、虚词、句式或翻译拿不准，直接把原句发给我，我会逐字讲清并标出采分点。",
  language: "你好，成语、病句、语病与语言衔接都可以问我。把原句发来，我先帮你找问题在哪。",
  fill: "你好，填空和简答题我会帮你归纳要点、规范表述。把题目或你的作答发给我吧。",
  essay: "你好，作文我们先从立意、结构和素材聊起。把题目或草稿发给我，我帮你一起打磨。",
};

export const ZH_QUICK_PROMPTS: Record<ZhDialogType, string[]> = {
  free: ["这句古文怎么断句？", "解释这个文言实词和用法", "翻译这句话并标出采分点", "分析表现手法与作文立意", "只给提示，先别公布答案"],
  choice: ["帮我逐项排除这道选择题", "这题的原文依据在哪里？", "这个选项错在什么地方？", "只给提示，先别公布答案"],
  poem: ["分析这首诗的意象和情感", "这首用了什么表现手法？", "帮我赏析这句诗", "只给提示，先别公布答案"],
  reading: ["这段文章的主旨是什么？", "分析这一段的结构作用", "赏析这句话的表达效果", "只给提示，先别公布答案"],
  classical: ["这句古文怎么断句？", "解释这个文言实词和用法", "翻译这句话并标出采分点", "这个虚词有哪几种用法？"],
  language: ["这个成语用得对吗？", "帮我修改这个病句", "这几句怎么衔接最自然？", "只给提示，先别公布答案"],
  fill: ["帮我归纳这道题的答题要点", "这句话怎么填更规范？", "对照我的答案指出遗漏", "只给提示，先别公布答案"],
  essay: ["帮我看看这个作文立意", "给我一个清晰的写作提纲", "这段论证怎么修改更好？", "给我几个可用素材"],
};

export const ZH_AI_MEMORY_KEY = "mate-zh-ai-memory-v1";
export type ZhAiMemory = {
  activeId: string;
  text: string;
  scrollTop: number;
  subject: AiSubject;
  channel: AiChannel;
  dialogType?: ZhDialogType;
  typesHidden?: boolean;
  treeMode?: boolean;
  answerYear?: number | null;
  useAnswer?: boolean;
};

export const loadZhAiMemory = (): ZhAiMemory | null => {
  try {
    const raw = localStorage.getItem(ZH_AI_MEMORY_KEY);
    return raw ? (JSON.parse(raw) as ZhAiMemory) : null;
  } catch {
    return null;
  }
};

export const saveZhAiMemory = (patch: Partial<ZhAiMemory>) => {
  try {
    const prev = loadZhAiMemory() || {
      activeId: "", text: "", scrollTop: 0, subject: "auto" as AiSubject, channel: "official" as AiChannel,
    };
    localStorage.setItem(ZH_AI_MEMORY_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    /* storage unavailable */
  }
};
