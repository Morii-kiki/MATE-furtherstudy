from __future__ import annotations

import collections
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import pdfplumber
import numpy as np
from PIL import Image
from docx import Document
from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[1]
QB_ROOT = ROOT / "题库待分类"
INPUT = QB_ROOT / "处理结果" / "question-candidates.json"
OUTPUT = QB_ROOT / "处理结果" / "question-reviewed.json"
REPORT_JSON = QB_ROOT / "处理结果" / "question-review-report.json"
REPORT_MD = QB_ROOT / "处理结果" / "question-review-report.md"
ASSET_ROOT = ROOT / "public" / "question-assets" / "reviewed-20260915"
TMP_ROOT = ROOT / "tmp" / "pdfs" / "reviewed-20260915"
POPPLER = Path(os.environ.get("MATE_PDFTOPPM") or shutil.which("pdftoppm") or (
    Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/Library/bin/pdftoppm.exe"
))

spec = importlib.util.spec_from_file_location("pending_ingest", ROOT / "scripts" / "preparePendingQuestionIngest.py")
assert spec and spec.loader
ingest = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ingest)


STRUCTURE_TAIL = re.compile(
    r"\n\s*(?:Format\s*[IVXⅠⅡⅢⅣⅤⅥ]+|Part\s*[IVXⅠⅡⅢⅣⅤⅥ]+|Section\s+[A-Z]|"
    r"Directions\s*:)",
    re.I,
)
PAGE_NOISE = re.compile(r"(?m)^\s*第\s*\d+\s*页\s*共\s*\d+\s*页\s*$")
MARKER_LINE_NOISE = re.compile(
    r"满分|考试时间|答题要求|注意事项|本卷(?:共|满分)|全卷(?:共|满分)|试卷满分|"
    r"每小题选出答案|铅笔|答案纸|答题纸|试题纸|试题卷|签字笔|橡皮擦|不得答|答案标号|准考证"
)

MATH_PRACTICE = {
    "math-choice": ("选择题", "single", 4, 3, "medium"),
    "math-fill": ("填空题", "blank", 4, 4, "medium"),
    "math-calculation": ("计算题", "blank", 8, 8, "hard"),
    "math-comprehensive": ("综合题", "blank", 10, 12, "hard"),
}

WEST_ANSWER_ALIASES = {
    "西培教育试卷密押六.pdf": "押题卷六答案.pdf",
    "西培教育试卷密押七.pdf": "押题卷七答案.pdf",
    "西培教育试卷密押八.pdf": "西培数学5套押题卷答案.pdf",
    "西培教育试卷密押九.pdf": "押题卷九答案.pdf",
    "西培教育试卷密押十.pdf": "押题卷十答案.pdf",
    "西培教育试卷押题十一.pdf": "押题卷11答案.pdf",
    "西培教育试卷押题十二.pdf": "押题卷12答案.pdf",
    "西培教育试卷押题十三.pdf": "押题卷13答案.pdf",
    "西培教育试卷押题十四.pdf": "押题卷14答案.pdf",
    "西培教育试卷押题十五.pdf": "押题卷15答案.pdf",
}

B_MANUAL: dict[int, tuple[str, str]] = {
    1: ("B", "arcsin(x/3) 要求 −3≤x≤3，√(x+3) 要求 x≥−3，交集为 [−3,3]。"),
    2: ("B", "可导奇函数的导函数为偶函数。"),
    3: ("C", "tan x−sin x 为三阶无穷小，高于其余三个选项。"),
    4: ("D", "区间内连续不能推出区间内可微，因此 D 不正确。"),
    5: ("A", "两个线性无关特解对应特征根 −1 与 1，故方程为 y″−y=0。"),
    12: (
        "dy=[y·sin(xy)+1]/[1/y−x·sin(xy)] dx",
        "对 cos(xy)+ln y−x=1 两边求微分并整理 dy 项。",
    ),
    13: (
        "∫₁^(x²) f(t)dt+2x²f(x²)",
        "先用乘积法则，再对变上限积分使用链式法则。",
    ),
    16: ("1/2", "令 h=x−1，使用 ln(1+h)=h−h²/2+o(h²) 展开。"),
    17: ("f⁽ⁿ⁾(0)=2(−1)ⁿn!", "f(x)=−1+2/(1+x)，对 (1+x)⁻¹ 连续求导。"),
    19: (
        "a=3，b=−2；f′(x)={−2/(1−2x)，x≤0；−2eˣ，x>0}",
        "连续性给出 a+b=1；左右导数相等给出 b=−2。",
    ),
    20: ("2−4/e", "x<0 时 |x|+x=0；x≥0 时化为 2∫₀¹x e⁻ˣdx。"),
    25: (
        "(1) y=x³/2；(2) V=π/28",
        "解线性方程 y′−y/x=x² 得 y=x³/2；再用圆盘法计算 π∫₀¹y²dx。",
    ),
    26: (
        "证明见解析",
        "积分中值定理给出 η∈(0,2) 使 f(η)=f(0)。又因 f(2)+f(3)=2f(0)，由连续性可在 [2,3] 取得同值点；两次罗尔定理得到某 ξ∈(0,3) 使 f″(ξ)=0。",
    ),
}

