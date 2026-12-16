// Leaflet 地图封装。
// 内部状态统一以 WGS-84 保存；显示坐标随底图切换：
//   高德瓦片（GCJ-02）→ 显示前转换，点击后转回 WGS-84；
//   OpenStreetMap（WGS-84）→ 直接显示。
// 这样在手机信号不好或境外时切到 OSM，选点仍然准确。

import { gcj02ToWgs84, wgs84ToGcj02 } from "./geo.js";

const GAODE_URL =
  "https://wprd0{s}.is.autonavi.com/appmaptile?x={x}&y={y}&z={z}&lang=zh_cn&size=1&scl=1&style=7";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

export const GUESS_COLOR = "#1B4F8C";
export const ANSWER_COLOR = "#1B4F8C";
export const PICK_COLOR = "#E8A33D";
export const DEFAULT_VIEW = { lat: 28, lng: 70, zoom: 3 };

let map = null;
let coordMode = "gcj"; // 当前底图坐标模式：gcj=高德，wgs=OpenStreetMap
let gaodeLayer = null;
let osmLayer = null;
let vectorGroup = null;
let pinLayer = null;
let activeMode = null; // 'play' | 'result'
let playState = null; // { selectedWgs, onPick }
let resultState = null; // { markers, line }

function ensureLeaflet() {
  if (!window.L) {
    throw new Error("Leaflet 没有载入，请检查 vendor/leaflet/leaflet.js");
  }
  return window.L;
}

function toDisplay(lat, lng) {
  return coordMode === "gcj" ? wgs84ToGcj02(lat, lng) : [lat, lng];
}

function fromDisplay(lat, lng) {
  return coordMode === "gcj" ? gcj02ToWgs84(lat, lng) : [lat, lng];
}

function unwrapLongitude(lat, lng, referenceLng) {
  let value = lng;
  while (value - referenceLng > 180) value -= 360;
  while (value - referenceLng < -180) value += 360;
  return [lat, value];
}

export function destroyMap() {
  if (map) {
    try {
      map.remove();
    } catch (error) {
      // ignore
    }
  }
  map = null;
  gaodeLayer = null;
  osmLayer = null;
  vectorGroup = null;
  pinLayer = null;
  activeMode = null;
  playState = null;
  resultState = null;
  coordMode = "gcj";
}

function circleMarker(L, lat, lng, color, popup) {
  const marker = L.circleMarker([lat, lng], {
    radius: 8,
    color,
    weight: 2,
    fill: true,
    fillColor: color,
    fillOpacity: 0.85,
  }).addTo(vectorGroup);
  if (popup) marker.bindPopup(`<div class="map-popup">${popup}</div>`);
  return marker;
}

function makeMap(L, el) {
  map = L.map(el, {
    zoomControl: true,
    worldCopyJump: false,
    minZoom: 2,
    maxZoom: 18,
    attributionControl: true,
  }).setView([DEFAULT_VIEW.lat, DEFAULT_VIEW.lng], DEFAULT_VIEW.zoom);

  gaodeLayer = L.tileLayer(GAODE_URL, {
    attribution: "© 高德地图",
    subdomains: "1234",
    maxZoom: 18,
    minZoom: 2,
    updateWhenZooming: false,
    keepBuffer: 4,
  });
  osmLayer = L.tileLayer(OSM_URL, {
    attribution: "© OpenStreetMap contributors",
    maxZoom: 19,
    updateWhenZooming: false,
    keepBuffer: 4,
  });
  const esriLabels = L.tileLayer(ESRI_LABELS, {
    attribution: "© Esri",
    maxZoom: 18,
    updateWhenZooming: false,
    keepBuffer: 4,
  });
  gaodeLayer.addTo(map);
  vectorGroup = L.layerGroup().addTo(map);
  L.control
    .layers(
      { "高德地图（中文标注）": gaodeLayer, "OpenStreetMap（可选）": osmLayer },
      { "ESRI 英文标注（可选）": esriLabels },
      { collapsed: true }
    )
    .addTo(map);
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

  map.on("baselayerchange", (event) => {
    const nextMode = event.layer === osmLayer ? "wgs" : "gcj";
    if (nextMode === coordMode) return;
    const center = map.getCenter();
    const zoom = map.getZoom();
    const [wgsLat, wgsLng] = fromDisplay(center.lat, center.lng);
    coordMode = nextMode;
    const [displayLat, displayLng] = toDisplay(wgsLat, wgsLng);
    map.setView([displayLat, displayLng], zoom, { animate: false });
    redrawVectors();
  });

  map.on("click", (event) => {
    if (activeMode !== "play") return;
    const [wgsLat, wgsLng] = fromDisplay(event.latlng.lat, event.latlng.lng);
    if (!playState) return;
    playState.selectedWgs = { lat: wgsLat, lng: wgsLng };
    redrawVectors();
    if (typeof playState.onPick === "function") playState.onPick(wgsLat, wgsLng);
  });

  setTimeout(() => {
    if (map) map.invalidateSize();
  }, 120);
}

