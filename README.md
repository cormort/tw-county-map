# 台灣縣市地圖

22 個縣市的人口、醫療、房價、農業與選舉統計的互動地圖。從立委觀測站（`ly-dashboard`）的「縣市地圖」頁抽出來，
做成**純靜態快照站**：沒有後端、沒有資料庫，資料是 `public/data/*.json`，由 `scripts/snapshot.mjs` 從立委觀測站的 API 產生。

## 頁面

依「要做的事」分成五個分頁，最上面的**視角**（全國／某縣市）全站共用，可以設成「我的縣市」。
旁邊的**部會**（`?ministry=`，清單在 `src/lib/ministries.ts`）是部會預設檢視：地圖換成該部會的第一個指標、指標選單預設只列該部會的指標，總覽把該部會指標排第一組、強弱項只看這組。

| 分頁 | 內容 |
| --- | --- |
| 地圖（預設） | 左欄可搜尋的指標選單（主題、次分類分組）、說明與統計；中間是同一個指標的地圖／排行／表格（含 CSV 下載）；右欄是視角的明細（指標名次、人口、同主題指標、選舉結果精簡版）。排行在**選了縣市**、而且該指標有鄉鎮市區資料時（人口數、人口密度、老年人口比率、總統得票），改排該縣市的鄉鎮市區；其餘指標仍排 22 個縣市，並在排行下方註明原因（見 `src/lib/townRanking.ts`）。也可以載入自己的 JSON／XML／CSV。地圖配色可選紅／藍／綠／**雙色**（綠藍二分：綠＝低於中位數、藍＝高於中位數，圖例直接寫門檻）與熱力；`簡報底`（`?skin=deck`）把地圖換成黑底、白細框、隱藏插圖標籤，截圖直接貼簡報；地圖列上的 **PNG／SVG** 會把「標題＋地圖＋圖例」匯出成一張圖（PNG 2 倍、SVG 向量，依實際縣市外框裁切，簡報底就出黑底版） |
| 總覽 | 全國：五大區域、分組卡片、縣市落差。縣市：強項與待關注（只看比率類指標）、可切換比較基準（全國／同級／同區域）、區內鄉鎮落差、可列印 |
| 比較 | 雙指標對照、選舉前後變化（變化率地圖與表格；含 2022 縣市長 → 2026 縣市長的配對） |
| 選舉 | **2026 九合一**（預設：縣市長當選版圖、與 2022 相比的翻轉、議員 919 席與政黨得票、**議員分析**（票席落差、各縣市最大黨與席次增減、婦女保障名額）、公投第 22 案；縣市視角看該縣市長得票與議員席次及 2022 對照）、選舉結果（2026／2022 縣市長、2024 總統；縣市頁另有 2026 縣市長與第 5 屆議員）、得票趨勢（縣市長 2009／10–2026）、立委得票、分裂投票（**縣市長 × 議員 2026**，以及 2012–2024 的立委 × 總統 × 政黨票）、人口與得票 |
| 人口與鄉鎮 | 鄉鎮地圖、人口趨勢 |

所有檢視狀態都在網址上（`?view=`、`?sub=`、`?county=`、`?metric=`…），改版前的 `?tab=`／`?area=` 連結由 `src/lib/legacyUrl.ts` 轉成新的參數。

程式結構：`src/App.tsx`（頁首、視角、分頁、載入資料）→ `src/views/*View.tsx`（各分頁）；指標模型在 `src/lib/metrics.ts`，數字格式在 `src/lib/format.ts`。