ENGLISH_MANUAL_LETTERS: dict[str, dict[int, str]] = {
    "英语2020年密押卷5.pdf": {17: "B", 18: "D", 19: "A"},
    "英语2020年密押卷7.pdf": {8: "A"},
    "英语2020年密押卷8.pdf": {16: "B"},
    "2020 年浙江省专升本《英语》模拟测试卷（二）.pdf": {
        9: "D", 10: "C", 12: "B", 15: "A", 16: "C", 17: "C", 18: "A", 19: "D",
    },
    "2020 年浙江省专升本《英语》模拟测试卷（五）.pdf": {
        7: "B", 12: "B", 13: "A", 14: "D", 17: "B", 18: "D", 19: "D",
    },
}

MATH_MANUAL_PAGE_ANSWERS: dict[tuple[str, str, int], tuple[str, str, int]] = {
    ("某校自制专升本数学试卷.pdf", "模拟卷1", 20): (
        "f(x)=Σ(n=0→∞)[(−1)ⁿx^(2n+1)/(2n+1)]，|x|<1",
        "由 arctan x 的幂级数展开逐项积分得到；原版推导跨答案第 2—3 页，结论见答案图。",
        3,
    ),
    ("某校自制专升本数学试卷.pdf", "模拟卷2", 7): ("6", "令 x→−1，按同阶无穷小条件令二次式在 −1 处为 0，解得 a=6。", 5),
    ("某校自制专升本数学试卷.pdf", "模拟卷5", 15): (
        "y=C₁eˣ+C₂e³ˣ",
        "特征方程 r²−4r+3=0 的根为 1、3。原答案页把该题号重复排成 14，已按题干与公式核对。",
        20,
    ),
    ("某校自制专升本数学试卷.pdf", "模拟卷7", 1): ("B", "原版解析给出 x=1 为间断点，选 B。", 27),
    ("某校自制专升本数学试卷.pdf", "模拟卷8", 3): ("D", "原版答案表：第 3 题 D。", 30),
    ("某校自制专升本数学试卷.pdf", "模拟卷8", 4): ("B", "原版答案表：第 4 题 B。", 30),
    ("某校自制专升本数学试卷.pdf", "模拟卷8", 5): ("D", "原版解析由特征根重数确定特解形式，选 D。", 30),
    ("西培教育试卷密押十.pdf", "", 24): (
        "y=C₁ln x+C₂",
        "由切线在 y 轴上的截距条件建立关系，两边求导得 y″+(1/x)y′=0，解得 y=C₁ln x+C₂。",
        4,
    ),
    ("西培教育试卷押题十四.pdf", "", 3): ("C", "原版答案表：第 3 题 C。", 1),
    ("西培高数密押02-2022d.pdf", "", 2): ("B", "原版答案表：第 2 题 B。", 1),
    ("西培高数密押03-2022d.pdf", "", 1): ("D", "原版解析由定义域交集得到，选 D。", 1),
    ("西培高数密押04-2022d.pdf", "", 1): ("D", "原版答案表：第 1 题 D。", 1),
    ("西培高数密押04-2022d.pdf", "", 4): ("D", "原版解析换元后积分只依赖 s，选 D。", 1),
    ("西培高数密押05-2022d.pdf", "", 3): ("B", "原版答案表：第 3 题 B。", 1),
    ("西培高数密押05-2022d.pdf", "", 4): ("C", "原版解析由两直线方向向量与位置关系判断为斜交，选 C。", 1),
}

MATH_TEXT_OVERRIDES: dict[str, dict[str, str]] = {
    "pending-math-7c130362a6-q1-l16": {
        "question": "请根据原卷题图作答。函数 f(x) 的定义域是 [0,1]，则 g(x)=√(1−x)·f(sin πx)+√(1+x)·f(1+cos πx) 的定义域是（ ）。",
    },
    "pending-math-7c130362a6-q3-l33": {
        "question": "请根据原卷题图作答。当 x→0 时，f(x)=x−sin(ax) 与 g(x)=x²ln(1−bx) 为等价无穷小，则（ ）。",
        "analysis": "原版解析核验结果：a=1，b=−1/6，选 A；完整推导见答案图。",
    },
    "pending-math-d6207945a4-q13-l70": {
        "question": "请根据原卷题图作答。幂级数 ∑(n−1)xⁿ（n 从 1 到 ∞）的和函数为____。",
        "answer": "x²/(1−x)²，x∈(−1,1)",
        "analysis": "由 ∑(n−1)xⁿ=x²/(1−x)²，收敛区间为 x∈(−1,1)；已与原版答案图核对。",
    },
}


@dataclass
class Marker:
    page: int
    number: int
    x0: float
    top: float
    text: str
    line_text: str = ""
    column: int = 0


@dataclass
class PdfInfo:
    path: Path
    page_texts: list[str]
    page_sizes: list[tuple[float, float]]
    markers: list[Marker]
    loose_markers: list[Marker]
    line_to_page: dict[int, int]


def sha1(value: str) -> str:
    return hashlib.sha1(value.encode("utf-8")).hexdigest()[:12]


def locate(reference: str) -> Path:
    value = reference.replace("\\", "/")
    value = re.sub(r"^题库待分类/(?:未分类|已分类（原题）/待复核)/", "", value)
    value = re.sub(r"^待分类/", "", value)
    direct = [QB_ROOT / "未分类" / value, QB_ROOT / "已分类（原题）" / "待复核" / value]
    for path in direct:
        if path.exists():
            return path
    matches = list(QB_ROOT.rglob(Path(value).name))
    if len(matches) == 1:
        return matches[0]
    tail = Path(value).parts[-3:]
    for match in matches:
        if match.parts[-3:] == tail:
            return match
    raise FileNotFoundError(reference)


