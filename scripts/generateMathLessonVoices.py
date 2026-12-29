"""Generate Chinese voice tracks for math video lessons with edge-tts.

The browser video player synchronizes these per-scene audio tracks with the
animated formula/diagram canvas, so no local video encoder is required.
Input: tmp/math-lesson-scripts.json (exportMathLessonScripts.mjs).
Output: public/lesson-voices/2026/<lessonId>/<scene>-<voice>.mp3 + manifest.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parents[1]
VOICES = {
    'xiaoxiao': {'engine': 'zh-CN-XiaoxiaoNeural', 'label': '晓晓 · 女声'},
    'yunxi': {'engine': 'zh-CN-YunxiNeural', 'label': '云希 · 男声'},
}
# math-domain-constraints already ships an embedded-voice MP4 (lesson-videos/051).
SKIP = {'math-domain-constraints'}


def split_captions(narration: str):
    parts = [part.strip() for part in re.split(r'(?<=[。！？；：!?;])', narration) if part.strip()]
    merged = []
    for part in parts:
        if merged and len(merged[-1]) + len(part) < 18:
            merged[-1] += part
        else:
            merged.append(part)
    return merged or [narration]


async def synthesize(voice: str, text: str, target: Path, sem: asyncio.Semaphore):
    async with sem:
        for attempt in range(3):
            try:
                await edge_tts.Communicate(text, voice, rate='+4%').save(str(target))
                return
            except Exception:
                if attempt == 2:
                    raise
                await asyncio.sleep(1.2 * (attempt + 1))


async def generate(unit, out_root: Path, sem: asyncio.Semaphore):
    lesson_id = unit['id']
    folder = out_root / lesson_id
    folder.mkdir(parents=True, exist_ok=True)
    jobs = []
    for index, scene in enumerate(unit['scenes']):
        for key, meta in VOICES.items():
            jobs.append((key, index, folder / f'{index}-{key}.mp3', meta['engine'], scene['narration']))
    await asyncio.gather(*[
        synthesize(engine, narration, target, sem)
        for key, index, target, engine, narration in jobs
    ])
    manifest = {
        'id': lesson_id,
        'title': unit['title'],
        'moduleCode': unit.get('moduleCode'),
        'voices': [{'id': key, 'label': meta['label'], 'engine': meta['engine']} for key, meta in VOICES.items()],
        'scenes': [
            {
                'title': scene['title'],
                'captions': split_captions(scene['narration']),
                'audio': {key: f'/lesson-voices/2026/{lesson_id}/{index}-{key}.mp3' for key in VOICES},
            }
            for index, scene in enumerate(unit['scenes'])
        ],
    }
    (folder / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'DONE {lesson_id}: {len(unit["scenes"])} scenes x {len(VOICES)} voices', flush=True)


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', help='generate a single lesson id')
    parser.add_argument('--workers', type=int, default=5)
    args = parser.parse_args()
    units = json.loads((ROOT / 'tmp/math-lesson-scripts.json').read_text(encoding='utf-8'))
    units = [unit for unit in units if unit['id'] not in SKIP]
    if args.only:
        units = [unit for unit in units if unit['id'] == args.only]
        assert units, f'unknown lesson: {args.only}'
    out_root = ROOT / 'public/lesson-voices/2026'
    sem = asyncio.Semaphore(args.workers)
    for unit in units:
        await generate(unit, out_root, sem)


if __name__ == '__main__':
    asyncio.run(main())
