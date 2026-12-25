"""Render original, narrated lesson films. Requires Pillow + imageio-ffmpeg.

Voice files are generated separately by synthesizeLessonVoice048.ps1. No account,
API key, user data or external footage is used. Output: H.264/AAC MP4, poster,
captions, chapter track and a reproducible narration/timing manifest.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import subprocess
import wave
from functools import lru_cache
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
W, H, FPS, RATE = 1920, 1080, 30, 24000
BG, INK, MUTED = '#F1F4F8', '#172C45', '#65758B'
BLUE, GREEN, AMBER, PURPLE = '#2868C7', '#137E69', '#B5741F', '#795BB1'
FONT_DIR = Path('C:/Windows/Fonts')


@lru_cache(maxsize=80)
def font(size, kind='cn'):
    names = {'cn': 'msyh.ttc', 'bold': 'msyhbd.ttc', 'en': 'cambria.ttc', 'sans': 'segoeui.ttf'}
    return ImageFont.truetype(str(FONT_DIR / names[kind]), size)


def label(draw, xy, value, size=40, fill=INK, kind='cn', anchor=None):
    draw.text(xy, value, font=font(size, kind), fill=fill, anchor=anchor)


def wrap(draw, value, max_width, size=40, kind='cn'):
    lines, line = [], ''
    for char in value:
        if char == '\n' or (line and draw.textlength(line + char, font=font(size, kind)) > max_width):
            lines.append(line.rstrip())
            line = '' if char == '\n' else char.lstrip()
        else:
            line += char
    if line:
        lines.append(line.rstrip())
    return lines


def paragraph(draw, xy, value, max_width, size=36, fill=MUTED, spacing=16, kind='cn'):
    lines = wrap(draw, value, max_width, size, kind)
    for index, line in enumerate(lines):
        label(draw, (xy[0], xy[1] + index * (size + spacing)), line, size, fill, kind)
    return len(lines) * (size + spacing)


def pill(draw, box, value, color=BLUE, size=36):
    draw.rounded_rectangle(box, radius=18, fill='#F0F4FA')
    label(draw, ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), value, size, color, anchor='mm')


def formula(draw, numerator='√(x − 1)', denominator='x − 2', top=286, name='f'):
    label(draw, (175, top + 80), f'{name}(x) =', 84, INK, 'en', anchor='lm')
    center = 800
    width = max(draw.textlength(numerator, font=font(100, 'en')), draw.textlength(denominator, font=font(88, 'en'))) + 54
    label(draw, (center, top + 38), numerator, 100, BLUE, 'en', anchor='mm')
    draw.line((center - width / 2, top + 105, center + width / 2, top + 105), fill=INK, width=4)
    label(draw, (center, top + 164), denominator, 88, AMBER, 'en', anchor='mm')


def number_line(draw, y=640, low=-1, high=6, start=1, hole=None, strict=False, progress=1):
    left, right = 175, 1150
    pos = lambda value: left + (value - low) / (high - low) * (right - left)
    draw.line((left, y, right + 16, y), fill='#CAD3DE', width=4)
    draw.polygon([(right + 26, y), (right + 10, y - 9), (right + 10, y + 9)], fill='#CAD3DE')
    for value in range(math.ceil(low), math.floor(high) + 1):
        x = pos(value)
        draw.line((x, y - 9, x, y + 9), fill='#9CAABD', width=2)
        label(draw, (x, y + 38), str(value).replace('-', '−'), 30, MUTED, 'sans', anchor='mm')
    begin, end = pos(start), pos(start) + (right - pos(start)) * progress
    draw.line((begin, y, end, y), fill=BLUE, width=13)
    if progress > .95:
        draw.polygon([(right + 24, y), (right + 4, y - 12), (right + 4, y + 12)], fill=BLUE)
    draw.ellipse((begin - 12, y - 12, begin + 12, y + 12), fill='white' if strict else BLUE, outline=BLUE, width=5)
    if hole is not None and pos(hole) <= end:
        x = pos(hole)
        draw.ellipse((x - 15, y - 15, x + 15, y + 15), fill='white', outline=AMBER, width=6)


def side_notes(draw, cue, notes, active=0, color=BLUE):
    label(draw, (1320, 254), '这一刻，想清楚', 26, MUTED)
    paragraph(draw, (1320, 308), cue, 472, 43, INK, 14)
    for i, note in enumerate(notes):
        y = 486 + i * 96
        draw.ellipse((1322, y + 9, 1333, y + 20), fill=color if i == active else '#BFCBDA')
        paragraph(draw, (1355, y), note, 435, 31, color if i == active else MUTED, 9)


def domain_board(draw, visual, beat, p):
    state = visual.replace('domain-', '')
    pill(draw, (112, 238, 407, 290), '本课：实数范围', MUTED, 25)
    if state == 'recap':
        for i, (title, line) in enumerate([
            ('列出所有限制', '平方根内非负；分母不为零'),
            ('同时满足，求交集', '任何一关不通过，都不能保留'),
            ('检查端点，再写区间', '能取用方括号；不能取用圆括号'),
        ]):
            y = 340 + i * 145
            draw.ellipse((132, y + 4, 198, y + 70), fill=[BLUE, AMBER, GREEN][i])
            label(draw, (165, y + 36), str(i + 1), 36, 'white', 'sans', anchor='mm')
            label(draw, (234, y), title, 43, INK)
            label(draw, (234, y + 63), line, 31, MUTED)
        side_notes(draw, beat['cue'], ['先独立做题', '讲解题不当测评分', '隔天，再用新题复测'], 0, GREEN)
        return
    if state in ('contrast', 'strict'):
        formula(draw, '1', '√(x − 1)', top=292, name='g')
        pill(draw, (152, 515, 650, 588), 'x − 1 ≥ 0', BLUE, 44)
        pill(draw, (674, 515, 1172, 588), '√(x − 1) ≠ 0', AMBER, 44)
        if state == 'strict':
            label(draw, (662, 744), 'x − 1 > 0    ⇒    x > 1', 61, GREEN, 'en', anchor='mm')
            number_line(draw, 654, start=1, strict=True, progress=p)
        else:
            label(draw, (662, 716), '根号内非负  +  分母不为零', 43, INK, anchor='mm')
        side_notes(draw, beat['cue'], ['平方根内不能为负', '分母还必须不为零', '把两个条件合起来'], 2 if state == 'strict' else 1, AMBER)
        return
    is_quiz = state in ('quiz', 'answer')
    formula(draw, '√(x + 3)' if is_quiz else '√(x − 1)', 'x − 4' if is_quiz else 'x − 2', name='g' if is_quiz else 'f')
    if state == 'intro':
        pill(draw, (158, 574, 652, 658), '①  根式能不能计算？', BLUE, 35)
        pill(draw, (682, 574, 1176, 658), '②  分母会不会为零？', AMBER, 35)
        label(draw, (665, 751), '每一条限制，都要通过', 43, INK, anchor='mm')
        side_notes(draw, beat['cue'], ['先找结构里的限制', '分别列出条件', '最后，才写定义域'], 0)
        return
    if state == 'quiz':
        pill(draw, (160, 566, 1166, 646), '根号的条件：__________', BLUE, 44)
        pill(draw, (160, 679, 1166, 759), '分母的条件：__________', AMBER, 44)
        side_notes(draw, beat['cue'], ['先自己写出条件', '再画出允许范围', '保留端点还是挖空？'], 0)
        return
    root_shown = state != 'root'
    pill(draw, (152, 510, 650, 582), 'x ≥ −3' if is_quiz else ('x − 1 ≥ 0' if state == 'root' else 'x ≥ 1'), BLUE, 45)
    denominator_shown = state in ('denominator', 'predict', 'hole', 'intersection', 'test', 'interval', 'answer')
    if denominator_shown:
        pill(draw, (674, 510, 1172, 582), 'x ≠ 4' if is_quiz else 'x ≠ 2', AMBER, 45)
    else:
        label(draw, (922, 546), '先检查平方根', 32, MUTED, anchor='mm')
    hole_shown = state in ('hole', 'intersection', 'test', 'interval', 'answer')
    if root_shown and state != 'test':
        number_line(draw, 655, low=-4 if is_quiz else -1, high=6, start=-3 if is_quiz else 1, hole=(4 if is_quiz else 2) if hole_shown else None, progress=p if state in ('ray', 'answer') else 1)
    if state == 'root':
        label(draw, (665, 704), 'x − 1 ≥ 0', 84, BLUE, 'en', anchor='mm')
    elif state == 'one':
        label(draw, (665, 758), 'x = 1：√0 = 0，分母为 −1', 41, INK, anchor='mm')
    elif state == 'predict':
        label(draw, (665, 762), '2 能通过两道检查吗？', 44, INK, anchor='mm')
    elif state in ('interval', 'answer'):
        label(draw, (665, 755), '[−3, 4) ∪ (4, +∞)' if is_quiz else '[1, 2) ∪ (2, +∞)', 71, GREEN, 'en', anchor='mm')
    elif state == 'test':
        for i, (value, ok) in enumerate([(0, False), (1, True), (2, False), (3, True)]):
            x = 154 + i * 259
            draw.rounded_rectangle((x, 625, x + 232, 785), radius=18, fill='#EEF8F5' if ok else '#FAF2E9')
            label(draw, (x + 116, 674), str(value), 58, INK, 'sans', anchor='mm')
            label(draw, (x + 116, 739), '可以' if ok else '不可以', 31, GREEN if ok else AMBER, anchor='mm')
    elif state in ('intersection', 'hole'):
        label(draw, (665, 757), '同时满足  x ≥ 1  和  x ≠ 2', 44, INK, anchor='mm')
    side_notes(draw, beat['cue'], ['平方根：根号内 ≥ 0', '分母：不能等于 0', '合法输入，必须同时通过'], 2 if hole_shown else (1 if denominator_shown else 0), GREEN if hole_shown else BLUE)


def english_parts(visual):
    if 'book' in visual or visual in ('syntax-method', 'syntax-caution'):
        return 'The book', 'that Mia borrowed yesterday', 'explains', 'the topic clearly.', 'book'
    if 'quiz' in visual or visual in ('syntax-answer', 'syntax-recap'):
        return 'The driver', 'who checked the map', 'parked', 'the bus.', 'driver'
    return 'The students', 'who joined the club yesterday', 'prepared', 'a short presentation.', 'students'


def syntax_board(image, visual, beat, p):
    draw = ImageDraw.Draw(image)
    subject, modifier, verb, obj, core = english_parts(visual)
    folded = visual in ('syntax-core', 'syntax-roles', 'syntax-book-core', 'syntax-answer', 'syntax-recap')
    fold_p = p if visual == 'syntax-fold' else (1 if folded else 0)
    reveal_modifier = visual in ('syntax-modifier', 'syntax-boundary', 'syntax-fold', 'syntax-restore', 'syntax-book-modifier', 'syntax-method', 'syntax-caution', 'syntax-answer')
    subject_color = MUTED if visual in ('syntax-full', 'syntax-quiz') else BLUE
    verb_color = GREEN if folded or visual in ('syntax-restore', 'syntax-method', 'syntax-caution') else INK
    pill(draw, (112, 238, 428, 290), '自编例句 · 抓主句', MUTED, 25)
    label(draw, (152, 337), subject, 71, subject_color, 'en')
    modifier_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(modifier_layer)
    md.rounded_rectangle((142, 432, 1180, 534), radius=16, fill='#F1ECF9' if reveal_modifier else '#F4F6F9')
    label(md, (167, 447), modifier, 58, PURPLE if reveal_modifier else MUTED, 'en')
    if reveal_modifier:
        md.line((167, 520, 1150, 520), fill=PURPLE, width=3)
    if fold_p < 1:
        modifier_layer.putalpha(modifier_layer.getchannel('A').point(lambda a: int(a * (1 - fold_p))))
        image.paste(modifier_layer, (0, int(-12 * fold_p)), modifier_layer)
    draw = ImageDraw.Draw(image)
    y = int(565 - 127 * fold_p)
    label(draw, (152, y), verb, 72, verb_color, 'en')
    verb_width = draw.textlength(verb, font=font(72, 'en'))
    label(draw, (180 + verb_width, y + 5), obj, 62, AMBER if folded else INK, 'en')
    if fold_p > .8:
        pill(draw, (152, 614, 1177, 685), f'修饰块：{modifier}', PURPLE, 30)
    if folded:
        label(draw, (156, 752), f'主语核心：{core}     主句谓语：{verb}', 35, INK)
    elif visual in ('syntax-full', 'syntax-quiz'):
        label(draw, (157, 746), '先完整读句子，再判断主句关系。', 35, MUTED)
    elif visual == 'syntax-restore':
        label(draw, (157, 746), '昨天加入社团的那些学生，准备了一次展示。', 33, INK)
    else:
        label(draw, (157, 746), '找主要对象  →  划清修饰范围  →  核对主句关系', 31, INK)
    notes = [f'主要对象：{core}', f'修饰范围：从 who / that 开始', f'主句谓语：{verb}' if folded else '主句动作，先别急着猜']
    if visual == 'syntax-caution':
        notes = ['先确认它修饰谁', '准确判断范围的终点', '谓语也可能包含多个词']
    side_notes(draw, beat['cue'], notes, 2 if folded else (1 if reveal_modifier else 0), GREEN if folded else BLUE)


def render_frame(lesson, beat, index, p=1, caption=None):
    image = Image.new('RGB', (W, H), BG)
    draw = ImageDraw.Draw(image)
    label(draw, (66, 32), 'MATE', 41, INK, 'sans')
    label(draw, (208, 47), '追求 坚持', 24, MUTED)
    label(draw, (1850, 52), f'{lesson["subject"]}  /  中文讲解', 24, MUTED, anchor='rm')
    label(draw, (66, 102), lesson['title'], 58, INK, 'bold')
    label(draw, (67, 178), lesson['subtitle'], 29, MUTED)
    draw.rounded_rectangle((64, 222, 1242, 842), radius=28, fill='white', outline='#DEE5EE', width=2)
    draw.rounded_rectangle((1264, 222, 1856, 842), radius=28, fill='#E9EFF7')
    if lesson['id'].startswith('math'):
        domain_board(draw, beat['visual'], beat, p)
    else:
        syntax_board(image, beat['visual'], beat, p)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((64, 870, 1856, 1016), radius=24, fill=INK)
    caption = caption if caption is not None else beat['caption']
    size = 41
    lines = wrap(draw, caption, 1695, size)
    while len(lines) > 2 and size > 32:
        size -= 1
        lines = wrap(draw, caption, 1695, size)
    if len(lines) > 2:
        raise ValueError(f'Caption exceeds two lines: {beat["key"]}')
    line_height = size + 15
    total_height = len(lines) * line_height
    y = 944 - total_height / 2
    for line in lines:
        label(draw, (960, y), line, size, 'white', anchor='mt')
        y += line_height
    bar_w = 1792 / len(lesson['beats'])
    for step in range(len(lesson['beats'])):
        x = 64 + step * bar_w
        draw.rounded_rectangle((x, 1040, x + bar_w - 6, 1048), radius=3, fill=BLUE if step <= index else '#D3DDEB')
    return image


def vtt_time(seconds):
    milliseconds = round(seconds * 1000)
    hours, milliseconds = divmod(milliseconds, 3600000)
    minutes, milliseconds = divmod(milliseconds, 60000)
    secs, milliseconds = divmod(milliseconds, 1000)
    return f'{hours:02}:{minutes:02}:{secs:02}.{milliseconds:03}'


def normalize_existing(lesson_id):
    out = ROOT / 'tmp/lesson-video-048/masters' / f'{lesson_id}.mp4'
    staging = ROOT / 'tmp/lesson-video-048' / f'{lesson_id}-normalized.mp4'
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-hide_banner', '-loglevel', 'error', '-i', str(out), '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=8', '-ar', str(RATE), '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', str(staging)], check=True)
    staging.replace(out)
    print(json.dumps({'id': lesson_id, 'normalized': True, 'bytes': out.stat().st_size, 'sha256': hashlib.sha256(out.read_bytes()).hexdigest()}, ensure_ascii=False), flush=True)


def render(lesson_id, frames_only=False):
    source = ROOT / 'design/lesson-video-048/scripts' / f'{lesson_id}.json'
    lesson = json.loads(source.read_text(encoding='utf-8'))
    out = ROOT / 'tmp/lesson-video-048/masters'
    work = ROOT / 'tmp/lesson-video-048'
    evidence = ROOT / 'design/lesson-video-048/frames' / lesson_id
    for directory in (out, work, evidence):
        directory.mkdir(parents=True, exist_ok=True)
    chapters, timeline, buffers, total = [], [], [], 0.0
    silent = lambda seconds: b'\0' * (round(seconds * RATE) * 2)
    for i, beat in enumerate(lesson['beats']):
        audio = work / 'audio' / lesson_id / f'{i:02}.wav'
        with wave.open(str(audio), 'rb') as recording:
            assert recording.getnchannels() == 1 and recording.getsampwidth() == 2 and recording.getframerate() == RATE
            data = recording.readframes(recording.getnframes())
        audio_seconds = len(data) / RATE / 2
        duration = math.ceil((audio_seconds + .48 + beat.get('hold', 0)) * FPS) / FPS
        if not chapters or chapters[-1]['title'] != beat['chapter']:
            chapters.append({'title': beat['chapter'], 'start': round(total, 3)})
        timeline.append({**beat, 'start': round(total, 3), 'duration': duration, 'speechDuration': audio_seconds})
        buffers.append(data + silent(duration - audio_seconds))
        total += duration
        frame = render_frame(lesson, beat, i)
        frame.save(evidence / f'{i + 1:02}-{beat["key"]}.jpg', quality=90)
    poster = render_frame(lesson, lesson['beats'][0], 0)
    poster.save(out / f'{lesson_id}.jpg', quality=94)
    thumbs = Image.new('RGB', (1440, math.ceil(len(timeline) / 3) * 290), 'white')
    for i, beat in enumerate(timeline):
        image = Image.open(evidence / f'{i + 1:02}-{beat["key"]}.jpg').resize((480, 270))
        thumbs.paste(image, ((i % 3) * 480, (i // 3) * 290))
        ImageDraw.Draw(thumbs).text(((i % 3) * 480 + 8, (i // 3) * 290 + 270), f'{i + 1:02} {beat["key"]}', font=font(15, 'sans'), fill=INK)
    thumbs.save(evidence.parent / f'{lesson_id}-contact.jpg', quality=89)
    vtt = ['WEBVTT', '']
    for i, beat in enumerate(timeline):
        end = timeline[i + 1]['start'] if i + 1 < len(timeline) else total
        vtt.extend([str(i + 1), f'{vtt_time(beat["start"])} --> {vtt_time(end)}', beat['caption'], ''])
    (out / f'{lesson_id}.vtt').write_text('\n'.join(vtt), encoding='utf-8')
    chapter_vtt = ['WEBVTT', '']
    for i, chapter in enumerate(chapters):
        end = chapters[i + 1]['start'] if i + 1 < len(chapters) else total
        chapter_vtt.extend([str(i + 1), f'{vtt_time(chapter["start"])} --> {vtt_time(end)}', chapter['title'], ''])
    (out / f'{lesson_id}.chapters.vtt').write_text('\n'.join(chapter_vtt), encoding='utf-8')
    manifest = {'id': lesson_id, 'title': lesson['title'], 'width': W, 'height': H, 'fps': FPS, 'duration': round(total, 3), 'voice': 'Microsoft Huihui Desktop (zh-CN); Microsoft Zira Desktop (en-US examples)', 'synthesizedSpeech': True, 'audioNormalization': {'targetLufs': -16, 'truePeakDb': -1.5, 'lra': 8}, 'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(), 'chapters': chapters, 'beats': timeline}
    (out / f'{lesson_id}.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    audio_target = work / f'{lesson_id}.wav'
    with wave.open(str(audio_target), 'wb') as recording:
        recording.setnchannels(1)
        recording.setsampwidth(2)
        recording.setframerate(RATE)
        for data in buffers:
            recording.writeframes(data)
    if frames_only:
        print(json.dumps({'id': lesson_id, 'duration': total, 'framesOnly': True}, ensure_ascii=False), flush=True)
        return
    command = [imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-vcodec', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', 'pipe:0', '-i', str(audio_target), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-threads', '2', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=8', '-ar', str(RATE), '-c:a', 'aac', '-b:a', '112k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', str(total), str(out / f'{lesson_id}.mp4')]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    try:
        previous = None
        for i, beat in enumerate(timeline):
            target = render_frame(lesson, beat, i)
            frame_count = round(beat['duration'] * FPS)
            transition_frames = min(42, frame_count)
            target_bytes = target.tobytes()
            for j in range(frame_count):
                if j < transition_frames:
                    p = 1 - (1 - j / max(1, transition_frames - 1)) ** 3
                    current = render_frame(lesson, beat, i, p)
                    if previous is not None and j < 9:
                        current = Image.blend(previous, current, j / 9)
                    process.stdin.write(current.tobytes())
                else:
                    process.stdin.write(target_bytes)
            previous = target
            print(f'{lesson_id}: rendered {i + 1}/{len(timeline)} ({beat["key"]})', flush=True)
        process.stdin.close()
        if process.wait() != 0:
            raise RuntimeError('ffmpeg encoding failed')
    except BaseException:
        process.kill()
        raise
    print(json.dumps({'id': lesson_id, 'duration': round(total, 3), 'bytes': (out / f'{lesson_id}.mp4').stat().st_size, 'sha256': hashlib.sha256((out / f'{lesson_id}.mp4').read_bytes()).hexdigest()}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('lesson', choices=['math-domain-constraints', 'english-sentence-core', 'all'])
    parser.add_argument('--frames-only', action='store_true')
    parser.add_argument('--normalize-only', action='store_true')
    args = parser.parse_args()
    for identifier in (['math-domain-constraints', 'english-sentence-core'] if args.lesson == 'all' else [args.lesson]):
        if args.normalize_only:
            normalize_existing(identifier)
        else:
            render(identifier, args.frames_only)