function redrawVectors() {
  if (!map || !vectorGroup) return;
  const L = ensureLeaflet();
  vectorGroup.clearLayers();
  pinLayer = null;

  if (activeMode === "play" && playState && playState.selectedWgs) {
    const [displayLat, displayLng] = toDisplay(
      playState.selectedWgs.lat,
      playState.selectedWgs.lng
    );
    pinLayer = circleMarker(L, displayLat, displayLng, GUESS_COLOR, "你的选择");
    return;
  }

  if (activeMode !== "result" || !resultState) return;
  const markers = Array.isArray(resultState.markers) ? resultState.markers : [];
  if (!markers.length) return;
  const displayMarkers = markers.map((marker) => {
    const [lat, lng] = toDisplay(Number(marker.lat), Number(marker.lng));
    return { lat, lng };
  });
  const referenceLng = displayMarkers[0].lng;
  const unwrapped = displayMarkers.map((point, index) =>
    index === 0 ? [point.lat, point.lng] : unwrapLongitude(point.lat, point.lng, referenceLng)
  );
  markers.forEach((marker, index) => {
    circleMarker(
      L,
      unwrapped[index][0],
      unwrapped[index][1],
      marker.color || ANSWER_COLOR,
      marker.popup || ""
    );
  });

  const line = Array.isArray(resultState.line) ? resultState.line : [];
  if (line.length >= 2) {
    const displayLine = line.map((point) => {
      const [lat, lng] = toDisplay(Number(point[0]), Number(point[1]));
      return unwrapLongitude(lat, lng, referenceLng);
    });
    L.polyline(displayLine, {
      color: "#7B8DA6",
      weight: 2,
      dashArray: "6 6",
      opacity: 0.9,
    }).addTo(vectorGroup);
  }
  if (unwrapped.length >= 2) {
    const same =
      unwrapped[0][0] === unwrapped[1][0] && unwrapped[0][1] === unwrapped[1][1];
    if (same) map.setView(unwrapped[0], 5, { animate: false });
    else map.fitBounds(unwrapped, { padding: [36, 36], maxZoom: 6, animate: false });
  } else {
    map.setView(unwrapped[0], 5, { animate: false });
  }
}

/**
 * 回合页地图：点击选点。
 * initial 与 onPick 的坐标均为 WGS-84。
 */
export function initPlayMap(el, { initial = null, onPick } = {}) {
  const L = ensureLeaflet();
  destroyMap();
  activeMode = "play";
  coordMode = "gcj";
  playState = {
    selectedWgs:
      initial && Number.isFinite(initial.lat) && Number.isFinite(initial.lng)
        ? { lat: Number(initial.lat), lng: Number(initial.lng) }
        : null,
    onPick,
  };
  makeMap(L, el);
  if (playState.selectedWgs) {
    const [displayLat, displayLng] = toDisplay(
      playState.selectedWgs.lat,
      playState.selectedWgs.lng
    );
    map.setView([displayLat, displayLng], 3, { animate: false });
  }
  redrawVectors();
}

/**
 * 答案/复盘页地图：双标记 + 连线，自动缩放到两点。
 * markers 每项 { lat, lng, color, popup } 与 line 均为 WGS-84。
 */
export function initResultMap(el, { markers = [], line = [] } = {}) {
  const L = ensureLeaflet();
  destroyMap();
  activeMode = "result";
  coordMode = "gcj";
  resultState = { markers, line };
  makeMap(L, el);
  redrawVectors();
}
