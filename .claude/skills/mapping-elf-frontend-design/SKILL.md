# Mapping Elf Frontend Design

## Description
Guidelines for maintaining the UI, CSS patterns, and responsive behaviors in Mapping Elf.

## Core Rules

1. **Responsive Web Design (RWD)**
   - Prioritize Mobile-First design. Ensure all functional panels (Weather Table, Export Modal, Pace Settings) work seamlessly on small screens (e.g. 320px - 480px width) in both portrait and landscape orientation.
   - Use CSS Media Queries rather than JS width checks where possible.

2. **Z-Index Layering**
   - Leaflet map layers often conflict with UI modals. Ensure Modals have a high `z-index` (e.g., `1000`+) and the overlay backdrop correctly blocks map interactions.
   - Known trap (CLAUDE.md INC-325): the 3D viewer's `canvas-wrap` needs `z-index:1` to keep the loading overlay below toolbar dropdowns. Any overlay/dropdown style change must verify both stacking contexts.
   - The 2D map enters 3D from the 環狀功能選單 (`#btn-view-3d` is the 6th `.radial-btn`), and the full-screen 3D viewer leaves via its toolbar back button (`#tv-back-btn`), `Escape`, or the native back button (`closeTerrainTopLayerOrExit()` dismisses open 3D popovers first). On narrow/landscape phones the viewer hides `.tv-title .app-logo` so `#tv-back-btn` fits beside `.tv-toolbar-actions`, and `.tv-export-menu` must stay above canvas overlays. Guarded by `test/panel-overlay-bounds.spec.js`.
   - The 環狀功能選單 is the single home for map features: add one `.radial-menu-item`, re-space **every** `--angle` to `360/n` and give the new item its own `--radial-item-color` plus a matching dot in `#btn-features-menu`'s glyph. Guarded by `test/features-radial-menu.spec.js`.

