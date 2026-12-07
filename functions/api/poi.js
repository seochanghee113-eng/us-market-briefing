// 5분 레이더용 주변 장소 API
// · OpenStreetMap Overpass를 서버에서 대신 불러 온다 (브라우저 CORS·IP 차단 문제 제거)
// · Overpass가 막히면 Nominatim으로 한 번 더 시도한다
// · Cloudflare 엣지 캐시로 같은 동네 반복 조회는 즉시 응답
//   GET /api/poi?lat=35.6522&lon=139.7222&r=560

// 실제 데이터가 있는 곳만. (kumi·private.coffee는 DB가 비어 있거나 자주 죽는다)
const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.osm.ch/api/interpreter",
];

const KEEP = [
  "name", "name:ko", "name:ja", "name:en",
  "amenity", "shop", "tourism", "leisure", "railway", "highway", "public_transport",
  "historic", "opening_hours", "cuisine",
  "addr:street", "addr:housenumber", "addr:city", "addr:district", "addr:suburb",
  "phone", "contact:phone",
];

const AMENITY = "^(restaurant|fast_food|food_court|canteen|bar|pub|biergarten|cafe|ice_cream|pharmacy|marketplace)$";
const SHOP = "^(convenience|supermarket|chemist|department_store|variety_store|bakery|coffee|pastry|confectionery|butcher|greengrocer|mall|deli)$";
const TOURISM = "^(attraction|museum|gallery|viewpoint|zoo|theme_park)$";
const LEISURE = "^(park|garden|nature_reserve)$";
const RAILWAY = "^(station|halt|tram_stop)$";

function overpassQuery(lat, lon, r) {
  const a = `(around:${r},${lat},${lon})`;
  return "[out:json][timeout:14];(" +
    `node["amenity"~"${AMENITY}"]${a};` +
    `way["amenity"~"${AMENITY}"]${a};` +
    `node["shop"~"${SHOP}"]${a};` +
    `way["shop"~"${SHOP}"]${a};` +
    `node["tourism"~"${TOURISM}"]${a};` +
    `way["tourism"~"${TOURISM}"]${a};` +
    `node["leisure"~"${LEISURE}"]${a};` +
    `way["leisure"~"${LEISURE}"]${a};` +
    `node["railway"~"${RAILWAY}"]${a};` +
    `node["highway"="bus_station"]${a};` +
    ");out center 320;";
}

function trim(tags) {
  if (!tags) return null;
  const out = {};
  for (const k of KEEP) if (tags[k] != null) out[k] = tags[k];
  if (!out.name && !out["name:ko"] && !out["name:ja"] && !out["name:en"]) return null;
  return out;
}

async function fetchJson(url, opt, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, Object.assign({ signal: ctl.signal }, opt || {}));
    clearTimeout(timer);
    if (!res.ok) {
      const t = await res.text();
      const err = new Error("HTTP " + res.status + " " + t.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 90));
      err.status = res.status;
      throw err;
    }
    const txt = await res.text();
    try { return JSON.parse(txt); }
    catch (e) { throw new Error("notjson " + txt.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 90)); }
  } finally {
    clearTimeout(timer);
  }
}

async function askOverpass(lat, lon, r) {
  const body = "data=" + encodeURIComponent(overpassQuery(lat, lon, r));
  const opt = {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
      "User-Agent": "zuvor-radar/2.0 (personal 5-min radar; https://zuvor.pages.dev/radar/)",
    },
  };
  let lastErr = "no mirror";
  for (const url of MIRRORS) {
    try {
      const d = await fetchJson(url, opt, 7000);
      const els = (d && d.elements) || [];
      if (els.length) return els;
      lastErr = "empty";
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
  }
  throw new Error(lastErr);
}

const NOMI_TERMS = [
  ["restaurant", "amenity", "restaurant"],
  ["cafe", "amenity", "cafe"],
  ["convenience store", "shop", "convenience"],
  ["pharmacy", "amenity", "pharmacy"],
  ["bakery", "shop", "bakery"],
  ["station", "railway", "station"],
];

