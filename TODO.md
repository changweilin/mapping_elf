# Mapping Elf 專案控管中心

Last updated: 2026-12-26

本文件是 Mapping Elf 唯一的進度、優先序、阻塞與驗證控管入口。`doc/` 內的 roadmap、部署、QA、隱私與商店文件保留細節與背景，不再各自作為進度來源。

## 管理規則

- 狀態與優先序只更新在本文件；細節文件若有待辦，必須同步收斂到這裡。
- 完成項目不留在執行看板，只保留在「已完成基線」中作為驗證背景。
- 每個完成項目都要留下對應驗證，至少寫清楚跑過哪些命令或還有哪些外部限制。
- 高風險區包含路徑/航點層級切換、天氣時間欄位、`.melmap` 相容性、localStorage key、離線圖磚與 App native bridge。
- 修改資料格式、隱私資料流、外部 API、商店揭露或 durable state 時，必須同步更新來源文件索引中指定的文件。
- 每輪 refactor 先保護既有行為，再談抽象化；不要同時改事件流程、UI 呈現與資料格式。

## 狀態總覽

| 工作流 | 狀態 | 控管決策 | 細節來源 |
| --- | --- | --- | --- |
| 繪圖轉地圖軌跡演算法優化 | 完成（S0、S1、S2 全數完成） | S0、S1 與 S2 皆已完成並通過全套單元測試、雙模式建置、chunk 門檻與 Playwright E2E（Web Worker 化、空間包含式快取與遺留死碼清理收斂完成）。 | `doc/shape-route-algorithm-improvement-plan.md` |
| 本地整理與 refactor | 可執行 | 先做低風險 UI/測試整理，再進入 cache 與 weather point 拆分。 | 本文件、`doc/refactor-roadmap.md` |
| App/native 發布 | 外部阻塞 | Android 需要真機或修復 emulator；iOS 需要 Mac/Xcode。 | `doc/pre-app-optimization-progress.md`, `doc/native-app-qa.md` |
| 商店、隱私、離線條款 | 發布門檻 | 可先準備，但必須在 native QA 與公開發布前重新核對。 | `doc/offline-tile-strategy.md`, `doc/privacy-data-flow.md`, `doc/app-store-disclosure-draft.md`, `doc/store-listing-draft.md` |
| State/data contract | 持續護欄 | 新增 durable key 時同步更新 state contract、allow-list 與 reset/import 規則。 | `doc/state-contract.md`, `src/modules/stateKeys.js` |

## 執行順序

排序判斷：當前**最高優先**為繪圖轉地圖軌跡演算法優化（S0 立即性缺陷修復 → S1 核心演算法升級 → S2 效能與架構清理）；其餘本地可執行項目與 refactor 接續處理。App 發布事項另外作為 release gate，不阻塞本地主線。

### 最高優先主線：繪圖轉地圖軌跡演算法優化

| 序 | 狀態 | 工作包 | 改善目標 | 完成條件 |
| --- | --- | --- | --- | --- |
| S0 | 完成 | P0 立即性修復（執行期錯誤與拓撲正確性） | 修復 `recentWp`／`optRes` 作用域錯誤、消除交叉口節點屬性覆寫，以及有向模式改用 Tarjan SCC 與進出度檢查。 | 2026-12-26 完成：`generateShapeRoute()` 改用 `targetWp` 並提升 `optRes` 宣告；`RoadNetworkGraph` 改非破壞性屬性合併與模式正規化（`walk→foot`、`drive→car`），有向圖啟用迭代式 Tarjan SCC 與進出度死巷標記。單元測試、`test:numeric`、`test:chunks`、`build` 通過；E2E 待本機複核。 |
| S1 | 完成 | P1 核心演算法升級（貼合度、防折返、收斂效率） | 解耦 Scale 與 λ（`lambdaMin=0`、`lambdaMax=3.0` + 割線法）、Top-K 多起點、RDP/曲率自適應 bucket 與街廓感知半徑、防跨 bucket 180° 折返與三點偏差/區間弦方向懲罰、統一低解析度分層粗篩與 `startFraction` 相位搜尋、多筆畫過渡段 `isConnector` 降權、統一 `shapeSimilarity()` 點對線段 Chamfer + RMS。 | 2026-12-26 完成：抽出 `shapeGeometry.js` 統一幾何與相似度計算（無循環依賴）、強化 `shapeLayeredSolver.js`（`λ∈[0,3]`、RDP 曲率自適應 bucket、街廓感知 `corridorR`、`_prevPhysNode` 180° 折返懲罰、3 點偏差、區間弦方向、Top-K 多起點、`isConnector` 降權、`scoreShapeRingCoarse`）、`shapeRoutePlanner.js` 支援 `startFraction` 與多筆畫遮罩並改用分層粗篩、`main.js` 改用割線法外層縮放與固定起點 `(rotation, startFraction)` 統一粗篩、`vite.config.js` 拆分 `shape` chunk。全數單元/數值/建置/chunk/Playwright E2E 測試通過。 |
| S2 | 完成 | P2 效能與架構債務清理 | 建圖索引與求解移入 Web Worker（支援取消中斷）、`_osmGraphCache` 改為空間包含式複用，並清除未接線之 `shapeRouteMatcher.js`、`GPSArtOptimizer.optimize()` 及未使用 `currentConstraints`。 | 2026-12-26 完成：新增 `shapeSolverCore.js`、`shapeSolver.worker.js`、`shapeSolverClient.js`（中止時立即 `terminate()` Worker）並將建圖／粗篩／視口搜尋／`solveLayered` 移入 Worker；`gpsArtOptimizer.js` `_osmGraphCache` 改為空間包含式 LRU 快取（最小面積命中、模式正規化）並新增 `useFallbackGraph`；移除 `shapeRouteMatcher.js`、`RouteConstraints`、`GPSArtOptimizer.optimize()` 及相關未接線方法與 `main.js` 未使用 `currentConstraints`；新增 `test:shape-worker`。全套 `test:unit`、`build:app`、`build:web`、`test:chunks` 與 Playwright E2E 通過。 |

