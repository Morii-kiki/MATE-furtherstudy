"""自查：校验知识库目录下 JSON/CSV 完整性，并核对样例与仓库源数据是否一致。

用法（项目根目录）：
    node --experimental-strip-types scripts/knowledge-data/exportLessons.mjs > tmp/kb-lessons.json
    D:\\python\\python.exe scripts\\knowledge-data\\selfcheck.py
"""
import csv
import glob
import json
import os
import re
import sys

BASE = os.path.join("docs", "knowledge-data")
FAIL = []


def check(label, condition, detail=""):
    if not condition:
        FAIL.append(f"{label} {detail}")
    print(("OK  " if condition else "FAIL"), label, detail)


# 1. JSON 可解析 + 条数
expected_items = {
    "samples/knowledge-unit-samples.json": 3,
    "ledger/admissions_2026.json": 559,
    "ledger/admissions_2025.json": 537,
    "ledger/admissions_2024.json": 533,
}
for rel, expected in expected_items.items():
    data = json.load(open(os.path.join(BASE, rel), encoding="utf-8"))
    count = len(data.get("units", data.get("plans", [])))
    check(f"JSON {rel}", count == expected, f"{count} 条（期望 {expected}）")

schema = json.load(open(os.path.join(BASE, "samples/knowledge-unit-schema.json"), encoding="utf-8"))
check("Schema 可解析", schema.get("$id") == "mate-knowledge-unit/1")

# 2. CSV 行列数
expected_rows = {
    "ledger/control-lines.csv": 25,
    "ledger/english-syllabus-map.csv": 9,
    "ledger/english-papers-source.csv": 14,
    "ledger/chinese-papers-source.csv": 6,
    "ledger/papers-english-missing.csv": 14,
    "ledger/papers.csv": 24,
    "ledger/plan-summary.csv": 27,
    "ledger/sources.csv": 15,
    "ledger/syllabus-map.csv": 62,
    "mapping/lesson-formula-map.csv": 14,
    "mapping/module-map.csv": 11,
    "mapping/formula-source-check.csv": 72,
    "mapping/练习缺口清单.csv": 28,
    "mapping/英语单元表.csv": 10,
}
for rel, expected in expected_rows.items():
    rows = list(csv.reader(open(os.path.join(BASE, rel), encoding="utf-8-sig")))
    check(f"CSV {rel}", len(rows) - 1 == expected, f"{len(rows) - 1} 行 / {len(rows[0])} 列（期望 {expected} 行）")

# 3. 样例与源数据对账
kb = json.load(open("tmp/kb-lessons.json", encoding="utf-8"))
math_lessons = {lesson["id"]: lesson for lesson in kb["lessons"]}
samples = json.load(open(os.path.join(BASE, "samples", "knowledge-unit-samples.json"), encoding="utf-8"))
seen_ids = set()
for unit in samples["units"]:
    sid = unit["stableId"]
    check(f"样例编号唯一 {sid}", sid not in seen_ids)
    seen_ids.add(sid)
    if unit["subject"] == "MA":
        lesson = math_lessons.get(unit["legacyRef"]["courseId"])
        check(f"{sid} 课程存在", lesson is not None)
        if lesson:
            check(f"{sid} 模块/标题/前置", lesson["moduleCode"] == unit["moduleCode"] and lesson["title"] == unit["courseTitle"]
                  and lesson["prerequisites"] == unit["prerequisites"])
            check(f"{sid} scene 序列", [s["id"] for s in lesson["scenes"]] == [s["sceneId"] for s in unit["scenes"]])
            check(f"{sid} 练习条数", unit["practice"]["independentCount"] == len(lesson["independentIds"])
                  and unit["practice"]["reviewCount"] == len(lesson["reviewIds"]),
                  f"{len(lesson['independentIds'])}+{len(lesson['reviewIds'])}")
            formula_ids = {f["id"] for f in lesson["formulas"]}
            check(f"{sid} 公式别名存在", all(f["legacyId"] in formula_ids for f in unit["formulas"]))
    else:
        # 英语课不在 kb-lessons.json 的 math lessons 里，直接用源文件核对
        source = open(os.path.join("src", "data", "lessonUnits.ts"), encoding="utf-8").read()
        course_id = unit["legacyRef"]["courseId"]
        check(f"{sid} 课程存在于源文件", f"id: '{course_id}'" in source)
        check(f"{sid} scene 全部存在", all(scene["sceneId"] in source for scene in unit["scenes"]))
        check(f"{sid} 检查点存在", all(cp["checkpointId"] in source for cp in unit.get("sceneCheckpoints", [])))
        practice = unit["practice"]
        check(f"{sid} 练习条数", practice["independentCount"] + practice["reviewCount"] == practice["totalCount"],
              f"{practice['independentCount']}+{practice['reviewCount']}={practice['totalCount']}")

