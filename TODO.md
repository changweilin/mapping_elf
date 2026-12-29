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
| R3 | 待辦（上架前） | 商店與合規收斂 | 1. GitHub Pages `privacy.html` 已驗證 HTTP 200 且本機已補齊開發者（`CHANG WEI-LIN`）、聯絡信箱、具體圖磚供應商與英文摘要；待推送部署後覆核線上頁。<br>2. Google Play Data safety / Apple App Privacy 草稿已完成規範核對與修正（移除本機資料過度揭露、補列 `In-app search history`、驗證全 HTTPS 與無 `AD_ID`）；待實機補齊截圖並填入雙平台線上表單。<br>3. 已決議採方案 A（移除 `@capacitor/assets` devDependency，改於更換品牌素材時執行 `npx @capacitor/assets@4.0.0 generate`）；待本機執行 `npm.cmd uninstall @capacitor/assets` 更新 lockfile 並驗證 `npm.cmd audit` 歸零。 | `doc/privacy-data-flow.md`、`doc/app-store-disclosure-draft.md`、`doc/store-listing-draft.md` |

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
