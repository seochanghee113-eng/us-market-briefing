#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
KPI 5년 히스토리 수집기 — data/kpi-history.json 갱신

홈페이지(index.html) 상단 지표 8칸을 클릭하면 뜨는 5년 차트의 원본 데이터를 만든다.

  1) 다우존스 / S&P500 / 나스닥 종합  → FRED(세인트루이스 연준) DJIA·SP500·NASDAQCOM
     (막히면 Yahoo Finance 지수 시세로 대체 — 같은 종가)
  2) CNN 공포·탐욕지수                  → CNN Fear & Greed API (일별 점수)
  3) 필라델피아 반도체(SOX)            → Yahoo Finance ^SOX (PHLX Semiconductor Index) 일별 종가
  4) 미 10년·2년물                     → FRED DGS10 / DGS2
     (막히면 미 재무부 공식 일별 국채금리 CSV로 대체)
  5) 원/달러 / 원/엔(100엔)             → 네이버 금융 환율 고시(매매기준율)

추측·합성 값은 넣지 않는다. 원천이 주지 않는 날짜는 그냥 비운다.
의존성 없음(python3 표준 라이브러리만 사용, curl은 대체 경로로만 씀).

사용법:
    python3 scripts/update_kpi_history.py              # 기본: 최근 5년 ~ 오늘, 기존 파일에 이어 붙임
    python3 scripts/update_kpi_history.py --full        # 기존 파일 무시하고 5년 구간 새로 수집
    python3 scripts/update_kpi_history.py --days 120    # (점검용) 최근 120일만 갱신
