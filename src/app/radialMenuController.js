/**
 * Radial Features Menu & floating feature-panel layout controller.
 * Extracted from src/main.js; accesses shared app state/callbacks through ctx.
 */

const BOTTOM_PANEL_CLEARANCE = 300;

export function createRadialMenuController(ctx) {
  const radialOverlay = document.getElementById('radial-menu-overlay');
  const radialContainer = document.getElementById('radial-menu-container');
  const btnFeaturesMenu = document.getElementById('btn-features-menu');
  const btnRadialCenter = document.getElementById('btn-radial-center');
  const radialBackdrop = document.getElementById('radial-menu-backdrop');

  function isRadialMenuOpen() {
    return radialOverlay?.classList.contains('open') || false;
  }

  function hasActiveFeaturePanel() {
    const mp = document.getElementById('measure-panel');
    const sp = document.getElementById('shape-panel');
    const stp = document.getElementById('star-panel');
    const wp = document.getElementById('weather-panel');
    const cp = document.getElementById('catchment-panel');
    return (!mp?.classList.contains('hidden')) ||
      (!sp?.classList.contains('hidden')) ||
      (!stp?.classList.contains('hidden')) ||
      (!wp?.classList.contains('hidden')) ||
      (!cp?.classList.contains('hidden'));
  }

  function closeAllFeaturePanels() {
    if (!document.getElementById('measure-panel')?.classList.contains('hidden')) {
      ctx.setMeasureActive?.(false);
    }
    if (!document.getElementById('shape-panel')?.classList.contains('hidden')) {
      ctx.setShapeActive?.(false);
    }
    if (!document.getElementById('star-panel')?.classList.contains('hidden')) {
      ctx.setStarActive?.(false);
    }
    if (!document.getElementById('weather-panel')?.classList.contains('hidden')) {
      ctx.setWeatherPanelActive?.(false);
    }
    if (!document.getElementById('catchment-panel')?.classList.contains('hidden')) {
      ctx.setCatchmentPanelActive?.(false);
    }
  }

  // Floating UI (map action buttons, centred 功能面板, 環狀選單) yields to the bottom
  // panel through --bottom-panel-offset instead of its real height: a fully
  // expanded panel would otherwise shove them off the top of the screen. The panel
  // paints below them (z:200), so overlapping it is the safe failure mode.
  function bottomPanelLayoutOffset(panelH) {
    const toolbarH = document.querySelector('.toolbar')?.offsetHeight || 0;
    const clearance = window.innerHeight >= 600 ? 360 : BOTTOM_PANEL_CLEARANCE;
    return Math.max(0, Math.min(panelH, window.innerHeight - toolbarH - clearance));
  }

  function updateMapCenterVariables() {
    const mapEl = document.getElementById('map');
    if (!mapEl) return;
    const rect = mapEl.getBoundingClientRect();
    let cx = Math.round(rect.left + rect.width / 2);
    let cy = Math.round(rect.top + rect.height / 2);

    const mapManager = ctx.mapManager;
    const selectedWp = mapManager?.getSelectedWaypoint?.();
    if (selectedWp && mapManager.map) {
      try {
        const pt = mapManager.map.latLngToContainerPoint(selectedWp);
        if (pt && pt.x >= 0 && pt.x <= rect.width && pt.y >= 0 && pt.y <= rect.height) {
          cx = Math.round(rect.left + pt.x);
          cy = Math.round(rect.top + pt.y);
        }
      } catch (_) { }
    }

    // Keep the centre inside the band the floating panels may centre in. With the
    // 分割線 dragged near the toolbar the map rect is a sliver, and a panel centred
    // on it hangs off the top of the screen, close X included.
    const toolbarH = document.querySelector('.toolbar')?.offsetHeight || 0;
    const panelH = document.getElementById('bottom-panel')?.offsetHeight || 0;
    const bandBottom = Math.max(toolbarH + 2, window.innerHeight - bottomPanelLayoutOffset(panelH));
    // Half of the tallest panel that has to fit, or half the band when it is
    // shorter than that — in a cramped band the centre is the only safe spot.
    const half = Math.min(200, (bandBottom - toolbarH) / 2);
    cy = Math.round(Math.min(Math.max(cy, toolbarH + half), bandBottom - half));

    document.documentElement.style.setProperty('--map-center-x', `${cx}px`);
    document.documentElement.style.setProperty('--map-center-y', `${cy}px`);
    if (radialContainer) {
      radialContainer.style.setProperty('--radial-center-x', `${cx}px`);
      radialContainer.style.setProperty('--radial-center-y', `${cy}px`);
    }
  }

  function updateRadialMenuPosition() {
    updateMapCenterVariables();
  }

  function openRadialMenu() {
    if (!radialOverlay) return;
    updateRadialMenuPosition();
    radialOverlay.classList.remove('hidden');
    void radialOverlay.offsetWidth;
    radialOverlay.classList.add('open');
    document.body.classList.add('radial-menu-active');
    radialOverlay.setAttribute('aria-hidden', 'false');
    btnFeaturesMenu?.setAttribute('aria-expanded', 'true');
  }

  function closeRadialMenu() {
    if (!radialOverlay) return;
    radialOverlay.classList.remove('open');
    document.body.classList.remove('radial-menu-active');
    radialOverlay.setAttribute('aria-hidden', 'true');
    btnFeaturesMenu?.setAttribute('aria-expanded', 'false');
  }

  function toggleRadialMenu() {
    if (isRadialMenuOpen()) {
      closeRadialMenu();
      return;
    }
    if (hasActiveFeaturePanel()) {
      closeAllFeaturePanels();
      return;
    }
    openRadialMenu();
  }

  function syncFeaturesMenuState() {
    const isAnyActive = hasActiveFeaturePanel();
    btnFeaturesMenu?.setAttribute('aria-pressed', String(isAnyActive));
    btnFeaturesMenu?.classList.toggle('has-active-feature', isAnyActive);
    document.body.classList.toggle('feature-panel-active', isAnyActive);
  }

  btnFeaturesMenu?.addEventListener('click', toggleRadialMenu);
  btnRadialCenter?.addEventListener('click', closeRadialMenu);
  radialBackdrop?.addEventListener('click', closeRadialMenu);

  window.addEventListener('resize', () => {
    updateMapCenterVariables();
    ctx.onWindowResize?.();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!e.defaultPrevented && ctx.closeTerrainTopLayerOrExit?.()) {
        return;
      }
      if (isRadialMenuOpen()) {
        closeRadialMenu();
      } else if (hasActiveFeaturePanel()) {
        closeAllFeaturePanels();
      } else if (ctx.isMapSearchBarOpen?.()) {
        ctx.closeMapSearchBar?.();
      }
    }
  });

  return {
    isRadialMenuOpen,
    hasActiveFeaturePanel,
    closeAllFeaturePanels,
    bottomPanelLayoutOffset,
    updateMapCenterVariables,
    updateRadialMenuPosition,
    openRadialMenu,
    closeRadialMenu,
    toggleRadialMenu,
    syncFeaturesMenuState,
  };
}
