import { ProxyAgent, fetch } from "undici";
import type { ProxyEndpoint } from "./types.js";
import { proxyUrl } from "./types.js";

export interface ValidationOptions {
  url: string;
  timeoutMs: number;
  concurrency: number;
  limit: number;
  minWorking: number;
}

function shuffled<T>(values: readonly T[]): T[] {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other]!, copy[index]!];
  }
  return copy;
}

export async function validateProxy(
  proxy: ProxyEndpoint,
  url: string,
  timeoutMs: number,
): Promise<ProxyEndpoint | null> {
  const startedAt = performance.now();
  const dispatcher = new ProxyAgent(proxyUrl(proxy));
  try {
    const response = await fetch(url, {
      dispatcher,
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "LocalProxyRotator/1.0" },
    });
    if (!response.ok) return null;
    await response.text();
    return { ...proxy, latencyMs: Math.round(performance.now() - startedAt) };
  } catch {
    return null;
  } finally {
    await dispatcher.close().catch(() => undefined);
  }
}

export async function validateProxies(
  proxies: readonly ProxyEndpoint[],
  options: ValidationOptions,
): Promise<ProxyEndpoint[]> {
  const candidates = shuffled(proxies).slice(0, options.limit);
  const working: ProxyEndpoint[] = [];
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < candidates.length && working.length < options.minWorking) {
      const index = nextIndex;
      nextIndex += 1;
      const proxy = candidates[index];
      if (!proxy) continue;
      const result = await validateProxy(proxy, options.url, options.timeoutMs);
      if (result) working.push(result);
    }
  }

  const workerCount = Math.min(options.concurrency, candidates.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return working.sort((left, right) => (left.latencyMs ?? Infinity) - (right.latencyMs ?? Infinity));
}

