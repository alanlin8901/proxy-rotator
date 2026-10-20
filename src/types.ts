export interface ProxyEndpoint {
  host: string;
  port: number;
  countryCode: string;
  country: string;
  anonymity: string;
  google: boolean;
  https: boolean;
  lastChecked: string;
  latencyMs?: number;
}

export interface ProxyRuntimeState extends ProxyEndpoint {
  failures: number;
  quarantinedUntil: number;
  lastError?: string;
}

export function proxyId(proxy: Pick<ProxyEndpoint, "host" | "port">): string {
  return `${proxy.host}:${proxy.port}`;
}

export function proxyUrl(proxy: Pick<ProxyEndpoint, "host" | "port">): string {
  return `http://${proxyId(proxy)}`;
}

