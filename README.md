# US Proxy Rotator Gateway

A local HTTP/HTTPS proxy gateway that fetches US proxy servers from [free-proxy-list.net](https://free-proxy-list.net/us-proxy.html), verifies that they are reachable, and randomly switches the active proxy approximately every 10 minutes. Client applications only need to connect to the fixed local address `127.0.0.1:8899`.

> Public free proxies are unreliable and untrusted. Do not use them to transmit passwords, cookies, API keys, personal information, or payment data. Always follow the target website's terms of service and rate limits.

## Requirements

- Node.js 22 or later
- Windows PowerShell for the commands shown below

## Installation

```powershell
git clone https://github.com/alanlin8901/proxy-rotator.git
cd proxy-rotator
Copy-Item .env.example .env
npm.cmd install
npm.cmd start
```

The application is ready when it prints both local endpoints:

```text
http://127.0.0.1:8899
http://127.0.0.1:8890/status
```

On its first run, the application must be able to reach both the proxy source and the validation URL. Successfully validated proxies are cached in `data/proxies.json`. If the source is temporarily unavailable later, the application automatically falls back to this cache.

Press `Ctrl+C` to stop the service.

## Usage

PowerShell / curl:

```powershell
curl.exe --proxy http://127.0.0.1:8899 https://api.ipify.org
```

Node.js with `undici`:

```js
import { fetch, ProxyAgent } from "undici";

const dispatcher = new ProxyAgent("http://127.0.0.1:8899");
const response = await fetch("https://api.ipify.org?format=json", { dispatcher });
console.log(await response.text());
await dispatcher.close();
```

Other applications and browsers can use `127.0.0.1:8899` as both their HTTP and HTTPS proxy. Rotation affects new connections only. Existing HTTPS tunnels continue using their original upstream proxy until the connection closes.

## Status, Rotation, and Refresh

```powershell
# Show current status
Invoke-RestMethod http://127.0.0.1:8890/status

# List all validated proxies
Invoke-RestMethod http://127.0.0.1:8890/proxies

# Immediately select another random proxy
Invoke-RestMethod -Method Post http://127.0.0.1:8890/rotate

# Fetch and validate a fresh proxy list
Invoke-RestMethod -Method Post http://127.0.0.1:8890/refresh
```

The admin API listens on localhost by default and is not exposed to other devices.

## Configuration

Settings can be changed in `.env`:

- `ROTATION_MINUTES=10`: interval between random proxy rotations.
- `SOURCE_REFRESH_MINUTES=10`: interval between proxy-list refreshes.
- `VALIDATION_LIMIT=100`: maximum number of proxies sampled during each validation run.
- `MIN_WORKING_PROXIES=3`: stop validation after this many working proxies are found.
- `ONLY_HTTPS=true`: only use entries marked as HTTPS-capable by the source.
- `PROXY_HOST=127.0.0.1`: listen on localhost only, preventing the service from becoming a public proxy.

See [.env.example](./.env.example) for all available settings.

## Development

```powershell
npm.cmd test
npm.cmd run check
```

