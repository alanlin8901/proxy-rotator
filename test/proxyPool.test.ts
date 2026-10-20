import assert from "node:assert/strict";
import test from "node:test";
import { ProxyPool } from "../src/proxyPool.js";
import type { ProxyEndpoint } from "../src/types.js";

function endpoint(host: string): ProxyEndpoint {
  return {
    host,
    port: 8080,
    countryCode: "US",
    country: "United States",
    anonymity: "elite proxy",
    google: false,
    https: true,
    lastChecked: "now",
  };
}

test("manual rotation avoids the current proxy when another is available", () => {
  const pool = new ProxyPool(600_000, () => 0);
  pool.replace([endpoint("192.0.2.1"), endpoint("192.0.2.2")]);
  const first = pool.current().host;
  const second = pool.rotate()?.host;
  assert.notEqual(first, second);
});

test("a failed proxy is quarantined and immediately replaced", () => {
  const pool = new ProxyPool(600_000, () => 0);
  pool.replace([endpoint("192.0.2.1"), endpoint("192.0.2.2")]);
  const failed = pool.current();
  pool.markFailure(failed, new Error("offline"));
  assert.notEqual(pool.current().host, failed.host);
  assert.equal(pool.snapshot().available, 1);
});

