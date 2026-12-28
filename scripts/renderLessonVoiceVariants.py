"""Generate alternate narration voice videos for the signed MATE lesson masters.

Uses only local ffmpeg (no network, no TTS key). The signed 051 masters stay
untouched; each variant copies the original video stream byte-for-byte and
replaces only the audio track with a pitch/timbre-processed narration synced
to the exact beat timeline.
"""
import json
import subprocess
import tempfile
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/lesson-videos/051"
OUTPUT = SOURCE / "voices"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# Ratio changes pitch while atempo = 1/ratio keeps the exact beat timing.
VARIANTS = {
    "male": {
        "label": "沉稳男声",
        "ratio": 0.78,
        "filters": "equalizer=f=180:t=q:w=1:g=3,lowpass=f=7200,acompressor=threshold=0.12:ratio=2:attack=20:release=200,alimiter=limit=0.95",
    },
    "warm": {
        "label": "温柔女声",
        "ratio": 1.12,
        "filters": "highpass=f=110,equalizer=f=3200:t=q:w=1:g=-1.5,alimiter=limit=0.95",
    },
    "bright": {
        "label": "清亮播报",
        "ratio": 1.25,
        "filters": "equalizer=f=2600:t=q:w=1:g=2.5,acompressor=threshold=0.15:ratio=2:attack=15:release=150,alimiter=limit=0.95",
    },
}


def run(*args):
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *map(str, args)], check=True)


def render(lesson_id: str, duration: float, voice_id: str, spec: dict):
    ratio = spec["ratio"]
    src = SOURCE / f"{lesson_id}.mp4"
    dst = OUTPUT / voice_id / f"{lesson_id}.mp4"
    dst.parent.mkdir(parents=True, exist_ok=True)
    chain = (
        f"asetrate={round(24000 * ratio)},aresample=24000,"
        f"atempo={round(1 / ratio, 6)},{spec['filters']}"
    )
    with tempfile.TemporaryDirectory(prefix="mate-voice-", dir=dst.parent) as folder:
        audio = Path(folder) / "voice.m4a"
        run("-i", src, "-map", "0:a:0", "-vn", "-af", chain, "-t", f"{duration:.3f}",
            "-c:a", "aac", "-b:a", "96k", "-ar", "24000", "-ac", "1", audio)
        run("-i", src, "-i", audio, "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", dst)
    return dst


def main():
    for lesson_id in ("english-sentence-core", "math-domain-constraints"):
        data = json.loads((SOURCE / f"{lesson_id}.json").read_text("utf-8"))
        for voice_id, spec in VARIANTS.items():
            out = render(lesson_id, float(data["duration"]), voice_id, spec)
            print(f"{lesson_id} / {voice_id} ({spec['label']}): {out.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()
