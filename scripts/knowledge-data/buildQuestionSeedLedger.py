"""核对对方交付的题库（server/question-seed.json）的来源与水印归属。

只读：按 学科 × source × sourceLabel 聚合，检查卷面/答案链接是否落在仓库里，
并给出水印判定（题库是 JSON 文本，水印要看它引用的卷面件）。
"""

import csv
import json
import os

REPO = r"D:\我的文档\MATE-knowledge-data"
SEED = os.path.join(REPO, r"server\question-seed.json")
OUT = os.path.join(REPO, r"docs\knowledge-data\ledger\question-seed-source.csv")

# 卷面件水印结论（与本目录 local-papers-watermark.csv 一致）
PAPER_VERDICT = {
    "/papers/math/paper/2020.pdf": "无可见水印（15 页汇编切片）",
    "/papers/math/paper/2021.pdf": "无可见水印（15 页汇编切片）",
    "/papers/math/paper/2022.pdf": "无可见水印（15 页汇编切片）",
    "/papers/math/paper/2023.pdf": "无可见水印（15 页汇编切片）",
    "/papers/math/paper/2024.pdf": "无可见水印（15 页汇编切片）",
    "/papers/math/paper/2025.pdf": "无可见水印（3 页扫描件）",
    "/papers/english/paper/2025.pdf": "无可见水印（旧目录同版纯文本件；仓库内缺该文件）",
}

# 来源性质判定
NATURE = {
    ("english", "historical"): ("考试院真题题干转录", "版权在命题方；仅“无水印”不等于“已授权”"),
    ("math", "historical"): ("考试院真题题干转录", "同上；卷面件本身未标署机构"),
    ("chinese", "simulation"): ("自编原创模拟", "题目自拟，无第三方作品；可公开发布"),
    ("english", "simulation"): ("自编原创模拟", "同上"),
    ("math", "simulation"): ("自编原创模拟", "同上"),
    ("math", "third-party"): ("外部公开练习重编", "来源未落到具体发布方，需追溯"),
}


def cover_path_exists(url):
    if not url:
        return "无链接"
    local = os.path.join(REPO, "public", url.lstrip("/").replace("/", os.sep))
    return "是" if os.path.exists(local) else "否（页面会 404）"


data = json.load(open(SEED, encoding="utf-8"))
items = data["questions"]
groups = {}
for item in items:
    key = (item["subject"], item["source"], item.get("sourceLabel", ""))
    bucket = groups.setdefault(key, {"count": 0, "paper": set(), "answer": set(), "tags": set()})
    bucket["count"] += 1
    if item.get("sourcePaperUrl"):
        bucket["paper"].add(item["sourcePaperUrl"])
    if item.get("sourceAnswerUrl"):
        bucket["answer"].add(item["sourceAnswerUrl"])
    bucket["tags"].add(item.get("tag", ""))

rows = []
for (subject, source, label), bucket in sorted(groups.items(), key=lambda kv: (-kv[1]["count"], kv[0])):
    nature, note = NATURE.get((subject, source), ("待定", "未分类"))
    papers = sorted(bucket["paper"])
    verdicts = sorted({PAPER_VERDICT.get(url, "未核") for url in papers}) or ["不引用卷面件"]
    rows.append({
        "序号": len(rows) + 1,
        "学科": subject,
        "题目条数": bucket["count"],
        "source 字段": source,
        "sourceLabel": label,
        "题型标签": "、".join(sorted(t for t in bucket["tags"] if t)),
        "来源性质": nature,
        "引用卷面": "；".join(papers) or "无",
        "卷面文件在仓库": "；".join(cover_path_exists(url) for url in papers) if papers else "不需要",
        "引用答案": "；".join(sorted(bucket["answer"])) or "无",
        "答案文件在仓库": "；".join(cover_path_exists(url) for url in sorted(bucket["answer"])) if bucket["answer"] else "不需要",
        "卷面水印判定": "；".join(verdicts),
        "可用性": "可用（自编）" if source == "simulation" else ("可用但需授权评估" if source == "historical" else "待核来源"),
        "备注": note,
    })

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", newline="", encoding="utf-8-sig") as fh:
    writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)

total = sum(row["题目条数"] for row in rows)
print(f"题库 {len(items)} 条 / {len(rows)} 个来源分组；合计 {total}")
for row in rows:
    print(f'{row["序号"]:>2} {row["学科"]:<8}{row["题目条数"]:>4} 条 {row["来源性质"]:<14} 卷面在仓库:{row["卷面文件在仓库"][:20]:<22} {row["引用卷面"][:34]}')
print("写出:", OUT)