# 4. module-map 口径一致性
module_rows = list(csv.DictReader(open(os.path.join(BASE, "mapping", "module-map.csv"), encoding="utf-8-sig")))
math_rows = [row for row in module_rows if row["模块"].startswith("M")]
total_row = [row for row in module_rows if row["模块"] == "合计"][0]
check("module-map 模块行数", len(math_rows) == 10, str(len(math_rows)))
check("module-map 仓库练习合计", sum(int(row["仓库练习条目"]) for row in math_rows) == 252)
check("module-map 手册练习合计", sum(int(row["手册练习条目"]) for row in math_rows) == 280)
check("module-map 差额合计", sum(int(row["练习差额"]) for row in math_rows) == 28)
check("module-map 合计行一致", int(total_row["练习差额"]) == 28 and int(total_row["仓库公式数"]) == 72)
check("module-map M0 对外名", [row for row in module_rows if row["模块"] == "M0"][0]["对外正式名"] == "基础代数·先修")

# 5. 练习缺口清单与 14 课对齐
gaps = list(csv.DictReader(open(os.path.join(BASE, "mapping", "练习缺口清单.csv"), encoding="utf-8-sig")))
per_lesson = {}
for row in gaps:
    per_lesson[row["课程序号"]] = per_lesson.get(row["课程序号"], 0) + 1
check("缺口覆盖 14 课", len(per_lesson) == 14, str(len(per_lesson)))
check("每课缺口 2 条", set(per_lesson.values()) == {2}, str(sorted(set(per_lesson.values()))))
check("缺口题位仅 P19/P20", {row["缺口题位"] for row in gaps} == {"P19", "P20"})
check("缺口未预写题干", all("题干" not in row for row in gaps))

# 6. 英语单元表
english_rows = list(csv.DictReader(open(os.path.join(BASE, "mapping", "英语单元表.csv"), encoding="utf-8-sig")))
grammar = [row for row in english_rows if row["单元类型"] == "语法"]
types = [row for row in english_rows if row["单元类型"] == "题型"]
check("英语语法单元 2 行", len(grammar) == 2, str(len(grammar)))
check("英语题型单元 8 段", len(types) == 8, str(len(types)))
check("句子主干归语法 G1", grammar[0]["单元号"] == "G1" and grammar[0]["已发知识点号"] == "EN-G1-L01-C01")
check("题型不建课不占号", all(row["是否已建课"] == "否" and row["已发知识点号"] == "不发号" for row in types))

# 7. 考纲覆盖台账与公式核源
syllabus = list(csv.DictReader(open(os.path.join(BASE, "ledger", "syllabus-map.csv"), encoding="utf-8-sig")))
syl_status = {}
for row in syllabus:
    syl_status[row["覆盖状态"]] = syl_status.get(row["覆盖状态"], 0) + 1
check("考纲覆盖 已覆盖 39", syl_status.get("已覆盖") == 39, str(syl_status))
check("考纲覆盖 部分覆盖 17", syl_status.get("部分覆盖") == 17, str(syl_status))
check("考纲覆盖 缺课项 4", syl_status.get("缺课项") == 4, str(syl_status))
check("考纲覆盖 考纲外 2", syl_status.get("考纲外") == 2, str(syl_status))
missing_keys = sorted((row["章"][0], int(row["条号"])) for row in syllabus if row["覆盖状态"] == "缺课项")
check("缺课项为 一7 / 二5 / 二7 / 四3",
      missing_keys == [("一", 7), ("二", 5), ("二", 7), ("四", 3)], str(missing_keys))
check("考纲每条都有模块归属", all(row["模块"].startswith("M") for row in syllabus))
check("考纲每条给出覆盖状态", all(row["覆盖状态"] for row in syllabus))

formula_check = list(csv.DictReader(open(os.path.join(BASE, "mapping", "formula-source-check.csv"), encoding="utf-8-sig")))
f_status = {}
for row in formula_check:
    f_status[row["核源状态"]] = f_status.get(row["核源状态"], 0) + 1
