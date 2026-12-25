#!/usr/bin/env python3
"""블로그 이미지와 영상에서 메타데이터를 지우고, 남은 게 없는지 검사한다.

화질은 건드리지 않는다. 다시 인코딩하지 않고, 파일 안에서 그림 데이터가 아닌
덩어리(EXIF, XMP, ICC, IPTC, 주석, 텍스트 등)만 잘라 낸다. 영상은 자르면 재생 위치가
어긋나므로 같은 자리를 0으로 덮는다(위치, 기기, 촬영 시각, 편집 프로그램 이름 등).
지원 형식: WebP, JPEG, PNG, MP4(H.264 화면, AAC 소리). 표준 라이브러리만 쓰므로 따로 설치할 것이 없다.

C2PA(콘텐츠 출처 표시)는 지우지 않는다. 위치·기기·촬영 정보가 없는 서명이고,
Anthropic 파일 저장소를 거친 이미지에 자동으로 붙는다. 검사 결과에 '출처 표시 유지'로 따로 적는다.

사용법
  python3 strip_metadata.py strip <파일이나 폴더> ...   # 제자리에서 지움
  python3 strip_metadata.py check <파일이나 폴더> ...   # 검사만. 남은 게 있으면 종료 코드 1

폴더를 주면 하위 폴더까지 .webp .jpg .jpeg .png .mp4 를 모두 처리한다.
.mov 같은 다른 영상은 오류로 알린다. 영상은 scripts/prepare_video.py로 먼저 변환한다.
"""
import os
import struct
import sys
import tempfile

# mp4가 아닌 영상도 찾아서 오류로 알린다. 빠뜨리고 지나가면 위치 정보가 그대로 공개된다
EXTS = {'.webp', '.jpg', '.jpeg', '.png',
        '.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.3gp'}

# 남겨도 되는 덩어리(그림을 그리는 데 필요한 것과 개인 정보가 없는 색 정보)
WEBP_KEEP = {b'VP8 ', b'VP8L', b'VP8X', b'ALPH', b'ANIM', b'ANMF'}
PNG_KEEP = {b'IHDR', b'PLTE', b'IDAT', b'IEND', b'tRNS', b'gAMA', b'cHRM',
            b'sRGB', b'sBIT', b'pHYs', b'bKGD', b'acTL', b'fcTL', b'fdAT'}
# 출처 표시(C2PA)는 개인 정보가 아니므로 남긴다
WEBP_PROVENANCE = {b'C2PA'}
PNG_PROVENANCE = {b'caBX'}

# JPEG: APP0(JFIF, 해상도만 있음)와 APP14(Adobe, 색 변환 방식)만 남기고 다른 APPn과 주석은 뺀다
JPEG_KEEP_APP = {0xE0, 0xEE}


# ftyp로 시작하지만 영상이 아닌 형식(HEIC, AVIF 사진)
NOT_VIDEO_BRANDS = {b'heic', b'heix', b'heim', b'heis', b'mif1', b'msf1', b'avif', b'avis'}

# MP4: 자리마다 재생에 필요한 상자만 남기고, 목록에 없는 상자는 모두 0으로 덮는다
MP4_KEEP = {
    'file': {b'ftyp', b'moov', b'mdat'},
    'moov': {b'mvhd', b'trak'},
    'trak': {b'tkhd', b'edts', b'mdia'},
    'mdia': {b'mdhd', b'hdlr', b'minf'},
    'minf': {b'vmhd', b'smhd', b'dinf', b'stbl'},
    'stbl': {b'stsd', b'stts', b'ctts', b'cslg', b'stss', b'sdtp', b'stsc', b'stsz',
             b'stz2', b'stco', b'co64', b'sgpd', b'sbgp'},
    'avc1': {b'avcC', b'colr', b'pasp', b'btrt', b'fiel', b'clap'},
    'mp4a': {b'esds', b'btrt', b'chnl'},
}
MP4_PADDING = {b'free', b'skip', b'wide'}
MP4_CONVERT = 'scripts/prepare_video.py로 변환할 것'


class FormatError(Exception):
    pass


def kind_of(data):
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'webp'
    if data[:2] == b'\xff\xd8':
        return 'jpeg'
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        return 'png'
    if data[4:8] == b'ftyp' and data[8:12] not in NOT_VIDEO_BRANDS:
        return 'mp4'
    return None


