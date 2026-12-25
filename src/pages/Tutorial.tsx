import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { APP_RELEASE } from '../data/appRelease'
import { markTutorialSeen } from '../utils/tutorial'
import { useUiReducedMotion } from '../utils/uiMotion'
import '../styles/tutorial.css'

interface TutorialStep {
  icon: string
  stage: string
  title: string
  desc: string
  points: string[]
  action: string
  to: { label: string; path: string }
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    icon: '01', stage: '准备', title: '先确认目标，再开始学习',
    desc: '从学习中心选择语文、高数或英语。语文提供文言文入门，整套真题目前只收录高数和英语。',
    points: [
      '先在志愿目标中核对招考类别，确认自己是否考高数；非高数轨道不能把本站当作完整备考方案。',
      '登录同一账号后，学习记录以服务器存档为准；不登录仅使用此设备的本地功能。',
      '到设置填写考试日期。先设一个能坚持的每日学习时段，不必第一天就刷整卷。',
    ],
    action: '今天先完成：登录账号 → 核对类别 → 设置考试日期。',
    to: { label: '核对我的目标', path: '/volunteer-goal' },
  },
  {
    icon: '课', stage: '理解', title: '用一节小课，找到学习方法',
    desc: '跟着学采用“看演示 → 做小练 → 独立作答 → 隔天复测”。看懂讲解，不等于已经会做。',
    points: [
      '当前共 4 节样板课：定义域、导数意义、英语句子主干、阅读证据定位；不是完整考纲或连续课表。',
      '零基础先看定义域与句子主干；导数样板需要函数、极限基础，不建议跳过前置知识。',
      '演示可播放、暂停、单步和拖动；完成独立练习后，按提示在之后的日期用新题复测。',
    ],
    action: '今天先完成：选一节适合基础的小课，做完它的课末练习。',
    to: { label: '进入互动课堂', path: '/lessons' },
  },
  {
    icon: '日', stage: '安排', title: '日常任务，设置一次就够',
    desc: '把背单词、做题、错题复习设成周期计划；临时的整卷模拟或补弱任务，仍可单独安排。',
    points: [
      '周期任务支持每天、工作日或自选周几，并设置起止日期；打开首页或计划页生成今天的待办，周视图可预览未来 90 天。',
      '完成、跳过本次或移除本次只影响这一天；已完成与已跳过的历史保留，不会替你完成明天的任务。',
      '编辑、暂停或结束从明日起影响待办；暂停后可恢复，不改写过去已完成记录。',
      '任务按打开网站时生成，不是服务器定时提醒，也不会补造离线期间的历史待办。',
    ],
    action: '试着安排：每日词汇 15 分钟 + 错题复习 10 分钟。',
    to: { label: '设置我的日常任务', path: '/planner' },
  },
  {
    icon: 'EN', stage: '英语', title: '词汇与句子，学完马上用',
    desc: '先理解单词在句子里的意思，再主动回忆；阅读题先找证据，避免只凭中文直觉选答案。',
    points: [
      '单词表可查释义、音标和例句，搜索并收藏重点词；再进入英语默写检验回忆。',
      '随机练习按需要选择题型组合，例如阅读与完形；练习题不是整套历年原卷。',
      '简答、翻译、写作等开放题需要对照参考答案或另行批改，不把主观自评当成准确自动评分。',
    ],
    action: '建议顺序：查 10 个重点词 → 默写 → 做一组阅读题。',
    to: { label: '打开单词表', path: '/vocabulary' },
  },
  {
    icon: '数', stage: '数学', title: '数学要留过程，不只填结论',
    desc: '先弄清条件和方法，再写步骤。看懂解析后，要换一道题独立验证，不能只记住这道题的答案。',
    points: [
      '随机练习按选择、填空、计算或综合题组合小型训练；薄弱知识点可以集中练。',
      '选择题选项作答；填空写结果；计算与综合题保留推导、关键公式和最终结论。',
      '键盘输入、正式画板或手写照片都是作答方式；AI 批改依赖接口可用性，也可能判断错误。',
    ],
    action: '今天选一个薄弱题型练一组，把“为什么错”记下来。',
    to: { label: '组合一组数学练习', path: '/practice?subject=math' },
  },
  {
    icon: '卷', stage: '检验', title: '在电脑上，完整做一场考试',
    desc: '原卷以 PDF 呈现，旁边完成答题。已发布评分档案的试卷可选择服务器参考评分，其他试卷仍自主核分。',
    points: [
      '英语：选择 / 匹配题点选，简答、翻译和作文键盘输入；2025 英语含 1—70 题与独立作文，其他年份先按原卷核对并调整答题卡题号 / 题型。',
      '数学：选择题点选，填空输入结果，计算 / 综合题默认键入公式与步骤，也可画板书写或上传照片；草稿不等于正式答案。',
      '服务器确认交卷后，选择题直接计分，主观题按已审核细则由学科 Agent 暂评；读取不清、缺细则或未配置模型待核验，不计零分，不显示虚假的整卷总分。原自主核分与自评成绩仍保留。',
    ],
    action: '服务器阅卷需要登录并在线开始，模型由后台统一配置，无需个人 Key；先检查能力范围和保存状态。',
    to: { label: '进入模拟考场', path: '/exam' },
  },
  {
    icon: '复', stage: '复盘', title: '错题不是收藏，要再次做对',
    desc: '先不看答案重新作答，再对照解析，按真实记忆情况给出反馈。用多次复习的变化检查查漏补缺效果。',
    points: [
      '练习中的错误会进入错题本，重要题也可以主动收录；先处理今天到期的题。',
      '回忆后选择“没想起来 / 有点模糊 / 基本掌握 / 很熟练”，系统据此调整后续复习时间。',
      '查看复习记录与掌握度变化，找反复出错的知识点；掌握度是学习参考，不等于真实考试分数。',
    ],
    action: '每次复盘至少记清一个错因：概念、方法、计算或读题。',
    to: { label: '开始今天的错题复习', path: '/wrongbook' },
  },
  {
    icon: 'AI', stage: '求助', title: '卡住时，让 AI 帮你拆一步',
    desc: '把题目和自己的思路一起发给 AI 老师，可以要求“只给提示”。先尝试，再问具体卡点。',
    points: [
      '官方 API 需要登录且管理员已配置；显示“未配置”时，不能假定官方辅导一定可用。',
      '个人 API 在设置填写接口、模型和 Key，先测试再保存；照片辅导还要求模型支持图片。',
      '个人 Key 只留在当前设备或浏览器会话，不进入云存档。AI 可能出错，答案仍需核对。',
    ],
    action: '试着提问：“我已经做到这里，下一步应该检查什么？”',
    to: { label: '向 AI 老师提问', path: '/ai-teacher' },
  },
  {
    icon: '存', stage: '保存', title: '学习结束，确认服务器已保存',
    desc: '正常学习不需要每天手动上传或下载。自动存档让换设备续学更简单，但必须等服务器真正确认。',
    points: [
      '侧边栏显示“已保存到服务器”后，再换设备；新设备登录同一账号自动读取服务器存档。',
      '断网时先暂存在此设备，联网后补存；仍有未保存内容时，不要清缓存或用新存档覆盖它。',
      '多设备冲突或旧设备存档，请到设置的存档中心处理；额外备份用于保险，不是日常同步步骤。',
      '遇到问题，在设置查看当前页面版本并复制脱敏版本摘要，方便管理员定位本次更新。',
    ],
    action: '准备好了：从一节课、一组练习和一个日常任务开始。',
    to: { label: '查看设置与存档状态', path: '/settings#cloud' },
  },
]