check("公式核源 已核（内容级）8", f_status.get("已核（内容级）") == 8, str(f_status))
check("公式核源 待核 64", f_status.get("编号已核·内容待核") == 64, str(f_status))
check("公式核源 全库 72 条无重复", len({row["稳定编号"] for row in formula_check}) == 72)
check("公式核源 每条有复核人与日期", all(row["复核人"] and row["采集日期"] for row in formula_check))
check("公式核源 未把待核写成已核", all(row["核源状态"] in f_status for row in formula_check))

english_syl = list(csv.DictReader(open(os.path.join(BASE, "ledger", "english-syllabus-map.csv"), encoding="utf-8-sig")))
paper_part = [row for row in english_syl if re.match(r"^\d", row["题号段"])]
scored = [row for row in paper_part if re.match(r"^\d", row["分值"])]
check("英语考纲 8 题型段", len(paper_part) == 8, str(len(paper_part)))
check("英语考纲 分值合计 150", sum(int(re.match(r"^\d+", row["分值"]).group()) for row in scored) == 150,
      str(sum(int(re.match(r"^\d+", row["分值"]).group()) for row in scored)))
check("英语考纲 题号到 71", any("71" in row["题号段"] for row in paper_part))
check("英语考纲 不拆单题分", not any("40" == row["分值"] for row in paper_part))
check("英语考纲 记录“不单独考语法”", any("不单独考查词汇和语法" in (row["核源备注"] + row["题型/条目"]) for row in english_syl))

# 8. 报告与台账互相印证（文档不许写在表里查不到的话）
report_text = open(os.path.join(BASE, "reports", "考纲覆盖与公式核源.md"), encoding="utf-8").read()
verified_ids = [row["稳定编号"] for row in formula_check if row["核源状态"] == "已核（内容级）"]
check("报告列出全部 8 条已核公式", all(fid in report_text for fid in verified_ids),
      ",".join(fid for fid in verified_ids if fid not in report_text))
check("报告列出 4 条缺课项要点",
      all(row["考纲要点"].split("；")[0] in report_text for row in syllabus if row["覆盖状态"] == "缺课项"),
      ",".join(row["考纲要点"][:12] for row in syllabus
               if row["覆盖状态"] == "缺课项" and row["考纲要点"].split("；")[0] not in report_text))

# 8. 卷面题源台账与占位口径
en_src = list(csv.DictReader(open(os.path.join(BASE, "ledger", "english-papers-source.csv"), encoding="utf-8-sig")))
check("英语题源 14 套", len(en_src) == 14, str(len(en_src)))
check("英语题源年份 2012–2025 连续", [row["年份"] for row in en_src] == [str(y) for y in range(2012, 2026)])
verified_tail = [row["年份"] for row in en_src if row["题号到 71"].startswith("是")]
check("英语题源 至少 2 套读到尾题 71", len(verified_tail) >= 2, ",".join(verified_tail))
missing_years = sorted(row["年份"] for row in en_src if row["题面可得性"] == "待补")
check("英语题源 待补年份为 2013/2014", missing_years == ["2013", "2014"], str(missing_years))
usable = [row for row in en_src if row["可用性判定"].startswith("可用于题库录入")]
check("英语题源 可录入的行都不带机构水印",
      not any(("库课" in row["水印情况"]) or ("clxlb" in row["水印情况"]) for row in usable),
      ",".join(row["年份"] for row in usable if "库课" in row["水印情况"] or "clxlb" in row["水印情况"]))
row2025 = [row for row in en_src if row["年份"] == "2025"][0]
check("英语 2025 判为水印件不可用",
      "库课" in row2025["水印情况"] and row2025["可用性判定"] == "不可入公共仓库")

cn_src = list(csv.DictReader(open(os.path.join(BASE, "ledger", "chinese-papers-source.csv"), encoding="utf-8-sig")))
check("语文题源 6 套", len(cn_src) == 6, str(len(cn_src)))
kuke_years = sorted(row["年份"] for row in cn_src if "库课" in row["现有文件水印"])
check("语文题源 4 套带库课水印", kuke_years == ["2020", "2021", "2022", "2024"], str(kuke_years))
check("语文题源 2023/2025 非水印件但标整理版",
      all("整理" in row["现有文件水印"] for row in cn_src if row["年份"] in ("2023", "2025")))

gaps_now = list(csv.DictReader(open(os.path.join(BASE, "mapping", "练习缺口清单.csv"), encoding="utf-8-sig")))
check("缺口统一写『暂时缺题』", {row["状态"] for row in gaps_now} == {"暂时缺题"},
      str({row["状态"] for row in gaps_now}))
en_missing = list(csv.DictReader(open(os.path.join(BASE, "ledger", "papers-english-missing.csv"), encoding="utf-8-sig")))
check("英语卷面缺项统一写『卷面暂缺』", all("卷面暂缺" in row["复核状态"] for row in en_missing), str(len(en_missing)))

