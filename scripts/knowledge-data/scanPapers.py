"""扫描 public/papers 下全部试卷 PDF（只读），输出页数、文本层、哈希、首页摘要。

用法：
    python scripts/knowledge-data/scanPapers.py > tmp/papers-scan.json
依赖：pypdf
"""
import hashlib
import json
import os
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[2] / "public" / "papers"

rows = []
for subject in sorted(p.name for p in ROOT.iterdir() if p.is_dir()):
    for kind in sorted(p.name for p in (ROOT / subject).iterdir() if p.is_dir()):
        folder = ROOT / subject / kind
        for path in sorted(folder.glob("*.pdf")):
            item = {
                "subject": subject,
                "kind": kind,
                "year": path.stem,
                "bytes": path.stat().st_size,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            }
            try:
                reader = PdfReader(str(path))
                item["pages"] = len(reader.pages)
                text_pages, chars, head = 0, 0, ""
                for page in reader.pages:
                    try:
                        text = page.extract_text() or ""
                    except Exception:
                        text = ""
                    if text.strip():
                        text_pages += 1
                        chars += len(text)
                        if not head:
                            head = " ".join(text.split())[:160]
                item.update({"textPages": text_pages, "textChars": chars, "head": head})
            except Exception as exc:  # noqa: BLE001
                item["error"] = str(exc)
            rows.append(item)

print(json.dumps(rows, ensure_ascii=False, indent=1))