### 本地可執行主線

目前本地可執行項目改以產品體驗整併為主。A1-A6 已清出執行看板，摘要保留在「已完成基線」，詳細驗證保留在「合併紀錄」。

### 產品體驗整併主線

| 序 | 狀態 | 工作包 | 整併目標 | 完成條件 |
| --- | --- | --- | --- | --- |
| P1 | 完成 | 路線模式與配速活動整合 | 路線模式切換時帶出對應配速活動，並讓不適用的配速/熱量欄位在駕車模式下退場。 | 2026-05-24 完成；步行/山徑/自行車/駕車會同步配速活動，手動配速活動覆寫仍可用，完整 GUI suite 維持綠燈。 |
| P2 | 完成 | 保存與分享整併 | 將 GPX/KML 匯入匯出、`.melmap`、離線圖磚與我的最愛收斂成「我的最愛 / 匯出」流程。 | 2026-05-25 完成第二階段微調；單一入口可加到最愛、匯入、匯出、管理離線包，且路線規劃 header 不再重複放保存/分享入口；既有 `.melmap` 與 favorites 契約維持相容。 |
| P3 | 完成 | 天氣中心整併 | 將天氣表、天氣卡、Windy 連結與天氣快取收斂成「取得、調整、查看、比對」的任務流。 | 2026-07-29 完成；天氣設置區塊頂部新增「更新天氣／詳細天氣」任務流快速入口（取得＋跳到詳細天氣表的調整介面），與 Windy 比對選單（header）、天氣快取設定同區收斂；weather column persistence 邊界未動。待本機完整 GUI suite 綠燈複核。 |
| P4 | 完成 | 航點顯示與批次操作整併 | 將中繼點生成、天氣圖示顯示、天氣卡批次收合與航點置中拆成更清楚的顯示/航點設定。 | 2026-07-29 完成；航點設置 body 重排為「顯示設置」（天氣圖示、主/副航點資訊、航點置中）在前、「集體操作」（連動對象＋批次收合）在後，副航點生成維持 header；純 DOM 重排，所有 ID 與接線不變。待本機 GUI suite 綠燈複核。 |
| P5 | 完成 | 搜尋工具輕量化 | 將搜尋從側欄完整面板調整為更靠近地圖操作的工具入口，側欄保留結果與加入航點流程。 | 2026-07-29 完成；地圖浮動鈕列頂端新增搜尋入口（開側欄＋聚焦關鍵字搜尋框），關鍵字/座標搜尋與側欄結果、加航點流程不變；桌面與手機截圖確認不遮擋核心控制。待本機 GUI suite 綠燈複核。 |

### 發布門檻主線

| 序 | 狀態 | 工作包 | 已整合項目 | 完成條件 |
| --- | --- | --- | --- | --- |
| R1 | 阻塞 | Native device validation | Android native bridge QA、iOS simulator/device validation | Android 完成 `doc/native-app-qa.md`；iOS 在 Mac/Xcode 驗證 safe area、檔案匯入匯出、外部連結與 TestFlight readiness。 |
| R2 | 阻塞 | Android signing 與 internal testing artifact | upload keystore、release AAB rebuild、Google Play internal testing upload | 2026-05-20 重建 `android/app/build/outputs/bundle/release/app-release.aab` 成功但未簽章；需提供 ignored `android/keystore.properties` 與 upload key 後重建，才能上傳 internal testing。 |
| R3 | 待辦 | 商店與合規收斂 | privacy URL、native screenshots、Google Play Data safety、Apple App Privacy、provider terms、dev-tool audit | 2026-05-20 已複查 audit 與 provider terms；bundled public raster providers 已禁用 tile export。仍需 live store forms、native screenshots、dev-tool findings 決策。 |
| R4 | 進行中 | 原生離線底圖渲染 | Mapsforge `.map`、MBTiles renderer、圖層切換、授權標示 | 2026-05-25 已完成 Android app-private 匯入、來源 registry、raster MBTiles native tile bridge 與 Mapsforge `.map` 原生渲染（見合併紀錄）；剩餘主題/POI 強化與實機視覺/效能 QA（併入 R1 裝置阻塞）。 |

## 已完成基線

以下項目已清出執行看板，只作為後續驗證背景：

- GUI 與 smoke 護欄已建立，包含 4 層重疊路徑長按逐層切換、雙擊、匯入、匯出與地圖圖層基本流程。
- 第一輪低風險精簡已完成，包含配速單位轉換 helper、配速 placeholder 格式化集中化、天氣表 `timeOpts` 去重、天氣表 HTML helper 拆分與 GUI/Playwright 可靠度整理。
- Web/App build split、platform adapter、Capacitor sync helpers、Android APK/AAB build scripts 已建立。
- GPX/KML/`.melmap` round-trip、state contract、reset/import behavior 已有測試與文件基準。
- Android App 離線底圖來源 registry 已建立，可匯入/刪除 `.map` 與 `.mbtiles` 檔案；Web 版維持 disabled guard。
- Privacy inventory、store disclosure draft、store listing draft、Google Play draft images 與 bundled privacy page 已建立。
- Android debug APK、debug AAB、release AAB 曾於 2026-05-19 本機 build 成功；native bridge QA 仍因沒有裝置/emulator 阻塞。

## 合併紀錄

### 2026-12-26 S2 Update

