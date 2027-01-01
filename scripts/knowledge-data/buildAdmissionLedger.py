"""解析考试院官方招生计划 xls（只读），归一化写入 ledger/admissions_<年>.json，并与仓库 2026 数据逐字段比对。

用法：
    python scripts/knowledge-data/buildAdmissionLedger.py
前提：docs/knowledge-data/sources/2024|2025|2026-plan.xls 已存在
依赖：xlrd
"""
import json
import re
from pathlib import Path

import xlrd

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "knowledge-data" / "sources"
OUT = ROOT / "docs" / "knowledge-data" / "ledger"
REPO_2026 = ROOT / "src" / "data" / "generated" / "admissions2026.json"
CATS = ("文史类", "法学类", "教育类", "艺术类", "理工类", "经管类", "农学类", "医学类")


def num(value):
    if isinstance(value, (int, float)):
        return int(value)
    text = str(value).strip().replace(",", "")
    return int(float(text)) if re.fullmatch(r"\d+(\.0+)?", text) else None


def parse(year):
    sheet = xlrd.open_workbook(str(SRC / f"{year}-plan.xls")).sheet_by_index(0)
    header_row = next(row for row in range(sheet.nrows) if str(sheet.cell_value(row, 0)).strip() == "类别")
    plans = []
    for row in range(header_row + 1, sheet.nrows):
        cells = [str(sheet.cell_value(row, col)).strip() for col in range(sheet.ncols)]
        if not cells[0]:
            continue
        plans.append({
            "category": cells[0],
            "institutionCode": cells[1].zfill(4) if cells[1] else "",
            "institutionName": cells[2],
            "majorCode": cells[3].zfill(3) if cells[3] else "",
            "majorName": cells[4],
            "totalPlan": num(cells[5]),
            "generalPlan": num(cells[6]),
            "exemptPlan": num(cells[7]),
            "tuitionRaw": cells[8],
            "englishRequirement": cells[9],
            "notes": cells[10],
        })
    return [plan for plan in plans if plan["category"] in CATS]


for year in (2024, 2025, 2026):
    plans = parse(year)
    payload = {"year": year, "source": "浙江省教育考试院 招生计划通知附件", "plans": plans}
    (OUT / f"admissions_{year}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(year, "rows", len(plans), "total", sum(p["totalPlan"] or 0 for p in plans),
          "institutions", len({p["institutionName"] for p in plans}))

official = parse(2026)
repo = json.loads(REPO_2026.read_text(encoding="utf-8"))["plans"]


def key(plan):
    return (plan["category"], plan["institutionCode"], plan["majorCode"])


off_map = {key(plan): plan for plan in official}
repo_map = {key(plan): plan for plan in repo}
mismatch = [
    {"key": key, "field": field, "official": off_map[key][field], "repo": repo_map[key].get(field)}
    for key in off_map if key in repo_map
    for field in ("institutionName", "majorName", "totalPlan", "generalPlan", "exemptPlan")
    if off_map[key][field] != repo_map[key].get(field)
]
print("2026 官方条数", len(official), "仓库条数", len(repo))
print("只在官方", len([k for k in off_map if k not in repo_map]), "只在仓库", len([k for k in repo_map if k not in off_map]))
print("字段不一致", len(mismatch))
print("学费不一致", len([k for k in off_map if k in repo_map and off_map[k]["tuitionRaw"] != str(repo_map[k].get("tuition"))]))

# 计划汇总表
import csv

summary_rows = []
for year in (2026, 2025, 2024):
    plans = json.loads((OUT / f"admissions_{year}.json").read_text(encoding="utf-8"))["plans"]
    cats = {}
    for plan in plans:
        item = cats.setdefault(plan["category"], [0, 0, 0, 0])
        item[0] += 1
        item[1] += plan["totalPlan"] or 0
        item[2] += plan["generalPlan"] or 0
        item[3] += plan["exemptPlan"] or 0
    for category, (count, total, general, exempt) in cats.items():
        summary_rows.append([year, category, count, total, general, exempt])
    summary_rows.append([year, "合计", len(plans), sum(p["totalPlan"] or 0 for p in plans),
                         sum(p["generalPlan"] or 0 for p in plans), sum(p["exemptPlan"] or 0 for p in plans)])
with open(OUT / "plan-summary.csv", "w", encoding="utf-8-sig", newline="") as handle:
    writer = csv.writer(handle)
    writer.writerow(["年度", "招考类别", "专业条数", "总计划数", "普通计划数", "免试计划数"])
    writer.writerows(summary_rows)
print("written plan-summary.csv", len(summary_rows))
