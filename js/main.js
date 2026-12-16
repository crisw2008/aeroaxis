// 入口：载入静态数据 → 启动应用 → 注册 Service Worker。

import { loadData } from "./data.js";
import { initApp } from "./app.js";

function escapeText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function showBootError(error) {
  console.error(error);
  const boot = document.getElementById("boot");
  if (!boot) return;
  boot.innerHTML = `<img src="./icons/icon-192.png" alt="">
    <div class="boot-title">AeroAxis</div>
    <div class="boot-error">
      游戏数据没有载入成功：${escapeText(error && error.message ? error.message : error)}<br>
      请通过启动脚本/网址打开（不要直接双击 index.html），或刷新页面重试。
    </div>
    <button type="button" class="btn btn-secondary" onclick="location.reload()">重新载入</button>`;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) return;
  try {
    const registration = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    if (!registration || typeof registration.addEventListener !== "function") return;
    // 有更新时不做强制刷新：下一次打开会使用新版本。
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          console.info("AeroAxis 新版本已缓存，下次打开生效。");
        }
      });
    });
  } catch (error) {
    console.warn("Service Worker 注册失败（不影响在线游玩）：", error);
  }
}

async function boot() {
  try {
    const data = await loadData();
    initApp(data);
    registerServiceWorker();
  } catch (error) {
    showBootError(error);
  }
}

boot();