placeholder_doc = open(os.path.join(BASE, "catalog", "04-缺失占位与题源边界.md"), encoding="utf-8").read()
check("占位口径文档含三种文案",
      all(k in placeholder_doc for k in ("暂时缺题", "卷面暂缺", "暂未采集")))
check("占位口径文档写明语文题目编号样例", "CN-P2021-Q13" in placeholder_doc)

# 9. 本地自有件水印台账
local = list(csv.DictReader(open(os.path.join(BASE, "ledger", "local-papers-watermark.csv"), encoding="utf-8-sig")))
check("本地水印台账 44 份", len(local) == 44, str(len(local)))
clean_rows = [row for row in local if row["水印判定"].startswith("无")]
check("本地水印台账 无可见水印 40 份", len(clean_rows) == 40, str(len(clean_rows)))
kuke_rows = [row for row in local if row["水印判定"].startswith("有")]
check("本地水印台账 有水印仅语文 2020/2021/2022/2024",
      sorted((row["学科"], row["年份"]) for row in kuke_rows) == [("语文", "2020"), ("语文", "2021"), ("语文", "2022"), ("语文", "2024")],
      str(sorted((row["学科"], row["年份"]) for row in kuke_rows)))
en_papers = [row for row in local if row["学科"] == "英语" and row["文件位置"] == "旧目录" and "答案" not in row["文件"]]
check("英语自有原卷 6 套", len(en_papers) == 6, str(len(en_papers)))
check("英语自有原卷 0 图片页", all(row["图片页"] == "0" for row in en_papers), str([row["图片页"] for row in en_papers]))
check("英语自有原卷全部无可见水印", all(row["水印判定"].startswith("无") for row in en_papers))
cn_dl = [row for row in local if row["学科"] == "语文" and row["文件位置"] == "下载目录"]
check("下载目录语文 10 份", len(cn_dl) == 10, str(len(cn_dl)))
check("下载目录语文全部无可见水印", all(row["水印判定"].startswith("无") for row in cn_dl))
row2026 = [row for row in local if row["学科"] == "语文" and row["年份"] == "2026"]
check("本地有 2026 语文卷", len(row2026) == 1 and row2026[0]["页数"] == "14", str(row2026[:1]))
cn_old = [row for row in local if row["学科"] == "语文" and row["文件位置"] == "旧目录"]
check("旧目录语文 2012–2019 八套", sorted(row["年份"] for row in cn_old) == [str(y) for y in range(2012, 2020)],
      str(sorted(row["年份"] for row in cn_old)))

# 10. 对方交付题库的来源核对
seed_rows = list(csv.DictReader(open(os.path.join(BASE, "ledger", "question-seed-source.csv"), encoding="utf-8-sig")))
check("题库来源台账 11 个分组", len(seed_rows) == 11, str(len(seed_rows)))
check("题库来源合计 375 条", sum(int(row["题目条数"]) for row in seed_rows) == 375,
      str(sum(int(row["题目条数"]) for row in seed_rows)))
seed = json.load(open(os.path.join("server", "question-seed.json"), encoding="utf-8"))
check("题库实际条数与 count 一致", seed.get("count") == len(seed["questions"]), str(len(seed["questions"])))
en_hist = [row for row in seed_rows if row["source 字段"] == "historical" and row["学科"] == "english"][0]
check("英语真题 71 条且卷面缺失", en_hist["题目条数"] == "71" and en_hist["卷面文件在仓库"].startswith("否"),
      en_hist["卷面文件在仓库"])
math_hist = [row for row in seed_rows if row["source 字段"] == "historical" and row["学科"] == "math"]
check("数学真题 6 套 × 26", sorted(int(row["题目条数"]) for row in math_hist) == [26] * 6, str(len(math_hist)))
check("数学真题卷面全部在仓库", all(row["卷面文件在仓库"] == "是" for row in math_hist))
check("语文 54 条为自编模拟", [row for row in seed_rows if row["学科"] == "chinese"][0]["来源性质"] == "自编原创模拟")
check("外部重编仅 8 条", sum(int(row["题目条数"]) for row in seed_rows if row["source 字段"] == "third-party") == 8)
check("题库台账不含机构水印件引用",
      not any("库课" in row["卷面水印判定"] for row in seed_rows),
      ",".join(row["学科"] for row in seed_rows if "库课" in row["卷面水印判定"]))

