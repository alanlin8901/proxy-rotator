import assert from "node:assert/strict";
import test from "node:test";
import { parseProxyListHtml } from "../src/freeProxyList.js";

test("parses and de-duplicates the US proxy table", () => {
  const html = `
    <table id="proxylisttable">
      <thead><tr>
        <th>IP Address</th><th>Port</th><th>Code</th><th>Country</th>
        <th>Anonymity</th><th>Google</th><th>Https</th><th>Last Checked</th>
      </tr></thead>
      <tbody>
        <tr><td>192.0.2.10</td><td>8080</td><td>US</td><td>United States</td><td>elite proxy</td><td>no</td><td>yes</td><td>1 min ago</td></tr>
        <tr><td>192.0.2.10</td><td>8080</td><td>US</td><td>United States</td><td>elite proxy</td><td>no</td><td>yes</td><td>1 min ago</td></tr>
        <tr><td>not-an-ip</td><td>80</td><td>US</td><td>United States</td><td>anonymous</td><td>no</td><td>no</td><td>2 mins ago</td></tr>
      </tbody>
    </table>`;
  const proxies = parseProxyListHtml(html);
  assert.equal(proxies.length, 1);
  assert.deepEqual(proxies[0], {
    host: "192.0.2.10",
    port: 8080,
    countryCode: "US",
    country: "United States",
    anonymity: "elite proxy",
    google: false,
    https: true,
    lastChecked: "1 min ago",
  });
});

