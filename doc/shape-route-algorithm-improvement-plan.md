# 繪圖轉地圖軌跡演算法優化計畫

Last updated: 2026-12-26

本文件定義 Mapping Elf 繪圖轉地圖軌跡（GPS Art / Shape Route）演算法管線的審查發現與分階段改善方案。進度、優先序與阻塞狀態統一由 [TODO.md](../TODO.md) 控管，本計畫列為當前**最高優先**工作主線。

## 一、背景與現行流程摘要

現行繪圖轉地圖軌跡管線橫跨以下模組：

1. **前處理（`src/main.js`、`src/modules/shapeRoutePlanner.js`）**
   - `shapeAllPoints()`（`src/main.js:5789`）將多筆畫直接 `flat()`。
   - `strokeToLatLngRing()`（`src/modules/shapeRoutePlanner.js:82`）將筆畫等弧長重採樣為 96 點、翻轉 Y 軸、縮放至目標距離並平移使最近頂點對齊 `anchor`。
2. **路網建構（`src/modules/gpsArtOptimizer.js`）**
   - `RoadNetworkGraph.fromOsm()`（`L1224`）向 Overpass 抓取 bbox 道路，經 `populateFromOverpassData()` 解析、無向圖最大連通分量裁剪（`pruneToMainComponent`）、25m 邊細分（`densifyEdges`）、2-Core 死巷標記（`markDeadEndNodes`）及建立 KD-Tree。
3. **粗篩起點／方位（`src/main.js`、`src/modules/shapeRoutePlanner.js`）**
   - `generateShapeRoute()`（`L6724`）以舊版 10 航點 `GPSArtOptimizer.matchAndRoute()` 粗篩旋轉候選角（前 3 名），無固定起點時呼叫 `findOptimalViewportAnchor()` 搜尋視口候選起點。
4. **主求解器（`src/modules/shapeLayeredSolver.js`、`src/main.js`）**
   - `runLayeredShapePipeline()`（`src/main.js:6317`）最多重試 3 次環縮放，內層 `solveShapeRoute()` 建構積圖 $G' = G_{\text{road}} \times \{0..K\}$，以二分法調整 $\lambda \in [-0.85, 12]$ 逼近目標距離。
5. **降級管線（`src/main.js`）**
   - 主求解器無解時退回 `runHighFidelityShapePipeline()`（`L6456`）：航點吸附 → 距離校正 → `planRefinementTs()` 偏差插點 → `planSpurRetraction()` 折返修剪。
6. **未接線遺留模組**
   - `src/modules/shapeRouteMatcher.js`（HMM `/match/v1` + Fréchet）與 `GPSArtOptimizer.optimize()`（Differential Evolution）目前未進入主流程。

## 二、分階段改善計畫

### S0：P0 立即性修復（執行期錯誤與路網拓撲正確性）

目標：消除執行期例外、修復視口候選傳遞，並確保交叉口與有向路網的拓撲正確性。

1. **修復 `src/main.js` `generateShapeRoute()` 變數與作用域錯誤**
   - 將 `recentWp`（`L6972`、`L6990`、`L7035`、`L7070`、`L7075`）全數更正為既有變數 `targetWp`（宣告於 `L6781`），消除 `ReferenceError`。
   - 將 `optRes`（原宣告於 `else` 區塊 `L6886`）提升至外層宣告 `let optRes = null;`，使 `rankedCandidates` 能實際傳入 `initialCandidates`。
2. **消除交叉口節點屬性互相覆寫（`src/modules/gpsArtOptimizer.js`）**
   - `populateFromOverpassData()`（`L1163-L1169`）不再將單一 way 的 `highway`、`isExpressway`、`isElevated`、`hasExplicitFoot` 等屬性直接覆寫於共享節點。
   - 改於建邊階段嚴格按 `mode` 過濾 way，節點僅採安全／可通行聯集或改以邊屬性進行模式判定，避免解析順序影響平面與高架／主幹道交會點的連通性。
3. **有向交通模式改用強連通分量裁剪與進出度檢查（`src/modules/gpsArtOptimizer.js`）**
   - `pruneToMainComponent()`（`L431`）與 `markDeadEndNodes()`（`L578`）針對有向交通模式（`bike` / `motorcycle` / `car`）改採 Tarjan 強連通分量 (SCC) 保留包含（或最接近）起點的最大 SCC，並以有向進出度判定死巷／單向陷阱，避免 `(start, K)` 閉合失敗。

### S1：P1 核心演算法升級（貼合度、防折返、收斂效率）

目標：消除負 $\lambda$ 蛇行湊里程、降低計算量、提升複雜形狀與稀疏／單向路網的貼合度。

