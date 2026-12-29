# Mapping Elf 專案控管中心

Last updated: 2026-12-29

本文件為 Mapping Elf 唯一的**未完待辦與發布門檻**控管入口。已完成項目的詳細變更歷史由 Git log 保存，不再堆疊於本文件。

## 管理規則

- 只追蹤「未完成／阻塞中」的工作包；完成即移出看板。
- 高風險區：路徑／航點層級切換、天氣時間欄位、`.melmap` 相容性、`localStorage` key、離線圖磚與 App native bridge。
- 修改資料格式、隱私資料流、外部 API 或 durable state 時，同步更新對應真相源（見底部索引）。

## 待辦與發布門檻

### 發布門檻主線（外部裝置／商店作業）

| 序 | 狀態 | 工作包 | 未完成項目與完成條件 | 細節來源 |
| --- | --- | --- | --- | --- |
| R1 | 阻塞（缺實機／Mac） | Native 實機驗證 | 1. Android 實機或可用模擬器跑完 `doc/native-app-qa.md`（含真實魯地圖 `.map`、`.zip` 主題與 `.rd5` 飛航模式離線算路）。<br>2. iOS 於 Mac/Xcode 編譯並驗證 `OfflineMapsPlugin.swift`、safe area、檔案匯入匯出、外部連結與 TestFlight readiness。 | `doc/native-app-qa.md` |
| R2 | 阻塞（缺金鑰） | Android 正式簽章與內測上傳 | 配置 `.gitignore` 忽略之 `android/keystore.properties` 與 upload keystore，重建已簽章 `app-release.aab`（`npm run android:bundle:release`）並上傳 Google Play internal testing。 | `doc/app-deployment-plan.md` |
| R3 | 待辦（上架前） | 商店與合規收斂 | 1. 確認 GitHub Pages `privacy.html` 公開 URL 可正常開啟。<br>2. 補齊原生實機截圖並核對 Google Play Data safety / Apple App Privacy 線上表單。<br>3. 決策 dev-tool `@capacitor/assets` 剩餘 11 項 `npm audit` 警示（runtime `--omit=dev` 已為 0 漏洞）。 | `doc/privacy-data-flow.md`、`doc/app-store-disclosure-draft.md`、`doc/store-listing-draft.md` |

### 工程與體驗優化主線（2026-12-29 Review 後排程）

| 序 | 狀態 | 工作包 | 目標與範圍 |
| --- | --- | --- | --- |
| O1 | 進行中 | 記憶文件與 SKILL 瘦身 | 已精簡 `CLAUDE.md` 與 `TODO.md`；待於本機刪除 6 個過期 SKILL 與 5 份已完成歷史計畫文件。 |
| O2 | 進行中 | 測試流程並行加速與整併 | Wave 1：並行 `scripts/run-unit-tests.mjs`＋Playwright 多 worker；Wave 2：新增 `test/helpers/fixtures.mjs`、`test/app-store.test.mjs`，將 5 份集水區 spec 整併為 `test/catchment.spec.js`（19 案例全數保留）；待驗證後移除 5 份舊檔並繼續整併其餘 spec。 |
| O3 | 進行中 | 架構模組化與演算法優化 | Wave 1：修復 `main.js:73` `platform` 遮蔽 Bug 並收斂重複 Haversine；Wave 2：將 `gpsArtOptimizer.js` `KDTree2D` 升級為零配置 Flat TypedArray + 3-way quickSelect（O(N log N)）、建立 `src/app/appStore.js`；後續抽出主要 controller 並懶載 `star/*`。 |
| O4 | 進行中 | UI 美感重設與操作精簡 | Wave 1：升級暗色主題色彩 token 與語義 `--z-*`；Wave 2：抽出 `src/styles/tokens.css`、清除匯出／匯入 modal 內聯 style 與 `!important`；後續整併重複搜尋列、側欄改為 3 分頁（規劃／顯示／檔案）、繪圖板進階設定摺疊。 |

## 驗證門檻

一般修改必跑：

```powershell
npm.cmd run test:fast
npm.cmd run build:web
```

涉及 UI、匯入匯出、native 或發布時加跑：

```powershell
npm.cmd run test:e2e:smoke
npm.cmd run test:smoke
npm.cmd run test:native-config
npm.cmd run build:app
```

GUI 必保護欄：`long-pressing a route overlap with four stacked legs cycles every visible layer`（`layer-toggle.spec.js`）不可刪減。

## 來源文件索引

| 文件 | 角色 |
| --- | --- |
| `CLAUDE.md` | 專案宏觀原則、歷史地雷（INC）、工作流指令 |
| `doc/state-contract.md`、`src/modules/stateKeys.js` | durable state 與 `.melmap` allow-list 真相源 |
| `doc/offline-tile-strategy.md` | 離線圖磚技術與圖資授權條款邊界 |
| `doc/Windy_API.md` | Windy URL 格式技術備忘 |
| `doc/native-app-qa.md`、`doc/app-deployment-plan.md` | Native QA 清單與 App 部署策略 |
| `doc/privacy-data-flow.md`、`doc/app-store-disclosure-draft.md`、`doc/store-listing-draft.md` | 隱私資料流與雙平台商店送審草稿 |
