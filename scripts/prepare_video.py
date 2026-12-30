#!/usr/bin/env python3
"""직접 찍은 짧은 영상을 블로그에 올릴 mp4와 대표 장면(webp)으로 만든다.

원본은 읽기만 하고, 결과를 글 폴더의 videos/ 에 넣는다.
  - 어느 브라우저에서나 재생되는 H.264·AAC mp4로 바꾸고, 긴 변을 1280px 이하로 줄인다
  - 60초, 10MB를 넘지 않게 한다. 더 긴 영상은 유튜브에 올려 임베드한다
  - 위치, 기기, 촬영 시각 등 메타데이터를 지우고 남은 게 없는지 검사한다

사용법
  python3 scripts/prepare_video.py <원본 영상> <글 Markdown 파일> <영어 이름> [선택]

선택
  --start 3 --end 12.5     이 구간만 쓴다(초)
  --crop 1080x900+0+200    너비x높이+왼쪽+위. 원본을 재생했을 때 보이는 화면의 픽셀
  --cover 40x16+60+166@2.6 그 네모를 검게 덮는다. 자리는 --crop처럼 원본 기준이고,
                           @ 뒤는 덮기 시작할 때(잘라 낸 뒤 기준, 초)다. @를 빼면 처음부터 덮는다. 여러 번 쓸 수 있다
  --mute                   소리를 뺀다
  --poster-at 2            대표 장면으로 쓸 때(잘라 낸 뒤 기준, 초). 기본 0.4
  --force                  같은 이름의 결과가 있으면 덮어쓴다

ffmpeg와 cwebp가 필요하다: brew install ffmpeg webp
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
import strip_metadata  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MAX_SECONDS = 60
MAX_BYTES = 10_000_000  # scripts/validate-content.rb의 VIDEO_MAX_BYTES와 같은 값
MAX_EDGE = 1280
AUDIO_BPS = 128_000
MAX_VIDEO_BPS = 5_000_000
HDR_TRANSFERS = {'smpte2084', 'arib-std-b67'}


def box(text, info, option):
    """너비x높이+왼쪽+위 를 [너비, 높이, 왼쪽, 위]로 바꾼다. 화면을 벗어나면 멈춘다."""
    match = re.fullmatch(r'(\d+)x(\d+)\+(\d+)\+(\d+)', text)
    if not match:
        die('%s의 자리는 1080x900+0+200 형식입니다.' % option)
    w, h, x, y = (int(v) for v in match.groups())
    if not w or not h or x + w > info['width'] or y + h > info['height']:
        die('%s의 자리가 화면(%dx%d)을 벗어납니다.' % (option, info['width'], info['height']))
    return [w, h, x, y]


def die(message):
    sys.exit('오류  ' + message)


def run(*cmd):
    done = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if done.returncode:
        die('%s 실행 실패\n%s' % (cmd[0], done.stderr.strip()[-1500:]))
    return done.stdout


def probe(path):
    """길이, 재생할 때 보이는 크기, HDR 여부, 소리 유무."""
    info = json.loads(run('ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', path))
    video = next((s for s in info['streams'] if s['codec_type'] == 'video'
                  and not s.get('disposition', {}).get('attached_pic')), None)
    if not video:
        die('영상이 아닙니다: %s' % path)
    width, height = video['width'], video['height']
    rotation = next((d['rotation'] for d in video.get('side_data_list', []) if 'rotation' in d), 0)
    if round(abs(float(rotation))) % 180 == 90:
        width, height = height, width
    duration = float(info['format'].get('duration') or video.get('duration') or 0)
    return {
        'width': width, 'height': height, 'duration': duration,
        'hdr': video.get('color_transfer') in HDR_TRANSFERS,
        'audio': any(s['codec_type'] == 'audio' for s in info['streams']),
    }


def to_sdr(source, work):
    """아이폰의 HDR 영상은 그대로 바꾸면 색이 뿌옇게 되므로 macOS 변환기로 먼저 SDR로 바꾼다."""
    if not shutil.which('avconvert'):
        die('HDR 영상은 macOS에서만 바꿀 수 있습니다.')
    out = work / 'sdr.mov'
    run('avconvert', '--preset', 'Preset1920x1080', '--source', source, '--output', out)
    if probe(out)['hdr']:
        die('HDR 영상을 SDR로 바꾸지 못했습니다.')
    return out


def rewrite_video(text,old,new):
    pattern = re.compile(
        r'(?P<code>^```[^\n]*\n[\s\S]*?^```[^\n]*|^~~~[^\n]*\n[\s\S]*?^~~~[^\n]*|`[^`\n]+`)'
        r'|(?P<prefix>\]\(\s*<?|\{\{<\s*video\s+(?:[^>]*?\bsrc\s*=\s*)?["\x27]?|(?:src|poster)=["\x27])'
        r'videos/'+re.escape(old)+r'(?P<ext>\.(?:mp4|webp))(?=["\x27\s)>?#])',re.M)
    return pattern.sub(lambda m:m[0] if m['code'] else m['prefix']+'videos/'+new+m['ext'],text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('source', type=Path)
    ap.add_argument('post', type=Path)
    ap.add_argument('name')
    ap.add_argument('--start', type=float, default=0)
    ap.add_argument('--end', type=float)
    ap.add_argument('--crop')
    ap.add_argument('--cover', action='append', default=[])
    ap.add_argument('--mute', action='store_true')
    ap.add_argument('--poster-at', type=float, default=0.4)
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()

    for tool in ('ffmpeg', 'ffprobe', 'cwebp'):
        if not shutil.which(tool):
            die('%s가 없습니다. brew install ffmpeg webp' % tool)
    if not a.source.is_file():
        die('원본이 없습니다: %s' % a.source)
    if a.source.resolve().is_relative_to(ROOT):
        die('원본을 저장소 밖으로 옮긴 뒤 다시 실행하십시오. 원본에는 위치 정보가 남아 있을 수 있습니다.')
    import unicodedata
    post = a.post.resolve()
    if not post.is_file() or a.post.is_symlink() or not post.is_relative_to(ROOT / 'content/posts'):
        die('글 파일이 아닙니다: %s' % a.post)
    rel = post.relative_to(ROOT / 'content/posts').as_posix()
    if not re.fullmatch(r'\d{4}/\d\d-\d\d/[a-z0-9-]+\.md', rel):
        die('글 경로 오류: '+rel)
    head = post.read_text().split('\n---',1)[0]
    if not re.search(r'^slug: ["\x27]?'+re.escape(post.stem)+r'["\x27]?$',head,re.M) or not re.search(r'^date: ["\x27]?'+rel[:10].replace('/','-')+'T',head,re.M):
        die('글 주소 또는 날짜가 경로와 다릅니다.')
    folder = post.with_suffix('')
    if folder.is_symlink() or (folder/'videos').is_symlink(): die('첨부 경로 오류')
    norm = lambda n: unicodedata.normalize('NFC',n.casefold())
    busy = {norm(p.name) for pattern in ('*/images/*','*/videos/*') for p in post.parent.glob(pattern)
            if p.parent != folder/'videos'}
    original = a.name
    previous = post.read_bytes()
    existing = {norm(p.name) for p in (folder/'videos').glob('*')}
    if any(norm(original+ext) in existing for ext in ('.mp4','.webp')) and not a.force:
        die('같은 글에 이미 이 이름의 영상 또는 포스터가 있습니다.')
    busy.update(existing if not a.force else set())
    n = 0
    while any(norm(a.name + ext) in busy for ext in ('.mp4','.webp')):
        n += 1
        a.name = original + '-' + post.stem + (f'-{n}' if n>1 else '')
    if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', a.name):
        die('이름은 영어 소문자, 숫자, 붙임표만 씁니다.')
    video, poster = (folder / 'videos' / (a.name + ext) for ext in ('.mp4', '.webp'))
    if not a.force and (video.exists() or poster.exists()):
        die('같은 이름의 결과가 있습니다. 덮어쓰려면 --force를 붙이십시오.')

    info = probe(a.source)
    end = info['duration'] if a.end is None else min(a.end, info['duration'])
    seconds = end - a.start
    if a.start < 0 or seconds <= 0:
        die('구간이 맞지 않습니다. 원본 길이는 %.1f초입니다.' % info['duration'])
    if seconds > MAX_SECONDS + 0.5:
        die('%.1f초라서 %d초를 넘습니다. --start와 --end로 줄이거나 유튜브에 올려 임베드하십시오.'
            % (seconds, MAX_SECONDS))
    crop = box(a.crop, info, '--crop') if a.crop else None
    covers = []
    for text in a.cover:
        where, _, since = text.partition('@')
        if since and not re.fullmatch(r'\d+(\.\d+)?', since):
            die('--cover의 @ 뒤에는 초를 숫자로 적습니다.')
        covers.append((box(where, info, '--cover'), float(since or 0)))

    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        source = a.source
        if info['hdr']:
            source = to_sdr(a.source, work)
            # 변환하면서 화면이 줄어든 만큼 자리도 줄인다. 덮는 네모는 모자라지 않게 넉넉히 잡는다
            scale = probe(source)['width'] / info['width']
            crop = crop and [int(v * scale) for v in crop]
            covers = [([int(w * scale) + 2, int(h * scale) + 2, int(x * scale), int(y * scale)], t)
                      for (w, h, x, y), t in covers]

        filters = ["drawbox=w=%d:h=%d:x=%d:y=%d:color=black:t=fill:enable='gte(t,%g)'" % (*b, t) for b, t in covers]
        if crop:
            filters.append('crop=%d:%d:%d:%d' % tuple(crop))
        filters.append("scale=w='trunc(iw*min(1,%d/max(iw,ih))/2)*2':h='trunc(ih*min(1,%d/max(iw,ih))/2)*2'"
                       % (MAX_EDGE, MAX_EDGE))
        filters.append('setsar=1')
        sound = info['audio'] and not a.mute
        bps = int(min(MAX_VIDEO_BPS, MAX_BYTES * 8 * 0.93 / seconds - (AUDIO_BPS if sound else 0)))
        encoded = work / 'out.mp4'
        run('ffmpeg', '-nostdin', '-v', 'error', '-ss', a.start, '-i', source, '-t', seconds,
            '-map', '0:V:0', *(['-map', '0:a:0', '-c:a', 'aac', '-b:a', AUDIO_BPS, '-ac', 2] if sound else []),
            '-map_metadata', -1, '-map_chapters', -1, '-vf', ','.join(filters), '-fpsmax', 30,
            '-c:v', 'libx264', '-preset', 'slow', '-crf', 23, '-maxrate', bps, '-bufsize', bps * 2,
            '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', encoded)
        if encoded.stat().st_size > MAX_BYTES:
            die('바꾼 뒤에도 %.1fMB라서 10MB를 넘습니다. 구간을 줄이십시오.' % (encoded.stat().st_size / 1e6))

        frame, still = work / 'frame.png', work / 'out.webp'
        at = min(max(a.poster_at, 0), max(probe(encoded)['duration'] - 0.1, 0))
        run('ffmpeg', '-nostdin', '-v', 'error', '-ss', at, '-i', encoded, '-frames:v', 1, frame)
        if not frame.exists():
            run('ffmpeg', '-nostdin', '-v', 'error', '-i', encoded, '-frames:v', 1, frame)
        run('cwebp', '-quiet', '-q', 82, '-metadata', 'none', frame, '-o', still)

        for path in (encoded, still):
            data = path.read_bytes()
            strip, leftovers = strip_metadata.HANDLERS[strip_metadata.kind_of(data)]
            clean, _ = strip(data)
            if leftovers(clean):
                die('메타데이터가 남음: %s' % ', '.join(leftovers(clean)))
            path.write_bytes(clean)

        if previous != post.read_bytes():
            die('영상을 변환하는 동안 글이 바뀌어 저장하지 않았습니다.')
        updated = previous
        if original != a.name:
            updated = rewrite_video(previous.decode(),original,a.name).encode()
        video.parent.mkdir(parents=True,exist_ok=True)
        for made, target in ((encoded, video), (still, poster)):
            shutil.copyfile(made, target)
            os.chmod(target, 0o644)

        if updated != previous:
            with tempfile.NamedTemporaryFile(dir=post.parent,delete=False) as tmp:
                tmp.write(updated)
            os.chmod(tmp.name,post.stat().st_mode & 0o777)
            os.replace(tmp.name,post)

    done = probe(video)
    print('만듦  %s  (%dx%d, %.1f초, %.1fMB, 소리 %s)' % (
        video, done['width'], done['height'], done['duration'], video.stat().st_size / 1e6,
        '있음' if done['audio'] else '없음'))
    print('만듦  %s  (대표 장면)' % poster)
    print('본문에 넣을 줄: {{< video src="videos/%s.mp4" label="영상에 보이는 것" >}}' % a.name)


if __name__ == '__main__':
    try:
        main()
    except strip_metadata.FormatError as e:
        die(str(e))
