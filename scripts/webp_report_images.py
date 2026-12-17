#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
리포트 본문 이미지 경량화 — PNG/JPEG → WebP + width/height + lazy/eager (2026-12-17)

posts/·daily/·articles/·index.html 의 <img> 가 가리키는 PNG/JPEG 를 같은 이름의 WebP 로
변환하고, 태그에 다음을 채운다.
  · src        → 같은 경로의 .webp
  · width/height → 원본 픽셀 크기(레이아웃 시프트 방지)
  · loading    → 문서 첫 이미지(프로필 사진)만 eager, 나머지는 lazy
  · decoding   → async

OG/SNS·JSON-LD 용 PNG 원본은 지우지 않는다(og:image 는 계속 .png 를 가리킨다).
이미 .webp 를 가리키는 이미지는 건드리지 않으므로 여러 번 돌려도 안전하다.

사용법:
    python3 scripts/webp_report_images.py            # 바꿀 것만 바꾸고 요약 출력
    python3 scripts/webp_report_images.py --dry-run  # 무엇을 바꿀지 미리 보기
"""
import sys
import os
import re
import glob

try:
    from PIL import Image
except ImportError:
    print('Pillow 가 필요합니다: pip install pillow')
    sys.exit(1)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGETS = (sorted(glob.glob(os.path.join(ROOT, 'posts/*.html'))) +
           sorted(glob.glob(os.path.join(ROOT, 'daily/2026-*.html'))) +
           sorted(glob.glob(os.path.join(ROOT, 'articles/*.html'))) +
           [os.path.join(ROOT, 'index.html')])

IMG_RE = re.compile(r'<img\b[^>]*>', re.I)
ATTR_RE = re.compile(r'([a-zA-Z0-9:_-]+)="([^"]*)"')
QUALITY = 85


def local_path(src, page):
    if src.startswith(('http://', 'https://', 'data:')):
        return None
    if src.startswith('/'):
        return os.path.join(ROOT, src.lstrip('/'))
    return os.path.normpath(os.path.join(os.path.dirname(page), src))


def convert(path):
    dst = re.sub(r'\.(png|jpe?g)$', '.webp', path, flags=re.I)
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(path):
        im = Image.open(path)
        if im.mode not in ('RGB', 'RGBA'):
            im = im.convert('RGBA')
        im.save(dst, 'WEBP', quality=QUALITY, method=6)
    return dst


def main():
    dry = '--dry-run' in sys.argv
    files_changed = imgs = 0
    before = after = 0
    for page in TARGETS:
        if not os.path.exists(page):
            continue
        src_html = open(page, encoding='utf-8').read()
        first = [True]

        def fix(m):
            nonlocal imgs, before, after
            tag = m.group(0)
            attrs = dict(ATTR_RE.findall(tag))
            src = attrs.get('src', '')
            if not src or src.endswith('.webp'):
                return tag
            path = local_path(src, page)
            if not path or not os.path.exists(path) or not re.search(r'\.(png|jpe?g)$', path, re.I):
                return tag
            dst = re.sub(r'\.(png|jpe?g)$', '.webp', path, flags=re.I)
            if not dry:
                dst = convert(path)
            new_src = src[:src.rfind('.')] + '.webp'
            w, h = Image.open(path).size
            imgs += 1
            before += os.path.getsize(path)
            after += os.path.getsize(dst) if os.path.exists(dst) else os.path.getsize(path)
            is_first = first[0]
            if 'profile' in src:
                is_first = True
            first[0] = False
            out = re.sub(r'src="[^"]*"', 'src="' + new_src + '"', tag, count=1)
            if 'width=' not in out or 'height=' not in out:
                out = re.sub(r'\s*/?>$', '', out).rstrip()
                if 'width=' not in out:
                    out += f' width="{w}"'
                if 'height=' not in out:
                    out += f' height="{h}"'
                out += ' />'
            if 'loading=' not in out:
                out = out.replace('<img', '<img loading="' + ('eager' if is_first else 'lazy') + '"', 1)
            if 'decoding=' not in out:
                out = out.replace('<img', '<img decoding="async"', 1)
            return out

        new_html = IMG_RE.sub(fix, src_html)
        if new_html != src_html:
            files_changed += 1
            if not dry:
                open(page, 'w', encoding='utf-8').write(new_html)

    saved = 0 if not before else 100 - after * 100 // before
    print(('[dry-run] ' if dry else '') +
          f'파일 {files_changed}개 · 이미지 {imgs}장 · '
          f'{before / 1048576:.1f}MB → {after / 1048576:.1f}MB ({saved}% 절감)')
    print('※ og:image·JSON-LD image 는 PNG 원본을 그대로 둡니다.')


if __name__ == '__main__':
    main()