- 狀態變更：`S2 P2 效能與架構債務清理` 完成；繪圖轉地圖軌跡演算法優化主線（S0、S1、S2）全數完成。
- 影響範圍：
  - `src/modules/shapeSolverCore.js`（新增）：純 ESM solver handlers（`loadGraph`、`screenFixedAnchor`、`findViewportAnchor`、`solveLayered`），含最多 6 筆 LRU graph handle 快取與 `WeakMap` ID 複用；回傳 structured-clone 安全之純 `[lat, lng]` 座標。
  - `src/modules/shapeSolver.worker.js`（新增）：Web Worker 入口，轉發 `progress` / `result` / `error`。
  - `src/modules/shapeSolverClient.js`（新增）：封裝 lazy reusable Worker RPC（無 `Worker` 環境以動態 `import('./shapeSolverCore.js')` fallback，不拉大 `index-*`）；`AbortSignal` 觸發時立即呼叫 `worker.terminate()` 並以 `AbortError` reject，下次呼叫自動重建。
  - `src/modules/gpsArtOptimizer.js`：淨減 971 行（2874 → 1903）。`_osmGraphCache` 改為空間包含式 LRU 快取（`computeQueryBounds`、`findCachedOsmGraph` 選最小包含面積並正規化模式、`MAX_OSM_CACHE_ENTRIES=8` 命中更新 LRU、`clearOsmGraphCache`）；`fromOsm` 支援 `options.useFallbackGraph`；移除 `RouteConstraints` 與未接線之 `GPSArtOptimizer.optimize()`／DE／前處理遺留方法。
  - `src/modules/shapeRouteMatcher.js`（刪除）與 `src/modules/shapeRoutePlanner.js`：移除 `shapeRouteMatcher.js` 與 `RouteConstraints` 再匯出。
  - `src/main.js`：移除 `RouteConstraints`、`currentConstraints` 與直接匯入之 `shapeLayeredSolver.js`；新增 `shouldUseFallbackOsmGraph()`；`runLayeredShapePipeline`、`generateShapeRoute`、`iterateShapeRoute` 全面經 `shapeSolverClient` 委派 Worker（`legacy` 降級路徑維持懶載主執行緒圖資）。
  - `package.json`：新增 `test:shape-worker` 並併入 `test:unit`。
  - `test/shape-solver-worker.test.mjs`（新增）：驗證 fallback 管線、快取命中、視口搜尋、以及 `workerFactory` 模擬中止 `terminate()` 與重建。
  - `test/shape-route-matcher.test.mjs`：移除已刪遺留模組測試，保留並重編既有 10 項有效測試，新增測試 11 覆蓋空間包含式 `_osmGraphCache` 與 LRU 行為。
- 驗證：
  - `npm.cmd run test:unit`：7 項全數通過（`test:numeric`、`test:shape-matcher`、`test:layered-solver`、`test:shape-worker`、`test:plate-solver`、`test:weather-points`、`test:native-config`）。
  - `npm.cmd run build:app`、`npm.cmd run build:web`：通過（皆產出獨立 `shapeSolver.worker-qfLFSQbl.js` `58.3 kB`）。
  - `npm.cmd run test:chunks`：通過（`index` `699.2/775 kB`、`shape` `74.2/500 kB`、`shapeSolver.worker` `58.3/500 kB`、`star` `70.7/500 kB`、`terrainViewer` `185.3/500 kB`、`three` `592.4/620 kB`）。
  - `node test/run-playwright-with-preview.mjs test/shape-route-fidelity.spec.js`：5 passed (50.4s)。
  - `node test/run-playwright-with-preview.mjs test/shape-route-tool.spec.js`：13 passed (1.2m)。
- 仍需追蹤：無 S2 遺留項；可接續其他本地工作流或實機發布門檻。

### 2026-12-26 S1 Update

- 狀態變更：`S1 P1 核心演算法升級` 完成；`S2` 保持待辦。
- 影響範圍：
  - `src/modules/shapeGeometry.js`（新增）：抽出純幾何與相似度指標（保持 `utils -> shapeGeometry -> shapeLayeredSolver -> shapeRoutePlanner` 無循環 DAG）；實作共用 `computeSegmentDeviations()`（點對線段雙向 Chamfer + RMS 與長直線段弧長細分）統一 `ringRouteDeviation()` 與 `shapeSimilarity()`；新增 `strokesToConnectorIntervals()` 計算多筆畫虛線連接區間。
  - `src/modules/shapeLayeredSolver.js`：`lambdaMin` 調整為 `0`、`lambdaMax` 收斂至 `3.0`、`bisectSolves` 降為 `4`；新增 RDP/曲率自適應 bucket（`buildAdaptiveFieldPoints`）、`estimateMedianEdgeLen`（還原 `sub_*` 細分鏈）與街廓感知 `corridorR` 下限；Dijkstra 加入 3 點中點加權偏差、跨 bucket 區間弦方向懲罰、`_prevPhysNode` 跨 stay-put 180° 折返懲罰與 `isConnector` 降權；`pickStartNodes` 改為 Top-K（5 個）具空間多樣性之可閉合起點；新增低解析度單 λ 粗篩 `scoreShapeRingCoarse()`（`K=24`、`λ=0.5`）。
  - `src/modules/shapeRoutePlanner.js`：改自 `shapeGeometry.js` 再匯出；`strokeToLatLngRing()` 支援 `startFraction` 相位與非可列舉 `connectorSegments` 遮罩；新增 `selectStartFractionCandidates()`；`findOptimalViewportAnchor()` 改用 `scoreShapeRingCoarse()` 與預篩 `collectNodesInBounds()`。
  - `src/main.js`：移除未使用匯入 `evaluateShapeSimilarity` 與 `computeGeoPathLength`；`runLayeredShapePipeline()` 外層改為最多 4 輪割線法（Secant Method）縮放控管里程（目標 `±3%`）；固定起點粗篩改以 `scoreShapeRingCoarse()` 聯合評估 `(rotation, startFraction)`；將 `startFraction` 與 `strokesSnapshot` 貫穿 `generateShapeRoute()`、`iterateShapeRoute()` 與降級管線。
  - `vite.config.js`：新增 `shape` chunk 分組（`priority: 10`，涵蓋 `shape*.js` 與 `gpsArtOptimizer.js`），避免 `index-*` 超出預算。
  - `test/shape-layered-solver.test.mjs`：更新 `λ∈[0, 3]` 測試並新增自適應 bucket、稀疏街廓半徑、Top-K 多起點脫困、多筆畫連接段標記、以及 `scoreShapeRingCoarse`／`startFraction` 相位篩選測試（共 15 項）。
  - `test/numeric-regression.mjs`：新增稀疏 4 角正方形對 96 點環之點對線段 `shapeSimilarity` 不變性回歸測試。
