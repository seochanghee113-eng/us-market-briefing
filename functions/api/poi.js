// 5분 레이더용 주변 장소 API — OpenStreetMap Overpass를 서버에서 대신 불러 온다.
// · 브라우저 CORS·IP 차단 문제를 없애고, Cloudflare 엣지 캐시로 같은 동네 반복 조회를 줄인다.
// · 응답은 카드에 필요한 필드만 추려 작게 돌려준다.
//   GET /api/poi?lat=35.6522&lon=139.7222

const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

const KEEP = [
  "name", "name:ko", "name:ja", "name:en",
  "amenity", "shop", "tourism", "leisure", "railway", "highway", "public_transport",
  "historic", "opening_hours", "cuisine",
  "addr:street", "addr:housenumber", "addr:city", "addr:district", "addr:suburb",
  "phone", "contact:phone",
];

function q(lat, lon, r) {
  const a = `(around:${r},${lat},${lon})`;
  // node+way만 쓰고 반경을 화면 설정에 맞춰 줄여 응답 시간을 지킨다
  return "[out:json][timeout:14];(" +
    `node["amenity"~"^(restaurant|fast_food|food_court|canteen|bar|pub|biergarten|cafe|ice_cream|pharmacy|marketplace)$"]${a};` +
    `way["amenity"~"^(restaurant|fast_food|food_court|canteen|bar|pub|biergarten|cafe|ice_cream|pharmacy|marketplace)$"]${a};` +
    `node["shop"~"^(convenience|supermarket|chemist|department_store|variety_store|bakery|coffee|pastry|confectionery|butcher|greengrocer|mall|deli)$"]${a};` +
    `way["shop"~"^(convenience|supermarket|chemist|department_store|variety_store|bakery|coffee|pastry|confectionery|butcher|greengrocer|mall|deli)$"]${a};` +
    `node["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]${a};` +
    `way["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]${a};` +
    `node["leisure"~"^(park|garden|nature_reserve)$"]${a};` +
    `way["leisure"~"^(park|garden|nature_reserve)$"]${a};` +
    `node["railway"~"^(station|halt|tram_stop)$"]${a};` +
    `node["highway"="bus_station"]${a};` +
    ");out center 320;";
}

function trim(tags) {
  if (!tags) return null;
  const out = {};
  for (const k of KEEP) if (tags[k] != null) out[k] = tags[k];
  // 이름이 하나도 없으면 지도에 표시할 게 없다
  if (!out.name && !out["name:ko"] && !out["name:ja"] && !out["name:en"]) return null;
  return out;
}

async function askOverpass(lat, lon, r) {
  const body = "data=" + encodeURIComponent(q(lat, lon, r));
  let lastErr = "no mirror";
  for (const url of MIRRORS) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch(url, {
        method: "POST",
        body,
        signal: ctl.signal,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Accept": "application/json",
          "User-Agent": "zuvor-radar/2.0 (personal 5-min radar; https://zuvor.pages.dev/radar/)",
        },
      });
      clearTimeout(timer);
      if (!res.ok) { const t = await res.text(); lastErr = "HTTP " + res.status + " " + t.replace(/\s+/g, " ").slice(0, 120); continue; }
      const txt = await res.text();
      let d;
      try { d = JSON.parse(txt); } catch (e) { lastErr = "notjson " + txt.replace(/\s+/g, " ").slice(0, 140); continue; }
      const els = (d && d.elements) || [];
      if (!els.length) { lastErr = "empty"; continue; }
      return els;
    } catch (e) {
      clearTimeout(timer);
      lastErr = String((e && e.name) || e);
    }
  }
  throw new Error(lastErr);
}

function json(obj, status, cacheSec) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=" + (cacheSec == null ? 600 : cacheSec) + ", s-maxage=" + (cacheSec == null ? 600 : cacheSec),
      "access-control-allow-origin": "*",
    },
  });
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const lat = parseFloat(url.searchParams.get("lat"));
  const lon = parseFloat(url.searchParams.get("lon"));
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json({ ok: false, error: "lat, lon required" }, 400, 0);
  }
  let rad = parseInt(url.searchParams.get("r") || "600", 10);
  if (!isFinite(rad)) rad = 600;
  rad = Math.max(200, Math.min(rad, 950));

  // 좌표를 소수 3자리(약 100m)로 묶어 캐시 키를 만든다
  const key = new URL(url.origin + "/api/poi");
  key.searchParams.set("lat", lat.toFixed(3));
  key.searchParams.set("lon", lon.toFixed(3));
  key.searchParams.set("r", String(rad));

  const cache = caches.default;
  const cacheKey = new Request(key.toString(), { method: "GET" });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  try {
    const els = await askOverpass(lat, lon, rad);
    const items = [];
    for (const el of els) {
      const tags = trim(el.tags);
      if (!tags) continue;
      const la = el.lat != null ? el.lat : (el.center && el.center.lat);
      const lo = el.lon != null ? el.lon : (el.center && el.center.lon);
      if (!isFinite(la) || !isFinite(lo)) continue;
      items.push({ id: (el.type === "way" ? "w" : "n") + el.id, lat: la, lon: lo, tags });
    }
    const res = json({ ok: true, src: "overpass", count: items.length, items }, 200, 900);
    context.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (e) {
    // 실패는 짧게만 기억해 두고, 화면은 자기 폴백(Nominatim)으로 넘어간다
    return json({ ok: false, error: String(e && e.message || e) }, 503, 60);
  }
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, error: "GET only" }, 405, 0);
}