"""

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

KST = dt.timezone(dt.timedelta(hours=9))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_OUT = os.path.join(ROOT, "data", "kpi-history.json")

UA_DESKTOP = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
UA_MOBILE = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
             "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# ---------------------------------------------------------------- 원천 정의
# providers: 앞에서부터 시도해 처음 성공한 원천을 쓴다.

SERIES = [
    {
        "key": "dow",
        "label": "다우존스 산업평균",
        "unit": "P",
        "unitLabel": "포인트",
        "decimals": 2,
        "source": "FRED · Dow Jones Industrial Average (DJIA) 일별 종가 (대체: Yahoo Finance ^DJI)",
        "sourceUrl": "https://fred.stlouisfed.org/series/DJIA",
        "providers": [("fred", "DJIA"), ("yahoo", "^DJI")],
        "lines": [{"name": "다우존스", "color": "#2563eb"}],
        "bands": [],
        "note": "미국 정규장 종가(현지일 기준). 원천 갱신은 보통 다음 영업일입니다.",
    },
    {
        "key": "sp500",
        "label": "S&P 500",
        "unit": "P",
        "unitLabel": "포인트",
        "decimals": 2,
        "source": "FRED · S&P 500 (SP500) 일별 종가 (대체: Yahoo Finance ^GSPC)",
        "sourceUrl": "https://fred.stlouisfed.org/series/SP500",
        "providers": [("fred", "SP500"), ("yahoo", "^GSPC")],
        "lines": [{"name": "S&P 500", "color": "#dc2626"}],
        "bands": [],
        "note": "미국 정규장 종가(현지일 기준).",
    },
    {
        "key": "nasdaq",
        "label": "나스닥 종합",
        "unit": "P",
        "unitLabel": "포인트",
        "decimals": 2,
        "source": "FRED · NASDAQ Composite (NASDAQCOM) 일별 종가 (대체: Yahoo Finance ^IXIC)",
        "sourceUrl": "https://fred.stlouisfed.org/series/NASDAQCOM",
        "providers": [("fred", "NASDAQCOM"), ("yahoo", "^IXIC")],
        "lines": [{"name": "나스닥 종합", "color": "#7c3aed"}],
        "bands": [],
        "note": "미국 정규장 종가(현지일 기준). 원천 갱신은 보통 다음 영업일입니다.",
    },
    {
        "key": "fng",
        "label": "CNN 공포·탐욕지수",
        "unit": "",
        "unitLabel": "점",
        "decimals": 1,
        "source": "CNN · Fear & Greed Index (0~100, 낮을수록 공포)",
        "sourceUrl": "https://www.cnn.com/markets/fear-and-greed",
        "providers": [("cnn", None)],
        "lines": [{"name": "공포·탐욕지수", "color": "#f59e0b"}],
        "bands": [
            {"from": 0, "to": 25, "color": "rgba(220,38,38,0.075)", "label": "극단적 공포"},
            {"from": 25, "to": 45, "color": "rgba(234,88,12,0.06)", "label": "공포"},
            {"from": 45, "to": 55, "color": "rgba(148,163,184,0.05)", "label": "중립"},
            {"from": 55, "to": 75, "color": "rgba(22,163,74,0.055)", "label": "탐욕"},
            {"from": 75, "to": 100, "color": "rgba(22,163,74,0.10)", "label": "극단적 탐욕"},
        ],
        "note": "CNN이 7개 지표를 가중 계산한 0~100 점수. 미국 영업일 기준 매일 갱신됩니다.",
    },
    {
        "key": "sox",
        "label": "필라델피아 반도체 (SOX)",
        "unit": "P",
        "unitLabel": "포인트",
        "decimals": 2,
        "source": "Yahoo Finance · PHLX Semiconductor Index (^SOX) 일별 종가",
        "sourceUrl": "https://finance.yahoo.com/quote/%5ESOX",
        "providers": [("yahoo", "^SOX")],
        "lines": [{"name": "필라델피아 반도체(SOX)", "color": "#0d9488"}],
        "bands": [],
        "note": "나스닥이 운영하는 미국 반도체 30종목 지수. 미국 정규장 종가(현지일 기준).",
    },
    {
        "key": "ust",
        "label": "미 국채 금리",
        "unit": "%",
        "unitLabel": "%",
        "decimals": 3,
        "source": "FRED · 10년물(DGS10)·2년물(DGS2) (대체: 미 재무부 일별 국채금리)",
        "sourceUrl": "https://fred.stlouisfed.org/series/DGS10",
        "providers": [("fred2", ["DGS10", "DGS2"]), ("treasury", ["10 Yr", "2 Yr"])],
        "lines": [
            {"name": "10년물", "color": "#2563eb"},
            {"name": "2년물", "color": "#16a34a"},
        ],
        "bands": [],
        "note": "미 재무부 고시 Constant Maturity 금리(연율 %). 휴장일은 값이 없습니다.",
    },
    {
        "key": "usdkrw",
        "label": "원/달러 환율",
        "unit": "원",
        "unitLabel": "원",
        "decimals": 2,
        "source": "네이버 금융 · 미국 USD 환율 고시(매매기준율) 일별 종가",
        "sourceUrl": "https://finance.naver.com/marketindex/",
        "providers": [("naver", "FX_USDKRW")],
        "lines": [{"name": "원/달러", "color": "#0891b2"}],
        "bands": [],
        "note": "서울 외환시장 고시 환율(1달러당 원). 주말·공휴일은 고시가 없습니다.",
    },
    {
        "key": "jpykrw",
        "label": "원/엔 환율(100엔)",
        "unit": "원",
        "unitLabel": "원",
        "decimals": 2,
        "source": "네이버 금융 · 일본 JPY 환율 고시(매매기준율) 100엔 기준 일별 종가",
        "sourceUrl": "https://finance.naver.com/marketindex/",
        "providers": [("naver", "FX_JPYKRW")],
        "lines": [{"name": "원/엔(100엔)", "color": "#db2777"}],
        "bands": [],
        "note": "서울 외환시장 고시 환율(100엔당 원). 주말·공휴일은 고시가 없습니다.",
    },
]


# ---------------------------------------------------------------- HTTP

def curl_get(url, headers, timeout=30):
    """urllib가 응답을 못 받는 호스트(FRED 등)를 위한 curl 대체 경로."""
    exe = shutil.which("curl")
    if not exe:
        raise RuntimeError("curl 없음")
    cmd = [exe, "-sS", "-L", "--http1.1", "--compressed", "--max-time", str(timeout), url]
    for k, v in headers.items():
        cmd += ["-H", "%s: %s" % (k, v)]
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode != 0 or not p.stdout:
        raise RuntimeError("curl 실패(%s) %s" % (p.returncode, p.stderr[:160]))
    return p.stdout


def http_get(url, headers, tries=3, timeout=30, curl_first=False):
    last = None
    for i in range(tries):
        if curl_first:
            try:
                return curl_get(url, headers)
            except Exception as e:  # noqa: BLE001
                last = e
                time.sleep(1.0 * (i + 1))
                continue
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (400, 403, 404):
                break
        except Exception as e:  # noqa: BLE001 - 네트워크 오류는 재시도
            last = e
            try:
                return curl_get(url, headers)
            except Exception as e2:  # noqa: BLE001
                last = e2
        time.sleep(1.0 * (i + 1))
    raise RuntimeError("요청 실패 %s (%s)" % (url, last))


# ---------------------------------------------------------------- 수집기

def fetch_fred(series_id, start_iso):
    """FRED CSV: observation_date,SERIES_ID — 결측일은 '.'"""
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=%s&cosd=%s" % (series_id, start_iso)
    raw = http_get(url, {"User-Agent": UA_DESKTOP}, tries=2, timeout=30, curl_first=True).decode("utf-8", "replace")
    out = []
    for line in raw.splitlines()[1:]:
        parts = line.strip().split(",")
        if len(parts) < 2:
            continue
        d, v = parts[0].strip(), parts[1].strip()
        if not d or v in ("", ".", "NA"):
            continue
        try:
            out.append((d, float(v)))
        except ValueError:
            continue
    return out


def fetch_yahoo(symbol, start_iso):
    """Yahoo Finance 일별 종가 — 지수 대체 원천."""
    p1 = int(dt.datetime.strptime(start_iso, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc).timestamp())
    p2 = int(time.time()) + 86400
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s"
           "?period1=%d&period2=%d&interval=1d&events=none" % (urllib.request.quote(symbol), p1, p2))
    raw = http_get(url, {"User-Agent": UA_DESKTOP, "Accept": "application/json"})
    res = json.loads(raw.decode("utf-8", "replace"))["chart"]["result"][0]
    ts = res.get("timestamp") or []
    closes = (res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    out = []
    for t, c in zip(ts, closes):
        if c is None:
            continue
        d = dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%d")
        out.append((d, float(c)))
    return out


def fetch_treasury(col, start_iso):
    """미 재무부 일별 국채금리 CSV — 연도별 파일."""
    start_year = int(start_iso[:4])
    this_year = dt.datetime.now(KST).year
    out = []
    last_err = None
    for year in range(start_year, this_year + 1):
        url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
               "daily-treasury-rates.csv/%d/all?type=daily_treasury_yield_curve"
               "&field_tdr_date_value=%d&page&_format=csv" % (year, year))
        try:
            raw = http_get(url, {"User-Agent": UA_DESKTOP}).decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            last_err = e
            continue
        rows = raw.splitlines()
        if not rows:
            continue
        head = [h.strip().strip('"') for h in rows[0].split(",")]
        if col not in head:
            continue
        idx = head.index(col)
        for line in rows[1:]:
            parts = line.split(",")
            if len(parts) <= idx:
                continue
            try:
                d = dt.datetime.strptime(parts[0].strip(), "%m/%d/%Y").strftime("%Y-%m-%d")
                v = float(parts[idx])
            except ValueError:
                continue
            if d >= start_iso:
                out.append((d, v))
        time.sleep(0.3)
    if not out and last_err:
        raise RuntimeError(str(last_err))
    return out


def fetch_cnn(start_iso):
    """CNN Fear & Greed — 요청일 이후 미국 영업일별 점수."""
    url = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata/%s" % start_iso
    headers = {
        "User-Agent": UA_DESKTOP,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://www.cnn.com/markets/fear-and-greed",
        "Origin": "https://www.cnn.com",
        "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": '"Windows"',
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-site",
    }
    data = json.loads(http_get(url, headers, tries=2, timeout=40, curl_first=True).decode("utf-8", "replace"))
    out = []
    for p in data.get("fear_and_greed_historical", {}).get("data", []):
        try:
            d = dt.datetime.fromtimestamp(float(p["x"]) / 1000, dt.timezone.utc).strftime("%Y-%m-%d")
            out.append((d, float(p["y"])))
        except Exception:  # noqa: BLE001
            continue
    return out


def fetch_naver_fx(code, start_iso, max_pages=40):
    """네이버 금융 환율 고시 — 최근일부터 60건씩 페이지를 거슬러 올라간다."""
    out = []
    for page in range(1, max_pages + 1):
        url = ("https://api.stock.naver.com/marketindex/exchange/%s/prices"
               "?pageSize=60&page=%d" % (code, page))
        raw = http_get(url, {"User-Agent": UA_MOBILE, "Accept": "application/json"})
        try:
            rows = json.loads(raw.decode("utf-8", "replace"))
        except Exception:  # noqa: BLE001
            break
        if not isinstance(rows, list) or not rows:
            break
        oldest = None
        for r in rows:
            d = (r.get("localTradedAt") or "").strip().replace(".", "-")
            v = (r.get("closePrice") or "").replace(",", "").strip()
            if len(d) != 10 or not v:
                continue
            oldest = d if oldest is None else min(oldest, d)
            try:
                out.append((d, float(v)))
            except ValueError:
                continue
        if oldest is None or oldest <= start_iso:
            break
        time.sleep(0.3)
    return out


def provider_label(kind, arg):
    """실제로 값을 가져온 원천을 사람이 읽을 수 있는 이름으로."""
    if kind == "fred":
        return "FRED %s" % arg
    if kind == "fred2":
        return "FRED " + "·".join(arg)
    if kind == "yahoo":
        return "Yahoo Finance %s" % arg
    if kind == "treasury":
        return "미 재무부 일별 국채금리 CSV"
    if kind == "cnn":
        return "CNN Fear & Greed API"
    if kind == "naver":
        return "네이버 금융 환율 고시(%s)" % arg
    return kind


def fetch_provider(kind, arg, start_iso, nlines):
    if kind == "fred":
        return [fetch_fred(arg, start_iso)]
    if kind == "fred2":
        return [fetch_fred(sid, start_iso) for sid in arg]
    if kind == "yahoo":
        return [fetch_yahoo(arg, start_iso)]
    if kind == "treasury":
        return [fetch_treasury(col, start_iso) for col in arg]
    if kind == "cnn":
        return [fetch_cnn(start_iso)]
    if kind == "naver":
        return [fetch_naver_fx(arg, start_iso)]
    raise RuntimeError("알 수 없는 원천 %s" % kind)


# ---------------------------------------------------------------- 병합·저장

def load_existing(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return None


def merge(old_pairs, new_pairs, start_iso):
    """날짜 기준 사전 병합(새 값 우선). start 이후만 남긴다."""
    m = {}
    for d, v in old_pairs:
        if d >= start_iso:
            m[d] = v
    for d, v in new_pairs:
        if d >= start_iso:
            m[d] = v
    return sorted(m.items())


def build(days, full, out_path, only=None):
    now = dt.datetime.now(KST)
    today = now.date()
    start = (today - dt.timedelta(days=days)) if days else today.replace(year=today.year - 5)
    start_iso = start.strftime("%Y-%m-%d")
    existing = None if full else load_existing(out_path)
    out_series = dict((existing or {}).get("series", {})) if only else {}
    report = []
    errors = []
    dead = set()  # 이번 실행에서 실패한 원천은 다시 두드리지 않는다

    for spec in SERIES:
        key = spec["key"]
        if only and key not in only:
            continue
        nlines = len(spec["lines"])
        nd = spec["decimals"]

        old_lines = []
        fetch_from = start_iso
        if existing:
            s = existing.get("series", {}).get(key)
            if s and s.get("lines"):
                for ln in s["lines"]:
                    old_lines.append(list(zip(ln.get("dates", []), ln.get("values", []))))
                last = max((ln.get("dates") or ["0000-00-00"])[-1] for ln in s["lines"])
                if last > "0000-00-00":
                    back = dt.date.fromisoformat(last) - dt.timedelta(days=10)
                    if back.isoformat() > fetch_from:
                        fetch_from = back.isoformat()

        pairs = None
        used = None
        used_arg = None
        for kind, arg in spec["providers"]:
            if kind in dead:
                errors.append("%s/%s: 건너뜀(앞서 실패)" % (key, kind))
                continue
            try:
                got = fetch_provider(kind, arg, fetch_from, nlines)
                if all(len(g) > 0 for g in got):
                    pairs, used, used_arg = got, kind, arg
                    break
                errors.append("%s/%s: 빈 응답" % (key, kind))
                dead.add(kind)
            except Exception as e:  # noqa: BLE001
                errors.append("%s/%s: %s" % (key, kind, str(e)[:120]))
                dead.add(kind)
        if pairs is None:
            # 모든 원천 실패 → 기존 값 유지
            if old_lines:
                pairs = [list(o) for o in old_lines]
                used = "기존 파일 유지"
            else:
                pairs = [[] for _ in range(nlines)]
                used = "실패"

        lines = []
        for i, ln_spec in enumerate(spec["lines"]):
            old = old_lines[i] if i < len(old_lines) else []
            merged = round_pairs(merge(old, pairs[i], start_iso), nd)
            lines.append({
                "name": ln_spec["name"],
                "color": ln_spec["color"],
                "dates": [d for d, _ in merged],
                "values": [v for _, v in merged],
            })
            report.append((key, ln_spec["name"], used, len(merged),
                           merged[0][0] if merged else "-", merged[-1][0] if merged else "-"))

        out_series[key] = {
            "label": spec["label"],
            "unit": spec["unit"],
            "unitLabel": spec["unitLabel"],
            "decimals": spec["decimals"],
            "source": spec["source"],
            "sourceUsed": (provider_label(used, used_arg) if used in
                           ("fred", "fred2", "yahoo", "treasury", "cnn", "naver") else None),
            "sourceUrl": spec["sourceUrl"],
            "note": spec["note"],
            "bands": spec["bands"],
            "lines": lines,
        }

    doc = {
        "schema": 1,
        "updated": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "range": {
            "start": start_iso,
            "end": max((s["lines"][0]["dates"][-1]
                        for s in out_series.values() if s["lines"][0]["dates"]),
                       default=today.isoformat()),
        },
        "series": out_series,
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, out_path)
    return doc, report, errors


def round_pairs(pairs, nd):
    return [(d, round(v, nd)) for d, v in pairs]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--full", action="store_true", help="기존 파일 무시하고 전 구간 재수집")
    ap.add_argument("--days", type=int, default=0, help="최근 N일만(기본: 5년)")
    ap.add_argument("--only", default="", help="지정한 키만 갱신(쉼표 구분: dow,nasdaq,...)")
    a = ap.parse_args()
    only = set(k.strip() for k in a.only.split(",") if k.strip()) or None
    doc, report, errors = build(a.days, a.full, a.out, only)
    size = os.path.getsize(a.out)
    print("저장: %s (%.1f KB)" % (a.out, size / 1024.0))
    print("기간: %s ~ %s · 갱신 %s" % (doc["range"]["start"], doc["range"]["end"], doc["updated"]))
    for key, name, used, n, first, last in report:
        print("  %-8s %-14s %-14s %5d개  %s ~ %s" % (key, name, used, n, first, last))
    if errors:
        print("경고(대체 원천 사용/실패):")
        for e in errors:
            print("  -", e)
    return 0


if __name__ == "__main__":
    sys.exit(main())