- 驗證：
  - `node test/shape-layered-solver.test.mjs`：通過（square `sim=98%`、star `sim=92%`、phase screening `best=0.875 score=97.2`）。
  - `node test/shape-route-matcher.test.mjs`：通過。
  - `npm.cmd run test:numeric`：通過（`Numeric regression ok`）。
  - `npm.cmd run build`、`npm.cmd run test:chunks`：通過（`index` `701.3/775 kB`、`shape` `78.9/500 kB`、`star` `70.7/500 kB`、`terrainViewer` `185.3/500 kB`、`three` `592.4/620 kB`）。
  - `node test/run-playwright-with-preview.mjs test/shape-route-fidelity.spec.js`：5 passed (47.3s)。
  - `node test/run-playwright-with-preview.mjs test/shape-route-tool.spec.js`：13 passed (58.9s)。
- 仍需追蹤：進入 `S2`（Web Worker 化、空間包含式圖資快取、移除未接線遺留程式碼）。

### 2026-12-26 S0 Update

- 狀態變更：`S0 P0 立即性修復` 完成；`S1` 與 `S2` 保持待辦。
- 影響範圍：
  - `src/main.js`：`generateShapeRoute()` 將 5 處未定義 `recentWp` 改為 `targetWp`，並將 `optRes` 提升至外層宣告 `let optRes = null;`，修正 `ReferenceError` 與視口 `rankedCandidates` 傳遞失效問題。
  - `src/modules/gpsArtOptimizer.js`：新增 `_normalizeTravelMode`（`walk→foot`、`drive→car`）、`_isRestrictedHighway`、`_mergeNodeAttrs` 避免交叉口共享節點屬性互相覆寫；新增 `hasAsymmetricEdges` 與非遞迴迭代式 `_computeStronglyConnectedComponents`（Tarjan SCC），於 `pruneToMainComponent` 對有向圖優先採 SCC 裁剪；`markDeadEndNodes` 對有向圖補充進出度死巷剝離；`buildIndex` 轉傳 `{ directed }` 選項。
  - `test/shape-route-matcher.test.mjs`：新增測試 18（交叉口雙序屬性合併與模式正規化）、測試 19（有向 Tarjan SCC 移除單向來源/匯點陷阱）、測試 20（有向進出度死巷標記與 `buildIndex` 出度 0 節點移除）。
- 驗證：`node test/shape-layered-solver.test.mjs`、`node test/shape-route-matcher.test.mjs`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`（`index` 767.2/775 kB）、`npm.cmd run build` 全數通過。
- 仍需追蹤：Playwright E2E（`test/shape-route-fidelity.spec.js`、`test/shape-route-tool.spec.js`）複核；進入 `S1`。

### 2026-07-29 A2 殘留項收尾（roadmap Priority 4：Restore Real Playwright Clicks）

- 狀態變更：A2 留下的「`#btn-clear-route` 與 `#btn-export-gpx` 匯入後落在 viewport 外，測試保留 DOM click fallback」追蹤項完成收尾；`doc/refactor-roadmap.md` Priority 4 的 smoke 部分完成。
- 根因：不是版面溢出——側欄預設關閉（off-canvas，x≈1598 > viewport 1280），smoke 測試未先開側欄就用 `evaluate(el.click())` 點擊面板外按鈕，DOM click 掩蓋了這件事。GUI 重組後側欄打開時兩顆按鈕都在 viewport 內（x≈1212–1218）且通過 Playwright trial click actionability 檢查。
- 影響範圍：`test/smoke.spec.js` 新增 `openSidePanel` helper（真實點擊 `#btn-toggle-panel`，含已開啟 guard）；「imports sample KML」測試在清除路線前先開側欄並改用 `clickActionable` 點 `#btn-clear-route`（匯入會關側欄，重開是真實使用者流程；真實 click 的 auto-wait 也涵蓋天氣載入期間的 busy disabled 窗口）；「opens export modal」測試先開側欄再開路線庫，`#btn-export-gpx` 改用 `clickActionable`。其他 spec（mobile/import-export/perf）之 `clickStable` 維持不動（不同 viewport 與流程，另案評估）。
- 驗證：`npm run test:numeric`、`npm run build` 通過。沙盒以鏡射流程 spec（ASCII 檔名副本 fixture）連跑 3 輪全數通過，確認開側欄後真實點擊 → 清除路線 / 匯出 modal 全流程可行；修改後 smoke 失敗清單與未修改基準逐項一致（7 敗 1 過，敗因均為既有沙盒環境限制）。
- 環境發現（沙盒限定，非 app bug）：(1) 預裝 Chromium 1194 搭配專案 Playwright 1.59 時，`setInputFiles` 對含中文檔名的 fixture 會靜默失敗（input.files 為空、無任何錯誤），ASCII 檔名正常——這是沙盒中所有匯入類測試失敗的真正根因，Windows 本機不受影響；(2) 沙盒網路封鎖下天氣載入的 busy 鎖約 55 秒後正常解除，busy 護欄不會因 fetch 失敗卡死。
- 仍需追蹤：本機 Windows 完整 GUI suite 綠燈複核（含本輪兩處真實點擊改動）。