1. **解耦 Scale 與 $\lambda$（`src/modules/shapeLayeredSolver.js`、`src/main.js`）**
   - 將 `lambdaMin` 調升至 `0`、`lambdaMax` 收斂至 `3.0`，禁止負 $\lambda$ 使邊長成本趨近 0 而導致走廊內蛇行湊里程。
   - 內層二分次數降為 3–4 次或僅作微調；外層 `runLayeredShapePipeline()` 改用割線法（Secant Method）依繞道係數 $\eta = L_{\text{actual}} / P_{\text{ring}}$ 縮放 `scaled` 控管里程，目標將總 Dijkstra 次數大幅縮減並維持 $\pm 3\%$ 里程精度。
2. **分層求解器結構強化（`src/modules/shapeLayeredSolver.js`）**
   - **Top-K 多起點**：`pickStartNode()` 改回傳距離 `anchorXY` 最近的 Top-K（5 個）可閉合核心節點依序嘗試，避免單一起點位於單向出口或河岸錯誤一側即放寬整條走廊。
   - **曲率自適應 Bucket 與街廓感知半徑**：結合 RDP 轉折點與最大段長分配 bucket（轉角密、長直段疏）；初始 `corridorR` 下限改依路網邊長中位數設定（如 `max(bucketLen * 0.9, medianEdgeLen * 1.2)`），減少小圖形（1–2 km）首輪必敗重試。
   - **防跨 Bucket 180° 折返與誤差精準化**：Dijkstra 鬆弛檢查 `field.stateNode[prev[s]] === nj`（原路立即退回施加高額懲罰）；邊偏差改採端點 + 中點三點加權 `(devU + 2 * devMid + devV) / 4`；跨 bucket 方向懲罰改用區間弦向量 `fieldPts[k] -> fieldPts[kp]`。
3. **統一粗篩引擎與相位搜尋（`src/main.js`、`src/modules/shapeRoutePlanner.js`）**
   - 旋轉角與視口起點粗篩改用低解析度分層求解（`K = 24`、單一 $\lambda = 0.5$、無二分），取代舊版 10 航點 `matchAndRoute()`，使粗篩評分與主求解器一致且對單點吸附失敗具容錯力。
   - 固定起點模式將 `startFraction`（例如 4 個主要曲率點或 4 等分相位）納入粗篩組合，讓圖形可自動朝路網密集側展開。
4. **多筆畫過渡段降權（`src/main.js`、`src/modules/shapeLayeredSolver.js`）**
   - 保留 `shapeStrokes` 筆畫邊界索引，在 `buildLayeredField()` 中將筆畫間的虛線連接段標記為 `isConnector = true`，求解時將其 `weightShape` 與 `weightDir` 降權至 `0.15x`，避免強迫路網擬合不存在的空氣連接線。
5. **統一幾何相似度指標（`src/modules/shapeRoutePlanner.js`）**
   - 將 `shapeSimilarity()` 由頂點對頂點改為點對線段（point-to-segment）雙向 Chamfer + RMS，與 `ringRouteDeviation()` 共用同一套投影與距離函式，消除長直段頂點稀疏時的系統偏差。

### S2：P2 效能與架構債務清理

目標：避免主執行緒卡頓、提升圖資快取複用率並移除無效遺留程式碼。

1. **Web Worker 化**
   - 將 `RoadNetworkGraph` 索引建構、粗篩與 `solveShapeRoute()` 移入專用 Web Worker，透過 `postMessage` 回報進度，支援使用者取消時即時終止運算，釋放瀏覽器與 Capacitor 行動端主執行緒。
2. **空間包含式圖資快取（`src/modules/gpsArtOptimizer.js`）**
   - 將 `_osmGraphCache` 改存 `{ bounds, mode, graph }`，新查詢 bbox 若完全落於既有快取範圍內且 `mode` 相符即直接複用，減少微調距離與「繼續迭代」時的 Overpass 重抓。
3. **清理未接線遺留程式碼**
   - 盤點確認測試與外部相依後，移除未進入主流程的 `src/modules/shapeRouteMatcher.js`、`GPSArtOptimizer.optimize()`（DE），以及 `src/main.js` 中未使用的 `currentConstraints` 建構。

## 三、驗證基準

各階段完成後依影響範圍執行下列驗證：

```powershell
# 核心演算法單元測試
node test/shape-layered-solver.test.mjs
node test/shape-route-matcher.test.mjs

# 繪圖板與路線貼合度 Playwright E2E 測試
node test/run-playwright-with-preview.mjs test/shape-route-fidelity.spec.js
node test/run-playwright-with-preview.mjs test/shape-route-tool.spec.js

# 專案基礎回歸與建置門檻
npm.cmd run test:numeric
npm.cmd run test:chunks
npm.cmd run build
```

> 註：S2 移除 `src/modules/shapeRouteMatcher.js` 時，須同步處理 `test/shape-route-matcher.test.mjs` 的對應去留。
