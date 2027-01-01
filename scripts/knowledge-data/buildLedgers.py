"""生成映射表与台账 CSV（只读源数据，写 docs/knowledge-data 下的表）。

用法：
    node --experimental-strip-types scripts/knowledge-data/exportLessons.mjs > tmp/kb-lessons.json
    python scripts/knowledge-data/buildLedgers.py
依赖：pymupdf
"""
import csv
import hashlib
import json
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "knowledge-data"
PAPERS = ROOT / "public" / "papers"
LESSONS = json.loads((ROOT / "tmp" / "kb-lessons.json").read_text(encoding="utf-8"))

MANUAL = {
    "M0": ("基础代数·先修", 1, 8), "M1": ("函数", 2, 6), "M2": ("极限与连续", 2, 8),
    "M3": ("导数与微分", 2, 8), "M4": ("导数应用", 2, 7), "M5": ("不定积分", 1, 7),
    "M6": ("定积分与应用", 1, 8), "M7": ("级数", 1, 5), "M8": ("常微分方程", 1, 6),
    "M9": ("向量与空间解析几何", 1, 9),
}
MATH_PAPER_NOTE = {
    "2020": "机构汇编合集（共15页）第1–3页，卷面印“本试卷共4页”，第4页（答题卡）未收录",
    "2021": "机构汇编合集（共15页）第4–6页，同上",
    "2022": "机构汇编合集（共15页）第7–9页，同上",
    "2023": "机构汇编合集（共15页）第10–12页，同上",
    "2024": "机构汇编合集（共15页）第13–15页，同上",
}
MATH_ANSWER_NOTE = {year: f"答案速查合集（共5页）第{index}页；每年1页，选择1–5/填空6–15/计算16–23/综合24–26 共26题齐全"
                    for index, year in enumerate(("2020", "2021", "2022", "2023", "2024"), start=1)}


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)
    print("written", path.name, len(rows))


# 1. 模块映射
module_rows = []
for module, (manual_title, manual_lessons, manual_formulas) in MANUAL.items():
    lessons = [lesson for lesson in LESSONS["lessons"] if lesson["moduleCode"] == module]
    formulas = [formula for lesson in lessons for formula in lesson["formulas"]]
    numbers = sorted(int(formula["id"].split("-")[-1]) for formula in formulas)
    module_rows.append([
        module, LESSONS["moduleInfo"][module]["title"], LESSONS["moduleInfo"][module]["weight"],
        len(lessons), manual_lessons, "一致" if len(lessons) == manual_lessons else f"差 {len(lessons) - manual_lessons}",
        len(formulas), manual_formulas, "一致" if len(formulas) == manual_formulas else f"差 {len(formulas) - manual_formulas}",
        f"formula{numbers[0]:02d}–{numbers[-1]:02d}" if numbers else "",
        sum(len(lesson["independentIds"]) + len(lesson["reviewIds"]) for lesson in lessons),
        "；".join(lesson["id"] for lesson in lessons), manual_title,
    ])
write_csv(OUT / "mapping" / "module-map.csv",
          ["模块", "仓库模块名", "考纲权重", "仓库课数", "手册课数", "课数差异", "仓库公式数", "手册公式数",
           "公式数差异", "公式序号区间", "练习条目数", "课程ID", "手册模块名"], module_rows)

# 2. 课程-公式映射
lesson_rows = []
for lesson in LESSONS["lessons"]:
    same_module = [item for item in LESSONS["lessons"] if item["moduleCode"] == lesson["moduleCode"]]
    course_code = f'{lesson["moduleCode"]}-L{same_module.index(lesson) + 1:02d}'
    lesson_rows.append([
        course_code, lesson["moduleCode"], lesson["id"], lesson["title"], lesson["subtitle"],
        lesson["estimatedMinutes"], "；".join(lesson["prerequisites"]), len(lesson["formulas"]),
        "；".join(formula["id"] for formula in lesson["formulas"]),
        len(lesson["independentIds"]) + len(lesson["reviewIds"]),
        lesson["scenes"][0]["id"] if lesson["scenes"] else "", lesson["objective"],
    ])
write_csv(OUT / "mapping" / "lesson-formula-map.csv",
          ["课程序号", "模块", "课程ID", "课程标题", "副标题", "建议时长(分)", "前置知识", "公式数",
           "公式编号", "练习条目数", "首个场景ID", "课程目标"], lesson_rows)

# 3. 试卷清单
paper_rows = []


