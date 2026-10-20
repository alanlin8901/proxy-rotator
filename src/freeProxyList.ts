import * as cheerio from "cheerio";
import type { ProxyEndpoint } from "./types.js";

const DEFAULT_HEADERS = [
  "ip address",
  "port",
  "code",
  "country",
  "anonymity",
  "google",
  "https",
  "last checked",
] as const;

function normalize(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function isIpAddress(value: string): boolean {
  const parts = value.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  );
}

export function parseProxyListHtml(html: string): ProxyEndpoint[] {
  const $ = cheerio.load(html);
  const results: ProxyEndpoint[] = [];
  const seen = new Set<string>();

  $("table").each((_, table) => {
    const foundHeaders = $(table)
      .find("thead th")
      .toArray()
      .map((cell) => normalize($(cell).text()));
    const headers = foundHeaders.length >= 8 ? foundHeaders : [...DEFAULT_HEADERS];

    $(table)
      .find("tbody tr")
      .each((__, row) => {
        const cells = $(row)
          .find("td")
          .toArray()
          .map((cell) => $(cell).text().replace(/\s+/g, " ").trim());
        if (cells.length < 8) return;

        const value = (header: string, fallbackIndex: number): string => {
          const index = headers.indexOf(header);
          return cells[index >= 0 ? index : fallbackIndex] ?? "";
        };

        const host = value("ip address", 0);
        const port = Number(value("port", 1));
        if (!isIpAddress(host) || !Number.isInteger(port) || port < 1 || port > 65_535) return;

        const id = `${host}:${port}`;
        if (seen.has(id)) return;
        seen.add(id);
        results.push({
          host,
          port,
          countryCode: value("code", 2).toUpperCase(),
          country: value("country", 3),
          anonymity: value("anonymity", 4),
          google: normalize(value("google", 5)) === "yes",
          https: normalize(value("https", 6)) === "yes",
          lastChecked: value("last checked", 7),
        });
      });
  });

  return results;
}

export async function fetchProxyList(sourceUrl: string, timeoutMs = 20_000): Promise<ProxyEndpoint[]> {
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 (compatible; LocalProxyRotator/1.0)",
    },
  });
  if (!response.ok) throw new Error(`來源網站回傳 HTTP ${response.status}`);

  const proxies = parseProxyListHtml(await response.text());
  if (proxies.length === 0) {
    throw new Error("來源頁面沒有可辨識的 Proxy；網站版面可能已變更");
  }
  return proxies;
}