# ---------- WebP ----------
def webp_chunks(data):
    pos = 12
    end = min(len(data), 8 + struct.unpack('<I', data[4:8])[0])
    while pos + 8 <= end:
        fourcc = data[pos:pos + 4]
        size = struct.unpack('<I', data[pos + 4:pos + 8])[0]
        body_end = pos + 8 + size
        if body_end > len(data):
            raise FormatError('WebP 덩어리가 파일 끝을 넘음')
        yield fourcc, data[pos:body_end + (size & 1)]
        pos = body_end + (size & 1)


def webp_strip(data):
    removed, parts = [], []
    for fourcc, raw in webp_chunks(data):
        if fourcc in WEBP_KEEP or fourcc in WEBP_PROVENANCE:
            if fourcc == b'VP8X':
                # 헤더의 ICC(0x20)·EXIF(0x08)·XMP(0x04) 표시를 끈다
                raw = raw[:8] + bytes([raw[8] & ~0x2C]) + raw[9:]
            parts.append(raw)
        else:
            removed.append(fourcc.decode('latin-1').strip())
    body = b'WEBP' + b''.join(parts)
    return b'RIFF' + struct.pack('<I', len(body)) + body, removed


def webp_leftovers(data):
    found = [f.decode('latin-1').strip() for f, _ in webp_chunks(data)
             if f not in WEBP_KEEP and f not in WEBP_PROVENANCE]
    for fourcc, raw in webp_chunks(data):
        if fourcc == b'VP8X' and raw[8] & 0x2C:
            found.append('VP8X 메타데이터 표시')
    riff_end = 8 + struct.unpack('<I', data[4:8])[0]
    if len(data) > riff_end + 1:
        found.append('파일 끝 덧붙은 데이터 %d바이트' % (len(data) - riff_end))
    return found


# ---------- JPEG ----------
def jpeg_segments(data):
    """(표식, 원본 바이트) 를 돌려준다. SOS 이후 압축 데이터는 EOI까지 한 덩어리."""
    pos = 2
    yield 0xD8, data[:2]
    while pos < len(data):
        if data[pos] != 0xFF:
            raise FormatError('JPEG 표식이 아닌 바이트')
        while pos < len(data) and data[pos] == 0xFF and data[pos + 1] == 0xFF:
            pos += 1  # 채움 바이트
        marker = data[pos + 1]
        if marker == 0xD9:
            yield marker, data[pos:pos + 2]
            if len(data) > pos + 2:
                yield None, data[pos + 2:]  # EOI 뒤에 붙은 데이터
            return
        if 0xD0 <= marker <= 0xD7 or marker == 0x01:
            yield marker, data[pos:pos + 2]
            pos += 2
            continue
        length = struct.unpack('>H', data[pos + 2:pos + 4])[0]
        seg_end = pos + 2 + length
        if marker == 0xDA:  # SOS: 다음 표식(RST 제외)까지가 압축 데이터
            scan = seg_end
            while True:
                scan = data.find(b'\xff', scan)
                if scan < 0 or scan + 1 >= len(data):
                    raise FormatError('JPEG 압축 데이터가 끝나지 않음')
                nxt = data[scan + 1]
                if nxt != 0x00 and not (0xD0 <= nxt <= 0xD7) and nxt != 0xFF:
                    break
                scan += 1
            yield marker, data[pos:scan]
            pos = scan
            continue
        yield marker, data[pos:seg_end]
        pos = seg_end
    raise FormatError('JPEG 끝 표식(EOI)이 없음')


def jpeg_is_meta(marker, raw):
    if marker is None:
        return 'EOI 뒤 데이터'
    if marker == 0xFE:
        return '주석(COM)'
    if 0xE0 <= marker <= 0xEF:
        if marker == 0xEB and b'c2pa' in raw[:64]:
            return None  # APP11의 C2PA 출처 표시
        if marker in JPEG_KEEP_APP:
            sig = raw[4:9]
            if (marker == 0xE0 and sig == b'JFIF\x00') or (marker == 0xEE and sig == b'Adobe'):
                return None
        name = raw[4:16].split(b'\x00')[0].decode('latin-1', 'replace') or '?'
        return 'APP%d(%s)' % (marker - 0xE0, name)
    return None


