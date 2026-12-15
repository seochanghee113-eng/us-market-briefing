// 5분 레이더용 주변 장소 API
// · OpenStreetMap Nominatim을 서버에서 대신 불러 온다 (브라우저 CORS·IP 차단·429 문제 제거)
// · Cloudflare 엣지 캐시(15분)로 같은 동네 반복 조회는 즉시 응답
// · 응답은 카드에 필요한 필드만 추려 작게 돌려준다
//   GET /api/poi?lat=35.6522&lon=139.7222&r=560

const UA = "zuvor-radar/2.0 (personal 5-min radar; https://zuvor.pages.dev/radar/)";

// 검색어 → (OSM 키, 값). Nominatim의 special phrase로 업종 태그를 찾는다.
const TERMS = [
  ["restaurant", "amenity", "restaurant"],
  ["cafe", "amenity", "cafe"],
  ["convenience store", "shop", "convenience"],
  ["pharmacy", "amenity", "pharmacy"],
  ["parking", "amenity", "parking"],
  ["bakery", "shop", "bakery"],
  ["station", "railway", "station"],
  ["park", "leisure", "park"],
  ["museum", "tourism", "museum"],
];

// 일본에서는 드럭스토어(마쓰모토키요시 등)·돈키호테가 영문 검색어로 잘 안 잡힌다
const JP_TERMS = [
  ["ドラッグストア", "shop", "chemist"],
  ["ドン・キホーテ", "shop", "variety_store"],
];

function isJapan(lat, lon) {
  return lat >= 24 && lat <= 46.6 && lon >= 122 && lon <= 154;
}

const KEEP = [
  "name", "name:ko", "name:ja", "name:en",
  "amenity", "shop", "tourism", "leisure", "railway", "highway",
  "opening_hours", "cuisine",
  "addr:street", "addr:housenumber", "addr:city", "addr:district", "addr:suburb",
  "phone", "contact:phone",
];

function bbox(lat, lon, m) {
  const dLat = m / 111320;
  const dLon = m / (111320 * Math.cos(lat * Math.PI / 180) || 1);
  return [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map((v) => v.toFixed(6)).join(",");
}

function json(obj, status, cacheSec) {
  const c = cacheSec == null ? 600 : cacheSec;
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=" + c + ", s-maxage=" + c,
      "access-control-allow-origin": "*",
    },
  });
}

function one(term, cat, val, lat, lon, r) {
  const u = "https://nominatim.openstreetmap.org/search?" + [
    "format=jsonv2",
    "q=" + encodeURIComponent(term),
    "viewbox=" + bbox(lat, lon, r),
    "bounded=1",
    "limit=50",
    "extratags=1",
    "addressdetails=1",
    "namedetails=1",
    "accept-language=ko,ja,en",
  ].join("&");

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  return fetch(u, { signal: ctl.signal, headers: { "Accept": "application/json", "User-Agent": UA } })
    .then((res) => {
      clearTimeout(timer);
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then((list) => {
      const out = [];
      for (const p of list || []) {
        const la = parseFloat(p.lat), lo = parseFloat(p.lon);
        if (!isFinite(la) || !isFinite(lo)) continue;
        const nd = p.namedetails || {}, ex = p.extratags || {};
        const tags = {
          "name:ko": nd["name:ko"] || "",
          "name:ja": nd["name:ja"] || "",
          "name:en": nd["name:en"] || "",
          name: nd["name:ko"] || p.name || nd["name:ja"] || nd["name:en"] ||
                String(p.display_name || "").split(",")[0] || "",
        };
        tags[cat] = (p.category === cat && p.type) ? p.type : val;
        if (ex.opening_hours) tags.opening_hours = ex.opening_hours;
        if (ex.cuisine) tags.cuisine = ex.cuisine;
        const ph = ex.phone || ex["contact:phone"];
        if (ph) tags.phone = ph;
        const addr = String(p.display_name || "").split(",").slice(1)
          .map((s) => s.trim()).filter((v) => v && !/^\d+$/.test(v));
        if (addr[0]) tags["addr:street"] = addr[0];
        if (addr[1]) tags["addr:city"] = addr[1];
        const trimmed = {};
        for (const k of KEEP) if (tags[k]) trimmed[k] = tags[k];
        if (!trimmed.name && !trimmed["name:ko"] && !trimmed["name:ja"] && !trimmed["name:en"]) continue;
        out.push({
          id: (p.osm_type || "n") + p.osm_id,
          lat: la, lon: lo, tags: trimmed,
        });
      }
      return out;
    })
    .catch((e) => { clearTimeout(timer); throw e; });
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

  // Nominatim은 초당 1회가 한도 → 1초 간격으로 차례로. 한 검색어가 실패해도 나머지는 계속.
  const items = [];
  const seen = new Set();
  let ok = 0, lastErr = "";
  const terms = TERMS.concat(isJapan(lat, lon) ? JP_TERMS : []);
  for (let i = 0; i < terms.length; i++) {
    const startedAt = Date.now();
    const [term, cat, val] = terms[i];
    try {
      const rows = await one(term, cat, val, lat, lon, rad);
      ok++;
      for (const row of rows) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        items.push(row);
      }
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
    if (i < terms.length - 1) {
      const wait = 1000 - (Date.now() - startedAt);
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
    }
  }

  if (!items.length) {
    return json({ ok: false, error: ok ? "empty" : lastErr }, ok ? 404 : 503, ok ? 120 : 30);
  }

  const res = json({ ok: true, src: "nominatim", count: items.length, items }, 200, 1800);
  context.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, error: "GET only" }, 405, 0);
}