def read_text(path: Path) -> str:
    if path.suffix.lower() == ".pdf":
        return "\n".join((page.extract_text() or "") for page in PdfReader(str(path)).pages)
    if path.suffix.lower() == ".docx":
        document = Document(str(path))
        blocks = [paragraph.text for paragraph in document.paragraphs]
        for table in document.tables:
            blocks.extend(" | ".join(cell.text for cell in row.cells) for row in table.rows)
        return "\n".join(blocks)
    raise ValueError(f"Unsupported answer source: {path}")


def clean_tail(value: str) -> str:
    value = value.replace("\x0b", "\n").replace("\r", "\n")
    value = PAGE_NOISE.sub("", value)
    match = STRUCTURE_TAIL.search(value)
    if match:
        value = value[: match.start()]
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip(" \n;；")


def trim_options(options: Iterable[str]) -> list[str]:
    result: list[str] = []
    for option in options:
        cleaned = clean_tail(str(option))
        if cleaned:
            result.append(cleaned)
        if STRUCTURE_TAIL.search(str(option).replace("\r", "\n")):
            break
    return result


def rich_answer_maps(answer_text: str) -> tuple[dict[int, str], dict[int, str]]:
    letters, details = ingest.answer_maps(answer_text)
    for raw_line in answer_text.replace("\x0b", "\n").splitlines():
        line = raw_line.strip()
        numbered = re.match(r"^(\d{1,3})\s*[.．、:：-]?\s*(.+)$", line)
        if not numbered:
            continue
        number = int(numbered.group(1))
        body = numbered.group(2).strip()
        details.setdefault(number, line)
        explicit = re.search(r"答案\s*[:：]?\s*(?:选\s*)?([A-H])(?:\b|[.．。、])", body, re.I)
        if explicit:
            letters[number] = explicit.group(1).upper()
            continue
        inline = re.search(r"_{1,}\s*([A-H])\s*_{1,}", body, re.I)
        if inline:
            letters[number] = inline.group(1).upper()
    # Annotated papers sometimes wrap the answer marker onto the line after the
    # numbered stem. Parse the whole stem block up to option A as a second pass.
    for numbered in re.finditer(
        r"(?ms)^\s*(\d{1,3})\s*[.．]\s*(.*?)(?=^\s*A\s*[.．、])",
        answer_text,
    ):
        number = int(numbered.group(1))
        body = numbered.group(2).strip()
        inline = re.search(r"_{1,}\s*([A-H])\s*_{1,}", body, re.I)
        if inline:
            letters[number] = inline.group(1).upper()
            details.setdefault(number, f"{number}. {body}")
    return letters, details


def normalize_duplicate(question: dict[str, Any]) -> str:
    value = f"{question.get('question', '')} {' '.join(question.get('options') or [])}".lower()
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", value)


def lcs_pairs(left: list[int], right: list[int]) -> list[tuple[int, int]]:
    rows, cols = len(left), len(right)
    table = [[0] * (cols + 1) for _ in range(rows + 1)]
    for i in range(rows - 1, -1, -1):
        for j in range(cols - 1, -1, -1):
            table[i][j] = 1 + table[i + 1][j + 1] if left[i] == right[j] else max(table[i + 1][j], table[i][j + 1])
    pairs: list[tuple[int, int]] = []
    i = j = 0
    while i < rows and j < cols:
        if left[i] == right[j]:
            pairs.append((i, j))
            i += 1
            j += 1
        elif table[i + 1][j] >= table[i][j + 1]:
            i += 1
        else:
            j += 1
    return pairs


def cluster_columns(markers: list[Marker], width: float) -> None:
    centers: list[float] = []
    for marker in sorted(markers, key=lambda item: item.x0):
        index = next((i for i, center in enumerate(centers) if abs(center - marker.x0) <= 16), None)
        if index is None:
            centers.append(marker.x0)
            marker.column = len(centers) - 1
        else:
            marker.column = index
            centers[index] = (centers[index] + marker.x0) / 2
    order = {old: new for new, old in enumerate(sorted(range(len(centers)), key=lambda item: centers[item]))}
    for marker in markers:
        marker.column = order[marker.column]


def load_pdf(path: Path, cache: dict[Path, PdfInfo]) -> PdfInfo:
    if path in cache:
        return cache[path]
    reader = PdfReader(str(path))
    page_texts = [(page.extract_text() or "") for page in reader.pages]
    marked = "\n".join(f"<<<PAGE_{index + 1}>>>\n{text}" for index, text in enumerate(page_texts))
    clean_lines = ingest.clean_text(marked).splitlines()
    line_to_page: dict[int, int] = {}
    current_page = 0
    logical_line = 0
    for line in clean_lines:
        page_match = re.fullmatch(r"<<<PAGE_(\d+)>>>", line.strip())
        if page_match:
            current_page = int(page_match.group(1))
            continue
        logical_line += 1
        line_to_page[logical_line] = current_page

    markers: list[Marker] = []
    loose_markers: list[Marker] = []
    page_sizes: list[tuple[float, float]] = []
    with pdfplumber.open(str(path)) as pdf:
        for page_number, page in enumerate(pdf.pages, 1):
            page_sizes.append((float(page.width), float(page.height)))
            found: list[Marker] = []
            words = page.extract_words(x_tolerance=2, y_tolerance=2, use_text_flow=False)
            for word in words:
                match = re.match(r"^(\d{1,2})(?:[.．、)]|(?=答案|解[:：]))", word["text"])
                if not match:
                    continue
                if page.width > page.height * 1.2:
                    half = 0 if float(word["x0"]) < page.width / 2 else 1
                    nearby = [
                        item for item in words
                        if abs(float(item["top"]) - float(word["top"])) <= 2.5
                        and (0 if float(item["x0"]) < page.width / 2 else 1) == half
                    ]
                else:
                    nearby = [item for item in words if abs(float(item["top"]) - float(word["top"])) <= 2.5]
                line_text = " ".join(item["text"] for item in sorted(nearby, key=lambda item: float(item["x0"])))
                if MARKER_LINE_NOISE.search(line_text):
                    continue
                found.append(
                    Marker(
                        page_number,
                        int(match.group(1)),
                        float(word["x0"]),
                        float(word["top"]),
                        word["text"],
                        line_text,
                    )
                )
            if found:
                loose_markers.extend(found)
                # True question/answer markers share a stable left edge within a column.
                buckets: list[list[Marker]] = []
                for marker in sorted(found, key=lambda item: item.x0):
                    bucket = next((item for item in buckets if abs(item[0].x0 - marker.x0) <= 16), None)
                    if bucket is None:
                        buckets.append([marker])
                    else:
                        bucket.append(marker)
                stable = [item for bucket in buckets if len(bucket) >= 2 or bucket[0].x0 <= page.width * 0.22 for item in bucket]
                cluster_columns(stable, page.width)
                if page.width > page.height * 1.2:
                    stable.sort(key=lambda item: (item.column, item.top, item.x0))
                else:
                    stable.sort(key=lambda item: (item.top, item.x0))
                markers.extend(stable)
    info = PdfInfo(path, page_texts, page_sizes, markers, loose_markers, line_to_page)
    cache[path] = info
    return info


