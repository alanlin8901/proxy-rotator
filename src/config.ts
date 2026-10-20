import "dotenv/config";
import path from "node:path";

function numberFromEnv(name: string, fallback: number, minimum = 1): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < minimum) {
    throw new Error(`${name} 必須是至少 ${minimum} 的數字`);
  }
  return parsed;
}

function booleanFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return !["0", "false", "no", "off"].includes(raw.toLowerCase());
}

export interface AppConfig {
  proxyHost: string;
  proxyPort: number;
  adminHost: string;
  adminPort: number;
  rotationMs: number;
  sourceRefreshMs: number;
  sourceUrl: string;
  onlyHttps: boolean;
  validationUrl: string;
  validationTimeoutMs: number;
  validationConcurrency: number;
  validationLimit: number;
  minWorkingProxies: number;
  cachePath: string;
}

export function loadConfig(): AppConfig {
  return {
    proxyHost: process.env.PROXY_HOST ?? "127.0.0.1",
    proxyPort: numberFromEnv("PROXY_PORT", 8899),
    adminHost: process.env.ADMIN_HOST ?? "127.0.0.1",
    adminPort: numberFromEnv("ADMIN_PORT", 8890),
    rotationMs: numberFromEnv("ROTATION_MINUTES", 10, 0.05) * 60_000,
    sourceRefreshMs: numberFromEnv("SOURCE_REFRESH_MINUTES", 10, 0.05) * 60_000,
    sourceUrl: process.env.SOURCE_URL ?? "https://free-proxy-list.net/us-proxy.html",
    onlyHttps: booleanFromEnv("ONLY_HTTPS", true),
    validationUrl: process.env.VALIDATION_URL ?? "https://api.ipify.org?format=json",
    validationTimeoutMs: numberFromEnv("VALIDATION_TIMEOUT_MS", 7_000, 500),
    validationConcurrency: numberFromEnv("VALIDATION_CONCURRENCY", 20),
    validationLimit: numberFromEnv("VALIDATION_LIMIT", 100),
    minWorkingProxies: numberFromEnv("MIN_WORKING_PROXIES", 3),
    cachePath: path.resolve("data", "proxies.json"),
  };
}

