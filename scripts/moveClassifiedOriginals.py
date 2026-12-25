from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DROP = ROOT / "题库待分类"
UNCLASSIFIED = DROP / "未分类"
CLASSIFIED = DROP / "已分类（原题）"
REVIEW = CLASSIFIED / "待复核"
RULE_FILE = DROP / "分类规则,md"
CANDIDATES = DROP / "处理结果" / "question-candidates.json"
LOG_FILE = CLASSIFIED / "分类记录.json"


def digest(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def relative_from_unclassified(value: str) -> Path:
    normalized = value.replace("\\", "/")
    marker = "题库待分类/未分类/"
    if normalized.startswith(marker):
        return Path(normalized[len(marker) :])
    prefix = "未分类/"
    if normalized.startswith(prefix):
        return Path(normalized[len(prefix) :])
    raise ValueError(f"来源路径不在未分类目录中: {value}")


def main() -> int:
    # The rule file is a deliberate guardrail: this script must not move files
    # if the classification workflow has not been documented/read first.
    if not RULE_FILE.exists() or not RULE_FILE.read_text(encoding="utf-8").strip():
        raise SystemExit(f"缺少分类规则文件: {RULE_FILE}")
    if not CANDIDATES.exists():
        raise SystemExit(f"缺少候选题清单: {CANDIDATES}")

    payload = json.loads(CANDIDATES.read_text(encoding="utf-8"))
    questions = payload.get("questions", [])
    source_values: set[str] = set()
    for item in questions:
        provenance = item.get("provenance") or {}
        if provenance.get("paperPath"):
            source_values.add(provenance["paperPath"])
        if provenance.get("answerPath"):
            source_values.add("题库待分类/未分类/" + provenance["answerPath"].lstrip("/\\"))

    files: list[dict[str, str | int]] = []
    missing: list[str] = []
    skipped: list[dict[str, str]] = []
    already_classified = 0
    for source_value in sorted(source_values):
        relative = relative_from_unclassified(source_value)
        source = (UNCLASSIFIED / relative).resolve()
        target = (REVIEW / relative).resolve()
        if CLASSIFIED.resolve() not in target.parents:
            raise SystemExit(f"目标路径越界: {target}")
        target.parent.mkdir(parents=True, exist_ok=True)
        if not source.is_file() and target.is_file():
            files.append({
                "source": str(source.relative_to(ROOT)).replace("\\", "/"),
                "target": str(target.relative_to(ROOT)).replace("\\", "/"),
                "sha256": digest(target),
                "action": "already-classified",
            })
            already_classified += 1
            continue
        if not source.is_file() or UNCLASSIFIED.resolve() not in source.parents:
            missing.append(source_value)
            continue
        source_hash = digest(source)
        if target.exists():
            target_hash = digest(target)
            if source_hash != target_hash:
                skipped.append({"source": str(source), "target": str(target), "reason": "目标同名文件哈希不同"})
                continue
            source.unlink()
            action = "deduplicated"
        else:
            shutil.move(str(source), str(target))
            action = "moved"
        files.append({
            "source": str(source.relative_to(ROOT)).replace("\\", "/"),
            "target": str(target.relative_to(ROOT)).replace("\\", "/"),
            "sha256": source_hash,
            "action": action,
        })

    CLASSIFIED.mkdir(parents=True, exist_ok=True)
    log = {
        "generatedAt": datetime.now().astimezone().isoformat(),
        "ruleFile": str(RULE_FILE.relative_to(ROOT)).replace("\\", "/"),
        "candidateFile": str(CANDIDATES.relative_to(ROOT)).replace("\\", "/"),
        "candidateCount": len(questions),
        "readyCount": sum(1 for item in questions if item.get("candidateStatus") == "ready-for-review"),
        "reviewCount": sum(1 for item in questions if item.get("candidateStatus") == "needs-review"),
        "movedCount": len(files),
        "alreadyClassifiedCount": already_classified,
        "missingCount": len(missing),
        "skippedCount": len(skipped),
        "destination": str(REVIEW.relative_to(ROOT)).replace("\\", "/"),
        "files": files,
        "missing": missing,
        "skipped": skipped,
        "note": "按候选题来源路径移动；仍有待复核的原文件统一放在已分类（原题）/待复核，未建立候选记录的文件继续留在未分类。",
    }
    LOG_FILE.write_text(json.dumps(log, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "candidateCount": len(questions),
        "movedCount": len(files),
        "missingCount": len(missing),
        "skippedCount": len(skipped),
        "destination": str(REVIEW.relative_to(ROOT)).replace("\\", "/"),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
