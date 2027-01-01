"""生成编号相关的前台表：模块映射（含手册 20 条口径）、练习缺口清单、英语单元表。

数据来源全部是仓库现有文件，不新造学科结论：
- src/data/lessonUnits*.ts      -> 课程序号、标题、场景
- src/data/mathFormulas.ts      -> 公式条目顺序（moduleCode 出现顺序 = 全局流水号）
- docs/knowledge-data/mapping/lesson-formula-map.csv -> 公式归属课（D2 修正后的归属）
"""
import csv
import json
import os
import re

ROOT = "."
DOC = os.path.join(ROOT, "docs", "knowledge-data")
MAP = os.path.join(DOC, "mapping")

KB = json.load(open(os.path.join(ROOT, "tmp", "kb-lessons.json"), encoding="utf-8"))
MATH_LESSONS = [lesson for lesson in KB["lessons"] if lesson["moduleCode"].startswith("M")]

# 公式：moduleCode 在 mathFormulas.ts 中按文件顺序出现，序号 = 全局 index + 1
source = open(os.path.join(ROOT, "src", "data", "mathFormulas.ts"), encoding="utf-8").read()
module_sequence = re.findall(r"moduleCode:\s*'M(\d)'", source)
assert len(module_sequence) == 72, f"公式条数应为 72，实际 {len(module_sequence)}"

MODULE_START = {}
counter = {}
legacy_to_stable = {}
for position, module in enumerate(module_sequence, start=1):
    MODULE_START.setdefault(module, position)
    counter[module] = counter.get(module, 0) + 1
    legacy_to_stable[f"formula-m{module}-{position:02d}"] = f"MA-M{module}-F{counter[module]:02d}"

assert MODULE_START == {"0": 1, "1": 9, "2": 15, "3": 23, "4": 31,
                        "5": 38, "6": 45, "7": 53, "8": 58, "9": 64}, MODULE_START

MANUAL_COURSES = {f"M{i}": (1 if i in (0, 5, 6, 7, 8, 9) else 2) for i in range(10)}
MANUAL_FORMULAS = {"M0": 8, "M1": 6, "M2": 8, "M3": 8, "M4": 7, "M5": 7, "M6": 8, "M7": 5, "M8": 6, "M9": 9}
MANUAL_TITLE = {"M0": "基础代数·先修", "M1": "函数", "M2": "极限与连续", "M3": "导数与微分", "M4": "导数应用",
                "M5": "不定积分", "M6": "定积分与应用", "M7": "级数", "M8": "常微分方程", "M9": "向量与空间解析几何"}
PER_LESSON_MANUAL = 20
PER_LESSON_NOW = 18

# ---------- module-map.csv ----------
lesson_rows = list(csv.DictReader(open(os.path.join(MAP, "lesson-formula-map.csv"), encoding="utf-8-sig")))
lessons_by_module = {}
for row in lesson_rows:
    lessons_by_module.setdefault(row["模块"], []).append(row)

module_rows = []
for index in range(10):
    module = f"M{index}"
    lessons = lessons_by_module[module]
    repo_name = KB["moduleInfo"][module]["title"]
    weight = KB["moduleInfo"][module]["weight"]
    start = MODULE_START[str(index)]
    count = MANUAL_FORMULAS[module]
    lecture_range = f"formula{start:02d}–{start + count - 1:02d}"
    now_practice = PER_LESSON_NOW * len(lessons)
    manual_practice = PER_LESSON_MANUAL * len(lessons)
    same_name = repo_name == MANUAL_TITLE[module]
    module_rows.append({
        "模块": module,
        "对外正式名": MANUAL_TITLE[module],
        "仓库现用名": repo_name,
        "考纲权重": weight,
        "仓库课数": len(lessons),
        "手册课数": MANUAL_COURSES[module],
        "课数差异": "一致" if len(lessons) == MANUAL_COURSES[module] else "不一致",
        "仓库公式数": count,
        "手册公式数": MANUAL_FORMULAS[module],
        "公式数差异": "一致",
        "公式旧序号区间": lecture_range,
        "仓库练习条目": now_practice,
        "手册练习条目": manual_practice,
        "练习差额": manual_practice - now_practice,
        "课程ID": "；".join(row["课程ID"] for row in lessons),
        "命名处理": "同名，无需改" if same_name else f"对外改用手册名「{MANUAL_TITLE[module]}」；代码内 MATH_MODULE_INFO.{module} 仍是「{repo_name}」，成员 3 改文案以本列为准",
    })

