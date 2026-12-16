// 载入构建好的静态数据（phone-friendly JSON）。

import { initCountries } from "./geo.js";

async function fetchJson(relativePath) {
  const url = new URL(relativePath, import.meta.url);
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`${relativePath} 载入失败（HTTP ${response.status}）`);
  }
  return response.json();
}

export async function loadData() {
  const [records, airlines, countries, countriesMeta, meta] = await Promise.all([
    fetchJson("../data/aircraft.json"),
    fetchJson("../data/airlines.json"),
    fetchJson("../data/countries.json"),
    fetchJson("../data/countries.meta.json"),
    fetchJson("../data/meta.json"),
  ]);
  if (!Array.isArray(records) || !records.length) {
    throw new Error("题库为空：请先运行 python tools/build_web.py");
  }
  if (!records.every((record) => record && record.id && record.model)) {
    throw new Error("题库格式不正确：缺少 id / model");
  }
  initCountries(countries);
  return { records, airlines, countries, countriesMeta, meta };
}