def jpeg_strip(data):
    keep, removed = [], []
    for marker, raw in jpeg_segments(data):
        why = jpeg_is_meta(marker, raw)
        if why:
            removed.append(why)
        else:
            keep.append(raw)
    return b''.join(keep), removed


def jpeg_leftovers(data):
    return [w for w in (jpeg_is_meta(m, r) for m, r in jpeg_segments(data)) if w]


# ---------- PNG ----------
def png_chunks(data):
    pos = 8
    while pos + 8 <= len(data):
        size = struct.unpack('>I', data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        end = pos + 12 + size
        if end > len(data):
            raise FormatError('PNG 덩어리가 파일 끝을 넘음')
        yield ctype, data[pos:end]
        pos = end
        if ctype == b'IEND':
            if len(data) > pos:
                yield b'TAIL', data[pos:]  # IEND 뒤에 붙은 데이터
            return
    raise FormatError('PNG 끝 덩어리(IEND)가 없음')


def png_strip(data):
    keep, removed = [data[:8]], []
    for ctype, raw in png_chunks(data):
        if ctype in PNG_KEEP or ctype in PNG_PROVENANCE:
            keep.append(raw)
        else:
            removed.append(ctype.decode('latin-1'))
    return b''.join(keep), removed


def png_leftovers(data):
    return [c.decode('latin-1') for c, _ in png_chunks(data)
            if c not in PNG_KEEP and c not in PNG_PROVENANCE]


# ---------- MP4 ----------
def mp4_boxes(data, pos, end):
    """(종류, 시작, 내용 시작, 끝) 을 돌려준다."""
    while pos < end:
        if end - pos < 8:
            if any(data[pos:end]):
                raise FormatError('MP4 상자가 아닌 데이터')
            return  # QuickTime이 붙이는 0 채움
        size, btype = struct.unpack('>I4s', data[pos:pos + 8])
        body = pos + 8
        if size == 1:
            size = struct.unpack('>Q', data[pos + 8:pos + 16])[0]
            body = pos + 16
        elif size == 0:
            size = end - pos
        if size < body - pos or pos + size > end:
            raise FormatError('MP4 상자 크기가 맞지 않음')
        yield btype, pos, body, pos + size
        pos += size


def mp4_find(data):
    """지울 곳을 (이름, 시작, 끝, 상자 종류를 free로 바꿀 위치 또는 None) 목록으로 돌려준다."""
    found, tracks = [], []

    def blank(name, start, end, type_at=None):
        if type_at is not None or any(data[start:end]):
            found.append((name, start, end, type_at))

    def walk(where, pos, end):
        for btype, start, body, stop in mp4_boxes(data, pos, end):
            name = btype.decode('latin-1')
            if btype in MP4_PADDING:
                blank('%s 채움 데이터' % name, body, stop)
            elif btype in (b'moof', b'mvex'):
                raise FormatError('조각난 MP4. ' + MP4_CONVERT)
            elif btype not in MP4_KEEP[where]:
                blank(name, body, stop, start + 4)
            elif btype in (b'moov', b'trak', b'mdia', b'minf', b'stbl'):
                walk(name, body, stop)
            elif btype in (b'mvhd', b'tkhd', b'mdhd'):
                blank('%s 촬영 시각' % name, body + 4, body + (20 if data[body] == 1 else 12))
            elif btype == b'hdlr':
                handler = data[body + 8:body + 12]
                if handler not in (b'vide', b'soun'):
                    raise FormatError('화면과 소리가 아닌 트랙(%s)이 있음. %s'
                                      % (handler.decode('latin-1'), MP4_CONVERT))
                tracks.append(handler)
                blank('트랙 이름', body + 12, stop)
            elif btype == b'dinf':
                check_dinf(body, stop)
            elif btype == b'stsd':
                walk_stsd(body, stop)
            elif btype == b'colr' and data[body:body + 4] not in (b'nclx', b'nclc'):
                blank('색 프로파일(ICC)', body, stop, start + 4)

    def check_dinf(pos, end):
        for btype, _, body, stop in mp4_boxes(data, pos, end):
            if btype != b'dref':
                raise FormatError('알 수 없는 %s 상자. %s' % (btype.decode('latin-1'), MP4_CONVERT))
            for ref, _, rbody, rstop in mp4_boxes(data, body + 8, stop):
                if ref != b'url ' or rstop - rbody != 4 or not data[rbody + 3] & 1:
                    raise FormatError('다른 파일을 가리키는 영상. ' + MP4_CONVERT)

    def walk_stsd(pos, end):
        for codec, _, body, stop in mp4_boxes(data, pos + 8, end):
            if codec == b'avc1':
                blank('인코더 이름', body + 42, body + 74)
                walk('avc1', body + 78, stop)
            elif codec == b'mp4a' and data[body + 8:body + 10] == b'\0\0':
                walk('mp4a', body + 28, stop)
            else:
                raise FormatError('H.264 화면이나 AAC 소리가 아님(%s). %s'
                                  % (codec.decode('latin-1'), MP4_CONVERT))

    if data[8:12] == b'qt  ':
        raise FormatError('MOV 파일. ' + MP4_CONVERT)
    walk('file', 0, len(data))
    if b'vide' not in tracks:
        raise FormatError('화면이 없는 파일')
    return found


def mp4_strip(data):
    out, found = bytearray(data), mp4_find(data)
    for _, start, end, type_at in found:
        out[start:end] = bytes(end - start)
        if type_at is not None:
            out[type_at:type_at + 4] = b'free'
    return bytes(out), [f[0] for f in found]


def mp4_leftovers(data):
    return [f[0] for f in mp4_find(data)]


def has_provenance(kind, data):
    if kind == 'mp4':
        return False
    if kind == 'webp':
        return any(f in WEBP_PROVENANCE for f, _ in webp_chunks(data))
    if kind == 'png':
        return any(c in PNG_PROVENANCE for c, _ in png_chunks(data))
    return any(m == 0xEB and b'c2pa' in r[:64] for m, r in jpeg_segments(data))


HANDLERS = {
    'webp': (webp_strip, webp_leftovers),
    'jpeg': (jpeg_strip, jpeg_leftovers),
    'png': (png_strip, png_leftovers),
    'mp4': (mp4_strip, mp4_leftovers),
}


def iter_files(paths):
    for p in paths:
        if os.path.isdir(p):
            for root, _, names in os.walk(p):
                for n in sorted(names):
                    if os.path.splitext(n)[1].lower() in EXTS:
                        yield os.path.join(root, n)
        else:
            yield p


def write_atomic(path, data):
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(dir=d, prefix='.strip-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.chmod(tmp, os.stat(path).st_mode & 0o777)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def main(argv):
    if len(argv) < 3 or argv[1] not in ('strip', 'check'):
        print(__doc__)
        return 2
    mode, paths = argv[1], argv[2:]
    total = dirty = errors = prov = 0
    for path in iter_files(paths):
        total += 1
        try:
            with open(path, 'rb') as f:
                data = f.read()
            kind = kind_of(data)
            if kind is None:
                raise FormatError('WebP, JPEG, PNG, MP4가 아님. 영상이면 ' + MP4_CONVERT)
            strip, leftovers = HANDLERS[kind]
            if has_provenance(kind, data):
                prov += 1
            if mode == 'strip':
                out, removed = strip(data)
                if leftovers(out):
                    raise FormatError('지운 뒤에도 남음: %s' % ', '.join(leftovers(out)))
                if out != data:
                    removed = removed or ['헤더 표시']
                    write_atomic(path, out)
                    dirty += 1
                    print('지움  %s  (%s, %d→%d바이트)' % (path, ', '.join(removed), len(data), len(out)))
            else:
                found = leftovers(data)
                if found:
                    dirty += 1
                    print('남음  %s  (%s)' % (path, ', '.join(found)))
        except (FormatError, OSError, struct.error, IndexError) as e:
            errors += 1
            print('오류  %s  (%s)' % (path, e))
    if mode == 'strip':
        print('검사 %d장, 메타데이터를 지운 파일 %d장, 오류 %d장' % (total, dirty, errors))
    else:
        print('검사 %d장, 메타데이터가 남은 파일 %d장, 오류 %d장' % (total, dirty, errors))
    if prov:
        print('출처 표시(C2PA) 유지 %d장: 개인 정보 없음, 지우지 않음' % prov)
    if total == 0:
        print('처리할 이미지나 영상이 없음')
        return 1
    return 1 if (errors or (mode == 'check' and dirty)) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
