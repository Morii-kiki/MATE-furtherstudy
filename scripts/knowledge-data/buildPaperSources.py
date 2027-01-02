"""生成英语卷面来源台账（题面可得性 + 水印情况 + 可用性判定）。

数据为 2026-12-31 逐条检索所得，来源链接均为当时可访问的公开页面；
未逐页核对的一律写“待核”，未找到直读来源的写“待补”，不填 0、不编造。
用法：D:\\python\\python.exe scripts/knowledge-data/buildPaperSources.py
"""
import csv
import os

BASE = os.path.join("docs", "knowledge-data", "ledger")
TODAY = "2026-12-31"

EN_HEADER = ["年份", "试卷ID", "题面可得性", "来源类型", "来源站点", "来源链接",
             "题号到 71", "水印情况", "可用性判定", "核对状态", "备注"]
EN_ROWS = [
    ("2012", "EN-2012-P", "可读", "网页文本转录", "希赛网", "https://m.educity.cn/zhuanjieben/379754.html",
     "是（写作 71 City Problems）", "无（网页正文，无机构水印）", "可用于题库录入", "已核",
     "转录有 OCR 错字（如 Tm so sorry、hllside），录入时须以句意校正并标注“转录版”"),
    ("2013", "EN-2013-P", "待补", "—", "—", "—", "未核", "—", "暂不可用", "待补",
     "公开检索到银符题库（需登录）与机构页，未找到可直读全文的页面"),
    ("2014", "EN-2014-P", "待补", "—", "—", "—", "未核", "—", "暂不可用", "待补",
     "同上，未找到可直读全文的页面"),
    ("2015", "EN-2015-P", "可读（分 5 期）", "网页文本转录", "希赛网", "https://www.educity.cn/zhuanjieben/328702.html",
     "未核", "无", "可用于题库录入", "待核",
     "该页是 2015–2022 汇总索引，每年拆 1–5 期；需按期抓齐再拼成整卷"),
    ("2016", "EN-2016-P", "可读（分 5 期）", "网页文本转录", "希赛网 / 无忧考网",
     "https://www.educity.cn/zhuanjieben/3324771.html", "未核", "无", "可用于题库录入", "待核",
     "第 3 期已确认存在（七选五段）；其余期需补抓"),
    ("2017", "EN-2017-P", "可读（Word 版）", "网页文本转录", "无忧考网 / 希赛网",
     "https://www.51test.net/zhuanshenben/zhejiang/zhenti/", "未核", "无", "可用于题库录入", "待核",
     "无忧考网列有“2017 年浙江专升本英语考试真题(Word 版)”"),
    ("2018", "EN-2018-P", "可读（分 5 期 + Word 版）", "网页文本转录", "希赛网 / 无忧考网",
     "https://www.educity.cn/zhuanjieben/3328406.html", "未核", "无", "可用于题库录入", "待核",
     "第 4 期已确认存在（完形段）"),
    ("2019", "EN-2019-P", "可读（分 5 期）", "网页文本转录", "希赛网",
     "https://m.educity.cn/zhuanjieben/325191.html", "未核", "无", "可用于题库录入", "待核",
     "第 3 期已确认存在（七选五段）"),
    ("2020", "EN-2020-P", "可读（分 5 期）", "网页文本转录", "希赛网 / 好老师升学帮",
     "https://m.educity.cn/zhuanjieben/325116.html", "未核", "无（好老师页附解析）", "可用于题库录入", "待核",
     "好老师页 https://www.hlsok.com/news/7190.html 带答案解析，可作答案来源交叉核对"),
    ("2021", "EN-2021-P", "可读（整卷）", "网页文本 + docx 下载", "华志教育",
     "http://www.hzzsb.com.cn/m/view.php?aid=1211", "未核", "无", "可用于题库录入", "待核",
     "页面正文约 2.5 万字符，另提供“2021年浙江专升本《英语》考试真题.docx”下载"),
    ("2022", "EN-2022-P", "可读（标注完整版）", "网页文本转录", "希赛网 / 自考生网",
     "https://m.educity.cn/zhuanjieben/379617.html", "未核", "无", "可用于题库录入", "待核",
     "自考生网页 https://www.zikaosw.cn/zsb/news-khwd39n8.html 可作第二来源比对"),
    ("2023", "EN-2023-P", "可读", "网页文本转录", "希赛网", "https://m.educity.cn/zhuanjieben/5047681.html",
     "是（写作 71 My View on Eating in the Classroom）", "无", "可用于题库录入", "已核",
     "四部分分值（60/30/30/30）与考纲一致"),
    ("2024", "EN-2024-P", "可读（付费文档 / 文本页）", "扫描 PDF + 网页文本", "原创力文档 / shturl",
     "https://m.book118.com/html/2025/0407/8133143031007051.shtm", "未核",
     "扫描版 13 页，付费下载；文本页无机构水印但含明显排版错字", "文本可用于录入，PDF 不入公共仓库", "待核",
     "文本页 http://www.shturl.cc/becbbf258452fb6bb3752e9f6814587b 正文约 2.7 万字符"),
    ("2025", "EN-2025-P", "可读（扫描）", "机构扫描 PDF", "库课网校",
     "https://oss.kuke99.com/img/kukenews/pc/20250423/1745398087796_8927.pdf", "未核（图片层无文字）",
     "有：整页粉色“库课”字样压正文 + 右上 ® 标志，共 13 页", "不可入公共仓库", "已核（本地核对）",
     "纯图片 PDF（文本层仅 12 字符）；如需题面须 OCR，但水印覆盖正文，OCR 会带污染"),
]

def write(name, header, rows):
    path = os.path.join(BASE, name)
    with open(path, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)
    return len(rows)


n_en = write("english-papers-source.csv", EN_HEADER, EN_ROWS)
print(f"英语 {n_en} 行 | 采集日期 {TODAY}")
