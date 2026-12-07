// 나라장터 입찰 레이더(/g2b/) 실시간 조회 서버 프록시
// · 조달청 나라장터 입찰공고정보서비스(용역)만 중계한다 — 임의 URL 중계(open proxy) 없음.
// · 인증키는 Cloudflare Pages 환경변수 DATA_GO_KR_KEY 로만 둔다(코드에 두지 않는다).
// · 이 서비스는 조회기간을 7일 미만으로만 받는다(2026-11-10 변경). 서버에서 6일로 제한한다.
// · Cloudflare Cache API 10분 캐시로 일일 호출 한도를 지킨다.
//   GET /api/g2b?days=6&kw=교육&rows=100&page=1

const G2B_SERV = "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02";

function json(obj, status, cacheSec) {
  const c = cacheSec == null ? 0 : cacheSec;
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": c ? "public, max-age=0, s-maxage=" + c : "no-store",
      "access-control-allow-origin": "*",
    },
  });
}

function intParam(url, name, def, min, max) {
  const raw = parseInt(url.searchParams.get(name), 10);
  if (!isFinite(raw)) return def;
  return Math.max(min, Math.min(raw, max));
}

function originOk(request) {
  const ref = request.headers.get("referer") || request.headers.get("origin") || "";
  if (!ref) return true;
  try {
    const h = new URL(ref).hostname;
    return h === "zuvor.pages.dev" || h.endsWith(".zuvor.pages.dev") || h === "localhost" || h === "127.0.0.1";
  } catch (e) {
    return false;
  }
}

function norm(s, max) {
  return String(s == null ? "" : s).replace(/[<>&"'\r\n\t]/g, "").trim().slice(0, max || 40);
}

// KST 기준 YYYYMMDDHHMI
function kstStamp(ms) {
  const k = new Date(ms + 9 * 3600000);
  const p = (x) => (x < 10 ? "0" : "") + x;
  return k.getUTCFullYear() + p(k.getUTCMonth() + 1) + p(k.getUTCDate()) + p(k.getUTCHours()) + p(k.getUTCMinutes());
}

async function cached(context, keyStr, ttl, loader) {
  const cache = caches.default;
  const req = new Request(keyStr, { method: "GET" });
  let hit = null;
  try { hit = await cache.match(req); } catch (e) { hit = null; }
  if (hit) {
    const out = new Response(hit.body, hit);
    out.headers.set("x-proxy-cache", "HIT");
    return out;
  }
  const res = await loader();
  if (res && res.status === 200 && ttl > 0) {
    try { context.waitUntil(cache.put(req, res.clone())); } catch (e) { /* 캐시 실패는 응답에 영향 없음 */ }
  }
  const out = new Response(res.body, res);
  out.headers.set("x-proxy-cache", "MISS");
  return out;
}

export async function onRequestGet(context) {
  const { request } = context;
  if (!originOk(request)) {
    return json({ ok: false, code: "FORBIDDEN_ORIGIN", error: "이 프록시는 zuvor.pages.dev에서만 씁니다." }, 403, 0);
  }
  if (!context.env.DATA_GO_KR_KEY) {
    return json({
      ok: false,
      code: "NO_SERVER_KEY",
      error: "서버에 공공데이터포털 인증키(DATA_GO_KR_KEY)가 설정되지 않았습니다. 내장 공고로 계속 동작합니다.",
    }, 503, 0);
  }

  const url = new URL(request.url);
  // 조달청 제한: 조회기간 7일 미만 → 최대 6일
  const days = intParam(url, "days", 6, 1, 6);
  const rows = intParam(url, "rows", 100, 1, 100);
  const page = intParam(url, "page", 1, 1, 10);
  const kw = norm(url.searchParams.get("kw"), 40);

  const now = Date.now();
  const bgn = kstStamp(now - days * 86400000);
  const end = kstStamp(now);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    numOfRows: String(rows),
    pageNo: String(page),
    type: "json",
    inqryDiv: "1",
    inqryBgnDt: bgn,
    inqryEndDt: end,
  });
  if (kw) params.set("bidNtceNm", kw);

  const key = "https://proxy.internal/g2b/svc?" + days + "?" + rows + "?" + page + "?" + kw;
  try {
    return await cached(context, key, 600, async () => {
      const res = await fetch(G2B_SERV + "?" + params.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "zuvor-pages-proxy/1.0 (+https://zuvor.pages.dev/g2b/)",
        },
      });
      const raw = await res.text();
      let d = null;
      try { d = JSON.parse(raw); } catch (e) { d = null; }
      if (!d) {
        return json({ ok: false, code: "UPSTREAM", error: "조달청 응답을 읽지 못했습니다(HTTP " + res.status + ")." }, 502, 0);
      }
      const err = d["nkoneps.com.response.ResponseError"] || d.OpenAPI_ServiceResponse;
      if (err) {
        const h = err.cmmMsgHeader || err.header || {};
        return json({
          ok: false,
          code: String(h.returnReasonCode || h.resultCode || ""),
          error: String(h.returnAuthMsg || h.resultMsg || h.errMsg || "조달청 API 오류"),
        }, 502, 0);
      }
      const head = (d.response && d.response.header) || {};
      if (head.resultCode && head.resultCode !== "00") {
        return json({
          ok: false,
          code: String(head.resultCode),
          error: String(head.resultMsg || "조달청 API 오류"),
        }, 502, 0);
      }
      const body = (d.response && d.response.body) || {};
      let items = body.items;
      if (items && !Array.isArray(items)) items = items.item || [];
      if (!Array.isArray(items)) items = [];
      return json({
        ok: true,
        service: "g2b-service",
        src: "data.go.kr",
        window: { bgn: bgn, end: end, days: days },
        total: Number(body.totalCount) || items.length,
        items: items,
      }, 200, 600);
    });
  } catch (e) {
    return json({ ok: false, code: "PROXY_ERROR", error: String((e && e.message) || e) }, 502, 0);
  }
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, code: "METHOD", error: "GET만 지원합니다." }, 405, 0);
}
