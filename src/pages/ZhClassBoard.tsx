import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./zhClassBoard.css";

type Choice = "A" | "B" | "C" | null;

const callouts: Record<number, string> = {
  0: "「何陋之有」的顺序和现代汉语一样吗？先选左栏答案，再往下看。",
  1: "先分清三个词：何陋＝宾语，之＝标志，有＝谓语。",
  2: "「之」在这里是宾语前置的标志，不译出，只负责把宾语「何陋」提到动词「有」前面。",
  3: "还原语序：宾语「何陋」放回「有」后 → 有何陋？译作「有什么简陋的呢？」。",
};

export default function ZhClassBoard() {
  const [choice, setChoice] = useState<Choice>(null);
  const [step, setStep] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    document.body.classList.add("zcb-fullscreen-open");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("zcb-fullscreen-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen]);

  const revealed = choice === "A";
  const feedback = choice === "A"
    ? "答对了：「何陋」是宾语，被提到了动词「有」前面。接着看板书，把语序还原。"
    : choice === "B"
      ? "再想一想：「之」只是宾语前置的标志，不是「有」的对象。"
      : choice === "C"
        ? "再想一想：「有」是谓语动词，哪个词才是它支配的对象？"
        : "点一下你的判断，随堂板书会跟着补全。";

  const choose = (value: Exclude<Choice, null>) => {
    setChoice(value);
    if (value === "A") setStep(current => Math.max(1, current));
  };

  const goStep = (next: number) => {
    if (next > 0 && choice !== "A") return;
    setStep(Math.max(1, Math.min(3, next)));
  };

  const resetBoard = () => {
    setChoice(null);
    setStep(0);
  };

  const speak = () => {
    if (speaking) return;
    setSpeaking(true);
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance("何陋之有？有什么简陋的呢？");
        utter.lang = "zh-CN";
        utter.rate = 0.86;
        utter.onend = () => setSpeaking(false);
        utter.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utter);
      }
    } catch {
      setSpeaking(false);
    }
    window.setTimeout(() => setSpeaking(false), 3600);
  };

  const content = (
    <>
      {fullscreen && <button type="button" className="zcb-backdrop" aria-label="退出全屏板书" onClick={() => setFullscreen(false)} />}
      <section className={`zh-class-board${fullscreen ? " is-fullscreen" : ""}`} data-step={step} data-revealed={revealed} aria-label="随堂板书">
        <header className="zcb-head">
          <div className="zcb-title">
            <span className="zcb-title-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="13" rx="2" />
                <path d="M8 21h8M12 17v4" />
              </svg>
            </span>
            <div>
              <h3>随堂板书</h3>
              <p>宾语前置 · 《陋室铭》</p>
            </div>
          </div>
          <div className="zcb-head-actions">
            <button type="button" className={`zcb-soft${bookmarked ? " is-active" : ""}`} onClick={() => setBookmarked(value => !value)} aria-pressed={bookmarked}>
              <svg viewBox="0 0 24 24" fill={bookmarked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3h12v18l-6-4-6 4V3Z" />
              </svg>
              <span>{bookmarked ? "已收藏" : "收藏板书"}</span>
            </button>
            <button type="button" className="zcb-icon" onClick={speak} aria-label="朗读板书" title="朗读板书">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9v6h4l5 4V5L8 9H4Z" />
                <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
              </svg>
            </button>
            <button type="button" className="zcb-icon" onClick={() => setFullscreen(value => !value)} aria-label={fullscreen ? "退出全屏" : "全屏查看板书"} title={fullscreen ? "退出全屏" : "全屏查看"}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {fullscreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />}
              </svg>
            </button>
          </div>
        </header>

        <div className="zcb-body">
          <div className="zcb-canvas">
            <div className="zcb-canvas-top">
              <span className="zcb-label">宾语前置</span>
              <span className="zcb-source">《陋室铭》</span>
            </div>

            <div className="zcb-sentence" aria-label="何陋之有">
              <span className="zcb-word is-object">何陋</span>
              <span className="zcb-word is-marker">之</span>
              <span className="zcb-word is-predicate">有</span>
              <span className="zcb-question-mark">？</span>
              <span className="zcb-sentence-note">
                <b>宾语</b>
                <i />
                <b>标志</b>
                <i />
                <b>谓语</b>
              </span>
            </div>

            <div className="zcb-choice-card">
              <p>哪个词是被提前的宾语？</p>
              <div className="zcb-choices" role="group" aria-label="选择被提前的宾语">
                {(["A", "B", "C"] as const).map((value, index) => {
                  const labels = ["何陋", "之", "有"];
                  const stateClass = choice === "A" && value === "A"
                    ? " is-correct"
                    : choice !== null && choice !== "A" && value === choice
                      ? " is-wrong"
                      : choice !== null && choice !== "A" && value === "A"
                        ? " is-dimmed"
                        : "";
                  return (
                    <button key={value} type="button" className={`zcb-choice${stateClass}`} onClick={() => choose(value)}>
                      <span className="zcb-choice-key">{value}</span>
                      <span>{labels[index]}</span>
                    </button>
                  );
                })}
              </div>
              <p className={`zcb-feedback${choice === "A" ? " is-ok" : choice === null ? " is-idle" : ""}`} role="status" aria-live="polite">{feedback}</p>
            </div>

            <div className="zcb-steps">
              <article className={`zcb-step${step >= 1 ? " is-shown" : ""}`}>
                <span className="zcb-step-no">1</span>
                <div>
                  <h4>找宾语</h4>
                  <p><b className="is-object">何陋</b> 是动词「有」支配的对象，本来应放在「有」后面。</p>
                </div>
              </article>
              <article className={`zcb-step${step >= 2 ? " is-shown" : ""}`}>
                <span className="zcb-step-no">2</span>
                <div>
                  <h4>辨标志</h4>
                  <p><b className="is-marker">之</b> 是宾语前置的标志，不译出，只负责把宾语提到动词前。</p>
                </div>
              </article>
              <article className={`zcb-step${step >= 3 ? " is-shown" : ""}`}>
                <span className="zcb-step-no">3</span>
                <div>
                  <h4>调语序</h4>
                  <p>宾语放回动词后：<b className="is-predicate">有</b> + <b className="is-object">何陋</b> → 有什么简陋的呢？</p>
                </div>
              </article>
            </div>

            <div className="zcb-formula" aria-hidden="true">
              <span><b>宾语 + 之 + 谓语</b> → 谓语 + 宾语</span>
              <em>「之」是标志，不译出</em>
            </div>

            <div className="zcb-callout" role="status" aria-live="polite">
              <span aria-hidden="true">?</span>
              <p>{callouts[step] || callouts[0]}</p>
            </div>
          </div>
        </div>

        <footer className="zcb-foot">
          <div className="zcb-step-tabs" role="tablist" aria-label="板书步骤">
            {["找宾语", "辨标志", "调语序"].map((label, index) => {
              const n = index + 1;
              const active = (step <= 1 ? 1 : step) === n;
              return (
                <button key={label} type="button" className={`zcb-step-tab${active ? " is-active" : ""}${n < (step <= 1 ? 1 : step) ? " is-done" : ""}`} onClick={() => goStep(n)}>
                  <span>{n}</span>{label}
                </button>
              );
            })}
          </div>
          <div className="zcb-pager">
            <button type="button" onClick={() => goStep(step - 1)} disabled={step <= 1} aria-label="上一步">‹</button>
            <button type="button" onClick={() => goStep(step + 1)} disabled={step === 0 || step >= 3} aria-label="下一步">›</button>
          </div>
          <button type="button" className="zcb-reset" onClick={resetBoard}>重看</button>
        </footer>
      </section>
    </>
  );
  return fullscreen ? createPortal(content, document.body) : content;
}