totals = {
    "模块": "合计",
    "对外正式名": "—",
    "仓库现用名": "—",
    "考纲权重": "—",
    "仓库课数": sum(row["仓库课数"] for row in module_rows),
    "手册课数": 14,
    "课数差异": "一致",
    "仓库公式数": sum(row["仓库公式数"] for row in module_rows),
    "手册公式数": 72,
    "公式数差异": "一致",
    "公式旧序号区间": "formula01–72",
    "仓库练习条目": sum(row["仓库练习条目"] for row in module_rows),
    "手册练习条目": sum(row["手册练习条目"] for row in module_rows),
    "练习差额": sum(row["练习差额"] for row in module_rows),
    "课程ID": "14 门",
    "命名处理": "手册第 3 页 280 条 = 14 课 × 20 条；仓库当前 252 条，缺 28 条见《练习缺口清单.csv》",
}

fields = list(totals.keys())
with open(os.path.join(MAP, "module-map.csv"), "w", encoding="utf-8", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    writer.writerows(module_rows + [totals])

# ---------- 练习缺口清单.csv ----------
gap_rows = []
for index in range(10):
    module = f"M{index}"
    for lesson in lessons_by_module[module]:
        legacy_ids = [item.strip() for item in lesson["公式编号"].split("；") if item.strip()]
        anchors = "；".join(legacy_to_stable[item] for item in legacy_ids)
        for slot, kind in ((19, "复习练·变式"), (20, "复习练·回看")):
            gap_rows.append({
                "缺口ID": f"GAP-{lesson['课程序号']}-P{slot}",
                "课程序号": lesson["课程序号"],
                "课程ID": lesson["课程ID"],
                "课程标题": lesson["课程标题"],
                "模块": module,
                "缺口题位": f"P{slot}",
                "建议题型": kind,
                "可用考点锚（公式）": anchors,
                "缺口依据": f"手册第 3 页每课 {PER_LESSON_MANUAL} 条、合计 280；仓库现状每课 {PER_LESSON_NOW} 条",
                "出题负责": "成员5（制课产题）",
                "复核负责": "成员4（高数复算）",
                "状态": "待补",
                "备注": "本表只登记缺口数量与归属课，不预写题干；题干须为可复核题，不得编造",
            })

with open(os.path.join(MAP, "练习缺口清单.csv"), "w", encoding="utf-8", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=list(gap_rows[0].keys()))
    writer.writeheader()
    writer.writerows(gap_rows)

# ---------- 英语单元表.csv ----------
english_rows = [
    {"单元类型": "语法", "单元号": "G1", "单元名": "语法·句子主干", "依据": "现有试点课 english-sentence-core（lessonUnits.ts:467）",
     "是否已建课": "是", "课程ID": "english-sentence-core", "课程序号": "G1-L01", "已发知识点号": "EN-G1-L01-C01",
     "说明": "本轮手册的英语学习示例「句子主干」放在这里，不挂题型单元"},
    {"单元类型": "语法", "单元号": "G2–G7", "单元名": "（课名待定）", "依据": "手册第 7 页只说“后续补时态、从句等小课”，未给清单",
     "是否已建课": "否", "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号",
     "说明": "预留给语法单元，本轮不指定课名、不发放知识点号，避免猜配"},
    {"单元类型": "题型", "单元号": "T1", "单元名": "阅读理解", "依据": "englishPaperStructure.ts:37 第 1–20 题", "是否已建课": "否",
     "课程ID": "english-reading-evidence（阅读方法试点课，建议挂此单元）", "课程序号": "T1-L01（建议，未发号）", "已发知识点号": "不发号",
     "说明": "题型单元用于真题编号与错因归类，不单独建课；阅读证据定位课建议归到 T1"},
    {"单元类型": "题型", "单元号": "T2", "单元名": "七选五", "依据": "englishPaperStructure.ts:38 第 21–25 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T3", "单元名": "选词填空", "依据": "englishPaperStructure.ts:39 第 26–35 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T4", "单元名": "完形填空", "依据": "englishPaperStructure.ts:40 第 36–55 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T5", "单元名": "简短回答", "依据": "englishPaperStructure.ts:41 第 56–60 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T6", "单元名": "中译英", "依据": "englishPaperStructure.ts:45 第 61–65 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T7", "单元名": "英译中", "依据": "englishPaperStructure.ts:46 第 66–70 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
    {"单元类型": "题型", "单元号": "T8", "单元名": "写作", "依据": "englishPaperStructure.ts:47 第 71 题", "是否已建课": "否",
     "课程ID": "—", "课程序号": "—", "已发知识点号": "不发号", "说明": "题型单元，不建课"},
]

with open(os.path.join(MAP, "英语单元表.csv"), "w", encoding="utf-8", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=list(english_rows[0].keys()))
    writer.writeheader()
    writer.writerows(english_rows)

print("module-map rows", len(module_rows) + 1, "| 练习总差额", totals["练习差额"])
print("练习缺口行", len(gap_rows))
print("英语单元行", len(english_rows))
print("公式映射抽样", legacy_to_stable["formula-m2-15"], legacy_to_stable["formula-m3-23"], legacy_to_stable["formula-m9-72"])
print("英语课标题校验", [lesson["title"] for lesson in MATH_LESSONS][:1])
