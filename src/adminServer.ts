import http from "node:http";
import type { ProxyPool } from "./proxyPool.js";

function sendJson(response: http.ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(`${JSON.stringify(value, null, 2)}\n`);
}

export function createAdminServer(pool: ProxyPool, refresh: () => Promise<void>): http.Server {
  let refreshPromise: Promise<void> | null = null;
  return http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "GET" && url.pathname === "/status") {
      sendJson(response, 200, pool.snapshot());
      return;
    }
    if (request.method === "GET" && url.pathname === "/proxies") {
      sendJson(response, 200, pool.list());
      return;
    }
    if (request.method === "POST" && url.pathname === "/rotate") {
      const selected = pool.rotate();
      sendJson(response, selected ? 200 : 503, { selected });
      return;
    }
    if (request.method === "POST" && url.pathname === "/refresh") {
      if (!refreshPromise) {
        refreshPromise = refresh().finally(() => {
          refreshPromise = null;
        });
      }
      void refreshPromise.then(
        () => sendJson(response, 200, pool.snapshot()),
        (error: unknown) =>
          sendJson(response, 502, {
            error: error instanceof Error ? error.message : String(error),
          }),
      );
      return;
    }
    sendJson(response, 404, {
      error: "Not found",
      routes: ["GET /status", "GET /proxies", "POST /rotate", "POST /refresh"],
    });
  });
}

