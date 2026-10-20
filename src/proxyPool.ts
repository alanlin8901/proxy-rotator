import type { ProxyEndpoint, ProxyRuntimeState } from "./types.js";
import { proxyId } from "./types.js";

export interface ProxyPoolSnapshot {
  selected: ProxyRuntimeState | null;
  total: number;
  available: number;
  nextRotationAt: string | null;
}

export class ProxyPool {
  private proxies: ProxyRuntimeState[] = [];
  private selectedId: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private nextRotationTimestamp: number | null = null;

  constructor(
    private readonly rotationMs: number,
    private readonly random: () => number = Math.random,
  ) {}

  replace(proxies: readonly ProxyEndpoint[]): void {
    const oldById = new Map(this.proxies.map((proxy) => [proxyId(proxy), proxy]));
    this.proxies = proxies.map((proxy) => {
      const old = oldById.get(proxyId(proxy));
      return {
        ...proxy,
        failures: old?.failures ?? 0,
        quarantinedUntil: old?.quarantinedUntil ?? 0,
        lastError: old?.lastError,
      };
    });
    if (!this.selectedId || !this.proxies.some((proxy) => proxyId(proxy) === this.selectedId)) {
      this.rotate();
    }
  }

  current(): ProxyRuntimeState {
    const selected = this.proxies.find((proxy) => proxyId(proxy) === this.selectedId);
    if (selected && selected.quarantinedUntil <= Date.now()) return selected;
    const next = this.rotate();
    if (!next) throw new Error("目前沒有可用的 Proxy");
    return next;
  }

  rotate(excludeIds: ReadonlySet<string> = new Set()): ProxyRuntimeState | null {
    const now = Date.now();
    let candidates = this.proxies.filter(
      (proxy) => proxy.quarantinedUntil <= now && !excludeIds.has(proxyId(proxy)),
    );
    if (candidates.length > 1 && this.selectedId) {
      candidates = candidates.filter((proxy) => proxyId(proxy) !== this.selectedId);
    }
    if (candidates.length === 0) {
      this.selectedId = null;
      return null;
    }
    const selected = candidates[Math.floor(this.random() * candidates.length)]!;
    this.selectedId = proxyId(selected);
    return selected;
  }

  markSuccess(proxy: ProxyEndpoint): void {
    const state = this.find(proxy);
    if (!state) return;
    state.failures = 0;
    state.quarantinedUntil = 0;
    state.lastError = undefined;
  }

  markFailure(proxy: ProxyEndpoint, error: unknown): void {
    const state = this.find(proxy);
    if (!state) return;
    state.failures += 1;
    state.lastError = error instanceof Error ? error.message : String(error);
    state.quarantinedUntil = Date.now() + Math.min(30 * 60_000, state.failures * 5 * 60_000);
    if (proxyId(state) === this.selectedId) this.rotate(new Set([this.selectedId]));
  }

  start(): void {
    if (this.timer) return;
    const schedule = (): void => {
      this.nextRotationTimestamp = Date.now() + this.rotationMs;
      this.timer = setTimeout(() => {
        this.rotate();
        schedule();
      }, this.rotationMs);
      this.timer.unref();
    };
    schedule();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.nextRotationTimestamp = null;
  }

  snapshot(): ProxyPoolSnapshot {
    const now = Date.now();
    const selected = this.proxies.find((proxy) => proxyId(proxy) === this.selectedId) ?? null;
    return {
      selected,
      total: this.proxies.length,
      available: this.proxies.filter((proxy) => proxy.quarantinedUntil <= now).length,
      nextRotationAt: this.nextRotationTimestamp
        ? new Date(this.nextRotationTimestamp).toISOString()
        : null,
    };
  }

  list(): readonly ProxyRuntimeState[] {
    return this.proxies;
  }

  private find(proxy: ProxyEndpoint): ProxyRuntimeState | undefined {
    const id = proxyId(proxy);
    return this.proxies.find((item) => proxyId(item) === id);
  }
}

