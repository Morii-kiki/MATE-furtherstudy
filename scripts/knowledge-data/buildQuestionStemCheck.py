# -*- coding: utf-8 -*-
"""题库题面校验：把 server/question-seed.json 里英语 2025 真题 71 条题面，
与本机旧目录 2025 英语卷 PDF 的文本层逐条比对，输出 mapping/题库题面校验.csv。

只读不写题库，只产出清单。比对口径：
  1. 卷面文本层按题号行切段（1. / 2. ... / 71 写作段落标为 writing.）
  2. 归一化（小写、去空白、去标点、统一引号、Al→AI）后，
     在段内用 1~3 行的滑动窗口与题库题面做相似度，取最高窗口
  3. 分档：一致 / 标点空白差异 / 字符级噪声 / 部分缺漏或改写 / 明显不符
  4. 另对已知文本层缺陷（空格切断、Al 误识、引号多空格、数字误识）定点标注
用法：D:\\python\\python.exe scripts\\knowledge-data\\buildQuestionStemCheck.py
"""
import csv
import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "server" / "question-seed.json"
PAPER_TXT = ROOT / "tmp" / "en2025-paper.txt"
OUT = ROOT / "docs" / "knowledge-data" / "mapping" / "题库题面校验.csv"

sys.stdout.reconfigure(encoding="utf-8")


def norm(s: str) -> str:
    s = s.lower()
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    s = re.sub(r"\bal\b", "ai", s)          # OCR 把 AI 读成 Al
    s = re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", s)
    return s


def parse_paper(text: str):
    """返回 {题号: [段落, ...]}；写作段以 writing. 开头，记为 71。"""
    marks = []
    for m in re.finditer(r"(?m)^\s*(\d{1,2})\s*[.、]\s*", text):
        marks.append((int(m.group(1)), m.start()))
    for m in re.finditer(r"(?m)^\s*writing\s*[.、]\s*", text):
        marks.append((71, m.start()))
    marks.sort(key=lambda x: x[1])
    blocks = {}
    for i, (num, pos) in enumerate(marks):
        end = marks[i + 1][1] if i + 1 < len(marks) else len(text)
        blocks.setdefault(num, []).append(text[pos:end].strip())
    return blocks


def stem_of_block(seg: str) -> str:
    """取段落里的题面部分：切到第一个选项行（A./B. …）之前，去掉行首题号。"""
    keep = []
    for line in seg.split("\n"):
        if line.strip() and re.match(r"^\s*[A-O]\s*[.、]", line):
            break
        keep.append(line)
    text = "\n".join(keep).strip()
    text = re.sub(r"^\s*(\d{1,2}|writing)\s*[.、]\s*", "", text, flags=re.I)
    return text.strip()


def best_window(seg: str, stem: str):
    """题面在段首，用 1~3 行前缀与题库题面比对，返回 (相似度, 前缀文本)。"""
    stem_part = stem_of_block(seg)
    lines = [l for l in stem_part.split("\n") if l.strip()]
    if not lines:
        return 0.0, ""
    target = norm(stem)
    best = (0.0, lines[0])
    for size in (1, 2, 3, 4):
        win = " ".join(lines[:size])
        r = SequenceMatcher(None, target, norm(win)).ratio()
        if r > best[0]:
            best = (r, win)
    return best


BLANK_TAIL = re.compile(
    r"\b(to|for|who|that|is|are|was|were|be|with|in|on|at|of|about|like|as|and|or|it|this|which|what)\s+\.$",
    re.I)


