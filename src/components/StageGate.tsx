import { useAppStore, type HomeStage } from '../store/appStore'

export default function StageGate() {
  const setHomeStage = useAppStore((state) => state.setHomeStage)
  const choose = (stage: HomeStage) => setHomeStage(stage)

  return <div className="home-portal home-portal--gate">
    <p className="hp-gate-brand">MATE<span>·</span>升本</p>
    <section className="hp-question-card" aria-labelledby="hp-question-title">
      <span className="hp-question-kicker"><span className="hp-question-dot" aria-hidden="true" />开始之前</span>
      <h1 id="hp-question-title" className="hp-question-title">你现在是大一、大二还是大三的学生？</h1>
      <p className="hp-question-note">先确认你的阶段，首页会按对应的学习模块自动分区。</p>
      <div className="hp-question-options">
        <button type="button" className="hp-option" onClick={() => choose('basic')}>
          <span className="hp-option-title">大一 / 大二</span>
          <span className="hp-option-note">每日学习任务 + 学习中心</span>
        </button>
        <button type="button" className="hp-option" onClick={() => choose('junior')}>
          <span className="hp-option-title">大三</span>
          <span className="hp-option-note">每日学习任务 + 倒数日 + 志愿填报</span>
        </button>
      </div>
      <p className="hp-question-foot">选择后即可进入；之后可以在首页切换年级。</p>
    </section>
  </div>
}
