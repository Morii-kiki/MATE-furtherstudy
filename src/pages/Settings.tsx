import { StageChoice } from '../components/FirstSteps'
import { useRef, useState, useEffect } from 'react'
import AccountSaveCenter from '../components/AccountSaveCenter'
import AppVersionInfo from '../components/AppVersionInfo'
import { applyUiMotionPreference, getUiMotionPreference, useUiReducedMotion, type UiMotionPreference } from '../utils/uiMotion'
import { collectLocalData, preserveRecovery, restoreLocalData, syncQuiet, isLoggedIn, synchronize, getSyncStatus } from '../utils/sync'
import { downloadBackup, validateBackup } from '../utils/backup'
import { useAppStore } from '../store/appStore'
import { Button, Card, Page, fieldClass, labelClass } from '../components/ui'
import { QUESTION_STATS } from '../data/questions'
import {
  clearUserAiConfig,
  fetchAiServiceStatus,
  getUserAiConfig,
  getUserAiKey,
  isUserAiKeyRemembered,
  normalizeUserAiBaseURL,
  setPreferredAiChannel,
  setUserAiConfig,
  setUserAiKey,
  testUserAiConnection,
} from '../utils/aiTeacher'

export default function Settings() {
  const settings = useAppStore((s) => s.settings)
  const setSetting = useAppStore((s) => s.setSetting)
  const resetAll = useAppStore((s) => s.resetAll)
  const [examDate, setExamDate] = useState(settings.examDate || '')
  const [planStart, setPlanStart] = useState(settings.planStart || '')
  const [nickname, setNickname] = useState(settings.nickname || '')
  const [goalMsg, setGoalMsg] = useState('')
  const [dataMsg, setDataMsg] = useState('')
  const [aiMsg, setAiMsg] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [motionPreference, setMotionPreference] = useState<UiMotionPreference>(getUiMotionPreference)
  const [motionSaving, setMotionSaving] = useState(false)
  const [motionMsg, setMotionMsg] = useState('')
  const reducedMotion = useUiReducedMotion()

  useEffect(() => {
    const stored = settings.uiMotionPreference
    setMotionPreference(stored === 'full' || stored === 'reduced' ? stored : 'system')
  }, [settings.uiMotionPreference])

  const saveMotionPreference = async (value: UiMotionPreference) => {
    if (motionSaving) return
    const previous = motionPreference
    setMotionSaving(true)
    setMotionPreference(value)
    applyUiMotionPreference(value)
    try {
      await setSetting('uiMotionPreference', value)
      setMotionMsg('显示偏好已更新；登录后将随账号存档同步')
    } catch {
      useAppStore.setState(state => ({ settings: { ...state.settings, uiMotionPreference: previous } }))
      setMotionPreference(previous)
      applyUiMotionPreference(previous)
      setMotionMsg('保存显示偏好失败，请检查存档状态后重试')
    } finally { setMotionSaving(false) }
  }

  const initialAi = getUserAiConfig()
  const [aiBaseURL, setAiBaseURL] = useState(initialAi.baseURL || '')
  const [aiModel, setAiModel] = useState(initialAi.model || '')
  const [aiKey, setAiKey] = useState(getUserAiKey())
  const [rememberAiKey, setRememberAiKey] = useState(() => isUserAiKeyRemembered() || !getUserAiKey())
  const [aiStatus, setAiStatus] = useState<{ officialAvailable: boolean; officialProviders: number; userGatewayAvailable: boolean } | null>(null)
  const [aiTest, setAiTest] = useState('')
  const [aiTesting, setAiTesting] = useState(false)

  useEffect(() => {
    fetchAiServiceStatus()
      .then(setAiStatus)
      .catch(() => setAiStatus(null))
  }, [])

  const validatedAiDraft = () => {
    const baseURL = normalizeUserAiBaseURL(aiBaseURL)
    const model = aiModel.trim()
    const apiKey = aiKey.trim()
    if (!model) throw new Error('请填写模型名称')
    if (!apiKey) throw new Error('请填写 API Key')
    return { baseURL, model, apiKey }
  }

  const saveAi = () => {
    try {
      const draft = validatedAiDraft()
      setUserAiConfig({ baseURL: draft.baseURL, model: draft.model })
      setUserAiKey(draft.apiKey, rememberAiKey)
      setPreferredAiChannel('user')
      setAiBaseURL(draft.baseURL)
      setAiModel(draft.model)
      setAiMsg(rememberAiKey ? '用户 API 已保存到当前浏览器，AI 老师将优先使用它' : '用户 API 已保存到本次浏览器会话')
    } catch (error) { setAiMsg('保存失败：' + (error as Error).message) }
    setTimeout(() => setAiMsg(''), 3500)
  }

  const testAi = async () => {
    if (aiTesting) return
    setAiTesting(true)
    setAiTest('正在通过本站安全中转测试连接…')
    try {
      const draft = validatedAiDraft()
      const result = await testUserAiConnection({ baseURL: draft.baseURL, model: draft.model }, draft.apiKey)
      setAiTest(`连接成功 · ${result.latencyMs} ms；现在可以保存并进入 AI 老师对话`)
    } catch (error) { setAiTest('连接失败：' + (error as Error).message) }
    finally { setAiTesting(false) }
  }

  const clearAi = () => {
    clearUserAiConfig()
    setAiBaseURL('')
    setAiModel('')
    setAiKey('')
    setRememberAiKey(true)
    setPreferredAiChannel('official')
    setAiTest('')
    setAiMsg('当前浏览器中的用户 API 配置已清除')
    setTimeout(() => setAiMsg(''), 3000)
  }

  const save = async () => {
    await setSetting('examDate', examDate)
    await setSetting('planStart', planStart)
    await setSetting('nickname', nickname.trim())
    setGoalMsg('个人与考试设置已保存')
    setTimeout(() => setGoalMsg(''), 2500)
  }

  const exportData = async () => {
    downloadBackup(await collectLocalData())
    setDataMsg('完整备份已导出')
  }
  const importData = async (file: File) => {
    try {
      if (file.size > 64 * 1024 * 1024) throw new Error('备份大于 64 MiB，请联系管理员分批恢复')
      const data = validateBackup(JSON.parse(await file.text()))
      if (!confirm('将完整恢复此备份（不按编号合并）。当前记录会先保留为恢复副本，确认继续？')) return
      const local = await collectLocalData()
      await preserveRecovery(local, '备份恢复前')
      await restoreLocalData(data, local)
      syncQuiet()
      setDataMsg('完整恢复成功；原记录可在存档中心导出，正在保存到服务器')
    } catch (e) { setDataMsg('导入失败：' + (e as Error).message) }
  }

  const reset = async () => {
    if (!confirmReset) {
      setConfirmReset(true)
      setDataMsg('仅清除此设备缓存；服务器存档不会删除，下次会重新读取。请先确认全部变更已保存。')
      return
    }
    if (isLoggedIn()) {
      await synchronize()
      if (getSyncStatus().phase !== 'saved') { setDataMsg('服务器尚未确认保存，已阻止清理缓存。请先处理同步问题。'); return }
    }
    await resetAll()
  }

  return (
    <Page width="wide" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
        <StageChoice/><button className="font-semibold text-blue-600" onClick={()=>window.dispatchEvent(new Event('academy:guide'))}>重看首次引导 →</button>
      </div>
      <div className="min-w-0 space-y-6">

      <AppVersionInfo motion={`${motionPreference} / ${reducedMotion ? '减少动态' : '完整动效'}`} />

      <Card title="显示与动态效果" className="scroll-mt-8" bodyClassName="space-y-3"><div id="appearance" className="h-0" />
        <div>
          <label htmlFor="ui-motion-preference" className={labelClass}>界面动效</label>
          <select id="ui-motion-preference" value={motionPreference} disabled={motionSaving} onChange={event => void saveMotionPreference(event.target.value as UiMotionPreference)} className={fieldClass}>
            <option value="system">跟随系统（默认）</option>
            <option value="full">完整动效（主动开启）</option>
            <option value="reduced">减少动态效果</option>
          </select>
        </div>
        <p data-testid="ui-motion-status" role="status" className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">{motionPreference === 'system'
          ? reducedMotion ? '当前系统或浏览器要求减少动态效果，页面和教程会直接切换。这不是动画故障；如你希望观看过渡，可主动选择“完整动效”。' : '当前跟随系统：已启用轻量页面与教程过渡；系统开启减少动态效果后会自动静态显示。'
          : motionPreference === 'reduced' ? '已选择减少动态效果：界面和教程静态切换，不影响学习内容、计时或存档。' : '已主动开启完整动效：使用短暂淡入与位移，不添加循环背景动画。若感到不适，可随时改回跟随系统或减少动态效果。'}</p>
        <p className="text-xs leading-5 text-slate-500">此设置控制界面过渡。课程中的教学演示仍由播放、暂停和单步按钮控制，不会因选择完整动效而自行播放。</p>
        {motionMsg && <p role="status" className="text-xs text-slate-600">{motionMsg}</p>}
      </Card>

      <Card title="个人与考试设置" className="scroll-mt-8" bodyClassName="space-y-4" padding="default"><div id="goals" className="h-0" />
        <div className="space-y-4">
          <div>
            <label htmlFor="nickname" className={labelClass}>昵称</label>
            <input id="nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="给自己起个名字" className={fieldClass} />
          </div>
          <div className="grid grid-cols-2 gap-4"><div><label htmlFor="exam-date" className={labelClass}>考试日期</label><input id="exam-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className={fieldClass} /></div><div><label htmlFor="plan-start" className={labelClass}>开始备考日期</label><input id="plan-start" type="date" value={planStart} onChange={(e) => setPlanStart(e.target.value)} className={fieldClass} /></div></div>
          <div className="flex items-center justify-end gap-3"><span className="text-sm text-emerald-600">{goalMsg}</span><Button onClick={save}>保存设置</Button></div>
        </div>
      </Card>

      <Card title="题库信息" className="scroll-mt-8"><div id="question-bank" className="h-0" />
        <div className="space-y-2 text-sm leading-6 text-slate-600">
          <div className="break-words">📖 英语题库：<span className="font-semibold">{QUESTION_STATS.english}</span> 题（按浙江专升本 8 类题型整理）</div>
          <div className="break-words">📐 数学题库：<span className="font-semibold">{QUESTION_STATS.math}</span> 题（按选择、填空、计算、综合分类）</div>
          <div className="break-words">🧾 来源构成：<span className="font-semibold">{QUESTION_STATS.historical}</span> 道原卷核验真题 · {QUESTION_STATS.simulation} 道原创模拟 · {QUESTION_STATS.thirdParty} 道公开练习</div>
        </div>
      </Card>

      <Card title="AI 老师与批改服务" className="scroll-mt-8"><div id="ai" className="h-0" />
        <p className="mb-4 text-sm leading-6 text-slate-500">
          AI 老师支持官方 API 与用户自己的 OpenAI Chat Completions 兼容 API。个人请求通过本站 HTTPS 安全中转以避免跨域，Key 不写入服务器文件、不进入云存档，也不会出现在服务日志中。
        </p>
        {aiStatus && (
          <div className="mb-3 break-words text-xs leading-5 text-slate-400">
            官方 API：{aiStatus.officialAvailable ? <span className="text-emerald-600">已配置（{aiStatus.officialProviders} 个后台接口）</span> : <span className="text-amber-600">后台尚未配置</span>} · 个人 API 中转：{aiStatus.userGatewayAvailable ? <span className="text-emerald-600">已启用</span> : <span className="text-amber-600">不可用</span>} · 使用官方 API 需登录
          </div>
        )}
        <div className="space-y-3">
          <div>
            <label htmlFor="ai-base" className={labelClass}>接口地址 baseURL</label>
            <input
              id="ai-base"
              value={aiBaseURL}
              onChange={(e) => setAiBaseURL(e.target.value)}
              placeholder="如 https://open.bigmodel.cn/api/paas/v1"
              className={`${fieldClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="ai-model" className={labelClass}>模型名称</label>
            <input
              id="ai-model"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              placeholder="如 glm-4v-flash / qwen-vl-plus"
              className={`${fieldClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="ai-key" className={`${labelClass} flex flex-wrap items-center gap-x-1`}>
              <span>用户 API Key</span><span className="text-slate-400">（只保存在当前浏览器）</span>
            </label>
            <input
              type="password"
              id="ai-key"
              value={aiKey}
              onChange={(e) => setAiKey(e.target.value)}
              placeholder="sk-..."
              className={`${fieldClass} font-mono`}
            />
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <input type="checkbox" checked={rememberAiKey} onChange={(event) => setRememberAiKey(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span><span className="font-medium text-slate-800">记住在本设备</span><span className="mt-1 block text-xs leading-5 text-slate-500">推荐私人设备使用；公共电脑请取消勾选，关闭浏览器后 Key 会自动清除。</span></span>
          </label>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={saveAi}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-500"
            >
              保存配置
            </button>
            <button
              onClick={testAi}
              disabled={aiTesting}
              className="px-5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"
            >
              {aiTesting ? '测试中…' : '测试连接'}
            </button>
            {(aiBaseURL || aiModel || aiKey) && <button onClick={clearAi} className="px-3 py-2.5 text-sm text-slate-400 hover:text-rose-600">清除配置</button>}
          </div>
          {aiTest && <div className={`break-words text-sm leading-6 ${aiTest.startsWith('连接成功') ? 'text-emerald-600' : aiTest.startsWith('正在') ? 'text-slate-500' : 'text-rose-600'}`}>{aiTest}</div>}
          {aiMsg && <div className={`break-words text-sm leading-6 ${aiMsg.startsWith('保存失败') ? 'text-rose-600' : 'text-emerald-600'}`}>{aiMsg}</div>}
        </div>
      </Card>

      <AccountSaveCenter />
      <Card title="数据与备份" className="scroll-mt-8"><div id="data" className="h-0" />
        <div className="space-y-3">
          <p className="text-sm text-slate-500">登录账号后，学习记录、数学照片、画板和 AI 会话会自动保存到服务器。完整备份用于额外保险或主动恢复，不是日常换设备的必要步骤。</p>
          <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-blue-800"><span className="font-semibold">故障与题目反馈：</span>程序崩溃或本站接口出现服务器错误时，会提交脱敏错误摘要、页面路径和浏览器类型；登录状态下会关联账号名。主动点击“题目报错”时，只提交题目 ID、所选问题类型和你主动填写的说明。系统不会自动提交答题内容、请求正文、Cookie、密码或 API Key。</div>
          <div className="flex gap-3">
            <button onClick={exportData} className="px-5 py-2.5 rounded-xl bg-slate-800 text-white text-sm hover:bg-slate-700">⬇️ 导出备份</button>
            <button onClick={() => fileRef.current?.click()} className="px-5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm hover:bg-slate-50">⬆️ 导入备份</button>
            <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
          </div>
          {dataMsg && <div className="text-sm text-slate-500">{dataMsg}</div>}
        </div>
      </Card>

      <Card title="危险操作" variant="danger" className="scroll-mt-8"><div id="danger" className="h-0" />
        <button onClick={reset} className={`px-5 py-2.5 rounded-xl text-sm text-white ${confirmReset ? 'bg-rose-600 hover:bg-rose-500' : 'bg-rose-400 hover:bg-rose-500'}`}>
          {confirmReset ? '⚠️ 确认清除此设备缓存' : '🗑️ 清除此设备缓存'}
        </button>
      </Card>

      </div>
    </Page>
  )
}
