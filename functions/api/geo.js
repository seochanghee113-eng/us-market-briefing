// 동네·역 이름 → 좌표 (5분 레이더의 '동네로 찾기'용)
// · Nominatim 검색을 서버에서 대신 불러 온다(브라우저 CORS·429 문제 제거)
// · Cloudflare 엣지 캐시(1시간)로 같은 동네 반복 조회는 즉시 응답
//   GET /api/geo?q=연희동

const UA = "zuvor-radar/2.1 (personal 5-min radar; https://zuvor.pages.dev/radar/)";

function json(obj, status, cacheSec) {
  const c = cacheSec == null ? 3600 : cacheSec;
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=" + c + ", s-maxage=" + c,
      "access-control-allow-origin": "*",
    },
  });
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 60);
  if (!q) return json({ ok: false, error: "q required" }, 400, 0);

  const key = new URL(url.origin + "/api/geo");
  key.searchParams.set("q", q.toLowerCase());
  const cache = caches.default;
  const cacheKey = new Request(key.toString(), { method: "GET" });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const u = "https://nominatim.openstreetmap.org/search?" + [
    "format=jsonv2",
    "q=" + encodeURIComponent(q),
    "limit=1",
    "addressdetails=1",
    "accept-language=ko,ja,en",
  ].join("&");

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  let list;
  try {
    const res = await fetch(u, {
      signal: ctl.signal,
      headers: { Accept: "application/json", "User-Agent": UA },
    });
    clearTimeout(timer);
    if (!res.ok) return json({ ok: false, error: "HTTP " + res.status }, 502, 30);
    list = await res.json();
  } catch (e) {
    clearTimeout(timer);
    return json({ ok: false, error: String((e && e.message) || e) }, 503, 30);
  }

  const p = (list || [])[0];
  const lat = p ? parseFloat(p.lat) : NaN;
  const lon = p ? parseFloat(p.lon) : NaN;
  if (!isFinite(lat) || !isFinite(lon)) return json({ ok: false, error: "empty" }, 404, 60);

  const a = p.address || {};
  const label = a.suburb || a.quarter || a.neighbourhood || a.city_district ||
    a.village || a.town || a.city || q;
  const sub = [a.city_district || a.suburb, a.city || a.town || a.village]
    .filter((v, i, arr) => v && arr.indexOf(v) === i).join(" · ");

  const out = json({
    ok: true, src: "nominatim", q,
    label, sub, lat, lon,
    address: String(p.display_name || "").split(",").slice(0, 3).join(" ").trim(),
  }, 200, 3600);
  context.waitUntil(cache.put(cacheKey, out.clone()));
  return out;
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, error: "GET only" }, 405, 0);
}
