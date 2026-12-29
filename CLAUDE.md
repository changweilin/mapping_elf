# CLAUDE.md — Mapping Elf 記憶主檔（權威版）

本檔只放三種東西：**宏觀原則、歷史地雷、核心工作流**。文件敘述與程式碼衝突時，以程式碼為準，並回頭修正文件。

## 1. 專案快照

- 純前端 Vanilla JS (ESM) + Vite (rolldown)。無框架、無 TS、無後端。函式庫：Leaflet（2D）、Three.js（3D 地形）、Chart.js（剖面）、JSZip（.melmap）、Capacitor 8（App 外殼）。
- 資料流：`src/main.js`（orchestrator，逐步拆分為 `src/app/*Controller.js` 與 `appStore`）→ `src/modules/*`（純邏輯）→ 持久化走 `localStorage`。**只有 `main.js` 與 `src/app/*` 有權接線**；`src/modules/*` 不得 import UI 狀態。
- 外部 API：BRouter / OSRM demo（路線）、Open-Meteo（天氣＋高程）、Nominatim / Overpass（地名與路網）。全是免費公開端點，**必定偶發失敗**。
- 部署：GitHub Pages（web, base=`/mapping_elf/`）＋ Capacitor（app, base=`./`）。離線：PWA (`public/sw.js`) + `offlineManager.js`（Cache API 圖磚快取）+ 原生離線底圖／BRouter `.rd5` 算路。

## 2. 五大原則

1. **邊界原則** — 座標順序（`[lat,lng]` ↔ `[lng,lat]`）只在 `routeEngine.js` 轉換；Capacitor plugin 只經 `src/platform/index.js`；資產路徑只透過 Vite base，不寫死絕對路徑。
2. **資料契約原則** — 分清「使用者輸入」與「程式產生」的資料，只持久化前者。所有 `localStorage` key 加 `mappingElf_` 前綴並登錄 `src/modules/stateKeys.js`（漏登錄 = `.melmap` 靜默遺失）；讀取一律 default-merge（`{ ...DEFAULT_PACE_PARAMS, ...params }`）；新欄位容忍 `undefined`；程式產生的資料（interval 時間、cumTimes）永不當作使用者輸入存檔；`fetchPlaceName` 網路失敗不可快取 `null`。
3. **防禦原則** — API 回應先驗證再用（`!resp.ok` throw），失敗走 `console.warn` + fallback，不得炸掉 UI；非同步流程必做 race-guard（token/generation 比對，見 `test/request-race.spec.js`）；使用者可見字串進 `i18n.js` 補齊 8 語系（zh-TW/en/ja/ko/fr/de/es/it）。
4. **最小手術與漸進模組化** — 不引入新框架或未經確認的大型依賴（bundle 分包與預算由 `vite.config.js` 與 `test/chunk-output.mjs` 守門）；重構 `main.js` 時須先維持既有 DOM ID 與狀態契約，以 `src/app/*Controller.js` 漸進抽出並跑回歸測試；drag/mousemove 內不做 O(n) 以上運算，重算一律 debounce。
5. **實證原則** — 先實測再下結論，改完必跑對應測試。天氣有多層快取（記憶體＋`mappingElf_weatherCache`），沒看到 fetch 先查 `weatherService.js` 快取門檻。

## 3. 歷史地雷（事故標記，勿刪）

- `[2025-11-04 #INC-101]` **座標順序**：只在 `routeEngine.js` 邊界轉換 `[lng,lat]`→`[lat,lng]`。「地圖跑到海上」先查這裡。
- `[2025-12-18 #INC-133]` **端點錨定**：`routeEngine.js` 刻意把路線首尾覆寫回原始 waypoint（抵銷 BRouter/OSRM 道路吸附）。勿「修正」此覆寫，否則往返里程與 GPX 端點漂移。
- `[2026-02-09 #INC-207]` **main.js 漸進拆解規範**：函式間原靠共享閉包耦合，拆出模組時須透過顯式介面／`appStore` 傳遞依賴並同步通過回歸測試，禁止未驗證的大搬風。
- `[2026-03-22 #INC-251]` **sw.js 快取版本**：改動 precache 資產必查 `public/sw.js` cache 版本策略（`test/cache-versioning.spec.js` 守門）。
- `[2026-04-15 #INC-278]` **Vite base 雙模式**：web=`/mapping_elf/`、app=`./`。GitHub Pages 空白頁 90% 是寫死絕對路徑；Leaflet marker icon 維持 unpkg URL（Vite 打包會破壞預設 `_getIconUrl`）。
- `[2026-05-30 #INC-310]` **3D 地形時序**：Playwright 要等 loading「先出現、後消失」；`waitForSelector('#el.hidden')` 會永久卡住 — 改 poll classList 或 `state:'attached'`。
- `[2026-06-12 #INC-325]` **z-index 疊層**：3D viewer `canvas-wrap` 需 `z-index:1` 把 loading overlay 壓在 toolbar 下拉之下。
- `[2026-08-10 #INC-338]` **可暫停載入的註冊與取消**：新增可暫停載入一律走 `registerPausableLoad(run)` 並在 `cancelActivePausableLoads()` 涵蓋，否則 busy task 永留 `routeWeatherBusyTasks` 導致進度條關不掉。

## 4. 核心指令與工作流

```bash
npm run dev              # dev server (--host)
npm run build:web        # base=/mapping_elf/
npm run build:app        # base=./（Capacitor）
npm run test:unit        # 並行 Node 單元閘門（全部 11 項 .mjs，1-2 秒）
npm run test:fast        # test:unit + test:chunks（快速回歸）
npm run test:e2e:smoke   # CI 同款 4 支核心 E2E smoke
npm run test:smoke       # Playwright 全套 E2E，不含 @perf（多 worker 並行）
npm run test:perf        # 只跑 @perf 效能預算（PERF_BUDGET_SCALE 可放寬）
npm run test:ci          # test:unit ＋ build:web ＋ 全套 e2e
node test/run-playwright-with-preview.mjs test/<file>.spec.js   # 單一 spec
npm run cap:sync:android # 建置並同步 Android 專案
```

- 外部 API stub（cone/fbm/flat DEM、OSRM、flood、reverseGeocode）一律用 `test/helpers/apiMocks.mjs`，不要在 spec 內複製。
- CI：`.github/workflows/ci.yml`（PR＋main）跑 `unit` → `build`（web＋app＋chunks）→ `e2e smoke`（4 支核心 spec）；`deploy.yml` 在上 Pages 前跑同一組 node 閘門與雙模式建置。`vite preview` 服務既有 `dist/`，改 `src/**` 後須先重建。
- 本機環境：Windows + PowerShell 5.1（無 `&&`，用 `;`）。

## 5. 單一真相源與精簡記憶結構

- **進度與待辦**：唯一入口 `TODO.md`（只保留未完待辦與發布門檻，歷史紀錄由 Git 保存）。
- **領域公式與審查清單**：配速數學公式見 `.claude/skills/mapping-elf-core-modules/references/pace-engine-formulas.md`；業務不變量審查見 `.claude/skills/mapping-elf-review/SKILL.md`。
- **資料與部署真相源**：localStorage key = `src/modules/stateKeys.js` + `doc/state-contract.md`；部署 = `.github/workflows/deploy.yml` + `vite.config.js`；離線授權 = `doc/offline-tile-strategy.md`。文件只引用它們，不複製清單。