### 2026-07-29 P5 Update

- 狀態變更：`P5 搜尋工具輕量化` 完成（待本機 GUI suite 綠燈複核）；產品體驗整併主線 P1-P5 全數清出執行看板。
- 影響範圍：地圖浮動鈕列（`.map-action-btns`）頂端新增 `#btn-map-search`：點擊開啟側欄、捲到關鍵字搜索區並聚焦/全選 `#search-input`。搜尋輸入、結果清單、加入航點流程完全不變；按鈕沿用 `.map-action-btn` 既有樣式與位置慣例。
- 契約確認：無 durable key、無資料格式變更；title/aria-label 重用「關鍵字搜索」既有 i18n key，零新增翻譯字串。
- 驗證：`npm run build` 通過；`smoke.spec.js` 新增「點地圖搜尋鈕 → 側欄 open → `#search-input` focused」斷言通過；整體失敗清單仍與未修改基準一致（sandbox 網路封鎖既有現象）。本輪以 Playwright 截圖（Linux sandbox 可行）目視確認桌面與手機（390×844）皆不遮擋核心控制、聚焦流程正常。
- 仍需追蹤：本機 Windows 完整 GUI suite 綠燈複核。

### 2026-07-29 P4 Update

- 狀態變更：`P4 航點顯示與批次操作整併` 完成（待本機 GUI suite 綠燈複核）；`P5` 留在產品體驗整併主線。
- 影響範圍：「航點設置」body 純 DOM 重排：「顯示設置」群組（顯示天氣圖示、主/副航點資訊、原本無標籤的「航點置中」併入）移到最前，「集體操作」群組（連動對象勾選＋縮到最小/切換大小格）移到後段；副航點生成（關/距離/配速）維持 header 快速控制。所有元素 ID、事件接線、字串不變。
- 契約確認：無 durable key、資料格式或 weather card 行為變更；純視覺分組調整。
- 驗證：`npm run build` 通過；`smoke.spec.js` 與 `weather-regression.spec.js` 失敗清單與未修改基準逐項一致（sandbox 網路封鎖既有現象），無新增失敗。
- 仍需追蹤：本機 Windows 完整 GUI suite 綠燈與視覺確認；`P5 搜尋工具輕量化`。

### 2026-07-29 P3 Update

- 狀態變更：`P3 天氣中心整併` 完成（待本機 GUI suite 綠燈複核）；`P4-P5` 留在產品體驗整併主線。
- 影響範圍：「天氣設置」body 頂部新增 `.weather-quick-actions` 任務流入口：「更新天氣」（切到詳細天氣視圖並 `fetchAllWeatherData({ force: true })`，沿用既有 `isWeatherFetching` 重入護欄）與「詳細天氣」（`setBottomPanelView('weather')`，通往表內既有的日期/時間 ± 調整）。取得、調整、查看、比對（Windy header 選單）、快取設定自此在同一區塊收斂。另補 `.side-panel` 的 `scroll-padding-top`，避免捲動目標被 sticky 側欄 header 蓋住。
- 契約確認：weather column persistence 邊界未動；無新增 durable key；按鈕文字重用「更新天氣」「詳細天氣」既有 i18n key，零新增翻譯字串。
- 驗證：`npm run test:numeric`、`npm run build` 通過；`smoke.spec.js` 新增「展開天氣設置 → 點詳細天氣 → 底部面板切到 `bp-mode-weather`」斷言通過（依 A2 慣例用 `clickStable` 點 h3 避開 header actions 的 stopPropagation 區）；整體失敗清單仍與未修改基準一致（sandbox 網路封鎖既有現象）。
- 仍需追蹤：本機 Windows 完整 GUI suite 綠燈與視覺確認；`P4 航點顯示與批次操作整併`、`P5 搜尋工具輕量化`。

### 2026-07-29 GUI Reorganization Phase 3 Update

- 狀態變更：GUI 整理 Phase 3 第 1、2 項完成（側欄常駐 header、操作說明抽成 modal）；第 3 項行動版 tab 導航暫緩，需真機視覺 QA 後另開工作包。
- 影響範圍：側欄頂部新增 sticky header 收納加寬/縮窄鈕（自操作說明 header 移入）、操作說明鈕與主題切換（自頂部工具列移入）；`#instructions-section` 移出側欄改為 `#instructions-modal`，內容與 `.instructions-content` class 原封不動，i18n 語言切換重繪照常作用；「說明」群組分隔帶移至 About。
- 契約確認：無新增 durable key、無新增翻譯字串（標題與按鈕重用「設置面板」「操作說明」「關閉」既有 key）；modal 沿用 `hidden` + `body.modal-open` 既有模式。
- 驗證：`npm run test:numeric`、`npm run build` 通過；`map-layer-theme.spec.js` 全數通過（主題鈕新位置行為不變）；`smoke.spec.js` 新增側欄 header 釘位與 modal 開關斷言均通過，整體失敗清單仍與未修改基準一致（sandbox 網路封鎖之既有現象）；`mobile-app-qa.spec.js` 失敗清單亦與基準一致。
- 仍需追蹤：本機 Windows 重跑完整 GUI suite 綠燈確認；行動版 tab 導航待需求確認。

### 2026-07-29 GUI Reorganization Phase 2 Update

