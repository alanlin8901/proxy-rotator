import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createAdminServer } from "./adminServer.js";
import { loadConfig } from "./config.js";
import { fetchProxyList } from "./freeProxyList.js";
import { ProxyPool } from "./proxyPool.js";
import { createProxyServer } from "./proxyServer.js";
import type { ProxyEndpoint } from "./types.js";
import { proxyId } from "./types.js";
import { validateProxies } from "./validator.js";

const config = loadConfig();
const pool = new ProxyPool(config.rotationMs);

function log(message: string): void {
  console.log(`[${new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}] ${message}`);
}

async function loadCache(): Promise<ProxyEndpoint[]> {
  const contents = await readFile(config.cachePath, "utf8");
  const value: unknown = JSON.parse(contents);
  if (!Array.isArray(value)) throw new Error("Proxy 快取格式錯誤");
  return value as ProxyEndpoint[];
}

async function saveCache(proxies: readonly ProxyEndpoint[]): Promise<void> {
  await mkdir(path.dirname(config.cachePath), { recursive: true });
  await writeFile(config.cachePath, `${JSON.stringify(proxies, null, 2)}\n`, "utf8");
}

async function refreshProxies(): Promise<void> {
  log(`從 ${config.sourceUrl} 更新清單…`);
  const fetched = await fetchProxyList(config.sourceUrl);
  const filtered = fetched.filter(
    (proxy) => proxy.countryCode === "US" && (!config.onlyHttps || proxy.https),
  );
  log(`取得 ${fetched.length} 筆，符合條件 ${filtered.length} 筆，開始驗證…`);
  const working = await validateProxies(filtered, {
    url: config.validationUrl,
    timeoutMs: config.validationTimeoutMs,
    concurrency: config.validationConcurrency,
    limit: config.validationLimit,
    minWorking: config.minWorkingProxies,
  });
  if (working.length === 0) throw new Error("沒有 Proxy 通過連線驗證");
  pool.replace(working);
  await saveCache(working);
  log(
    `可用 ${working.length} 筆；目前 ${proxyId(pool.current())}（${pool.current().latencyMs ?? "?"} ms）`,
  );
}

async function bootstrap(): Promise<void> {
  try {
    await refreshProxies();
  } catch (error) {
    log(`即時更新失敗：${error instanceof Error ? error.message : String(error)}`);
    try {
      const cached = await loadCache();
      pool.replace(cached);
      log(`已改用快取的 ${cached.length} 筆 Proxy`);
    } catch {
      throw new Error("無法取得 Proxy，且沒有可用快取；請稍後再啟動");
    }
  }

  pool.start();
  const proxyServer = createProxyServer(pool);
  const adminServer = createAdminServer(pool, refreshProxies);
  proxyServer.listen(config.proxyPort, config.proxyHost, () => {
    log(`Proxy 閘道：http://${config.proxyHost}:${config.proxyPort}`);
  });
  adminServer.listen(config.adminPort, config.adminHost, () => {
    log(`管理 API：http://${config.adminHost}:${config.adminPort}/status`);
  });

  const refreshTimer = setInterval(() => {
    void refreshProxies().catch((error: unknown) => {
      log(`定時更新失敗，保留現有清單：${error instanceof Error ? error.message : String(error)}`);
    });
  }, config.sourceRefreshMs);
  refreshTimer.unref();

  const shutdown = (): void => {
    log("正在關閉…");
    clearInterval(refreshTimer);
    pool.stop();
    proxyServer.close();
    adminServer.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

