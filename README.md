# 美國 Proxy 隨機輪替閘道

這是一個本機 HTTP/HTTPS Proxy 閘道。它會從 [free-proxy-list.net 的美國清單](https://free-proxy-list.net/us-proxy.html) 取得節點、驗證是否真的能連線，並約每 10 分鐘隨機切換一次。使用端只需要固定連到 `127.0.0.1:8899`。

## 安裝與啟動

需要 Node.js 22 以上：

```powershell
cd C:\Users\user\Desktop\project\proxy-rotator
Copy-Item .env.example .env
npm.cmd install
npm.cmd start
```

看到下列訊息後即可使用：

```text
Proxy 閘道：http://127.0.0.1:8899
管理 API：http://127.0.0.1:8890/status
```

第一次啟動必須能連到來源網站以及驗證網址。之後成功清單會存到 `data/proxies.json`；暫時抓不到來源時會自動使用快取。

## 使用方式

PowerShell / curl：

```powershell
curl.exe --proxy http://127.0.0.1:8899 https://api.ipify.org
```

Node.js（undici）：

```js
import { fetch, ProxyAgent } from "undici";

const dispatcher = new ProxyAgent("http://127.0.0.1:8899");
const response = await fetch("https://api.ipify.org?format=json", { dispatcher });
console.log(await response.text());
await dispatcher.close();
```

常見程式或瀏覽器也可將 HTTP Proxy 與 HTTPS Proxy 都設為 `127.0.0.1:8899`。輪替只影響新連線；已建立的 HTTPS 長連線會繼續使用原本節點，直到連線結束。

## 查看、切換與更新

```powershell
# 狀態
Invoke-RestMethod http://127.0.0.1:8890/status

# 查看全部已驗證節點
Invoke-RestMethod http://127.0.0.1:8890/proxies

# 立刻隨機切換
Invoke-RestMethod -Method Post http://127.0.0.1:8890/rotate

# 立刻重新抓取並驗證清單
Invoke-RestMethod -Method Post http://127.0.0.1:8890/refresh
```

## 設定

在 `.env` 可調整：

- `ROTATION_MINUTES=10`：隨機切換間隔。
- `SOURCE_REFRESH_MINUTES=10`：重新抓清單的間隔。
- `VALIDATION_LIMIT=100`：每次最多抽樣驗證幾筆。
- `MIN_WORKING_PROXIES=3`：找到幾筆可用節點後停止驗證。
- `ONLY_HTTPS=true`：只用清單中標示支援 HTTPS 的節點。
- `PROXY_HOST=127.0.0.1`：預設只允許本機連線，避免變成公開 Proxy。

## 開發檢查

```powershell
npm.cmd test
npm.cmd run check
```