- 狀態變更：`doc/gui-reorganization-plan.md` 的 Phase 2（區塊內整理）完成；Phase 3 維持未實作、需另行確認。
- 影響範圍：「天氣設置」長篇說明整塊移入「操作說明」段尾（純 DOM 搬移，置於 `.instructions-content` 之外避免被 i18n 重繪覆寫；文字節點不變，`translateTree` 翻譯照常作用），天氣設置只留 Windy 預設與天氣快取。路線模式切換自動連動配速運動時，`#speed-activity-select` 播放一次淡出脈衝提示已連動（`applyRouteMode` 內僅在活動實際變更時觸發）。「顯示設定合併」評估結論為不合併，理由記錄於規劃文件。
- 契約確認：無新增 durable key，未動 `.melmap`、favorites、離線包或 GPX/KML 格式；元素 ID 全數不變；未新增需翻譯字串。
- 驗證：`npm run test:numeric`、`npm run build` 通過。`npm run test:chunks`（rolldown 產物大小超限）與 Playwright `smoke`/`cache-versioning`（外部圖磚/路線/天氣 API 被 sandbox gateway 封鎖）在本輪 Linux 遠端環境失敗；經與未修改基準對照，失敗清單與失敗位置逐項一致，非本次修改引起。smoke 中配速/路線模式連動的功能斷言均通過，僅敗在 console 網路錯誤收集。
- 仍需追蹤：於本機 Windows 環境重跑 `npm.cmd run test:chunks` 與完整 GUI suite 取得綠燈確認；Phase 3 結構性調整待確認後另開工作包。

### 2026-05-25 R4 Foundation Update

- 狀態變更：新增 `R4 原生離線底圖渲染` 待辦，並完成第一階段匯入/管理基礎。
- 影響範圍：新增 `OfflineMaps` Android native plugin，從系統檔案選擇器複製 Mapsforge `.map` 與 MBTiles 到 app-private `offline_maps/`；新增 `mapping-elf-offline-map-sources` registry、離線包頁面的 App 離線底圖來源清單與刪除行為。Web 版匯入按鈕維持停用。
- 契約邊界：`.melmap` 不包含魯地圖/MBTiles 大型底圖；state contract、offline tile strategy 與 native QA 已同步。
- 驗證：`npm.cmd run build`、`npm.cmd run test:native-config`、`node test/run-playwright-with-preview.mjs test/import-export.spec.js`（9 passed）、`$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'; npm.cmd run android:build:debug`。Android 實機匯入仍併入 `R1 Native device validation`。

### 2026-05-25 R4 MBTiles Update

- 狀態變更：`R4 原生離線底圖渲染` 改為進行中；raster MBTiles 已有原生圖磚讀取與 Leaflet 顯示管線。
- 影響範圍：Android `OfflineMaps` plugin 新增 `getOfflineMapTile`，以 SQLite 讀取 MBTiles `tiles` 表並回傳 raster tile data URL；前端 `MapManager` 新增 native offline `GridLayer`，離線來源清單新增可用時的「使用」按鈕。Vector MBTiles 與 Mapsforge `.map` 仍保持停用顯示狀態。
- 契約邊界：`mapping-elf-offline-map-sources` 補 `minZoom`、`maxZoom`、`tileMimeType`、`rendererStatus`；不新增 `.melmap` durable state。
- 驗證：`npm.cmd run build`、`npm.cmd run test:native-config`、`$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'; npm.cmd run android:build:debug`、`node test/run-playwright-with-preview.mjs test/import-export.spec.js`（9 passed）、`node test/run-playwright-with-preview.mjs test/map-layer-theme.spec.js`（2 passed）。Android 實機載入真實 MBTiles 與魯地圖 `.map` 仍併入 `R1 Native device validation`。

### 2026-05-25 R4 Mapsforge Renderer Update

- 範圍：把 R4 從「可匯入魯地圖/Mapsforge `.map`」補到 Android app 可原生渲染。
- 完成：Android `OfflineMaps` plugin 加入 Mapsforge 0.25.0 依賴，`getOfflineMapTile` 現在同時支援 `mapsforge` 與 raster `mbtiles`；`.map` 匯入會標記 `rendererStatus: "ready"`，前端離線底圖 `GridLayer` 可直接切換使用。Native renderer 會快取 MapFile/theme/renderer，刪除來源時同步釋放。
- 管理邊界：web 版仍維持停用匯入與渲染；`.melmap` 仍只作路線/狀態/圖磚包，不內嵌大型 `.map`/`.mbtiles` 底圖檔。
- 驗證：`npm.cmd run build`、`npm.cmd run test:native-config`、`$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'; npm.cmd run android:build:debug` passed。仍需用實體 Android 裝置或 emulator 匯入真實魯地圖 `.map` 做視覺與效能 QA。

### 2026-05-25 P2.1 Update

- 狀態變更：`P2 保存與分享整併` 完成第二階段 UI 簡化。
- 影響範圍：路線規劃 header 移除「保存到路線庫 / 打開路線庫」重複按鈕，只保留復原、重做、重新規劃、反向重規劃與清除等路線編輯操作。側欄入口更名為「我的最愛」，第一排改為 icon 操作：加到最愛（星星）、匯入路線、匯出（下載）；縮窄/加寬側欄移到「操作說明」第一排，並調整成加寬在前、縮窄在後。舊「已保存路線」modal 與長按拖曳刪除分支移除，由我的最愛 inline 載入/刪除取代。
- 契約確認：本輪沒有新增 durable key，也沒有改 `.melmap`、favorites、離線包或 GPX/KML 的資料格式；僅調整 DOM 位置、事件綁定與測試開啟路線庫的互動步驟。
- 驗證：`npm.cmd run build`、`npm.cmd run test:chunks`、`node test/run-playwright-with-preview.mjs test/smoke.spec.js`、`npm.cmd run test:import-export`、`npm.cmd run test:smoke`（63 passed）。注意：Playwright preview runner 不能並行跑多個入口，需單一 runner 順序執行。