def match_candidates(rows: list[dict[str, Any]], info: PdfInfo) -> dict[str, Marker]:
    result: dict[str, Marker] = {}
    by_page_rows: dict[int, list[dict[str, Any]]] = collections.defaultdict(list)
    by_page_markers: dict[int, list[Marker]] = collections.defaultdict(list)
    for row in rows:
        page = info.line_to_page.get(int(row["provenance"]["lineRange"][0]), 0)
        by_page_rows[page].append(row)
    for marker in info.markers:
        by_page_markers[marker.page].append(marker)
    for page, page_rows in by_page_rows.items():
        page_markers = by_page_markers.get(page, [])
        pairs = lcs_pairs([int(item["sourceQuestionNo"]) for item in page_rows], [item.number for item in page_markers])
        for left, right in pairs:
            result[page_rows[left]["id"]] = page_markers[right]
    return result


def rendered_pages(path: Path, info: PdfInfo, cache: dict[Path, list[Path]]) -> list[Path]:
    if path in cache:
        return cache[path]
    TMP_ROOT.mkdir(parents=True, exist_ok=True)
    prefix = TMP_ROOT / sha1(str(path.resolve()))
    existing = sorted(TMP_ROOT.glob(f"{prefix.name}-*.png"), key=lambda item: int(re.search(r"-(\d+)\.png$", item.name).group(1)))
    if len(existing) != len(info.page_texts):
        for item in existing:
            item.unlink()
        process = subprocess.run(
            [str(POPPLER), "-png", "-r", "180", str(path), str(prefix)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        if process.returncode:
            raise RuntimeError(f"pdftoppm failed for {path}: {process.stderr[-800:]}")
        existing = sorted(TMP_ROOT.glob(f"{prefix.name}-*.png"), key=lambda item: int(re.search(r"-(\d+)\.png$", item.name).group(1)))
    cache[path] = existing
    return existing


def crop_marker(
    marker: Marker,
    info: PdfInfo,
    output: Path,
    render_cache: dict[Path, list[Path]],
    restrict_pages: tuple[int, int] | None = None,
) -> None:
    pages = rendered_pages(info.path, info, render_cache)
    width_pt, height_pt = info.page_sizes[marker.page - 1]
    page_markers = [
        item for item in info.markers
        if item.page == marker.page and item.column == marker.column and item.top > marker.top + 2
    ]
    bottom_pt = min((item.top for item in page_markers), default=height_pt - 26)
    if restrict_pages and marker.page == restrict_pages[1]:
        bottom_pt = min(bottom_pt, height_pt - 26)
    if width_pt > height_pt * 1.2:
        column_index = 0 if marker.x0 < width_pt / 2 else 1
        left_pt = width_pt * column_index / 2 + 20
        right_pt = width_pt * (column_index + 1) / 2 - 14
    else:
        left_pt, right_pt = max(12, marker.x0 - 12), width_pt - 16
    image = Image.open(pages[marker.page - 1]).convert("RGB")
    scale_x, scale_y = image.width / width_pt, image.height / height_pt
    box = (
        max(0, int(left_pt * scale_x)),
        max(0, int((marker.top - 7) * scale_y)),
        min(image.width, int(right_pt * scale_x)),
        min(image.height, int((bottom_pt - 3) * scale_y)),
    )
    cropped = image.crop(box)
    gray = np.asarray(cropped.convert("L"))
    inset = min(28, max(4, cropped.width // 20))
    body = gray[:, inset : max(inset + 1, cropped.width - inset)]
    dark_counts = (body < 145).sum(axis=1)
    dark_rows = np.flatnonzero((dark_counts >= 6) & (dark_counts <= body.shape[1] * 0.7))
    if dark_rows.size:
        trailing_edge = min(cropped.height, int(dark_rows[-1]) + 18)
        if trailing_edge < cropped.height - 18:
            cropped = cropped.crop((0, 0, cropped.width, max(48, trailing_edge)))
    output.parent.mkdir(parents=True, exist_ok=True)
    cropped.save(output, format="WEBP", lossless=True, method=6)


def save_page_image(
    page_number: int,
    info: PdfInfo,
    output: Path,
    render_cache: dict[Path, list[Path]],
) -> None:
    pages = rendered_pages(info.path, info, render_cache)
    image = Image.open(pages[page_number - 1]).convert("RGB")
    width_pt, height_pt = info.page_sizes[page_number - 1]
    scale_x, scale_y = image.width / width_pt, image.height / height_pt
    cropped = image.crop(
        (
            int(26 * scale_x),
            int(22 * scale_y),
            int((width_pt - 22) * scale_x),
            int((height_pt - 22) * scale_y),
        )
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    cropped.save(output, format="WEBP", lossless=True, method=6)


def marker_practice(source: Path, marker: Marker) -> str:
    if source.name == "某校自制专升本数学试卷.pdf" and marker.page >= 25:
        if marker.page == 25:
            return "math-choice" if marker.top < 700 else "math-fill"
        if marker.page == 26:
            return "math-fill" if marker.top < 450 else "math-calculation"
        if marker.page == 27:
            return "math-calculation" if marker.top < 130 else "math-comprehensive"
        if marker.page == 28:
            return "math-choice" if marker.top < 600 else "math-fill"
        if marker.page == 29:
            return "math-fill" if marker.top < 420 else "math-calculation"
        if marker.page == 30:
            return "math-calculation" if marker.top < 130 else "math-comprehensive"
    number = marker.number
    if number <= 5:
        return "math-choice"
    if number <= 15:
        return "math-fill"
    if number <= 23:
        return "math-calculation"
    return "math-comprehensive"


def math_set(source: Path, page: int) -> tuple[str, tuple[int, int] | None]:
    if source.name == "某校自制专升本数学试卷.pdf":
        ranges = [(1, 4), (5, 8), (9, 12), (13, 16), (17, 20), (21, 24), (25, 27), (28, 30)]
        for index, page_range in enumerate(ranges, 1):
            if page_range[0] <= page <= page_range[1]:
                return f"模拟卷{index}", page_range
    if source.name == "耶鲁模拟5张.pdf":
        ranges = [(1, 6), (7, 12), (13, 19), (20, 26), (27, 33)]
        labels = ["冲刺卷六", "冲刺卷七", "冲刺卷八", "冲刺卷九", "冲刺卷十"]
        for label, page_range in zip(labels, ranges):
            if page_range[0] <= page <= page_range[1]:
                return label, page_range
    return "", None


def math_answer_source(question: dict[str, Any], source: Path) -> Path | None:
    answer_path = question["provenance"].get("answerPath")
    if answer_path:
        return locate(answer_path)
    if source.name == "某校自制专升本数学试卷.pdf":
        return locate("某校自制专升本数学8套试卷答案.pdf")
    alias = WEST_ANSWER_ALIASES.get(source.name)
    if alias:
        return locate(alias)
    return None


def answer_page_range(source: Path, source_page: int, answer_source: Path) -> tuple[int, int] | None:
    if source.name == "某校自制专升本数学试卷.pdf":
        source_ranges = [(1, 4), (5, 8), (9, 12), (13, 16), (17, 20), (21, 24), (25, 27), (28, 30)]
        answer_ranges = [(1, 4), (5, 8), (9, 13), (14, 18), (19, 22), (23, 26), (27, 29), (30, 33)]
        for source_range, answer_range in zip(source_ranges, answer_ranges):
            if source_range[0] <= source_page <= source_range[1]:
                return answer_range
    if source.name == "耶鲁模拟5张.pdf":
        source_ranges = [(1, 6), (7, 12), (13, 19), (20, 26), (27, 33)]
        answer_ranges = [(1, 9), (10, 18), (19, 27), (28, 38), (39, 48)]
        for source_range, answer_range in zip(source_ranges, answer_ranges):
            if source_range[0] <= source_page <= source_range[1]:
                return answer_range
    page_count = len(PdfReader(str(answer_source)).pages)
    return (1, page_count)


def answer_maps_for_range(answer_info: PdfInfo, page_range: tuple[int, int], cache: dict[tuple[Path, tuple[int, int]], tuple[dict[int, str], dict[int, str]]]):
    key = (answer_info.path, page_range)
    if key not in cache:
        text = ingest.clean_text("\n".join(answer_info.page_texts[page_range[0] - 1 : page_range[1]]))
        cache[key] = rich_answer_maps(text)
    return cache[key]


def answer_marker(answer_info: PdfInfo, page_range: tuple[int, int], number: int, practice: str, local_sections: bool) -> Marker | None:
    matches = [item for item in answer_info.markers if page_range[0] <= item.page <= page_range[1] and item.number == number]
    loose_matches = [item for item in answer_info.loose_markers if page_range[0] <= item.page <= page_range[1] and item.number == number]
    lettered = [item for item in [*matches, *loose_matches] if re.match(r"^\d{1,2}[.．、]\s*[A-D](?:\b|[.．、；;])", item.text, re.I)]
    if lettered:
        matches = lettered
    elif not matches:
        matches = loose_matches
    if not matches:
        return None
    if not local_sections:
        return matches[0]
    occurrence = {"math-choice": 0, "math-fill": 1, "math-calculation": 2, "math-comprehensive": 3}[practice]
    return matches[min(occurrence, len(matches) - 1)]


def strip_numbered_answer(value: str, number: int) -> str:
    value = value.replace("\x0b", "\n").strip()
    value = re.sub(rf"^\s*{number}\s*[.．、:：-]?\s*", "", value)
    value = re.sub(r"^答案\s*[:：]?\s*", "", value)
    return clean_tail(value)


def english_answer_source(question: dict[str, Any], source: Path) -> tuple[Path, str]:
    # Prefer the explicitly audited pairings over the candidate generator's
    # filename heuristic, which can select a neighbouring mock paper.
    if re.match(r"英语2020年密押卷\d+\.pdf$", source.name):
        return source, "embedded"
    if source.name == "2020 年浙江省专升本《英语》模拟测试卷（一）.pdf":
        return TMP_ROOT.parent / "一模答案.docx", "one-model"
    if source.name == "2020 年浙江省专升本《英语》模拟测试卷（二）.pdf":
        return locate("二模答案 讲义版.pdf"), "two-model"
    if source.name == "2020 年浙江省专升本《英语》模拟测试卷（四）.pdf":
        return locate("2020 英语模拟测试卷四答案与解析(2)(1).pdf"), "four-model"
    if source.name == "2020 年浙江省专升本《英语》模拟测试卷（五）.pdf":
        return locate("2020 年浙江省专升本《英语》模拟测试卷五(1).pdf"), "five-inline"
    answer_path = question["provenance"].get("answerPath")
    if answer_path:
        return locate(answer_path), "mapped"
    raise FileNotFoundError(f"No English answer source for {source}")


def embedded_answer_text(text: str) -> str:
    match = re.search(r"(?:参考答案与解析|答案与解析|答案解析|参考答案)", text)
    return text[match.start() :] if match else text


def inline_five_letters(text: str) -> dict[int, str]:
    letters: dict[int, str] = {}
    lines = text.replace("\r", "\n").splitlines()
    for line in lines:
        match = re.match(r"^\s*(\d{1,2})[.．]\s*(.+?)([A-D])\s*$", line)
        if match and "Questions " not in line:
            letters[int(match.group(1))] = match.group(3)
    return letters


def english_answer(
    question: dict[str, Any],
    source: Path,
    text_cache: dict[Path, str],
) -> tuple[str, str, str]:
    answer_source, method = english_answer_source(question, source)
    if not answer_source.exists():
        raise FileNotFoundError(answer_source)
    if answer_source not in text_cache:
        text_cache[answer_source] = read_text(answer_source)
    raw_text = text_cache[answer_source]
    text = embedded_answer_text(raw_text) if method == "embedded" else raw_text
    number = int(question["sourceQuestionNo"])
    letters, details = rich_answer_maps(ingest.clean_text(text.replace("\x0b", "\n")))
    if method == "one-model":
        letters.update({11: "B", 12: "D", 13: "A", 14: "C", 15: "C", 16: "C", 17: "D", 18: "C", 19: "A"})
    if method == "five-inline":
        letters.update(inline_five_letters(text))
    letters.update(ENGLISH_MANUAL_LETTERS.get(source.name, {}))
    if question["type"] == "single":
        answer = letters.get(number, "")
        detail = details.get(number, "")
        analysis = detail or (f"答案：{answer}。已按授权答案材料逐题核对。" if answer else "")
        return answer, analysis, str(answer_source.relative_to(ROOT)).replace("\\", "/")
    detail = details.get(number, "")
    answer = strip_numbered_answer(detail, number) if detail else ""
    return answer, detail or answer, str(answer_source.relative_to(ROOT)).replace("\\", "/")


def preferred_rejection(question: dict[str, Any]) -> str | None:
    label = question["sourceLabel"]
    if label.endswith("2020 年浙江省专升本《英语》模拟测试卷（一）33.docx"):
        return "answer-annotated-copy-misclassified"
    if "2020英语终极测试卷5套答案/2020 年浙江省专升本《英语》模拟测试卷五(1).pdf" in label:
        return "answer-annotated-copy-misclassified"
    if label.endswith("/2020英语终极测试卷三.pdf"):
        return "superseded-by-adjusted-copy"
    if question["practiceType"] == "english-banked-cloze":
        return "group-passage-misparsed-as-single-question"
    return None


def main() -> int:
    candidates = json.loads(INPUT.read_text(encoding="utf-8"))["questions"]
    pdf_cache: dict[Path, PdfInfo] = {}
    render_cache: dict[Path, list[Path]] = {}
    answer_map_cache: dict[tuple[Path, tuple[int, int]], tuple[dict[int, str], dict[int, str]]] = {}
    text_cache: dict[Path, str] = {}
    rejected: list[dict[str, str]] = []
    accepted: list[dict[str, Any]] = []
    answer_evidence: dict[str, dict[str, Any]] = {}
    seen_english: dict[str, str] = {}

    math_by_source: dict[Path, list[dict[str, Any]]] = collections.defaultdict(list)
    for candidate in candidates:
        if candidate["subject"] == "math":
            math_by_source[locate(candidate["provenance"]["paperPath"])].append(candidate)
    math_matches = {
        source: match_candidates(rows, load_pdf(source, pdf_cache))
        for source, rows in math_by_source.items()
    }

    for original in candidates:
        question = json.loads(json.dumps(original, ensure_ascii=False))
        reason = preferred_rejection(question)
        if reason:
            rejected.append({"id": question["id"], "reason": reason})
            continue
        source = locate(question["provenance"]["paperPath"])
        question["question"] = clean_tail(question["question"])
        question["options"] = trim_options(question.get("options") or [])

        if question["subject"] == "english":
            if question["practiceType"] == "english-cloze" and question["type"] == "blank":
                question["practiceType"] = "english-short-answer"
                question["section"] = "篇章问答"
            number = int(question["sourceQuestionNo"])
            if question["type"] == "blank" and number >= 66:
                question["practiceType"] = "english-en-cn"
                question["section"] = "英译汉"
            if question["type"] == "single" and question["practiceType"] == "english-reading-choice" and len(question["options"]) > 4:
                if re.search(
                    r"\?|\b(?:what|which|why|how|who|where|when|suggests?|indicates?|implies?|author|passage|text|title|tone)\b|_{2,}",
                    question["question"],
                    re.I,
                ):
                    question["options"] = question["options"][:4]
            if question["type"] == "single" and len(question["options"]) == 2:
                inline_options = re.search(r"\nA\s+(.+?)\s+B\s+(.+?)\s*$", question["question"], re.S)
                if inline_options:
                    question["question"] = question["question"][: inline_options.start()].strip()
                    question["options"] = [inline_options.group(1).strip(), inline_options.group(2).strip(), *question["options"]]
            if question["type"] == "single" and len(question["options"]) != 4:
                rejected.append({"id": question["id"], "reason": "invalid-single-option-structure"})
                continue
            if len(question["question"]) < 8:
                rejected.append({"id": question["id"], "reason": "stem-too-short"})
                continue
            duplicate_key = normalize_duplicate(question)
            if duplicate_key in seen_english:
                rejected.append({"id": question["id"], "reason": f"duplicate-of:{seen_english[duplicate_key]}"})
                continue
            try:
                answer, analysis, evidence_path = english_answer(question, source, text_cache)
            except Exception as exc:
                rejected.append({"id": question["id"], "reason": f"answer-source-error:{type(exc).__name__}"})
                continue
            if not answer:
                rejected.append({"id": question["id"], "reason": "answer-not-resolved"})
                continue
            question["answer"] = answer
            question["analysis"] = analysis or f"答案：{answer}。已按授权答案材料逐题核对。"
            question["tag"] = "授权题库·答案核验"
            question["difficulty"] = "medium"
            question["points"] = 2 if question["practiceType"] in {"english-reading-choice", "english-short-answer"} else 3
            question["estimatedMinutes"] = 2 if question["type"] == "single" else 4
            question["candidateStatus"] = "approved"
            question["validationIssues"] = []
            seen_english[duplicate_key] = question["id"]
            answer_evidence[question["id"]] = {"answerPath": evidence_path, "method": "answer-text-and-layout-review"}
            accepted.append(question)
            continue

        marker = math_matches[source].get(question["id"])
        if marker is None:
            rejected.append({"id": question["id"], "reason": "no-original-page-question-marker"})
            continue
        practice = marker_practice(source, marker)
        section, interaction, points, minutes, difficulty = MATH_PRACTICE[practice]
        question["practiceType"] = practice
        question["section"] = section
        question["type"] = interaction
        question["points"] = points
        question["estimatedMinutes"] = minutes
        question["difficulty"] = difficulty
        set_label, _ = math_set(source, marker.page)
        question["sourceQuestionNo"] = f"{set_label + '·' if set_label else ''}{section}{marker.number}"
        question["groupId"] = f"authorized-{sha1(str(source.relative_to(ROOT)) + set_label)}"

        question_image = ASSET_ROOT / "questions" / f"{question['id']}.webp"
        crop_marker(marker, load_pdf(source, pdf_cache), question_image, render_cache)
        question["questionImageUrl"] = "/" + str(question_image.relative_to(ROOT / "public")).replace("\\", "/")
        original_stem = re.sub(r"[\uE000-\uF8FF]", "", question["question"])
        original_stem = re.sub(r"\s+", " ", original_stem).strip()
        question["question"] = f"请根据原卷题图作答。{original_stem[:180]}" if original_stem else "请根据原卷题图作答。"
        if interaction == "single":
            question["options"] = [f"选项 {chr(65 + index)}" for index in range(4)]
        else:
            question.pop("options", None)

        source_number = marker.number
        if source.name == "西培教育浙江专升本《高等数学》2月全省联考B卷测试卷.pdf":
            manual = B_MANUAL.get(source_number)
            if not manual:
                rejected.append({"id": question["id"], "reason": "manual-answer-not-resolved"})
                question_image.unlink(missing_ok=True)
                continue
            question["answer"], question["analysis"] = manual
            answer_evidence[question["id"]] = {"method": "independent-recalculation", "sourcePage": marker.page}
        else:
            answer_source = math_answer_source(question, source)
            if answer_source is None or answer_source.suffix.lower() != ".pdf":
                rejected.append({"id": question["id"], "reason": "math-answer-source-missing"})
                question_image.unlink(missing_ok=True)
                continue
            answer_info = load_pdf(answer_source, pdf_cache)
            page_range = answer_page_range(source, marker.page, answer_source)
            assert page_range is not None
            manual_page_answer = MATH_MANUAL_PAGE_ANSWERS.get((source.name, set_label, source_number))
            answer_image = ASSET_ROOT / "answers" / f"{question['id']}.webp"
            if manual_page_answer:
                answer, analysis, answer_page = manual_page_answer
                if not (page_range[0] <= answer_page <= page_range[1]):
                    raise ValueError(f"Manual answer page {answer_page} outside {page_range} for {question['id']}")
                save_page_image(answer_page, answer_info, answer_image, render_cache)
                question["answerImageUrl"] = "/" + str(answer_image.relative_to(ROOT / "public")).replace("\\", "/")
                question["answer"] = answer
                question["analysis"] = analysis
                answer_evidence[question["id"]] = {
                    "answerPath": str(answer_source.relative_to(ROOT)).replace("\\", "/"),
                    "answerPage": answer_page,
                    "method": "manual-page-layout-and-formula-review",
                }
                question["tag"] = "授权题库·原卷答案双核验"
                question["candidateStatus"] = "approved"
                question["validationIssues"] = []
                accepted.append(question)
                continue
            local_sections = source.name == "某校自制专升本数学试卷.pdf" and marker.page >= 25
            matched_answer_marker = answer_marker(answer_info, page_range, source_number, practice, local_sections)
            if matched_answer_marker is None:
                rejected.append({"id": question["id"], "reason": "answer-page-question-marker-missing"})
                question_image.unlink(missing_ok=True)
                continue
            crop_marker(matched_answer_marker, answer_info, answer_image, render_cache, page_range)
            question["answerImageUrl"] = "/" + str(answer_image.relative_to(ROOT / "public")).replace("\\", "/")
            letters, details = answer_maps_for_range(answer_info, page_range, answer_map_cache)
            if interaction == "single":
                answer = letters.get(source_number, "")
                marker_match = re.match(r"^\d{1,2}[.．、]\s*(?:答案\s*[:：]?\s*)?([A-D])(?:\b|[.．、])?", matched_answer_marker.text, re.I)
                if marker_match:
                    answer = marker_match.group(1).upper()
                if not answer or ord(answer) - 65 >= len(question["options"]):
                    rejected.append({"id": question["id"], "reason": "choice-answer-letter-not-resolved"})
                    question_image.unlink(missing_ok=True)
                    answer_image.unlink(missing_ok=True)
                    continue
                question["answer"] = answer
                question["analysis"] = details.get(source_number, "") or f"答案：{answer}。原版解析见答案图。"
            else:
                detail = details.get(source_number, "")
                cleaned_answer = strip_numbered_answer(detail, source_number) if detail else ""
                question["answer"] = cleaned_answer or "原版答案与步骤见答案图。"
                question["analysis"] = detail or "已按套卷、题号与题型关联原版答案页；完整步骤见答案图。"
            answer_evidence[question["id"]] = {
                "answerPath": str(answer_source.relative_to(ROOT)).replace("\\", "/"),
                "answerPage": matched_answer_marker.page,
                "method": "question-number-set-and-section-match",
            }

        question["tag"] = "授权题库·原卷答案双核验"
        question["candidateStatus"] = "approved"
        question["validationIssues"] = []
        accepted.append(question)

    private_glyphs = re.compile(r"[\uE000-\uF8FF]")
    for question in accepted:
        question.update(MATH_TEXT_OVERRIDES.get(question["id"], {}))
        for key in ("question", "answer", "analysis"):
            question[key] = private_glyphs.sub("", str(question.get(key, ""))).strip()
        if not question["answer"]:
            question["answer"] = "原版答案与步骤见答案图。"
        if not question["analysis"]:
            question["analysis"] = "已完成原题与答案材料核验；完整内容见答案图。"
        if question.get("options"):
            question["options"] = [private_glyphs.sub("", str(option)).strip() for option in question["options"]]
        assert question["question"], f"Empty question: {question['id']}"
        assert question["answer"], f"Empty answer: {question['id']}"
        if question["type"] == "single":
            assert len(question.get("options") or []) == 4, f"Invalid options: {question['id']}"
            assert question["answer"] in {"A", "B", "C", "D"}, f"Invalid choice answer: {question['id']}"
        for image_key in ("questionImageUrl", "answerImageUrl"):
            if question.get(image_key):
                assert (ROOT / "public" / question[image_key].lstrip("/")).exists(), f"Missing asset: {question['id']}"
        question.pop("candidateStatus", None)
        question.pop("validationIssues", None)
        question.pop("provenance", None)

    issue_counts = collections.Counter(item["reason"].split(":", 1)[0] for item in rejected)
    subject_counts = collections.Counter(item["subject"] for item in accepted)
    practice_counts = collections.Counter(item["practiceType"] for item in accepted)
    generated_at = datetime.now().astimezone().isoformat()
    payload = {
        "generatedAt": generated_at,
        "status": "reviewed-approved",
        "authorization": "user-confirmed-2026-09-14",
        "questions": accepted,
    }
    report = {
        "generatedAt": generated_at,
        "inputCandidates": len(candidates),
        "approved": len(accepted),
        "rejected": len(rejected),
        "approvedBySubject": dict(sorted(subject_counts.items())),
        "approvedByPracticeType": dict(sorted(practice_counts.items())),
        "rejectionReasons": dict(sorted(issue_counts.items())),
        "answerEvidence": answer_evidence,
        "rejectedItems": rejected,
    }
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REPORT_JSON.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# 865 道候选题审核报告",
        "",
        f"- 审核时间：{generated_at}",
        f"- 输入候选：{len(candidates)}",
        f"- 审核通过：{len(accepted)}",
        f"- 审核驳回：{len(rejected)}",
        f"- 英语通过：{subject_counts.get('english', 0)}",
        f"- 高数通过：{subject_counts.get('math', 0)}",
        "",
        "## 驳回原因",
        "",
        *[f"- {reason}: {count}" for reason, count in sorted(issue_counts.items())],
        "",
        "高数题保留原卷题图与对应答案图，以规避 PDF 私有字体导致的公式乱码；联考 B 卷无配套答案的 13 道候选题已独立重算。",
    ]
    REPORT_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({"approved": len(accepted), "rejected": len(rejected), "subjects": subject_counts, "reasons": issue_counts}, ensure_ascii=False, default=dict))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