# 10b. 英语 71 条题面逐条校验（W-15）
stem_rows = list(csv.DictReader(open(os.path.join(BASE, "mapping", "题库题面校验.csv"), encoding="utf-8-sig")))
check("题面校验台账 71 行", len(stem_rows) == 71, str(len(stem_rows)))
check("题面校验覆盖 1–71 且无重号",
      sorted(int(row["原卷题号"]) for row in stem_rows) == list(range(1, 72)))
clean = [row for row in stem_rows if row["差异类型"] == "一致"]
noisy = [row for row in stem_rows if row["差异类型"].startswith("一致（")]
check("63 条逐字一致 + 8 条卷面自带缺陷", len(clean) == 63 and len(noisy) == 8,
      f"{len(clean)}/{len(noisy)}")
check("缺陷条目就是那 8 个题号",
      sorted(int(row["原卷题号"]) for row in noisy) == [1, 2, 6, 8, 11, 12, 15, 17],
      str(sorted(int(row["原卷题号"]) for row in noisy)))
check("无「明显不符」条目", not any(row["差异类型"] == "明显不符" for row in stem_rows))
check("题面台账不含机构名", not any(k in " ".join(row.values()) for k in ("库课", "希赛", "欣迈") for row in stem_rows))

# 11. 文档内部引用是否都存在
for rel in ["catalog/01-编号规范.md", "catalog/02-字段说明.md", "catalog/03-成员对接说明.md",
            "catalog/04-缺失占位与题源边界.md",
            "mapping/module-map.csv", "mapping/lesson-formula-map.csv", "mapping/练习缺口清单.csv",
            "mapping/英语单元表.csv", "mapping/差异清单.md",
            "ledger/plan-summary.csv", "ledger/control-lines.csv", "ledger/papers.csv",
            "ledger/papers-english-missing.csv", "ledger/sources.csv",
            "ledger/syllabus-map.csv", "ledger/english-syllabus-map.csv",
            "ledger/english-papers-source.csv", "ledger/chinese-papers-source.csv",
            "ledger/local-papers-watermark.csv", "ledger/本地无水印试卷盘点.md",
            "ledger/question-seed-source.csv", "ledger/题库来源核对.md",
            "mapping/formula-source-check.csv", "mapping/题库题面校验.csv",
            "reports/校验报告.md", "reports/考纲覆盖与公式核源.md", "reports/变更日志.md",
            "sources/2024-plan.xls", "sources/2025-plan.xls", "sources/2026-plan.xls",
            "sources/math-syllabus.doc", "sources/english-syllabus.doc",
            "sources/SOURCES.md"]:
    check(f"存在 {rel}", os.path.exists(os.path.join(BASE, rel)))

local_doc = open(os.path.join(BASE, "ledger", "本地无水印试卷盘点.md"), encoding="utf-8").read()
check("水印盘点文档含 W-10～W-13", all(f"W-{n}" in local_doc for n in (10, 11, 12, 13)))
check("水印盘点文档强调无水印≠官方", "无水印 ≠ 官方" in local_doc)
check("水印盘点文档写明未复制进 public", "没有把任何下载件或旧目录件复制进" in local_doc)

check_report = open(os.path.join(BASE, "reports", "校验报告.md"), encoding="utf-8").read()
check("校验报告含 X-15/X-16", "X-15" in check_report and "X-16" in check_report)
check("校验报告含 X-18 与 W-16", "X-18" in check_report and "W-16" in check_report)
check("校验报告标注 W-15 已核", "已核（2026-12-31）" in check_report)
check("校验报告待核清单含 W-10～W-13", all(f"W-{n}" in check_report for n in (10, 11, 12, 13)))
check("校验报告记录 44 份/40 份无印", "44 份逐份判定，40 份无可见水印" in check_report)

# 8. 现行规范里不应再出现旧口径（差异清单/变更日志允许引用历史写法，不参与扫描）
stale = ["T1–T7", "T1-T7", "P01…P18", "手册模块名", "两个样例", "2 个知识点样例"]
spec_docs = ["catalog/01-编号规范.md", "catalog/02-字段说明.md", "catalog/03-成员对接说明.md",
             "README.md", "reports/校验报告.md", "reports/考纲覆盖与公式核源.md"]
for rel in spec_docs:
    text = open(os.path.join(BASE, rel), encoding="utf-8").read()
    for phrase in stale:
        if phrase in text:
            check(f"旧口径残留 {rel}", False, phrase)

print()
if FAIL:
    print("自查未通过：")
    for item in FAIL:
        print(" -", item)
    sys.exit(1)
print("自查全部通过")