## 開發

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 解析器測試（node --test，不下載、不看日期）
npm run build      # 產出 dist/（純靜態）
npm run preview    # 預覽 dist/
```

## 更新資料

資料不是即時抓的，是快照：

```bash
# 立委觀測站的 API 要先跑起來（預設 http://127.0.0.1:8787）
node scripts/snapshot.mjs
API=http://127.0.0.1:8787 node scripts/snapshot.mjs   # 指定別的來源
```

會寫出 `public/data/`：`counties.json`、`council-only-counties.json`、`legislator-votes.json`、`demographics.json`、
`population-trend.json`、`town-map.json`、`split-ticket.json` 與每年一份 `split-ticket-year-YYYY.json`、
六都各一份 `council-county-<縣市>.json`（議員席次），以及記錄產生時間的 `_snapshot.json`（頁首會顯示）。

醫療、房價、農地另有一支腳本，直接抓政府開放資料，不經過立委觀測站：

```bash
node scripts/county-stats.mjs   # 需要 pdftotext（brew install poppler）與 unzip
```

寫出 `public/data/county-stats.json`（另有 `county-trends.json`：縣市總覽的歷年趨勢），裡面每個指標都自帶名稱、單位、年度與來源，前端照著自動長出指標，
要再加統計只要改這支腳本。來源：衛福部醫事機構服務量統計年報（PDF 表 20／24／28）、長照 ABC 據點；
內政部實價登錄（最近四季）；戶政司村里人口與出生死亡（kiang/data.moi.gov.tw 轉存）；移民署新住民；
主計總處家庭收支調查與人力資源調查；國發會歲入歲出決算；國庫署公共債務；農業部農耕土地面積。
淨遷入是用「總增加－自然增加」推回來的（戶政司的遷入遷出表只有 xls／ods）。新一年要換腳本開頭的 `MOHW_PDF`、`MOHW_YEAR`、`SEASONS`。

議員席次只有六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）有建置資料，其餘縣市不顯示那個區塊。
一屆動輒十幾個 0 席政黨，表格只列有席次的，其餘在下方用一句話帶過。

### 自動更新（Mac mini，每天 10:30）

`scripts/update_local.sh` 由 Mac mini 的 launchd 每天 10:30 執行（錯過時間會在喚醒後補跑）：
`git pull` → `snapshot.mjs`（本機立委觀測站 API）→ `county-stats.mjs` → `npm run build` →
**資料真的變動才 commit 並推送**，推送後由 `.github/workflows/pages.yml` 部署。

- 不用 GitHub Action：`snapshot.mjs` 要連 Mac mini 本機的 `127.0.0.1:8787`，政府網站也可能擋雲端 IP。
- 每份 API 回應都帶 `meta.generated_at`／`fetched_at`，比對時忽略這兩欄，只有時間戳記不同不算變動。
- `scripts/county-stats.mjs` 只是 runner：17 個來源各是一個模組（`scripts/sources/`，介面見該目錄的 README），
  依 `dependsOn` 排序後逐一執行，**一個來源失敗不會影響其他來源**；欄位順序照上一版排、畫面不會跳位。
- 來源保護的四層（2026-10-23 教育部統計處連線逾時導致整份沿用舊檔之後補的）：
  ① 每個請求 3 次重試（退避 2／5／10 秒、30 秒上限）；② 仍失敗就**改用該網址上一次成功的內容**
  （存在 `.cache/sources/`，不進 git）；③ 模組整個失敗時，那幾欄**沿用上一版 JSON** 並標 `carried_at`；
  ④ 整支腳本連兩次失敗才真的沿用舊檔。用了快取／沿用的都會寫進 `meta.stale_sources`／`meta.carried`
  並跳通知（「⚠️ 有來源抓不到」／「⚠️ 有來源失敗：〈模組名〉」）。
- **數值異常偵測**：每一欄都跟上一版比，22 個縣市裡「相對變動的中位數」超過 40% 就判定異常
  （單一縣市飆高不會誤判），該欄沿用上一版、標 `anomaly`，並跳通知 —— 上游改單位（千元→元）
  或解析錯欄位時，可疑數字不會上線。
- **來源快取有上限**：每次跑完清一次（400 個檔／600 MB／400 天，最舊的先刪），避免每年長 180 MB。
- 專案有未提交的修改就略過；失敗跳 macOS 通知，紀錄在 `~/Library/Logs/tw-county-map-update.log`。
- **網站上看得到資料新舊**：有來源沒抓到、沿用上一版或數值異常時，頁面上方會出現提示
  （「這份資料沒有全部更新」＋是哪個來源、沿用哪一天的資料），指標選單與地圖旁的說明也會標記。
  以前只有 Telegram 通知，訪客看不出來。
- 每年仍要人工改 `county-stats.mjs` 開頭的 `MOHW_PDF`、`MOHW_YEAR`、`SEASONS`。

```bash
./scripts/update_local.sh --install    # 安裝每日排程（--uninstall 移除；不帶參數＝立即跑一次）
```

`src/api/client.ts` 的 `slugFor()` 與 `scripts/snapshot.mjs` 的 `slugFor()` 是同一套規則：
`/api/v1/split-ticket?year=2024` → `split-ticket-year-2024`。

## 與立委觀測站的關係

最早是從立委觀測站（`ly-dashboard`）的「縣市地圖」頁抽出來的，之後版面與程式結構已重新設計，兩邊**不再同步**。
資料仍是觀測站 API 的快照（見上方「更新資料」）；這份 repo 沒有委員／議員的個人詳細頁。

## 資料來源

每個指標的機關、下載網址、目前資料期、算法、已知限制與驗證數字，詳見 [DATA_SOURCES.md](DATA_SOURCES.md)。

中央選舉委員會（歷屆選舉結果；2026 九合一計票結果由 `scripts/election-2026.mjs` 產生 `public/data/election-2026.json`）、內政部戶政司（人口、戶數、面積）、立法院開放資料（立委）、衛福部統計處（醫療）、內政部實價登錄（房價、成交量）、農業部（耕地）。
原始彙整與計算在立委觀測站的後端，這裡只放結果快照。