def add_paper(code, subject_label, year, kind_label, rel, note, watermark, answer_kind, status):
    path = PAPERS / rel
    doc = pymupdf.open(str(path))
    text_chars = sum(len(page.get_text().strip()) for page in doc)
    paper_rows.append([
        f"{code}-{year}-{'A' if kind_label == '答案' else 'P'}", subject_label, year, kind_label,
        rel.replace("\\", "/"), len(doc), "有文本层" if text_chars > 200 else "整页图片",
        str(path.stat().st_size), hashlib.sha256(path.read_bytes()).hexdigest()[:16],
        watermark, answer_kind, status, note,
    ])


for year in MATH_PAPER_NOTE:
    add_paper("MA", "高等数学", year, "原卷", f"math/paper/{year}.pdf", MATH_PAPER_NOTE[year], "未见", "—", "已抽查")
    add_paper("MA", "高等数学", year, "答案", f"math/answer/{year}.pdf", MATH_ANSWER_NOTE[year], "未见",
              "未标署（机构汇编速查表，非官方答案）", "已抽查")
add_paper("MA", "高等数学", "2025", "原卷", "math/paper/2025.pdf",
          "整页扫描，版式与 2020–2024 合集不同；无文本层，题号需逐页目视核对", "未见", "—", "待核（扫描件未逐页核对）")
add_paper("MA", "高等数学", "2025", "答案", "math/answer/2025.pdf",
          "7 页详解版，页脚编号为 5 与 11，属更大解析册的节选，非完整册", "未见", "机构解析（未标署）", "待核")
for year in ("2020", "2021", "2022", "2024"):
    add_paper("CN", "大学语文", year, "原卷", f"chinese/paper/{year}.pdf",
              "整卷电子版，通篇压“库课”机构水印", "库课（机构）", "—", "已抽查（水印需处理后再发布）")
    add_paper("CN", "大学语文", year, "答案", f"chinese/answer/{year}.pdf",
              "2 页答案/答题卡扫描，压“库课”水印", "库课（机构）", "机构答案（库课版）", "已抽查（水印需处理后再发布）")
add_paper("CN", "大学语文", "2023", "原卷", "chinese/paper/2023.pdf",
          "标题即“真题（完整题面）”，为重新排版的整理版，非官方扫描", "未见", "—", "已抽查（非官方原卷）")
add_paper("CN", "大学语文", "2023", "答案", "chinese/answer/2023.pdf",
          "“参考答案与解析”，含逐题解析", "未见", "整理版解析（未标署）", "已抽查（非官方答案）")
add_paper("CN", "大学语文", "2025", "原卷", "chinese/paper/2025.pdf",
          "首页自述“多源整理版（非官方扫描原卷）”", "未见", "—", "已抽查（非官方原卷）")
add_paper("CN", "大学语文", "2025", "答案", "chinese/answer/2025.pdf",
          "“多源整理版”，客观题称已交叉核对，主观题待官方复核", "未见", "整理版（自述多源核对）", "已抽查（非官方答案）")
write_csv(OUT / "ledger" / "papers.csv",
          ["试卷ID", "科目", "年份", "类型", "仓库相对路径", "页数", "文本层", "字节数", "SHA256前16",
           "水印", "答案性质", "复核状态", "备注"], sorted(paper_rows, key=lambda row: (row[1], row[2], row[3])))

# 4. 英语缺项（结构台账有、文件无）
import re

struct = (ROOT / "src" / "data" / "englishPaperStructure.ts").read_text(encoding="utf-8")
entries = re.findall(r"(\d{4}): checkedStructure\(\{\s*year: \d{4},\s*sourceSha256: '([0-9a-f]+)',\s*sourcePath: '([^']+)',\s*physicalPdfPages: (\d+)", struct)
english_rows = [[
    f"EN-{year}-P", "英语", year, "原卷", f"（缺失）{source_path}", pages, "—", "—", sha[:16], "—", "—",
    "缺项（仓库无文件）", "结构台账见 src/data/englishPaperStructure.ts；哈希为该文件登记的原始 PDF 指纹，仓库与本机均无对应文件",
] for year, sha, source_path, pages in entries]
write_csv(OUT / "ledger" / "papers-english-missing.csv",
          ["试卷ID", "科目", "年份", "类型", "登记路径", "登记页数", "文本层", "字节数", "SHA256前16",
           "水印", "答案性质", "复核状态", "备注"], english_rows)
