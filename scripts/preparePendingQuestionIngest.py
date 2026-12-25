from __future__ import annotations

import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
PENDING = ROOT / "题库待分类" / "未分类"
OUT = ROOT / "题库待分类" / "处理结果"

EXCLUDED_NAME_MARKERS = ("需要打印",)
SUPPORTED_DOC_SUFFIXES = {".pdf", ".docx", ".doc", ".png", ".jpg", ".jpeg"}
PAPER_SUFFIXES = {".pdf", ".docx"}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def clean_text(value: str) -> str:
    value = value.replace("\u00a0", " ").replace("\u3000", " ")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    # PDF text layers commonly repeat the provider banner and page counter at
    # page breaks. Remove those layout artifacts before splitting options.
    value = re.sub(r"(?m)^\s*[^\n]{0,80}(?:欣迈专升本|浙江专升本考前|专升本终极测试)[^\n]*$", "", value)
    value = re.sub(r"(?m)^\s*\d+\s*/\s*\d+\s*$", "", value)
    value = re.sub(r"(?m)^\s*\d{1,3}\s*$", "", value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()


def subject_for(path: Path, text: str = "") -> str | None:
    haystack = f"{path.as_posix()} {text[:1200]}"
    if any(token in haystack for token in ("高数", "高等数学", "数学")):
        return "math"
    if any(token in haystack for token in ("英语", "英文", "翻译", "English")):
        return "english"
    return None


def source_label(path: Path) -> str:
    parts = path.relative_to(PENDING).parts
    return "待分类/" + "/".join(parts)


def file_role(path: Path) -> str:
    name = path.name.lower()
    if path.name.endswith(".downloading"):
        return "incomplete"
    if path.suffix.lower() not in SUPPORTED_DOC_SUFFIXES:
        return "ignored"
    if any(marker in path.name for marker in EXCLUDED_NAME_MARKERS):
        return "promotional-image"
    if path.suffix.lower() in {".png", ".jpg", ".jpeg"}:
        return "scan-page"
    if path.suffix.lower() == ".doc":
        return "legacy-doc"
    if any(marker in name for marker in ("答案", "解析", "讲义", "参考答案", "answer", "solution")):
        return "answer"
    return "paper"


def extract_file(path: Path) -> dict[str, Any]:
    suffix = path.suffix.lower()
    role = file_role(path)
    result: dict[str, Any] = {
        "path": str(path.relative_to(ROOT)).replace("\\", "/"),
        "relativePendingPath": str(path.relative_to(PENDING)).replace("\\", "/"),
        "role": role,
        "suffix": suffix,
        "size": path.stat().st_size,
        "sha256": sha256(path),
        "subject": None,
        "pageCount": None,
        "textChars": 0,
        "textLayerQuality": "not-applicable",
        "error": None,
    }
    if role in {"ignored", "incomplete", "promotional-image", "scan-page", "legacy-doc"}:
        if role == "scan-page":
            result["textLayerQuality"] = "none"
        elif role == "legacy-doc":
            result["textLayerQuality"] = "unsupported"
        return result

    text = ""
    try:
        if suffix == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(str(path))
            pages = [(page.extract_text() or "") for page in reader.pages]
            result["pageCount"] = len(pages)
            text = "\n".join(pages)
        elif suffix == ".docx":
            from docx import Document

            document = Document(str(path))
            blocks = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                blocks.extend(" | ".join(cell.text for cell in row.cells) for row in table.rows)
            text = "\n".join(blocks)
        text = clean_text(text)
        result["textChars"] = len(text)
        non_empty_pages = 1
        if suffix == ".pdf":
            non_empty_pages = sum(1 for page in pages if len(page.strip()) >= 80)
            if not text:
                result["textLayerQuality"] = "none"
            elif non_empty_pages == result["pageCount"]:
                result["textLayerQuality"] = "good"
            else:
                result["textLayerQuality"] = "partial"
        else:
            result["textLayerQuality"] = "good" if len(text) >= 80 else "partial"
        result["subject"] = subject_for(path, text)
        result["questionMarkers"] = len(re.findall(r"(?m)^\s*\d{1,3}\s*[.．、)]", text))
        result["optionMarkers"] = len(re.findall(r"(?m)(?:^|\s)[A-H]\s*[.．、:：)]", text))
        result["answerMarkers"] = len(re.findall(r"(?mi)(?:^|\s)\d{1,3}\s*[.．、:：-]?\s*(?:答案\s*[:：]?\s*)?[A-H](?:\b|[.．、])", text))
        result["_text"] = text
    except Exception as exc:  # Keep one corrupt PDF from blocking the batch.
        result["error"] = f"{type(exc).__name__}: {exc}"
        result["textLayerQuality"] = "error"
    return result


def normalize_paper_key(path: Path) -> str:
    value = path.stem.lower()
    value = re.sub(r"(参考答案|答案及解析|答案与解析|答案|解析|讲义版|讲义|含答案|answer|solution)", "", value)
    value = re.sub(r"[（(]?(?:答案|解析)[）)]?", "", value)
    value = re.sub(r"\s+", "", value)
    value = re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", value)
    return value


def answer_maps(answer_text: str) -> tuple[dict[int, str], dict[int, str]]:
    letters: dict[int, str] = {}
    details: dict[int, str] = {}
    lines = [line.strip() for line in answer_text.splitlines() if line.strip()]
    for index, line in enumerate(lines):
        match = re.match(r"^(\d{1,3})\s*[.．、:：-]?\s*(?:答案\s*[:：]?\s*)?([A-H])(?:\b|[.．、])", line, re.I)
        if match:
            number = int(match.group(1))
            letters[number] = match.group(2).upper()
            details[number] = line
            continue
        match = re.match(r"^(\d{1,3})\s*[.．、:：-]?\s*(?:答案\s*[:：]?\s*)?(.{1,180})$", line, re.I)
        if match and not re.match(r"^[A-H](?:\b|[.．、])", match.group(2), re.I):
            number = int(match.group(1))
            details.setdefault(number, line)
    # A few answer sheets use a compact range such as “1-5: ABCDA”.
    for match in re.finditer(r"(\d{1,3})\s*[-~至]\s*(\d{1,3})\s*[:：]?\s*([A-H]{2,})", answer_text, re.I):
        start, end, values = int(match.group(1)), int(match.group(2)), match.group(3).upper()
        if len(values) == end - start + 1:
            for offset, value in enumerate(values):
                letters[start + offset] = value
    return letters, details


def section_for(subject: str | None, context: str) -> tuple[str, str]:
    context = context.lower()
    if subject == "math":
        if any(token in context for token in ("综合题", "comprehensive")):
            return "math-comprehensive", "综合题"
        if any(token in context for token in ("计算题", "calculation")):
            return "math-calculation", "计算题"
        if any(token in context for token in ("填空题", "填空")):
            return "math-fill", "填空题"
        return "math-choice", "选择题"
    if any(token in context for token in ("translation", "翻译")):
        return "english-cn-en", "翻译"
    if any(token in context for token in ("banked cloze", "词库完形")):
        return "english-banked-cloze", "词库完形"
    if any(token in context for token in ("cloze", "完形")):
        return "english-cloze", "完形填空"
    if any(token in context for token in ("short answer", "篇章问答")):
        return "english-short-answer", "篇章问答"
    return "english-reading-choice", "阅读理解"


def split_blocks(text: str) -> list[dict[str, Any]]:
    lines = text.splitlines()
    starts: list[tuple[int, int, str]] = []
    for index, line in enumerate(lines):
        match = re.match(r"^\s*(\d{1,3})\s*[.．、)]\s*(.*)$", line)
        if match:
            starts.append((index, int(match.group(1)), match.group(2).strip()))
    blocks: list[dict[str, Any]] = []
    for position, (start, number, first_line) in enumerate(starts):
        end = starts[position + 1][0] if position + 1 < len(starts) else len(lines)
        body = "\n".join([first_line, *lines[start + 1 : end]]).strip()
        context = "\n".join(lines[max(0, start - 80) : start])
        # Page counters and instruction lists are not questions. A real item usually has
        # choices, a blank marker, or a meaningful stem of at least a few characters.
        if len(body) < 4 or re.match(r"^(答题前|每小题选出|在答题卡)", body):
            continue
        # English format-II sublabels such as “1．__22__” are passage blanks,
        # not standalone questions. The actual numbered blanks are handled by
        # the surrounding group and must not become duplicate q1/q2 records.
        if re.match(r"^__\s*\d{1,3}\s*__", first_line):
            continue
        blocks.append({"number": number, "startLine": start + 1, "endLine": end, "body": body, "context": context})
    return blocks


def parse_options(body: str) -> tuple[str, list[str]]:
    matches = list(re.finditer(r"(?:^|\n|\s)([A-H])\s*[.．、:：)]\s*", body, re.I))
    if len(matches) < 2:
        return clean_text(body), []
    options: list[str] = []
    stem = body[: matches[0].start()].strip()
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(body)
        option = body[match.end() : end].strip()
        # A passage/section header between the last option and the next item is
        # a layout artifact of text extraction, not part of the option text.
        option = re.split(
            r"\n\s*(?:Passage\s+(?:One|Two|Three|Four|\d+)|Questions\s+\d+\s+to\s+\d+|Format\s+[IV]+|Part\s+[IV]+|Section\s+[A-Z]|(?:一|二|三|四)[、.]|参考答案|答案)",
            option,
            maxsplit=1,
            flags=re.I,
        )[0]
        option = clean_text(option)
        if option:
            options.append(option)
    return clean_text(stem), options


def looks_like_question(stem: str, options: list[str], number: int) -> bool:
    if len(stem) < 4 or len(stem) > 4000:
        return False
    if len(options) >= 2:
        return True
    # Keep non-choice items only when they contain a conventional blank or math cue.
    return "____" in stem or "_____" in stem or "（ ）" in stem or "( )" in stem


def build_answer_index(records: list[dict[str, Any]]) -> dict[str, tuple[dict[int, str], dict[int, str], str]]:
    answers: dict[str, tuple[dict[int, str], dict[int, str], str]] = {}
    for record in records:
        if record["role"] != "answer" or record.get("textLayerQuality") not in {"good", "partial"}:
            continue
        key = normalize_paper_key(Path(record["relativePendingPath"]))
        letters, details = answer_maps(record.get("_text", ""))
        if not letters and not details:
            continue
        current = answers.get(key)
        if current is None or len(letters) + len(details) > len(current[0]) + len(current[1]):
            answers[key] = (letters, details, record["relativePendingPath"])
    return answers


def find_answer(record: dict[str, Any], answer_index: dict[str, tuple[dict[int, str], dict[int, str], str]]) -> tuple[dict[int, str], dict[int, str], str | None]:
    key = normalize_paper_key(Path(record["relativePendingPath"]))
    exact = answer_index.get(key)
    if exact:
        return exact
    # Fallback: token overlap within the same top-level batch.
    source_path = Path(record["relativePendingPath"])
    candidates = []
    for candidate_key, value in answer_index.items():
        if key and (key in candidate_key or candidate_key in key):
            candidates.append((len(candidate_key), value))
    if candidates:
        return max(candidates, key=lambda item: item[0])[1]
    return {}, {}, None


def make_candidate(record: dict[str, Any], block: dict[str, Any], answer_index: dict[str, tuple[dict[int, str], dict[int, str], str]]) -> dict[str, Any] | None:
    subject = record.get("subject")
    if subject not in {"english", "math"}:
        return None
    stem, options = parse_options(block["body"])
    if not looks_like_question(stem, options, block["number"]):
        return None
    prefix = hashlib.sha1(record["relativePendingPath"].encode("utf-8")).hexdigest()[:10]
    practice_type, section = section_for(subject, block.get("context", ""))
    letters, details, answer_path = find_answer(record, answer_index)
    answer = letters.get(block["number"], "")
    issues: list[str] = []
    if record.get("textLayerQuality") != "good":
        issues.append("partial-text-layer")
    if subject == "math" and (
        any(char in stem for char in "\uf03d\uf0b3\uf0a3")
        or any(0xE000 <= ord(char) <= 0xF8FF for char in f"{stem} {' '.join(options)}")
    ):
        issues.append("formula-glyph-review")
    if not options and practice_type.endswith("choice"):
        issues.append("options-not-separated")
    if not answer:
        issues.append("answer-not-matched")
    detail_text = details.get(block["number"], "")
    if any(char in f"{stem} {' '.join(options)} {answer} {detail_text}" for char in "\ufffd") or "锟斤拷" in f"{stem} {' '.join(options)} {answer} {detail_text}":
        issues.append("encoding-review")
    if options and answer and re.fullmatch(r"[A-H]", answer.upper()) and ord(answer.upper()) - 65 >= len(options):
        issues.append("answer-out-of-range")
    status = "ready-for-review" if not issues and len(stem) >= 10 else "needs-review"
    return {
        "id": f"pending-{subject}-{prefix}-q{block['number']}-l{block['startLine']}",
        "subject": subject,
        "type": "single" if options else "blank",
        "question": stem,
        "options": options,
        "answer": answer,
        "analysis": details.get(block["number"], ""),
        "section": section,
        "practiceType": practice_type,
        "source": "third-party",
        "sourceLabel": "待分类/" + record["relativePendingPath"],
        "sourceQuestionNo": str(block["number"]),
        "candidateStatus": status,
        "validationIssues": issues,
        "provenance": {
            "paperPath": record["path"],
            "answerPath": answer_path,
            "paperSha256": record["sha256"],
            "lineRange": [block["startLine"], block["endLine"]],
        },
    }


def main() -> int:
    if not PENDING.exists():
        print(f"待分类目录不存在: {PENDING}", file=sys.stderr)
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    paths = [path for path in PENDING.rglob("*") if path.is_file()]
    records = [extract_file(path) for path in paths]
    answer_index = build_answer_index(records)
    candidates: list[dict[str, Any]] = []
    for record in records:
        if record["role"] != "paper" or record.get("textLayerQuality") not in {"good", "partial"}:
            continue
        for block in split_blocks(record.get("_text", "")):
            candidate = make_candidate(record, block, answer_index)
            if candidate:
                candidates.append(candidate)

    for record in records:
        record.pop("_text", None)

    status_counts = Counter(candidate["candidateStatus"] for candidate in candidates)
    role_counts = Counter(record["role"] for record in records)
    quality_counts = Counter(record["textLayerQuality"] for record in records)
    report = {
        "generatedAt": __import__("datetime").datetime.now().astimezone().isoformat(),
        "pendingRoot": str(PENDING.relative_to(ROOT)).replace("\\", "/"),
        "fileCount": len(records),
        "roleCounts": dict(sorted(role_counts.items())),
        "textLayerQualityCounts": dict(sorted(quality_counts.items())),
        "candidateCount": len(candidates),
        "candidateStatusCounts": dict(sorted(status_counts.items())),
        "answerIndexCount": len(answer_index),
        "notes": [
            "候选题仅来自带文字层的试卷/DOCX，未自动纳入扫描图片和未完成下载文件。",
            "third-party 来源必须先确认授权，再进入正式题库和云端发布。",
            "数学公式、翻译题和共享文章题仍需人工核对原页。",
        ],
        "files": records,
    }
    (OUT / "ingest-manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (OUT / "question-candidates.json").write_text(json.dumps({
        "generatedAt": report["generatedAt"],
        "status": "candidate-only",
        "questions": candidates,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (OUT / "README.md").write_text(
        "# 本批题目处理结果\n\n"
        "本目录由 `scripts/preparePendingQuestionIngest.py` 生成。\n\n"
        "- `ingest-manifest.json`：文件指纹、文本层、来源角色和配对结果。\n"
        "- `question-candidates.json`：按题号切分的候选题，仅供审核，不是正式题库。\n\n"
        "候选题全部标记为 `third-party`，在确认版权/授权、复核答案和公式后，才能导入本地正式库并发布云端。\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "files": len(records),
        "candidates": len(candidates),
        "candidateStatusCounts": dict(sorted(status_counts.items())),
        "output": str(OUT.relative_to(ROOT)).replace("\\", "/"),
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
