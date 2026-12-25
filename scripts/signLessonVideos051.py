"""Sign the two original MATE lesson masters, never student uploads or exam papers.

Usage: python scripts/signLessonVideos051.py PATH_TO_FROZEN_048 [--output OUT]
Requires Pillow, imageio-ffmpeg and a local font; no network, TTS or API keys.
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont, ImageStat

ROOT = Path(__file__).resolve().parents[1]
CREATOR = json.loads((ROOT / "src/data/creator.json").read_text("utf-8"))
MASTERS = {
    "math-domain-constraints": "c0ebefd84e1f0154939df22b43197c3cc4d374ab1880ab7188a6842ec52434e8",
    "english-sentence-core": "3bbfa77998cd0a52db64a991df763eca8c6cdfcd01713b908dd0763a9e94f505",
}
# Empty middle of the 1920x1080 title strip, above all lesson diagrams and captions.
X, Y, WIDTH, HEIGHT = 740, 25, 440, 56


def run(*args):
    return subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error",
                           "-nostdin", *map(str, args)], check=True, stdout=subprocess.PIPE).stdout


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def make_seal(png, font_file):
    # The concave diamond is drawn as paths so a fallback font cannot show a tofu box.
    icon, byline = CREATOR["signature"].split(" ", 1)
    if icon != "⟡":
        raise ValueError("The engraved symbol must match creator.json")
    image = Image.new("RGBA", (WIDTH * 2, HEIGHT * 2))
    draw = ImageDraw.Draw(image)
    face = ImageFont.truetype(font_file, 74)
    span = draw.textlength(byline, font=face)
    left = round((image.width - span - 82) / 2)
    fill = "#3C5874"
    points = []
    for a, b, c in [((32, 0), (34, 29), (62, 32)), ((62, 32), (34, 35), (32, 64)),
                    ((32, 64), (30, 35), (2, 32)), ((2, 32), (30, 29), (32, 0))]:
        for i in range(13):
            t = i / 12
            points.append((left + (1-t)**2*a[0] + 2*(1-t)*t*b[0] + t*t*c[0],
                           24 + (1-t)**2*a[1] + 2*(1-t)*t*b[1] + t*t*c[1]))
    draw.line(points, fill=fill, width=5, joint="curve")
    draw.text((left + 82, image.height / 2), byline, font=face, anchor="lm", fill=fill)
    seal = image.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    seal.save(png)
    return seal.getchannel("A").point(lambda alpha: 255 if alpha > 210 else 0)


def verify_stamp(file, mask, position):
    raw = run("-ss", position, "-i", file, "-frames:v", 1, "-vf", f"crop={WIDTH}:{HEIGHT}:{X}:{Y}",
              "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1")
    patch = Image.frombytes("RGB", (WIDTH, HEIGHT), raw).convert("L")
    if ImageStat.Stat(patch, mask=mask).mean[0] > 125:
        raise ValueError(f"Signature pixels not present: {file.name} at {position}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("masters", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "public/lesson-videos/051")
    parser.add_argument("--font", default="C:/Windows/Fonts/seguisb.ttf")
    args = parser.parse_args()
    source, target = args.masters.resolve(), args.output.resolve()
    if target.exists() or target == source:
        raise ValueError("Use a new output directory; refusing to overwrite a master or earlier delivery.")
    for lesson, expected in MASTERS.items():
        if digest(source / f"{lesson}.mp4") != expected:
            raise ValueError(f"Not the verified original 048 master: {lesson}")
    target.parent.mkdir(parents=True, exist_ok=True)
    # Nothing becomes a public deliverable until BOTH videos have passed checks.
    with tempfile.TemporaryDirectory(prefix="mate-sign-work-", dir=target.parent.parent.parent) as tmp:
        work = Path(tmp)
        delivery = work / "051"
        delivery.mkdir()
        seal = work / "seal.png"
        mask = make_seal(seal, args.font)
        for lesson in MASTERS:
            original = source / f"{lesson}.mp4"
            signed = delivery / original.name
            run("-i", original, "-i", seal, "-filter_complex", f"[0:v][1:v]overlay={X}:{Y}[signed]",
                "-map", "[signed]", "-map", "0:a:0", "-map_metadata", "-1", "-c:v", "libx264",
                "-threads", 4, "-preset", "veryfast", "-crf", 18, "-pix_fmt", "yuv420p", "-c:a", "copy",
                "-metadata", f"artist={CREATOR['author']}", "-metadata", f"copyright={CREATOR['signature']}",
                "-metadata", f"comment={CREATOR['website']}", "-movflags", "+faststart", signed)
            audio_hash = lambda item: run("-i", item, "-map", "0:a:0", "-c:a", "copy", "-f", "hash", "-")
            if audio_hash(original) != audio_hash(signed):
                raise ValueError(f"Audio changed: {lesson}")
            data = json.loads((source / f"{lesson}.json").read_text("utf-8"))
            for position in (0, data["duration"]/2, data["duration"]-1):
                verify_stamp(signed, mask, position)
            poster = delivery / f"{lesson}.jpg"
            run("-i", signed, "-frames:v", 1, "-q:v", 2, poster)
            for suffix in (".vtt", ".chapters.vtt"):
                shutil.copyfile(source / (lesson+suffix), delivery / (lesson+suffix))
            data.update(creator=CREATOR["signature"], website=CREATOR["website"], videoSha256=digest(signed),
                        masterSha256=MASTERS[lesson], posterSha256=digest(poster))
            (delivery / f"{lesson}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", "utf-8")
            print(f"Verified {signed.name}: {signed.stat().st_size} bytes, {data['videoSha256']}", flush=True)
        delivery.rename(target)


if __name__ == "__main__":
    main()
