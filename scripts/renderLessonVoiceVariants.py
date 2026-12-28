"""Generate natural neural-TTS narration variants for the signed MATE lesson masters.

Each beat's speech text (from the signed lesson JSON) is synthesized with
Microsoft online neural voices, time-aligned to the beat's original
speechDuration, loudness-normalized, and muxed with the untouched signed
video stream (-c:v copy). The 051 masters themselves are never modified.
"""
import asyncio
import array
import json
import math
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import edge_tts
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/lesson-videos/051"
OUTPUT = SOURCE / "voices"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
RATE = 24000

VARIANTS = {
    "male": {
        "label": "沉稳男声",
        "zh": "zh-CN-YunxiNeural",
        "en": "en-US-AndrewNeural",
        "rate": "-3%",
    },
    "warm": {
        "label": "温柔女声",
        "zh": "zh-CN-XiaoxiaoNeural",
        "en": "en-US-JennyNeural",
        "rate": "-2%",
    },
    "bright": {
        "label": "清亮播报",
        "zh": "zh-CN-YunyangNeural",
        "en": "en-US-AriaNeural",
        "rate": "+0%",
    },
}


def run(*args):
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *map(str, args)], check=True)


def wav_samples(path: Path) -> array.array:
    with wave.open(str(path), "rb") as handle:
        assert handle.getnchannels() == 1 and handle.getframerate() == RATE
        data = array.array("h")
        data.frombytes(handle.readframes(handle.getnframes()))
        return data


def write_wav(path: Path, samples: array.array):
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(samples.tobytes())


async def synth_beat(sem: asyncio.Semaphore, text: str, voice: str, rate: str, dest: Path):
    for attempt in range(4):
        try:
            async with sem:
                await edge_tts.Communicate(text, voice, rate=rate).save(str(dest))
            if dest.stat().st_size > 512:
                return
        except Exception as exc:
            if attempt == 3:
                raise RuntimeError(f"TTS failed for {voice}: {exc}") from exc
            await asyncio.sleep(1.2 * (attempt + 1))


async def make_voice_track(lesson_id: str, data: dict, voice_id: str, spec: dict, work: Path):
    beats = data["beats"]
    sem = asyncio.Semaphore(4)
    clips = []
    async def one(index: int, beat: dict):
        is_en = beat.get("voice") == "en"
        voice = spec["en"] if is_en else spec["zh"]
        mp3 = work / f"{voice_id}-{index:02d}.mp3"
        wav = work / f"{voice_id}-{index:02d}.wav"
        await synth_beat(sem, beat["speech"], voice, spec["rate"], mp3)
        run("-i", mp3, "-vn", "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", wav)
        clips.append((index, beat, wav))
    await asyncio.gather(*(one(i, b) for i, b in enumerate(beats)))
    clips.sort(key=lambda item: item[0])

    total = round(float(data["duration"]) * RATE)
    timeline = array.array("h", [0]) * total
    for _index, beat, wav in clips:
        samples = wav_samples(wav)
        target = max(1, round(float(beat["speechDuration"]) * RATE))
        current = len(samples)
        if current > target * 1.02:
            tempo = min(1.45, current / target)
            sped = work / f"fit-{voice_id}-{_index:02d}.wav"
            run("-i", wav, "-af", f"atempo={tempo:.5f}", "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_s16le", sped)
            samples = wav_samples(sped)
        if len(samples) > target:
            samples = samples[:target]
        fade = min(round(0.012 * RATE), len(samples) // 4)
        for i in range(fade):
            samples[i] = round(samples[i] * i / fade)
            samples[-1 - i] = round(samples[-1 - i] * i / fade)
        start = round(float(beat["start"]) * RATE)
        for i, value in enumerate(samples):
            pos = start + i
            if pos >= total:
                break
            mixed = timeline[pos] + value
            timeline[pos] = max(-32768, min(32767, mixed))

    raw = work / f"raw-{voice_id}.wav"
    norm = work / f"norm-{voice_id}.m4a"
    write_wav(raw, timeline)
    norm_filter = "loudnorm=I=-16:TP=-1.5:LRA=8"
    run("-i", raw, "-af", norm_filter, "-c:a", "aac", "-b:a", "96k", "-ar", str(RATE), "-ac", "1", norm)
    return norm


def render(lesson_id: str, voice_id: str, spec: dict, norm: Path):
    src = SOURCE / f"{lesson_id}.mp4"
    dst = OUTPUT / voice_id / f"{lesson_id}.mp4"
    dst.parent.mkdir(parents=True, exist_ok=True)
    run("-i", src, "-i", norm, "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", dst)
    return dst


async def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    lessons = sys.argv[1:] or ["english-sentence-core", "math-domain-constraints"]
    for lesson_id in lessons:
        data = json.loads((SOURCE / f"{lesson_id}.json").read_text("utf-8"))
        work = Path(tempfile.mkdtemp(prefix="mate-neural-"))
        for voice_id, spec in VARIANTS.items():
            print(f"[{lesson_id}] synthesizing {spec['label']} ({spec['zh']} / {spec['en']})...", flush=True)
            norm = await make_voice_track(lesson_id, data, voice_id, spec, work)
            out = render(lesson_id, voice_id, spec, norm)
            print(f"{lesson_id} / {voice_id}: {out.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