### 2026-05-24 P2 Update

- 狀態變更：`P2 保存與分享整併` 完成第一階段；`P3-P5` 留在產品體驗整併主線。
- 影響範圍：側欄「檔案管理」改為「路線庫」，新增目前路線摘要、保存/匯入/保存與分享三個主操作、已保存/離線包/匯入選項分頁，並把我的最愛清單做成路線庫內的 inline 管理。匯出 modal 改名為「保存與分享」，GPX/KML 與 `.melmap` 文案改成使用情境導向。
- 契約確認：本輪沒有新增 durable key，也沒有改 `.melmap`、favorites、離線包或 GPX/KML 的資料格式；離線包匯入後會自動切到「離線包」分頁，原本 reset/import/export 測試流程保留。
- 驗證：`npm.cmd run build`、`npm.cmd run test:chunks`、`node test/run-playwright-with-preview.mjs test/smoke.spec.js`、`npm.cmd run test:import-export`、`npm.cmd run test:smoke`（63 passed）。視覺瀏覽器工具未暴露；直接 Playwright 截圖受 sandbox `EPERM` 阻擋，但自動化 GUI suite 通過。

### 2026-05-24 P1 Update

- 狀態變更：`P1 路線模式與配速活動整合` 完成；`P2-P5` 已加入產品體驗整併主線。
- 影響範圍：路線模式現在會同步預設配速活動，包含 walking→walking、hiking→hiking、cycling→cycling、driving→driving；保留配速活動 select 的手動覆寫。駕車活動下隱藏熱量/補給統計與體重、負重、疲勞、休息等不適用配速欄位。舊收藏若沒有 speedActivity，會依 routeMode 補預設活動。
- 驗證：`npm.cmd run test:numeric`、`npm.cmd run build`、`npm.cmd run test:chunks`、`node test/run-playwright-with-preview.mjs test/smoke.spec.js`、`npm.cmd run test:smoke`（63 passed）。
- 仍需追蹤：`P3 天氣中心整併`、`P4 航點顯示與批次操作整併`、`P5 搜尋工具輕量化`。

### 2026-05-20 R2/R3 Update

- 狀態變更：`R2 Android signing 與 internal testing artifact` 改為阻塞，因為本機沒有 upload keystore；`R3 商店與合規收斂` 保持待辦。
- 影響範圍：確認 `android/keystore.properties` 已被 `.gitignore` 忽略，`android/keystore.properties.example` 已存在；執行 release bundle 重建，產出 `android/app/build/outputs/bundle/release/app-release.aab`，大小約 8.2 MB。複查 CARTO、OpenTopoMap、OSMF、Esri provider terms 後，將 bundled public raster providers 的離線圖磚匯出改為 disabled-by-default，保留路線/狀態 `.melmap` 匯出與既有 tile pack 匯入。
- 阻塞原因：`android/keystore.properties` 與 `android/release-upload-key.jks` 不存在，`jarsigner` 驗證結果為 unsigned，因此目前 AAB 不是 Google Play upload-ready artifact。
- 驗證：`npm.cmd run android:bundle:release`（需設定 `JAVA_HOME=C:\Program Files\Android\Android Studio\jbr`）、`jarsigner -verify -verbose -certs android/app/build/outputs/bundle/release/app-release.aab`、`npm.cmd audit --omit=dev`（0 vulnerabilities）、`npm.cmd audit`（9 dev-tool vulnerabilities，主要在 `@capacitor/assets`/asset-generation tooling transitive dependencies）、`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`node test/run-playwright-with-preview.mjs test/import-export.spec.js`、`npm.cmd run test:gui`（62 passed）。Provider terms sources 已同步到 `doc/offline-tile-strategy.md`。

### 2026-05-20 A6 Update

- 狀態變更：`A6 Weather point generation extraction` 完成。
- 影響範圍：新增 `src/modules/weatherPointBuilder.js`，把 weather point 生成、interval 插點、回程/O-loop 合成、imported track cumDist 排序與 label 去重移出 `src/main.js`；`main.js` 保留 UI/app state adapter 與 `waypointCumDistM` 回寫。
- 契約確認：輸出欄位 shape 維持既有語意；round-trip return `_elapsedH` 仍相對旅程起點；imported track 強制單程並保留匯入 weather/windy 欄位；generated interval points 不帶 persistent weather/time 欄位。
- 驗證：`npm.cmd run test:weather-points`、`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`node test/run-playwright-with-preview.mjs test/weather-regression.spec.js test/import-export.spec.js`、`npm.cmd run test:gui`（62 passed）。

### 2026-05-20 A5 Update

- 狀態變更：`A5 Versioned caches` 完成。
- 影響範圍：`src/main.js` route metrics / pace computation cache 加入測試事件，確認 cache key 走 `routeVersion` + `waypointVersion` 與 `paceVersion` + `elevationVersion`；新增 `test/cache-versioning.spec.js` 覆蓋 cache hit、pace activity 失效與 route mode 失效。
- 驗證：`node test/run-playwright-with-preview.mjs test/cache-versioning.spec.js`、`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`npm.cmd run test:gui`（62 passed）。

### 2026-05-20 A4 Update

- 狀態變更：`A4 效能基線` 完成。
- 影響範圍：`test/long-route-performance.spec.js` 新增 sample KML baseline，量測 first waypoint visible、chart visible、import settled 與 export modal open；`package.json` 新增 `test:perf`。
- 目前基準：`test:perf` 輸出 sample KML 約 first waypoint 147ms、chart 289ms、import settled 309ms、export modal 470ms；完整 GUI run 中為 137ms、271ms、296ms、471ms。
- 驗證：`npm.cmd run test:perf`（3 passed）、`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`npm.cmd run test:gui`（61 passed）。

### 2026-05-20 A3 Update

