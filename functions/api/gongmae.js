// 공매 판독기(/gongmae/) 실시간 조회 서버 프록시
// · 방문자는 인증키를 몰라도 된다 — 키는 Cloudflare Pages 환경변수 DATA_GO_KR_KEY 로만 둔다.
// · 허용한 오퍼레이션만 중계한다(open proxy 금지). op=list|trade
//   op=list  : 캠코 온비드 부동산 물건목록 (B010003/OnbidRlstListSrvc2/getRlstCltrList2)
//   op=trade : 국토부 실거래가 (아파트/연립다세대/오피스텔) — 원본 XML 그대로 전달
// · Cloudflare Cache API로 20~30분 캐시해 일일 호출 한도를 지킨다.
//   GET /api/gongmae?op=list&prptDivCd=0007,0005&pvctTrgtYn=N&lctnSdnm=서울특별시&numOfRows=50
//   GET /api/gongmae?op=trade&kind=apt&lawd=11380&ym=202510&numOfRows=1000

const ONBID_LIST = "https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2";

const MOLIT = {
  apt: "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev",
  rh: "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2",
  offi: "https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade",
};

// 온비드 재산유형 코드 — 승인된 목록 서비스가 받는 값만 통과시킨다
const PRPT = new Set(["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008", "0013"]);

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

function xml(text, status, cacheSec) {
  const c = cacheSec == null ? 0 : cacheSec;
  return new Response(text, {
    status: status || 200,
    headers: {
      "content-type": "text/xml; charset=utf-8",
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

// 다른 사이트가 브라우저에서 이 프록시를 빌려 쓰는 것을 막는다(직접 호출은 허용).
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

function textOf(v) {
  return String(v == null ? "" : v).trim();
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

function noKey() {
  return json({
    ok: false,
    code: "NO_SERVER_KEY",
    error: "서버에 공공데이터포털 인증키(DATA_GO_KR_KEY)가 설정되지 않았습니다. 페이지의 실측 스냅샷으로 계속 동작합니다.",
  }, 503, 0);
}

async function onbidList(context, url) {
  const prpts = String(url.searchParams.get("prptDivCd") || "0007,0005")
    .split(",").map((s) => s.trim()).filter((s) => PRPT.has(s));
  if (!prpts.length) {
    return json({ ok: false, code: "BAD_PRPT", error: "재산유형 코드(prptDivCd)가 올바르지 않습니다." }, 400, 0);
  }
  const pvct = url.searchParams.get("pvctTrgtYn") === "Y" ? "Y" : "N";
  const rows = intParam(url, "numOfRows", 50, 1, 200);
  const page = intParam(url, "pageNo", 1, 1, 10);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    pageNo: String(page),
    numOfRows: String(rows),
    resultType: "json",
    prptDivCd: prpts.join(","),
    pvctTrgtYn: pvct,
    dspsMthodCd: "0001", // 매각
  });
  const sido = norm(url.searchParams.get("lctnSdnm"), 20);
  const sgg = norm(url.searchParams.get("lctnSggnm"), 20);
  if (sido) params.set("lctnSdnm", sido);
  if (sgg) params.set("lctnSggnm", sgg);
  const fails = intParam(url, "usbdNftStart", 0, 0, 50);
  if (fails) params.set("usbdNftStart", String(fails));

  const key = "https://proxy.internal/gongmae/onbid?" + params.toString();
  return cached(context, key, 1200, async () => {
    const res = await fetch(ONBID_LIST + "?" + params.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "zuvor-pages-proxy/1.0 (+https://zuvor.pages.dev/gongmae/)",
      },
    });
    const raw = await res.text();
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { d = null; }
    if (!d) {
      return json({ ok: false, code: "UPSTREAM", error: "온비드 응답을 읽지 못했습니다(HTTP " + res.status + ")." }, 502, 0);
    }
    const head = d.header || (d.OpenAPI_ServiceResponse && d.OpenAPI_ServiceResponse.cmmMsgHeader) ||
      (d.response && d.response.header) || {};
    const body = d.body || (d.response && d.response.body) || {};
    const code = textOf(head.resultCode || head.returnReasonCode);
    if (code && code !== "00") {
      return json({
        ok: false,
        code: code,
        error: textOf(head.resultMsg || head.returnAuthMsg || head.errMsg) || "온비드 API 오류",
      }, 502, 0);
    }
    let items = body.items ? (body.items.item || body.items) : [];
    if (!items) items = [];
    if (!Array.isArray(items)) items = [items];
    return json({
      ok: true,
      service: "onbid",
      src: "data.go.kr",
      page: page,
      numOfRows: rows,
      total: Number(body.totalCount) || items.length,
      items: items,
    }, 200, 1200);
  });
}

async function trade(context, url) {
  const kind = String(url.searchParams.get("kind") || "apt").toLowerCase();
  const base = MOLIT[kind];
  if (!base) {
    return json({ ok: false, code: "BAD_KIND", error: "지원하지 않는 자산 종류입니다(apt·rh·offi)." }, 400, 0);
  }
  const lawd = String(url.searchParams.get("lawd") || "").trim();
  const ym = String(url.searchParams.get("ym") || "").trim();
  if (!/^\d{5}$/.test(lawd)) return json({ ok: false, code: "BAD_LAWD", error: "법정동코드 5자리가 필요합니다." }, 400, 0);
  if (!/^\d{6}$/.test(ym)) return json({ ok: false, code: "BAD_YM", error: "계약년월 6자리가 필요합니다." }, 400, 0);
  const rows = intParam(url, "numOfRows", 1000, 1, 1000);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    LAWD_CD: lawd,
    DEAL_YMD: ym,
    pageNo: "1",
    numOfRows: String(rows),
  });
  const key = "https://proxy.internal/gongmae/trade?" + kind + "?" + params.toString();
  return cached(context, key, 1800, async () => {
    const res = await fetch(base + "?" + params.toString(), {
      headers: {
        Accept: "application/xml, text/xml, */*",
        "User-Agent": "zuvor-pages-proxy/1.0 (+https://zuvor.pages.dev/gongmae/)",
      },
    });
    let body = "";
    try { body = await res.text(); } catch (e) { body = ""; }
    if (!body) {
      return json({ ok: false, code: "UPSTREAM", error: "국토부 응답이 비었습니다(HTTP " + res.status + ")." }, 502, 0);
    }
    // 정상 XML·오류 XML 모두 그대로 넘겨 프론트의 기존 파서가 읽게 한다.
    return xml(body, 200, res.ok ? 1800 : 0);
  });
}

export async function onRequestGet(context) {
  const { request } = context;
  if (!originOk(request)) {
    return json({ ok: false, code: "FORBIDDEN_ORIGIN", error: "이 프록시는 zuvor.pages.dev에서만 씁니다." }, 403, 0);
  }
  if (!context.env.DATA_GO_KR_KEY) return noKey();

  const url = new URL(request.url);
  const op = String(url.searchParams.get("op") || "list").toLowerCase();
  try {
    if (op === "list") return await onbidList(context, url);
    if (op === "trade") return await trade(context, url);
    return json({ ok: false, code: "BAD_OP", error: "지원하지 않는 op입니다(list·trade)." }, 400, 0);
  } catch (e) {
    return json({ ok: false, code: "PROXY_ERROR", error: String((e && e.message) || e) }, 502, 0);
  }
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, code: "METHOD", error: "GET만 지원합니다." }, 405, 0);
}