function bbox(lat, lon, m) {
  const dLat = m / 111320;
  const dLon = m / (111320 * Math.cos(lat * Math.PI / 180) || 1);
  return [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map((v) => v.toFixed(6)).join(",");
}

async function askNominatim(lat, lon, r) {
  const out = [];
  let ok = 0;
  for (let i = 0; i < NOMI_TERMS.length; i++) {
    const [term, cat, val] = NOMI_TERMS[i];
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
    try {
      const list = await fetchJson(u, {
        headers: {
          "Accept": "application/json",
          "User-Agent": "zuvor-radar/2.0 (personal 5-min radar; https://zuvor.pages.dev/radar/)",
        },
      }, 8000);
      ok++;
      for (const p of list || []) {
        const la = parseFloat(p.lat), lo = parseFloat(p.lon);
        if (!isFinite(la) || !isFinite(lo)) continue;
        const nd = p.namedetails || {}, ex = p.extratags || {};
        const tags = {
          "name:ko": nd["name:ko"] || "",
          "name:ja": nd["name:ja"] || "",
          "name:en": nd["name:en"] || "",
          name: nd["name:ko"] || p.name || nd["name:ja"] || nd["name:en"] || String(p.display_name || "").split(",")[0] || "",
          [cat]: (p.category === cat ? p.type : val) || val,
        };
        if (ex.opening_hours) tags.opening_hours = ex.opening_hours;
        if (ex.cuisine) tags.cuisine = ex.cuisine;
        if (ex.phone || ex["contact:phone"]) tags.phone = ex.phone || ex["contact:phone"];
        const addr = String(p.display_name || "").split(",").slice(1).map((s) => s.trim());
        const street = addr.filter((v) => v && !/^\d+$/.test(v))[0];
        if (street) tags["addr:street"] = street;
        const city = addr.filter((v) => v && !/^\d+$/.test(v))[1];
        if (city) tags["addr:city"] = city;
        out.push({ id: (p.osm_type || "n") + p.osm_id, lat: la, lon: lo, tags: trim(tags) });
      }
    } catch (e) {
      /* 한 검색어가 실패해도 나머지는 계속 */
    }
    if (i < NOMI_TERMS.length - 1) await new Promise((res) => setTimeout(res, 1050));
  }
  if (!ok) throw new Error("nominatim failed");
  return out.filter((x) => x && x.tags);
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

  if (url.searchParams.get("dbg") === "1") {
    const put = [];
    for (const m of MIRRORS) {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        const res = await fetch(m, { method: "POST", signal: ctl.signal,
          body: "data=" + encodeURIComponent(overpassQuery(lat, lon, rad)),
          headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" } });
        clearTimeout(t);
        const txt = await res.text();
        put.push(m + " => " + res.status + " " + txt.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 120));
      } catch (e) { put.push(m + " => ERR " + String(e && e.name || e)); }
    }
    return json({ ok: true, dbg: put }, 200, 0);
  }

  // Overpass와 Nominatim을 동시에 시작하고, 먼저 쓸 만한 답을 준 쪽을 쓴다.
  let ovpErr = "", nomErr = "";
  const ovpP = askOverpass(lat, lon, rad).then((x) => x, (e) => { ovpErr = String((e && e.message) || e); return null; });
  const nomP = askNominatim(lat, lon, rad).then((x) => x, (e) => { nomErr = String((e && e.message) || e); return null; });

  const withTimeout = (p, ms) => Promise.race([
    p,
    new Promise((res) => setTimeout(() => res(null), ms)),
  ]);

  let items = await withTimeout(ovpP, 8500);
  let src = "overpass";
  if (!items || items.length < 5) {
    const nom = await withTimeout(nomP, 12000);
    if (nom && nom.length) { items = nom; src = "nominatim"; }
  }
  if (!items || !items.length) {
    const nom = await nomP;
    if (nom && nom.length) { items = nom; src = "nominatim"; }
  }
  if (!items || !items.length) {
    return json({ ok: false, error: "ovp:" + ovpErr + " / nom:" + nomErr }, 503, 30);
  }

  const out = [];
  for (const el of items) {
    const tags = src === "overpass" ? trim(el.tags) : el.tags;
    if (!tags) continue;
    const la = el.lat != null ? el.lat : (el.center && el.center.lat);
    const lo = el.lon != null ? el.lon : (el.center && el.center.lon);
    if (!isFinite(la) || !isFinite(lo)) continue;
    const id = el.id != null ? String(el.id) : ((el.type === "way" ? "w" : "n") + el.id);
    out.push({ id: id[0] === "n" || id[0] === "w" ? id : (el.type === "way" ? "w" : "n") + id, lat: la, lon: lo, tags });
  }

  const res = json({ ok: true, src, count: out.length, items: out }, 200, 900);
  context.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

export async function onRequest(context) {
  if (context.request.method === "GET") return onRequestGet(context);
  return json({ ok: false, error: "GET only" }, 405, 0);
}
