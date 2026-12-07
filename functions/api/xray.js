// 인력·상권 X-ray(/xray/) 실시간 조회 서버 프록시
// · 화이트리스트 4개 오퍼레이션만 중계한다(open proxy 없음).
//   op=nps      : 국민연금공단 사업장 내역 (getBassInfoSearchV2)
//   op=npsSeries: 국민연금공단 기간별 가입자·취득·상실 (getPdAcctoSttusInfoSearchV2)
//   op=store    : 소상공인 상가(상권)정보 — 행정동/시군구 점포 목록 (storeListInDong)
//   op=trade    : 국토부 실거래가(상업업무용·아파트·오피스텔) — 원본 XML 그대로 전달
// · 인증키는 Cloudflare Pages 환경변수 DATA_GO_KR_KEY 로만 둔다.
// · Cloudflare Cache API 15~30분 캐시로 일일 호출 한도를 지킨다.
//   GET /api/xray?op=nps&name=은평&rows=30
//   GET /api/xray?op=npsSeries&seq=7090520&ym=202610
//   GET /api/xray?op=store&dong=11380580&ind=I212&rows=1000
//   GET /api/xray?op=trade&kind=nrg&lawd=11380&ym=202609&rows=200

const NPS_BASS = "https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/getBassInfoSearchV2";
const NPS_SERIES = "https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/getPdAcctoSttusInfoSearchV2";
const STORE_DONG = "https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInDong";

const MOLIT = {
  nrg: "https://apis.data.go.kr/1613000/RTMSDataSvcNrgTrade/getRTMSDataSvcNrgTrade",
  apt: "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev",
  rh: "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2",
  offi: "https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade",
};

// 공공데이터포털 게이트웨이는 User-Agent 없는 요청을 05(서비스 연결실패)로 돌려주는 경우가 있다.
const UA_JSON = {
  "Accept": "application/json",
  "User-Agent": "zuvor-pages-proxy/1.0 (+https://zuvor.pages.dev/xray/)",
};
const UA_XML = {
  "Accept": "application/xml, text/xml, */*",
  "User-Agent": "zuvor-pages-proxy/1.0 (+https://zuvor.pages.dev/xray/)",
};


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

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// 국민연금·상가 API 공통: 요청 → 응답(JSON)을 items 배열로 정리한다.
// 게이트웨이가 간헐적으로 05(서비스 연결실패)를 돌려주므로 한 번만 다시 시도한다.
async function jsonItems(url, headers, service, ttl, extra) {
  let raw = "";
  let status = 0;
  let d = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(url, { headers: headers });
    } catch (e) {
      if (attempt === 0) { await sleep(400); continue; }
      return json({ ok: false, code: "NETWORK", error: "공공데이터 API에 연결하지 못했습니다." }, 502, 0);
    }
    status = res.status;
    try { raw = await res.text(); } catch (e) { raw = ""; }
    d = null;
    try { d = JSON.parse(raw); } catch (e) { d = null; }
    if (d) {
      const h = d.header || (d.OpenAPI_ServiceResponse && d.OpenAPI_ServiceResponse.cmmMsgHeader) ||
        (d.response && d.response.header) || {};
      const c = textOf(h.resultCode || h.returnReasonCode);
      if (c !== "05") break;
    }
    if (attempt === 0) { await sleep(500); continue; }
  }
  let d = null;
  try { d = JSON.parse(raw); } catch (e) { d = null; }
  if (!d) {
    return json({ ok: false, code: "UPSTREAM", error: "응답을 읽지 못했습니다(HTTP " + status + ")." }, 502, 0);
  }
  const head = d.header || (d.OpenAPI_ServiceResponse && d.OpenAPI_ServiceResponse.cmmMsgHeader) ||
    (d.response && d.response.header) || {};
  const code = textOf(head.resultCode || head.returnReasonCode);
  if (code && code !== "00" && code !== "000") {
    return json({
      ok: false,
      code: code,
      error: textOf(head.resultMsg || head.returnAuthMsg || head.errMsg) || "공공데이터 API 오류",
    }, 502, 0);
  }
  const body = d.body || (d.response && d.response.body) || {};
  let items = body.items !== undefined ? body.items : body.rows;
  if (items && !Array.isArray(items)) items = items.item || items.row || [];
  if (!Array.isArray(items)) items = [];
  const out = { ok: true, service: service, src: "data.go.kr", total: Number(body.totalCount) || items.length, items: items };
  if (extra) for (const k in extra) out[k] = extra[k];
  return json(out, 200, ttl);
}

async function nps(context, url) {
  const name = norm(url.searchParams.get("name"), 40);
  if (!name) return json({ ok: false, code: "BAD_NAME", error: "사업장명(name)이 필요합니다." }, 400, 0);
  const rows = intParam(url, "rows", 30, 1, 30);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    wkplNm: name,
    pageNo: "1",
    numOfRows: String(rows),
    dataType: "json",
  });
  const biz = String(url.searchParams.get("bizno") || "").replace(/[^0-9]/g, "").slice(0, 10);
  if (biz) params.set("bzowrRgstNo", biz);
  const key = "https://proxy.internal/xray/nps?" + params.toString();
  return cached(context, key, 1800, async () => {
    return jsonItems(NPS_BASS + "?" + params.toString(), UA_JSON, "nps-bass", 1800);
  });
}