- 狀態變更：`A3 回歸測試補強` 完成。
- 影響範圍：新增 `test/weather-regression.spec.js`，覆蓋 round-trip/per-segment return timing、O-loop return-to-start column 與 generated interval persistence；補強 `test/import-export.spec.js` 的 imported-track weather column 順序；補強 `test/smoke.spec.js` 的 dynamic DOM 翻譯覆蓋。
- 驗證：`node test/run-playwright-with-preview.mjs test/weather-regression.spec.js`、`node test/run-playwright-with-preview.mjs test/smoke.spec.js`、`node test/run-playwright-with-preview.mjs test/import-export.spec.js`、`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`npm.cmd run test:gui`（60 passed）。

### 2026-05-20 A2 Update

- 狀態變更：`A2 GUI/Playwright 測試可靠度整理` 完成。
- 影響範圍：`package.json` GUI 測試 scripts、`test/helpers/consoleErrors.js`、`smoke`/`import-export`/`mobile` console error collector、`smoke` 部分真實 click、`layer-toggle` route-overlap helper。
- 驗證：`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`npm.cmd run test:layer-toggle`（31 passed）、`npm.cmd run test:gui`（57 passed，含 4 層重疊路徑護欄）。
- 仍需追蹤：`#btn-clear-route` 與 `#btn-export-gpx` 在匯入後仍會落在 viewport 外，測試保留 DOM click fallback；若要完全還原 Playwright actionability，需要後續 UI/layout 修正。

### 2026-05-20 A1 Update

- 狀態變更：`A1 配速 placeholder 格式化集中化` 完成。
- 影響範圍：`src/main.js` 配速 placeholder/constraint helper、活動切換時的 placeholder 更新路徑、`test/smoke.spec.js` 回歸測試。
- 驗證：`npm.cmd run build`、`npm.cmd run test:numeric`、`npm.cmd run test:chunks`、`npm.cmd run test:smoke`（57 passed，含 4 層重疊路徑護欄）。
- 仍需追蹤：下一步回到 `A2 GUI/Playwright 測試可靠度整理`。

- Android native bridge QA 與 iOS validation 合併為 `R1 Native device validation`。
- Upload keystore、release AAB 與 internal testing upload 合併為 `R2 Android signing 與 internal testing artifact`。
- Privacy URL、store forms、native screenshots、offline provider terms 與 audit review 合併為 `R3 商店與合規收斂`。
- GUI 啟動腳本、smoke 錯誤判讀、layer-toggle helper 與 Playwright click actionability 合併為 `A2 GUI/Playwright 測試可靠度整理`。
- Numeric regression 與 i18n dynamic DOM coverage 合併為 `A3 回歸測試補強`。
- Versioned caches 與 weather point extraction 保持分開，因為前者是 cache key/效能整理，後者會碰到天氣點資料流與排序語意。

## 驗證門檻

每輪一般修改至少跑：

```powershell
npm.cmd run test:numeric
npm.cmd run test:chunks
npm.cmd run build
```

涉及 UI、匯入匯出、native 或發布時加跑：

```powershell
npm.cmd run test:smoke
npm.cmd run test:import-export
npm.cmd run test:mobile
npm.cmd run test:native-config
npm.cmd run build:web
npm.cmd run build:app
```

Android build 或 release 檢查依需求加跑：

```powershell
npm.cmd run android:build:debug
npm.cmd run android:bundle:debug
npm.cmd run android:bundle:release
```

GUI 驗證至少要保留：

- 完整 Playwright GUI suite 通過。
- `long-pressing a route overlap with four stacked legs cycles every visible layer` 通過。
- 長按切換後 waypoint 數量不變、路徑頂層顏色逐層切換、循環後回到初始層級。

## 來源文件索引

| 文件 | 角色 | 控管規則 |
| --- | --- | --- |
| `TODO.md` | 單一主控文件 | 只在這裡追蹤狀態、優先序、阻塞與下一步。 |
| `doc/shape-route-algorithm-improvement-plan.md` | 繪圖轉地圖軌跡演算法優化計畫（最高優先） | 保留 S0–S2 技術設計與驗證基準；執行狀態同步到本文件。 |
| `doc/refactor-roadmap.md` | 後續 refactor 詳細方案 | 保留設計細節；實際狀態同步到本文件。 |
| `doc/pre-app-optimization-progress.md` | App 化前置工作的歷史紀錄 | 不再作為 active tracker；剩餘工作同步到本文件。 |
| `doc/app-deployment-plan.md` | App 部署策略與驗收背景 | 保留策略；上架實際進度同步到本文件。 |
| `doc/native-app-qa.md` | native bridge 執行清單 | QA 執行細節在此；阻塞與完成狀態同步到本文件。 |
| `doc/offline-tile-strategy.md` | 離線圖磚技術與授權邊界 | 條款複查與 release blocker 同步到本文件。 |
| `doc/privacy-data-flow.md` | 隱私資料流盤點 | 新外部服務、analytics、crash reporting、持久資料都要更新。 |
| `doc/app-store-disclosure-draft.md` | 商店隱私揭露草稿 | live forms 核對結果同步到本文件。 |
| `doc/store-listing-draft.md` | 商店文案、素材與截圖草稿 | 截圖與送審 checklist 狀態同步到本文件。 |
| `doc/state-contract.md` | durable state 與 `.melmap` allow-list 契約 | 新 key、新 reset/import 行為必須同步更新。 |
| `doc/Windy_API.md` | Windy URL 格式筆記 | 只作技術參考，不追蹤進度。 |

## 更新模板

新增或完成項目時，把紀錄集中寫在本文件對應區塊：

```markdown
### YYYY-MM-DD Update

- 狀態變更：
- 影響範圍：
- 驗證：
- 仍需追蹤：
```
