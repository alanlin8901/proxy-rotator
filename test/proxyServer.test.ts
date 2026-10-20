import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import test from "node:test";
import { once } from "node:events";
import { ProxyPool } from "../src/proxyPool.js";
import { createProxyServer } from "../src/proxyServer.js";
import type { ProxyEndpoint } from "../src/types.js";

test("forwards an absolute HTTP URL through the selected upstream proxy", async (context) => {
  const upstream = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/plain", "x-request-url": request.url });
    response.end("through-upstream");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  context.after(() => upstream.close());
  const upstreamAddress = upstream.address();
  assert.ok(upstreamAddress && typeof upstreamAddress !== "string");

  const proxy: ProxyEndpoint = {
    host: "127.0.0.1",
    port: upstreamAddress.port,
    countryCode: "US",
    country: "United States",
    anonymity: "test",
    google: false,
    https: true,
    lastChecked: "now",
  };
  const pool = new ProxyPool(600_000, () => 0);
  pool.replace([proxy]);
  const gateway = createProxyServer(pool);
  gateway.listen(0, "127.0.0.1");
  await once(gateway, "listening");
  context.after(() => gateway.close());
  const gatewayAddress = gateway.address();
  assert.ok(gatewayAddress && typeof gatewayAddress !== "string");

  const result = await new Promise<{ body: string; forwardedUrl: string | undefined }>((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1",
      port: gatewayAddress.port,
      method: "GET",
      path: "http://example.test/hello?value=1",
      headers: { host: "example.test" },
    });
    request.once("response", (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () =>
        resolve({
          body: Buffer.concat(chunks).toString("utf8"),
          forwardedUrl: response.headers["x-request-url"] as string | undefined,
        }),
      );
    });
    request.once("error", reject);
    request.end();
  });
  assert.equal(result.body, "through-upstream");
  assert.equal(result.forwardedUrl, "http://example.test/hello?value=1");
});

test("creates a CONNECT tunnel and survives either side closing it", async (context) => {
  const upstream = http.createServer();
  upstream.on("connect", (_, socket) => {
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    socket.pipe(socket);
    socket.on("error", () => undefined);
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  context.after(() => upstream.close());
  const upstreamAddress = upstream.address();
  assert.ok(upstreamAddress && typeof upstreamAddress !== "string");

  const pool = new ProxyPool(600_000, () => 0);
  pool.replace([
    {
      host: "127.0.0.1",
      port: upstreamAddress.port,
      countryCode: "US",
      country: "United States",
      anonymity: "test",
      google: false,
      https: true,
      lastChecked: "now",
    },
  ]);
  const gateway = createProxyServer(pool);
  gateway.listen(0, "127.0.0.1");
  await once(gateway, "listening");
  context.after(() => gateway.close());
  const gatewayAddress = gateway.address();
  assert.ok(gatewayAddress && typeof gatewayAddress !== "string");

  const client = net.connect(gatewayAddress.port, "127.0.0.1");
  client.on("error", () => undefined);
  await once(client, "connect");
  client.write("CONNECT example.test:443 HTTP/1.1\r\nHost: example.test:443\r\n\r\n");

  let received = Buffer.alloc(0);
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("CONNECT test timed out")), 2_000);
    client.on("data", (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      if (received.includes("200 Connection Established") && !received.includes("tunnel-ok")) {
        client.write("tunnel-ok");
      }
      if (received.includes("tunnel-ok")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  client.destroy();
  assert.match(received.toString("latin1"), /200 Connection Established/);
  assert.match(received.toString("latin1"), /tunnel-ok/);
});