async function npsSeries(context, url) {
  const seq = String(url.searchParams.get("seq") || "").replace(/[^0-9]/g, "").slice(0, 12);
  const ym = String(url.searchParams.get("ym") || "").replace(/[^0-9]/g, "").slice(0, 6);
  if (!seq) return json({ ok: false, code: "BAD_SEQ", error: "사업장 식별번호(seq)가 필요합니다." }, 400, 0);
  if (!/^\d{6}$/.test(ym)) return json({ ok: false, code: "BAD_YM", error: "기준년월 6자리(ym)가 필요합니다." }, 400, 0);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    seq: seq,
    dataCrtYm: ym,
    pageNo: "1",
    numOfRows: "10",
    dataType: "json",
  });
  const key = "https://proxy.internal/xray/npsSeries?" + params.toString();
  return cached(context, key, 1800, async () => {
    return jsonItems(NPS_SERIES + "?" + params.toString(), UA_JSON, "nps-series", 1800, { seq: seq, ym: ym });
  });
}

async function store(context, url) {
  let dong = String(url.searchParams.get("dong") || "").replace(/[^0-9]/g, "");
  let divId = "adongCd";
  if (dong.length === 10) dong = dong.slice(0, 8); // 10자리 행정동코드 → 상권정보 8자리
  if (dong.length === 5) divId = "signguCd";
  if (!(dong.length === 8 || dong.length === 5)) {
    return json({ ok: false, code: "BAD_DONG", error: "행정동 8자리 또는 시군구 5자리 코드가 필요합니다." }, 400, 0);
  }
  const rows = intParam(url, "rows", 1000, 1, 1000);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    divId: divId,
    key: dong,
    pageNo: "1",
    numOfRows: String(rows),
    type: "json",
  });
  const ind = norm(url.searchParams.get("ind"), 20);
  const code = (ind.match(/^[A-Za-z]\d{2,5}$/) || [])[0];
  if (code) params.set("indsMclsCd", code.toUpperCase());
  else if (ind) {
    return json({
      ok: false,
      code: "BAD_IND",
      error: "업종은 중분류 코드(예: I212)로 넣어 주세요. 이름 검색은 받은 목록에서 화면이 걸러 냅니다.",
    }, 400, 0);
  }
  const key = "https://proxy.internal/xray/store?" + params.toString();
  return cached(context, key, 1800, async () => {
    return jsonItems(STORE_DONG + "?" + params.toString(), UA_JSON, "store-" + divId, 1800, { divId: divId, key: dong });
  });
}

async function trade(context, url) {
  const kind = String(url.searchParams.get("kind") || "nrg").toLowerCase();
  const base = MOLIT[kind];
  if (!base) return json({ ok: false, code: "BAD_KIND", error: "지원하지 않는 자산 종류입니다(nrg·apt·rh·offi)." }, 400, 0);
  const lawd = String(url.searchParams.get("lawd") || "").trim();
  const ym = String(url.searchParams.get("ym") || "").trim();
  if (!/^\d{5}$/.test(lawd)) return json({ ok: false, code: "BAD_LAWD", error: "시군구 코드 5자리가 필요합니다." }, 400, 0);
  if (!/^\d{6}$/.test(ym)) return json({ ok: false, code: "BAD_YM", error: "계약년월 6자리가 필요합니다." }, 400, 0);
  const rows = intParam(url, "rows", 200, 1, 1000);
  const params = new URLSearchParams({
    serviceKey: context.env.DATA_GO_KR_KEY,
    LAWD_CD: lawd,
    DEAL_YMD: ym,
    pageNo: "1",
    numOfRows: String(rows),
  });
  const key = "https://proxy.internal/xray/trade?" + kind + "?" + params.toString();
  return cached(context, key, 1800, async () => {
    const res = await fetch(base + "?" + params.toString(), { headers: UA_XML });
    let body = "";
    try { body = await res.text(); } catch (e) { body = ""; }
    if (!body) {
      return json({ ok: false, code: "UPSTREAM", error: "국토부 응답이 비었습니다(HTTP " + res.status + ")." }, 502, 0);
    }
    return xml(body, 200, res.ok ? 1800 : 0);
  });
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
      error: "서버에 공공데이터포털 인증키(DATA_GO_KR_KEY)가 설정되지 않았습니다. 내장 실측 스냅샷으로 계속 동작합니다.",
    }, 503, 0);
  }

  const url = new URL(request.url);
  const op = String(url.searchParams.get("op") || "").toLowerCase();
  try {
    if (op === "nps") return await nps(context, url);
    if (op === "npsseries") return await npsSeries(context, url);
    if (op === "store") return await store(context, url);
    if (op === "trade") return await trade(context, url);
    return json({ ok: false, code: "BAD_OP", error: "지원하지 않는 op입니다(nps·npsSeries·store·trade)." }, 400, 0);
  } catch (e) {
    return json({ ok: false, code: "PROXY_ERROR", error: String((e && e.message) || e) }, 502, 0);
  }
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, code: "METHOD", error: "GET만 지원합니다." }, 405, 0);
}
