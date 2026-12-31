# 日本行程回歸測試

在專案根目錄用 Node.js 22 以上、Chrome 與 Playwright 執行。這次驗收使用 Playwright 1.62.1。若沒有現成環境，請在專案外安裝 Playwright，將 NODE_PATH 指向該環境的 node_modules。

```powershell
Remove-Item Env:TRIP_LIVE -ErrorAction SilentlyContinue
node --test pair-test.mjs sync-api/test*.mjs tests/site.cjs
```

本機測試僅使用隨機產生的加密訂位範例與記憶體帳本。tests/fixtures.cjs 會將測試頁面的同步網址改為無法對外連線的保留網域，再由瀏覽器攔截。sync-api 是站內保留的舊同步介面測試。正式 Render 專案需在該專案另跑 node --test test*.mjs。

## 正式站唯讀驗收

部署後請在同一版本執行。瀏覽器一次使用全新暫存環境。只查詢正式帳本，不送出編輯、還款、密碼或其他正式資料。正式帳本的數量及總額可能隨使用者記帳改變，請對照當次授權的資料快照。結算驗收需要匯率服務可用。

```powershell
$env:TRIP_LIVE='1'
node --test tests/site.cjs
Remove-Item Env:TRIP_LIVE
```

若有 Playwright WebKit，設定 TRIP_ENGINE=webkit 可改用 WebKit。瀏覽器模擬不能取代實體 iPhone 的系統啟動、手勢和儲存空間測試。

修改行程時同步核對 tests/site.cjs 的日期與路線，以及 tests/food.txt 的分店地址和來源。測試核對導覽目的地，並不逐站查證即時營業或班次。