5. **Floating panels vs. the bottom panel**
   - Panels anchored off `--bottom-panel-height` (set by the 分割線 drag) must clamp against the viewport, or dragging the divider up pushes them — and their close button — off the top of the screen. `.measure-panel` pairs a `--mp-bottom` clamp with a matching `max-height` and pins its head `position:sticky`; phones drop the anchor entirely and overlay `#bottom-panel` (z:620 > z:200).
   - **Two vars, two jobs.** `--bottom-panel-height` is the panel's real height (map container, trash zone). Floating UI that must stay reachable — `.map-action-btns`, `.measure-panel`, the 環狀選單 centre — anchors off `--bottom-panel-offset` instead: the same height capped to leave `BOTTOM_PANEL_CLEARANCE` (300px, `main.js`) under the toolbar. `updateMapCenterVariables()` clamps `--map-center-y` into that same band, so a centred panel can never hang above the toolbar. Guarded by `test/panel-overlay-bounds.spec.js` + `test/bottom-panel-collapse.spec.js`.
   - **≥769px the bottom panel tiles with the 設置面板** (`body:has(#side-panel.open) #bottom-panel { right: var(--panel-width) }`) and `.side-panel` keeps `bottom: 0`. Never give the side panel back its `bottom: var(--bottom-panel-height)`: with both full-height-and-full-width, the side panel's sticky header lands on the 分割線 (z:950 vs 200) and swallows the dbl-click that reopens the panel. Phones are exempt — there the side panel is a full-screen sheet.
   - **Collapsed panel** = `.bottom-panel.bp-collapsed`, the grab bar alone (drag past the 56px floor, or the divider's dbl-click cycle 預設 → 全展開 → 全收起 → 預設, both in `initWeatherControls`). Its `display:none` rule must stay **after** the `bp-mode-*` rules — same specificity, so the later one wins. `#route-summary-bar` carries `flex-shrink: 0` on purpose: it is a flex item in elevation mode, and squashing it made the panel's default height depend on its current height.

3. **Styling Map Elements**
   - Markers (`custom-waypoint-icon`, `wp-weather-badge`) use HTML and CSS classes injected into Leaflet `L.divIcon`. Edit their styles in the main CSS file. Do not use default Leaflet images.
   - Keep interactions dynamic: Use modern aesthetics, smooth transitions, and responsive feedback for UI components to give a premium feel.

4. **DOM Updates**
   - Avoid aggressive re-rendering. Update only necessary nodes to prevent map flickering.

6. **Transient overlays and invisible hit areas**
   - Anything that appears over the UI without being asked for — toasts (`.notification`), the busy progress card (`.app-busy-overlay`) — must be `pointer-events: none` unless it owns a control. A toast had `pointer-events: all` with nothing clickable inside it and spent 3.5 s eating taps aimed at the panel rows, the map and (on landscape phones) a feature panel's action row. Only the progress card's own 暫停/停止 buttons may re-enable it, on those buttons.
   - Toasts anchor off `min(var(--bottom-panel-height), 45dvh)` so they stack **above** `#bottom-panel` instead of over its lowest rows; the `min()` keeps them on screen when the panel is 全展開 or the device is a landscape phone.
   - Watch invisible grab areas. `.bp-resize-handle::before` stretches the 分割線 12px in each direction, which reached **into** the panel and stole the top ~7px of the 檢視切換 pill (`.bp-view-toggle`) — a tap there started a resize drag instead of switching views. The pill wins with `z-index: 11` (handle is 10) rather than by shrinking the grab area. Any new control parked on the divider row needs the same treatment.
   - Guarded by `test/device-interaction-audit.spec.js`: for five device classes (360×640 up to 1440×900, portrait and landscape) it opens every 環狀選單 tool and hit-tests the close X, 功能選單 and 分割線 against the 設置面板, a 全展開 panel, a 全收起 panel and a live toast. Hit-test (`document.elementFromPoint`) rather than compare boxes — overlap is normal here and z-index decides; what is never acceptable is a control that cannot take the tap.
   - Test trap: `.side-panel` slides for ~0.3 s after `.open` flips, and a GPX import re-opens it via `openRouteLibrary()`. Measuring or clicking inside that window hits a half-on-screen panel and looks exactly like a stacking bug; wait for the class **and** the settled rect.

7. **The progress readout is one component, in three sizes**
   - **One producer.** Every long-running action raises a task through `beginRouteWeatherBusyTask({ title, detail, progress, lockScope })` and ends it in a `finally`. Never build a second widget; `grep beginRouteWeatherBusyTask` is the inventory of what reports progress. Two hosts render it: the `.app-busy-overlay` card on the map and the `.tv-loading-overlay` card inside the 3D viewer (`handleTerrainLoadState`), both built from the shared `.progress-card` anatomy — spinner / title / detail / determinate bar / percent. `.progress-inline` (spinner + label) is the third size, for a load filling a slot already on screen (`.ct-loading`, `.search-result-loading`).
   - **Translate at the DOM, not at the call site.** `updateRouteWeatherBusyOverlay` and `handleTerrainLoadState` run every title/detail through `translatePhrase`, which passes an unknown string through untouched — so a call site may pass raw zh-TW or pre-translated text and both land localised. Counter details (`取得地名 3/12`) work because `translatePattern` has a generic `"<label> n/m"` rule: a new counter needs only its label added to `PHRASES`, not a regex. A spec that pins the readout's text must set `mappingElf_language` or match both wordings — the test browser's locale is **en**.
   - **Device shapes.** Desktop/tablet-landscape get the floating pill (inset, rounded, `left: 62px` to clear the Leaflet zoom stack). Both phone orientations get an edge-to-edge strip docked under the toolbar, bar as a rail on its bottom edge — the media query is a comma list (`max-width: 768px, (max-height: 500px) and (orientation: landscape)`) because a phone in landscape is **wider** than 768px. The strip claims that top band, so `body.route-weather-progress-busy` slides its occupants clear: `#map .leaflet-top` (overlay z:10020 > viewer z:10000). Touch sizes come from `@media (pointer: coarse)`; the X-cancel grows its hit area with a pseudo-element because its box is centred inside a 26px spinner ring.
   - **`centerBrand` is for the cold start only.** The 256px logo splash (`has-center-brand`) belongs to the first route plan of a session; a re-plan while the user keeps placing waypoints takes the compact readout. The overlay is `pointer-events: none`, so the splash never actually blocked a click — it just made every single tap look like a full-screen load.
   - **Scope the card's own `.loading-bar`.** `#route-weather-busy-brand`'s hidden reserve block holds a second `.loading-bar`, so phone/positional rules must say `.loading-content .loading-bar` — the same reason `updateRouteWeatherBusyOverlay` scopes its `barEl` query.
   - Guarded by `test/progress-readout.spec.js` (anatomy + device shape + band reachability + lock contract + localisation).
