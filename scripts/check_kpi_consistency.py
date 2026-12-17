#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
KPI 카드 ↔ 5년 차트 원천 일치·배지 색 검사 (2026-12-17)

index.html 의 지표 카드 8칸과 data/kpi-history.json 최신 값이 같은 원천으로 맞는지,
배지 색이 방향과 맞는지(+는 빨강 .up, −는 파랑 .down, 상태값은 회색 .neutral) 검사한다.

사용법:
    python3 scripts/check_kpi_consistency.py            # 검사만 (문제 있으면 종료코드 1)
    python3 scripts/check_kpi_consistency.py --fix-hint # 문제별 수정 힌트 함께 출력

발행 지침: 카드 숫자는 data/kpi-history.json 의 각 시리즈 마지막 값과 **원천까지 같게** 맞춘다.
  · 원/달러·원/엔 카드는 네이버 금융 고시(매매기준율) — 차트와 동일 원천
  · 원/달러 카드 부제에는 참고용 주간거래 종가를 병기할 수 있지만, 카드 대표값은 매매기준율
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
HISTORY = os.path.join(ROOT, 'data/kpi-history.json')

# 카드 이름 정규식 → kpi-history 시리즈 키
CARD_KEYS = [
    (r'다우존스', 'dow'),
    (r'S&amp;P500|S&P500', 'sp500'),
    (r'나스닥', 'nasdaq'),
    (r'공포\S*탐욕', 'fng'),
    (r'SOX|필라델피아', 'sox'),
    (r'미\s*10년', 'ust'),
    (r'원\s*/\s*달러', 'usdkrw'),
    (r'원\s*/\s*엔', 'jpykrw'),
]


def num(text):
    """'1,347.50원' → 1347.5, '4.90% / 4.71%' → 4.90 (첫 숫자)"""
    m = re.search(r'-?\d[\d,]*\.?\d*', text)
    if not m:
        return None
    return float(m.group(0).replace(',', ''))


def main():
    html = open(INDEX, encoding='utf-8').read()
    hist = json.load(open(HISTORY, encoding='utf-8'))
    cards = re.findall(r'<div class="kpi">(.*?)</div></div>', html, re.S)
    if not cards:
        cards = re.findall(r'<div class="kpi">(.*?)</div>\s*</div>', html, re.S)
    problems = []
    checked = 0

    for card in cards:
        name_m = re.search(r'<div class="kpi-name">(.*?)</div>', card, re.S)
        val_m = re.search(r'<div class="kpi-val">(.*?)</div>', card, re.S)
        badge_m = re.search(r'<span class="badge (\w+)">(.*?)</span>', card, re.S)
        if not (name_m and val_m):
            continue
        name, val = name_m.group(1), val_m.group(1)
        key = None
        for pat, k in CARD_KEYS:
            if re.search(pat, name):
                key = k
                break
        if not key or key not in hist.get('series', {}):
            continue
        series = hist['series'][key]
        last = series['lines'][0]['values'][-1]
        card_val = num(val)
        checked += 1
        if card_val is None or last is None:
            continue
        tol = 0.006 if key in ('ust', 'fng') else 0.02
        if abs(card_val - last) > max(tol, abs(last) * 0.00005):
            problems.append(
                f'[값 불일치] {name.strip()}: 카드 {card_val:,.2f} vs 차트(kpi-history) {last:,.2f} '
                f'— 같은 원천으로 맞추세요 (원천: {series.get("sourceUsed", series.get("source", ""))[:40]})')
        if badge_m:
            cls, text = badge_m.group(1), badge_m.group(2)
            t = text.strip()
            leading_plus = t.startswith('+')
            leading_minus = t.startswith(('-', '−'))
            if leading_plus and cls != 'up':
                problems.append(f'[배지 색] {name.strip()}: "{t}" 는 상승이므로 class="badge up"(빨강)이어야 합니다 (현재 {cls})')
            if leading_minus and cls != 'down':
                problems.append(f'[배지 색] {name.strip()}: "{t}" 는 하락이므로 class="badge down"(파랑)이어야 합니다 (현재 {cls})')
            if not leading_plus and not leading_minus and re.match(r'^\d', t) and cls in ('up', 'down'):
                problems.append(f'[배지 색] {name.strip()}: "{t}" 는 상태값이므로 class="badge neutral"(회색) 권장 (현재 {cls})')

    print(f'KPI 카드 {checked}칸 검사 · kpi-history updated={hist.get("updated")}')
    if not problems:
        print('✅ 카드 값·차트 원천·배지 색 모두 일치')
        return 0
    for p in problems:
        print('⚠️ ' + p)
    if '--fix-hint' in sys.argv:
        print('\n힌트: index.html 의 해당 .kpi 카드에서 kpi-val·badge 를 고치고, '
              '카드 부제(kpi-sub)에 원천과 기준일을 남기세요.')
    return 1


if __name__ == '__main__':
    sys.exit(main())
