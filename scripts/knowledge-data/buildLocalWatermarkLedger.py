"""生成本地自有试卷的水印判定台账。

只做只读扫描：读取 PDF 文本层与图片页数量，配合人工目视结论写台账。
不复制、不移动、不改动任何试卷文件。
"""

import csv
import hashlib
import os

import pymupdf

OLD = r"D:\我的文档\MATE-furtherstudy"
REPO = r"D:\我的文档\MATE-knowledge-data"
OUT = os.path.join(REPO, r"docs\knowledge-data\ledger\local-papers-watermark.csv")

# (绝对路径, 学科, 年份, 版式, 水印判定, 可用性, 备注)
JUDGE = [
    (OLD + r"\浙江专升本英语真题12-25\浙江专升本英语-A4\2020年英语真题.pdf", "英语", "2020", "纯文本重排", "无（0 图片页、无机构名）", "可用：可整卷录题", "页脚「原卷第 X 页」；题号 1–70 齐，作文未标 71"),
    (OLD + r"\浙江专升本英语真题12-25\浙江专升本英语-A4\2021年英语真题.pdf", "英语", "2021", "纯文本重排", "无（唯一 http 命中在阅读正文内）", "可用：可整卷录题", "同上；作文未标 71"),
    (OLD + r"\浙江专升本英语真题12-25\浙江专升本英语-A4\2022年英语真题.pdf", "英语", "2022", "纯文本重排", "无（0 图片页、无机构名）", "可用：可整卷录题", "同上；作文未标 71"),
    (OLD + r"\浙江专升本英语真题12-25\浙江专升本英语-A4\2023年英语真题.pdf", "英语", "2023", "纯文本重排", "无（0 图片页、无机构名）", "可用：可整卷录题", "写作 71 题面为 My View on Eating in the Classroom"),
    (OLD + r"\浙江专升本英语真题12-25\浙江专升本英语-A4\2024年英语真题修订.pdf", "英语", "2024", "纯文本重排", "无（0 图片页、无机构名）", "可用：可整卷录题", "文件名为「修订」，修订内容未追溯到发布方"),
    (OLD + r"\浙江专升本英语真题12-25\2025浙江专升本英语真题.pdf", "英语", "2025", "纯文本重排", "无（尾页自述「无机构水印」）", "可用：可整卷录题", "与旧目录其余五套同一版式"),
    (OLD + r"\浙江专升本英语真题12-25\2025浙江专升本英语真题答案.pdf", "英语", "2025", "纯文本重排", "无", "可用：仅答案", "19 页含解析；英语 2020–2024 无答案"),
    (OLD + r"\浙江专升本数学真题12-25\2025浙江专升本高数真题.pdf", "数学", "2025", "整页扫描（无文本层）", "无（无机构名，目视未见）", "可用：需逐页核题号", "3 页；W-02 待逐页核对 26 题"),
    (OLD + r"\浙江专升本数学真题12-25\2025浙江专升本高数答案.pdf", "数学", "2025", "整页扫描（无文本层）", "无", "可用：仅答案", "7 页详解，为更大解析册节选"),
    (REPO + r"\public\papers\math\answer\2025.pdf", "数学", "2025", "整页扫描（无文本层）", "无", "可用：仅答案", "7 页"),
]


def scan(path):
    doc = pymupdf.open(path)
    text = "".join(pg.get_text() for pg in doc)
    img_pages = sum(1 for pg in doc if pg.get_images())
    pages = len(doc)
    doc.close()
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()[:16]
    return pages, len(text), img_pages, sha


rows = []


def add(path, subject, year, layout, verdict, usable, note):
    pages, chars, img_pages, sha = scan(path)
    rows.append({
        "序号": len(rows) + 1,
        "学科": subject,
        "年份": year,
        "文件位置": "旧目录" if path.startswith(OLD) else ("仓库" if path.startswith(REPO) else "下载目录"),
        "文件": os.path.basename(path),
        "相对/绝对路径": path,
        "页数": pages,
        "版式": layout,
        "文本层字符": chars,
        "图片页": img_pages,
        "水印判定": verdict,
        "可用性": usable,
        "SHA256前16": sha,
        "核对状态": "已核（本轮逐份扫描 + 关键页目视）",
        "备注": note,
    })


# 英语 6 套 + 2025 答案 + 数学 2025（旧目录）等显式路径
for path, subject, year, layout, verdict, usable, note in JUDGE:
    add(path, subject, year, layout, verdict, usable, note)

# 数学 2020–2024 原卷与答案（仓库 public/papers/math）
for year in ["2020", "2021", "2022", "2023", "2024"]:
    add(os.path.join(REPO, r"public\papers\math\paper", year + ".pdf"), "数学", year,
        "未标署汇编切片（15 页合集）", "无（无机构名，拼版目视未见）", "部分可用：非官方", "W-07 待追溯汇编发布方")
    add(os.path.join(REPO, r"public\papers\math\answer", year + ".pdf"), "数学", year,
        "5 页答案速查合集切片", "无", "部分可用：仅答案", "只给答案无详解")

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", newline="", encoding="utf-8-sig") as fh:
    writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)

clean = [r for r in rows if r["水印判定"].startswith("无")]
print(f"共 {len(rows)} 份 | 无可见水印 {len(clean)} 份 | 有水印 {len(rows) - len(clean)} 份")
for r in rows:
    print(f'{r["序号"]:>2} {r["学科"]}{r["年份"]} {r["页数"]:>2}p img{r["图片页"]:>2} {r["水印判定"][:28]:<30} {r["文件位置"]} {r["文件"][:38]}')
print("写出:", OUT)
