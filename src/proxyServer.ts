import http, { type IncomingMessage, type ServerResponse } from "node:http";
import net, { type Socket } from "node:net";
import type { Duplex } from "node:stream";
import type { ProxyPool } from "./proxyPool.js";
import type { ProxyEndpoint } from "./types.js";
import { proxyId } from "./types.js";

const HOP_BY_HOP_HEADERS = new Set([
  "proxy-authorization",
  "proxy-authenticate",
  "proxy-connection",
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function cleanHeaders(headers: IncomingMessage["headers"]): http.OutgoingHttpHeaders {
  return Object.fromEntries(
    Object.entries(headers).filter(([name, value]) => !HOP_BY_HOP_HEADERS.has(name) && value !== undefined),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function forwardHttpRequest(request: IncomingMessage, response: ServerResponse, pool: ProxyPool): void {
  let targetUrl: URL;
  try {
    const rawUrl = request.url ?? "/";
    targetUrl = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${request.headers.host}${rawUrl}`);
  } catch {
    response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    response.end("Bad proxy request URL\n");
    return;
  }

  let proxy: ProxyEndpoint;
  try {
    proxy = pool.current();
  } catch (error) {
    response.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    response.end(`${errorMessage(error)}\n`);
    return;
  }

  const upstream = http.request({
    host: proxy.host,
    port: proxy.port,
    method: request.method,
    path: targetUrl.href,
    headers: {
      ...cleanHeaders(request.headers),
      host: targetUrl.host,
      connection: "close",
    },
  });
  upstream.setTimeout(20_000, () => upstream.destroy(new Error("upstream timeout")));
  upstream.once("response", (upstreamResponse) => {
    pool.markSuccess(proxy);
    response.writeHead(upstreamResponse.statusCode ?? 502, cleanHeaders(upstreamResponse.headers));
    upstreamResponse.pipe(response);
  });
  upstream.once("error", (error) => {
    pool.markFailure(proxy, error);
    if (!response.headersSent) {
      response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    }
    response.end(`Proxy ${proxyId(proxy)} failed: ${error.message}\n`);
  });
  request.pipe(upstream);
}

function openUpstreamTunnel(
  proxy: ProxyEndpoint,
  authority: string,
  timeoutMs: number,
): Promise<{ socket: Socket; remainder: Buffer }> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(proxy.port, proxy.host);
    let settled = false;
    let buffered = Buffer.alloc(0);

    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(error);
    };
    socket.setTimeout(timeoutMs, () => fail(new Error("CONNECT upstream timeout")));
    socket.once("error", fail);
    socket.once("connect", () => {
      socket.write(
        `CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\nProxy-Connection: Keep-Alive\r\n\r\n`,
      );
    });
    socket.on("data", function onHandshake(chunk: Buffer) {
      if (settled) return;
      buffered = Buffer.concat([buffered, chunk]);
      const end = buffered.indexOf("\r\n\r\n");
      if (end < 0) {
        if (buffered.length > 16_384) fail(new Error("CONNECT response headers too large"));
        return;
      }
      const header = buffered.subarray(0, end).toString("latin1");
      const match = /^HTTP\/\d(?:\.\d)?\s+(\d{3})/i.exec(header);
      if (!match || match[1] !== "200") {
        fail(new Error(`upstream rejected CONNECT: ${header.split("\r\n")[0] ?? "unknown"}`));
        return;
      }
      settled = true;
      socket.off("data", onHandshake);
      socket.setTimeout(0);
      socket.off("error", fail);
      resolve({ socket, remainder: buffered.subarray(end + 4) });
    });
  });
}

async function forwardConnect(
  request: IncomingMessage,
  clientSocket: Duplex,
  head: Buffer,
  pool: ProxyPool,
): Promise<void> {
  const authority = request.url;
  if (!authority || !authority.includes(":")) {
    clientSocket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    return;
  }

  const attempted = new Set<string>();
  let lastError: unknown = new Error("no proxy available");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let proxy: ProxyEndpoint | null;
    try {
      proxy = attempt === 0 ? pool.current() : pool.rotate(attempted);
    } catch (error) {
      lastError = error;
      break;
    }
    if (!proxy) break;
    attempted.add(proxyId(proxy));
    try {
      const tunnel = await openUpstreamTunnel(proxy, authority, 15_000);
      pool.markSuccess(proxy);
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (tunnel.remainder.length) clientSocket.write(tunnel.remainder);
      if (head.length) tunnel.socket.write(head);
      tunnel.socket.on("error", () => clientSocket.destroy());
      clientSocket.on("error", () => tunnel.socket.destroy());
      tunnel.socket.on("close", () => clientSocket.destroy());
      clientSocket.on("close", () => tunnel.socket.destroy());
      tunnel.socket.pipe(clientSocket);
      clientSocket.pipe(tunnel.socket);
      return;
    } catch (error) {
      lastError = error;
      pool.markFailure(proxy, error);
    }
  }

  clientSocket.end(
    `HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${errorMessage(lastError)}\n`,
  );
}

export function createProxyServer(pool: ProxyPool): http.Server {
  const server = http.createServer((request, response) => forwardHttpRequest(request, response, pool));
  server.on("connect", (request, clientSocket, head) => {
    void forwardConnect(request, clientSocket, head, pool);
  });
  server.on("clientError", (_, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
  });
  return server;
}