export default function Tutorial() {
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const [hasChangedStep, setHasChangedStep] = useState(false)
  const navigate = useNavigate()
  const reducedMotion = useUiReducedMotion()
  const stepRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  const total = TUTORIAL_STEPS.length
  const cur = TUTORIAL_STEPS[step]
  const last = step === total - 1

  const changeStep = useCallback((next: number, keyboard = false) => {
    const bounded = Math.max(0, Math.min(total - 1, next))
    if (bounded === step) return
    focusHeading.current = keyboard || !!stepRef.current?.contains(document.activeElement)
    setDirection(bounded > step ? 1 : -1)
    setHasChangedStep(true)
    setStep(bounded)
  }, [step, total])

  useEffect(() => {
    if (focusHeading.current) { headingRef.current?.focus({ preventScroll: true }); focusHeading.current = false }
  }, [step])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return
      const target = event.target
      if (target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable)) return
      if (event.key === 'ArrowRight') { event.preventDefault(); changeStep(step + 1, true) }
      if (event.key === 'ArrowLeft') { event.preventDefault(); changeStep(step - 1, true) }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [changeStep, step])

  const finish = () => { markTutorialSeen(); navigate('/') }

  return <div className="tutorial-page" data-tutorial-motion={reducedMotion ? 'reduced' : 'full'}>
    <div className="tutorial-card">
      <div data-testid="tutorial-progress" className="tutorial-progress" role="progressbar" aria-label="教程进度" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1}>
        <div className="tutorial-progress-fill" style={{ transform: `scaleX(${(step + 1) / total})` }} />
      </div>
      <div className="tutorial-header"><div><span className="tutorial-count">{step + 1} / {total} · 快速上手教程</span><span className="tutorial-version">{APP_RELEASE.release}</span></div><button type="button" onClick={finish} className="tutorial-skip">跳过教程 →</button></div>
      <section key={step} ref={stepRef} data-testid="tutorial-step" data-step={step + 1} data-step-transition={hasChangedStep ? 'true' : 'false'} aria-labelledby="tutorial-step-title" className={`tutorial-step ${direction < 0 ? 'tutorial-step-backward' : ''}`}>
        <div className="tutorial-title-row"><div className="tutorial-icon" aria-hidden="true">{cur.icon}</div><div className="min-w-0"><div className="tutorial-stage">{cur.stage} / LEARNING FLOW</div><h2 ref={headingRef} id="tutorial-step-title" tabIndex={-1}>{cur.title}</h2></div></div>
        <p className="tutorial-desc">{cur.desc}</p>
        <ul className="tutorial-points">{cur.points.map((point, index) => <li key={point}><span className="tutorial-point-number" aria-hidden="true">{index + 1}</span><span>{point}</span></li>)}</ul>
        <div className="tutorial-action"><span className="tutorial-action-label">试一小步</span><p>{cur.action}</p><Link to={cur.to.path} onClick={markTutorialSeen}>{cur.to.label}<span aria-hidden="true"> ↗</span></Link></div>
      </section>
      <div className="tutorial-motion-note">{reducedMotion ? <span>当前已减少动态，步骤静态切换。</span> : <span>支持键盘 ← → 切换步骤。</span>}<Link to="/settings#appearance">调整动态效果</Link></div>
      <div className="tutorial-footer">
        <button data-testid="tutorial-previous" type="button" onClick={() => changeStep(step - 1)} disabled={step === 0} className="tutorial-prev">← 上一步</button>
        <div className="tutorial-dots">{TUTORIAL_STEPS.map((item, index) => <button type="button" key={item.title} onClick={() => changeStep(index)} aria-label={`第 ${index + 1} 步`} aria-current={index === step ? 'step' : undefined} title={item.title}><span /></button>)}</div>
        <button data-testid="tutorial-next" type="button" onClick={last ? finish : () => changeStep(step + 1)} className="tutorial-next">{last ? '开始学习 →' : '下一步 →'}</button>
      </div>
    </div>
  </div>
}
