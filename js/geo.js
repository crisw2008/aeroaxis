// 坐标与国家判定 —— 与 src/geo.py 保持一致的纯函数实现。
// 地图瓦片（高德）使用 GCJ-02；题库、评分与存档统一使用 WGS-84。

const A = 6378245.0;
const EE = 0.00669342162296594323;
const EARTH_RADIUS_KM = 6371.0088;

export function outOfChina(lat, lng) {
  return !(72.004 <= lng && lng <= 137.8347 && 0.8293 <= lat && lat <= 55.8271);
}

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320.0 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

export function wgs84ToGcj02(lat, lng) {
  if (outOfChina(lat, lng)) return [lat, lng];
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1.0 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1.0 - EE)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lat + dLat, lng + dLng];
}

export function gcj02ToWgs84(lat, lng) {
  if (outOfChina(lat, lng)) return [lat, lng];
  let wgsLat = lat;
  let wgsLng = lng;
  for (let i = 0; i < 6; i += 1) {
    const [gLat, gLng] = wgs84ToGcj02(wgsLat, wgsLng);
    const dLat = gLat - lat;
    const dLng = gLng - lng;
    wgsLat -= dLat;
    wgsLng -= dLng;
    if (Math.abs(dLat) < 1e-9 && Math.abs(dLng) < 1e-9) break;
  }
  return [wgsLat, wgsLng];
}

// ---------------------------------------------------------------------------
// 国家判定

let COUNTRIES = null;
let COUNTRY_POINTS = null;

function ringContains(lat, lng, ring) {
  let inside = false;
  const count = ring.length;
  if (count < 3) return false;
  let j = count - 1;
  for (let i = 0; i < count; i += 1) {
    const xi = Number(ring[i][0]);
    const yi = Number(ring[i][1]);
    const xj = Number(ring[j][0]);
    const yj = Number(ring[j][1]);
    if (yi > lat !== yj > lat) {
      if (lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    j = i;
  }
  return inside;
}

function polygonContains(lat, lng, rings) {
  if (!rings || !rings.length || !ringContains(lat, lng, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (ringContains(lat, lng, rings[i])) return false;
  }
  return true;
}

/**
 * 载入构建期精简过的国家边界（web/data/countries.json）。
 * 只需要调用一次。
 */
export function initCountries(payload) {
  COUNTRIES = [];
  COUNTRY_POINTS = [];
  const features = (payload && payload.features) || [];
  for (const feature of features) {
    const iso2 = feature.iso2 || (feature.properties && feature.properties.iso2);
    const geometry = feature.geometry || feature;
    const kind = geometry.type || feature.type;
    const coords = geometry.coordinates || [];
    let polygons = [];
    if (kind === "Polygon") polygons = [coords];
    else if (kind === "MultiPolygon") polygons = coords;
    if (!iso2 || !polygons.length) continue;
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    const flat = [];
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (const point of ring) {
          const lng = Number(point[0]);
          const lat = Number(point[1]);
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          flat.push([lat, lng]);
        }
      }
    }
    if (!flat.length) continue;
    COUNTRIES.push({
      iso2: String(iso2).toUpperCase(),
      polygons,
      bbox: [minLng, minLat, maxLng, maxLat],
    });
    COUNTRY_POINTS.push({ iso2: String(iso2).toUpperCase(), points: flat });
  }
}

function ensureCountries() {
  if (!COUNTRIES) {
    throw new Error("国家边界数据尚未载入：请先调用 initCountries()");
  }
}

export function countryOf(lat, lng) {
  ensureCountries();
  const latitude = Number(lat);
  const longitude = Number(lng);
  // 与 src/geo.py 完全相同的微型国家/地区覆盖。
  if (22.15 <= latitude && latitude <= 22.56 && 113.83 <= longitude && longitude <= 114.44) return "HK";
  if (49.44 <= latitude && latitude <= 50.18 && 5.73 <= longitude && longitude <= 6.53) return "LU";
  if (1.15 <= latitude && latitude <= 1.48 && 103.6 <= longitude && longitude <= 104.1) return "SG";
  if (35.8 <= latitude && latitude <= 42.1 && 25.6 <= longitude && longitude <= 44.8) return "TR";
  if (27.5 <= latitude && latitude <= 29.5 && -18.5 <= longitude && longitude <= -13.2) return "ES";
  if (-20.6 <= latitude && latitude <= -19.8 && 57.2 <= longitude && longitude <= 57.9) return "MU";
  for (const country of COUNTRIES) {
    const [minLng, minLat, maxLng, maxLat] = country.bbox;
    if (!(minLat <= latitude && latitude <= maxLat && minLng <= longitude && longitude <= maxLng)) {
      continue;
    }
    for (const rings of country.polygons) {
      if (polygonContains(latitude, longitude, rings)) return country.iso2;
    }
  }
  return null;
}

export function nearestCountry(lat, lng, maxKm = 300.0) {
  ensureCountries();
  const latitude = Number(lat);
  const longitude = Number(lng);
  let bestIso = null;
  let bestKm = Number(maxKm);
  const cosLat = Math.cos((latitude * Math.PI) / 180);
  for (const country of COUNTRY_POINTS) {
    for (const [plat, plng] of country.points) {
      const dlat = ((plat - latitude) * Math.PI) / 180;
      const dlng = ((plng - longitude) * Math.PI) / 180;
      const a =
        Math.sin(dlat / 2) ** 2 +
        cosLat * Math.cos((plat * Math.PI) / 180) * Math.sin(dlng / 2) ** 2;
      const km = 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
      if (km < bestKm) {
        bestKm = km;
        bestIso = country.iso2;
      }
    }
  }
  return bestIso;
}

/** 与 app.py 的 _country_for 一致：先点面判定，近岸 60 km 兜底。 */
export function countryFor(lat, lng) {
  const iso2 = countryOf(lat, lng);
  if (iso2) return iso2;
  return nearestCountry(lat, lng, 60.0);
}

/** 反经线：把 b 的经度平移 ±360°，使它离 a 不超过 180°。 */
export function unwrapPair(guess, truth) {
  const [gLat, gLng] = [Number(guess[0]), Number(guess[1])];
  let [tLat, tLng] = [Number(truth[0]), Number(truth[1])];
  const delta = tLng - gLng;
  if (delta > 180) tLng -= 360;
  else if (delta < -180) tLng += 360;
  return [
    [gLat, gLng],
    [tLat, tLng],
  ];
}
