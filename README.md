# US Proxy Rotator Gateway

A local HTTP/HTTPS proxy that fetches and validates free US proxies, then randomly switches the active one every 10 minutes.
Your apps only need to connect to `127.0.0.1:8899`; the rotation happens behind the scenes.

```
Your app ──▶ 127.0.0.1:8899 ──▶ random free US proxy ──▶ target site
```

> ⚠️ **Security warning**: Public free proxies are unreliable and untrusted. Never use them to send passwords, cookies, API keys, personal data, or payment data. Follow the target site's terms of service and rate limits.

## Quick Start

Requires Node.js 22 or later.

**macOS / Linux**

```bash
cp .env.example .env
npm install
npm start
```

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
npm.cmd install
npm.cmd start
```

The app is ready when it prints:

```text
http://127.0.0.1:8899          # proxy endpoint
http://127.0.0.1:8890/status   # admin API
```

Press `Ctrl+C` to stop.

> On the first run, the app must be able to reach both the proxy source and the validation URL. Validated proxies are cached in `data/proxies.json`; if the source is unavailable later, the app falls back to this cache.

## Usage

### curl

```bash
curl --proxy http://127.0.0.1:8899 https://api.ipify.org
```

(On Windows, use `curl.exe`.)

### Node.js (undici)

```js
import { fetch, ProxyAgent } from "undici";

const dispatcher = new ProxyAgent("http://127.0.0.1:8899");
const response = await fetch("https://api.ipify.org?format=json", { dispatcher });
console.log(await response.text());
await dispatcher.close();
```

### Browsers and other apps

Set both the HTTP and HTTPS proxy to `127.0.0.1:8899`.

> Rotation only affects **new connections**. Existing HTTPS tunnels keep using their original proxy until they close.

## Admin API

Available on localhost only (`127.0.0.1:8890`); other devices cannot reach it.

| Action | Command (PowerShell) | Description |
| --- | --- | --- |
| Show status | `Invoke-RestMethod http://127.0.0.1:8890/status` | Current proxy and general info |
| List proxies | `Invoke-RestMethod http://127.0.0.1:8890/proxies` | All validated proxies |
| Rotate now | `Invoke-RestMethod -Method Post http://127.0.0.1:8890/rotate` | Switch to another random proxy immediately |
| Refresh list | `Invoke-RestMethod -Method Post http://127.0.0.1:8890/refresh` | Fetch and validate a fresh list |

On macOS / Linux, use curl instead, e.g. `curl http://127.0.0.1:8890/status` or `curl -X POST http://127.0.0.1:8890/rotate`.

## Configuration (`.env`)

Common options:

| Variable | Default | Description |
| --- | --- | --- |
| `ROTATION_MINUTES` | `10` | Minutes between random proxy rotations |
| `SOURCE_REFRESH_MINUTES` | `10` | Minutes between proxy-list refreshes |
| `VALIDATION_LIMIT` | `100` | Max proxies sampled per validation run |
| `MIN_WORKING_PROXIES` | `3` | Stop validating after this many working proxies are found |
| `ONLY_HTTPS` | `true` | Only use proxies the source marks as HTTPS-capable |
| `PROXY_HOST` | `127.0.0.1` | Listen on localhost only, so it can't become a public proxy (**do not change to `0.0.0.0`**) |

See [.env.example](./.env.example) for all options.

## Development

```bash
npm test         # run tests
npm run check    # TypeScript type check
```