def artifacts(stem: str, seg: str):
    """对已知的文本层缺陷做定点标注（看卷面原样，不看归一化结果）。"""
    flags = []
    blob = seg + " " + stem
    if re.search(r"\bAl\b", blob):
        flags.append("Al/AI 误识（l 与 I）")
    if re.search(r"\b(?:i\s+s|s\s+i|l\s+i|i\s+l)\b", blob):
        flags.append("单词被空格切断（如 i s）")
    if re.search(r"Chat\s+GPT", blob):
        flags.append("专名内多空格（Chat GPT）")
    if re.search(r"(?<![\w])[\"']\s+\w", blob):
        flags.append("引号内侧多空格")
    if re.search(r"Pars?\.\s*I\b", blob):
        flags.append("数字 1 误识为 I（Pars. I）")
    if re.search(r"\d\.\s+\d", blob):
        flags.append("小数被空格拆开（4. 8）")
    if re.search(r"[A-Za-z0-9]\s+[.?!]", blob):
        flags.append("标点前多空格")
    if BLANK_TAIL.search(stem.strip()):
        flags.append("空位下划线丢失（题干直接以句号收尾）")
    # 引号配对：先剔掉所有格 's / s'，再看单双引号是否成对
    t = re.sub(r"(?<=[A-Za-z])'s\b", "", stem)
    t = re.sub(r"(?<=s)'(?=\W|$)", "", t)
    if t.count("'") % 2 == 1 or t.count('"') % 2 == 1:
        flags.append("引号不配对")
    return "；".join(dict.fromkeys(flags))


def tier(ratio: float):
    if ratio >= 0.995:
        return "一致"
    if ratio >= 0.95:
        return "标点/空白差异"
    if ratio >= 0.85:
        return "字符级噪声"
    if ratio >= 0.60:
        return "部分缺漏或改写"
    return "明显不符"


ADVICE = {
    "一致": "题库题面与卷面逐字一致，无需处理",
    "一致（卷面文本层自身有噪声）": "题库忠实照抄了文本层，但文本层本身有 OCR 缺陷，需翻原卷图片修正题干",
    "标点/空白差异": "仅标点或空格不同，题库版可保留",
    "字符级噪声": "字符级噪声（误识/断字），建议对照原卷图片修正题干",
    "部分缺漏或改写": "题面有缺漏或改写，须对照原卷图片人工重录",
    "明显不符": "段落与题库题面差异过大，需确认是否取错段落或题干被改写",
    "卷面未找到": "文本层里没有对应题号段，需翻原卷图片补录",
}


def main():
    seed = json.loads(SEED.read_text(encoding="utf-8"))
    qs = seed["questions"] if isinstance(seed, dict) else seed
    en = [q for q in qs if q.get("subject") == "english" and q.get("source") == "historical"]

    def qno(q):
        raw = str(q.get("sourceQuestionNo") or "").strip()
        m = re.search(r"\d+", raw)
        return int(m.group(0)) if m else 71   # writing → 卷末 71

    en.sort(key=qno)
    blocks = parse_paper(PAPER_TXT.read_text(encoding="utf-8"))

    rows = []
    for i, q in enumerate(en, 1):
        no = qno(q)
        stem = (q.get("question") or "").strip()
        cands = blocks.get(no, [])
        if not cands:
            seg, ratio = "", 0.0
        else:
            ratio, seg = max((best_window(c, stem) for c in cands), key=lambda x: x[0])
        t = tier(ratio) if seg else "卷面未找到"
        flags = artifacts(stem, seg) if seg else ""
        if t == "一致" and flags:
            t = "一致（卷面文本层自身有噪声）"
        rows.append({
            "序号": i,
            "原卷题号": no,
            "题目ID": q["id"],
            "题型": q.get("type", ""),
            "题库题面": stem,
            "卷面文本层窗口": seg[:220],
            "归一化相似度": f"{ratio:.3f}" if seg else "",
            "差异类型": t,
            "缺陷标注": flags,
            "建议": ADVICE[t],
            "核对状态": "待核（需翻原卷图片）",
        })

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    c = Counter(r["差异类型"] for r in rows)
    print("写入", OUT)
    print("条数", len(rows))
    for k, v in c.most_common():
        print(f"  {k}: {v}")
    print("--- 非一致条目 ---")
    for r in rows:
        if r["差异类型"] != "一致":
            print(f"Q{r['原卷题号']:>2} {r['归一化相似度']:>5} {r['差异类型']} | {(r['题库题面'] or '')[:70]}")


if __name__ == "__main__":
    main()
