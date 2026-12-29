/**
 * Mapping Elf — Waypoint Drag Assist
 *
 * Enhances map waypoint dragging (mouse & touch) with:
 * 1. Bottom translucent reorder dock (Move Up / Move Down + remaining waypoints
 *    to insert at, with left/right edge drag-scrolling when overflowing).
 * 2. High-overlap map waypoint swap (dragging onto another waypoint swaps order).
 * 3. Mouse right-click drag cancellation with context-menu suppression.
 */
import { interpolateRouteColor } from './utils.js';
import { translatePhrase } from './i18n.js';
import { platform } from '../platform/index.js';

const SWAP_OVERLAP_THRESHOLD_PX = 24;
const DOCK_SCROLL_EDGE_PX = 38;
const DOCK_SCROLL_SPEED_PX = 8;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class WaypointDragAssist {
  constructor(mapManager) {
    this.mapManager = mapManager;
    this.dockEl = null;
    this._dragMarker = null;
    this._dragIdx = -1;
    this._swapTargets = null;
    this._swapPinOffset = { x: 0, y: -18 };
    this._activeSwapTargetIdx = -1;
    this._scrollRaf = null;
    this._scrollDir = 0;
    this._lastReorderAction = null;
    this._suppressContextMenuTimer = null;
    this._suppressContextMenuHandler = null;
  }

  ensureReorderDock() {
    if (this.dockEl) return this.dockEl;
    const el = document.createElement('div');
    el.className = 'waypoint-reorder-dock hidden';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="waypoint-reorder-actions">' +
      '  <div class="waypoint-reorder-chip waypoint-reorder-move" data-reorder-action="up">' +
      '    <span class="waypoint-reorder-arrow" aria-hidden="true">↑</span>' +
      '    <span class="waypoint-reorder-text"></span>' +
      '  </div>' +
      '  <div class="waypoint-reorder-chip waypoint-reorder-move" data-reorder-action="down">' +
      '    <span class="waypoint-reorder-arrow" aria-hidden="true">↓</span>' +
      '    <span class="waypoint-reorder-text"></span>' +
      '  </div>' +
      '</div>' +
      '<div class="waypoint-reorder-divider" aria-hidden="true"></div>' +
      '<div class="waypoint-reorder-scroll-wrap">' +
      '  <div class="waypoint-reorder-scroll-edge waypoint-reorder-scroll-edge--left hidden" data-scroll-dir="-1">‹</div>' +
      '  <div class="waypoint-reorder-track"></div>' +
      '  <div class="waypoint-reorder-scroll-edge waypoint-reorder-scroll-edge--right hidden" data-scroll-dir="1">›</div>' +
      '</div>';
    document.body.appendChild(el);
    this.dockEl = el;
    return el;
  }

  beginDrag(marker) {
    const mm = this.mapManager;
    const idx = mm.waypointMarkers.indexOf(marker);
    if (idx < 0) return;
    this._dragMarker = marker;
    this._dragIdx = idx;
    this._lastReorderAction = null;
    this._prepareSwapTargets(marker, idx);
    if (mm.waypoints.length >= 2) {
      this._showReorderDock(idx);
    } else {
      this.hideReorderDock();
    }
  }

  updateDrag(marker, latlng, clientX, clientY) {
    const mm = this.mapManager;
    const overTrash = clientX != null && clientY != null
      ? !!mm.getTrashZoneDropAction(clientX, clientY)
      : false;

    const reorderHit = !overTrash && clientX != null && clientY != null
      ? this._updateReorderDockHover(clientX, clientY)
      : this._clearReorderDockHover();

    const overDock = !!reorderHit;
    if (latlng) {
      this._updateSwapTarget(marker, latlng, overTrash || overDock);
    }
  }

  endDrag(marker = null) {
    this._stopReorderAutoScroll();
    this._clearSwapTargets(marker || this._dragMarker);
    this.hideReorderDock();
    this._dragMarker = null;
    this._dragIdx = -1;
    this._lastReorderAction = null;
  }

  /**
   * Snapshot the current dock / overlap-swap drop target BEFORE `endDrag()`
   * hides the dock and clears swap state. Pair with `applyCapturedDrop()`.
   */
  captureDrop(clientX, clientY) {
    const dockHit = clientX != null && clientY != null
      ? this._hitTestReorderDock(clientX, clientY)
      : null;
    return {
      dockHit,
      swapIdx: this._activeSwapTargetIdx,
    };
  }

  /**
   * Execute a previously captured dock or overlap-swap drop.
   * Returns true if handled (caller should skip normal coordinate relocation).
   */
  applyCapturedDrop(captured, marker, idx, dragStartLatLng) {
    const mm = this.mapManager;
    if (!captured || idx < 0) return false;

    const { dockHit, swapIdx } = captured;
    if (dockHit) {
      if (dragStartLatLng) marker.setLatLng(dragStartLatLng);
      if (dockHit.action === 'up' && idx > 0) {
        platform.vibrate(25);
        mm.moveWaypointTo(idx, idx - 1);
        mm.onWaypointSelect?.(idx - 1, false);
      } else if (dockHit.action === 'down' && idx < mm.waypoints.length - 1) {
        platform.vibrate(25);
        mm.moveWaypointTo(idx, idx + 1);
        mm.onWaypointSelect?.(idx + 1, false);
      } else if (
        dockHit.action === 'insert' &&
        Number.isInteger(dockHit.targetIndex) &&
        dockHit.targetIndex >= 0 &&
        dockHit.targetIndex < mm.waypoints.length &&
        dockHit.targetIndex !== idx
      ) {
        platform.vibrate(25);
        mm.moveWaypointTo(idx, dockHit.targetIndex);
        mm.onWaypointSelect?.(dockHit.targetIndex, false);
      }
      return true;
    }

    if (swapIdx >= 0 && swapIdx !== idx && swapIdx < mm.waypoints.length) {
      if (dragStartLatLng) marker.setLatLng(dragStartLatLng);
      platform.vibrate(30);
      mm.swapWaypoints(idx, swapIdx);
      mm.onWaypointSelect?.(swapIdx, false);
      return true;
    }

    return false;
  }

  /**
   * Suppress the next browser contextmenu event briefly so right-clicking to
   * cancel a mouse drag does not open the native menu or re-trigger marker drag.
   */
  suppressNextContextMenu(durationMs = 350) {
    if (this._suppressContextMenuHandler) {
      document.removeEventListener('contextmenu', this._suppressContextMenuHandler, true);
      clearTimeout(this._suppressContextMenuTimer);
    }
    const handler = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    this._suppressContextMenuHandler = handler;
    document.addEventListener('contextmenu', handler, true);
    this._suppressContextMenuTimer = setTimeout(() => {
      if (this._suppressContextMenuHandler === handler) {
        document.removeEventListener('contextmenu', handler, true);
        this._suppressContextMenuHandler = null;
      }
    }, durationMs);
  }

  /**
   * Attach capture listeners that invoke `onCancel()` if the user right-clicks
   * while dragging with the mouse. Returns a cleanup function.
   */
  attachMouseRightClickCancel(onCancel) {
    let triggered = false;
    const handleCancel = (ev) => {
      if (triggered) return;
      triggered = true;
      ev.preventDefault();
      ev.stopPropagation();
      this.suppressNextContextMenu();
      onCancel();
    };
    const onMouseDown = (ev) => {
      if (ev.button === 2) handleCancel(ev);
    };
    const onContextMenu = (ev) => {
      handleCancel(ev);
    };
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
    };
  }

  // ---- High-overlap swap helpers ----

  _prepareSwapTargets(dragMarker, dragIdx) {
    const mm = this.mapManager;
    this._clearSwapTargets(dragMarker);
    const mapRect = mm.map?.getContainer?.()?.getBoundingClientRect();
    if (!mapRect) return;

    // Cache dragged marker's pin center offset relative to its latlng anchor.
    const dragPinEl = dragMarker.getElement?.()?.querySelector('.wp-icon-inner') || dragMarker.getElement?.();
    if (dragPinEl) {
      const r = dragPinEl.getBoundingClientRect();
      const cp = mm.map.latLngToContainerPoint(dragMarker.getLatLng());
      this._swapPinOffset = {
        x: (r.left + r.width / 2) - (mapRect.left + cp.x),
        y: (r.top + r.height / 2) - (mapRect.top + cp.y),
      };
    } else {
      this._swapPinOffset = { x: 0, y: -18 };
    }

    const targets = [];
    mm.waypointMarkers.forEach((m, j) => {
      if (j === dragIdx || !m) return;
      const el = m.getElement?.();
      const pinEl = el?.querySelector('.wp-icon-inner') || el;
      let cx, cy;
      if (pinEl) {
        const r = pinEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          cx = r.left + r.width / 2;
          cy = r.top + r.height / 2;
        }
      }
      if (cx == null || cy == null) {
        const cp = mm.map.latLngToContainerPoint(m.getLatLng());
        cx = mapRect.left + cp.x;
        cy = mapRect.top + cp.y - 18;
      }
      targets.push({ idx: j, marker: m, cx, cy });
    });
    this._swapTargets = targets;
    this._activeSwapTargetIdx = -1;
  }

  _updateSwapTarget(dragMarker, dragLatLng, suppressed = false) {
    const mm = this.mapManager;
    let bestIdx = -1;

    if (!suppressed && this._swapTargets && this._swapTargets.length > 0 && mm.map) {
      const mapRect = mm.map.getContainer().getBoundingClientRect();
      const cp = mm.map.latLngToContainerPoint(dragLatLng);
      const dx = mapRect.left + cp.x + (this._swapPinOffset?.x ?? 0);
      const dy = mapRect.top + cp.y + (this._swapPinOffset?.y ?? -18);

      let bestDist = SWAP_OVERLAP_THRESHOLD_PX;
      for (const t of this._swapTargets) {
        const d = Math.hypot(dx - t.cx, dy - t.cy);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = t.idx;
        }
      }
    }

    if (bestIdx !== this._activeSwapTargetIdx) {
      if (this._activeSwapTargetIdx >= 0) {
        const prev = mm.waypointMarkers[this._activeSwapTargetIdx];
        prev?.getElement?.()?.classList.remove('is-swap-target');
      }
      this._activeSwapTargetIdx = bestIdx;
      if (bestIdx >= 0) {
        const next = mm.waypointMarkers[bestIdx];
        next?.getElement?.()?.classList.add('is-swap-target');
      }
      dragMarker?.getElement?.()?.classList.toggle('is-swap-ready', bestIdx >= 0);
    }
    return bestIdx;
  }

  _clearSwapTargets(dragMarker) {
    const mm = this.mapManager;
    if (this._activeSwapTargetIdx >= 0) {
      mm.waypointMarkers[this._activeSwapTargetIdx]?.getElement?.()?.classList.remove('is-swap-target');
    }
    if (this._swapTargets) {
      for (const t of this._swapTargets) {
        t.marker?.getElement?.()?.classList.remove('is-swap-target');
      }
    }
    dragMarker?.getElement?.()?.classList.remove('is-swap-ready');
    this._swapTargets = null;
    this._activeSwapTargetIdx = -1;
  }

  // ---- Bottom translucent reorder dock helpers ----

  _showReorderDock(dragIdx) {
    const mm = this.mapManager;
    const el = this.ensureReorderDock();
    const total = mm.waypoints.length;

    const upChip = el.querySelector('[data-reorder-action="up"]');
    const downChip = el.querySelector('[data-reorder-action="down"]');
    if (upChip) {
      upChip.querySelector('.waypoint-reorder-text').textContent = translatePhrase('向上移');
      upChip.classList.toggle('is-disabled', dragIdx <= 0);
      upChip.classList.remove('is-hover');
    }
    if (downChip) {
      downChip.querySelector('.waypoint-reorder-text').textContent = translatePhrase('向下移');
      downChip.classList.toggle('is-disabled', dragIdx >= total - 1);
      downChip.classList.remove('is-hover');
    }

    const leftEdge = el.querySelector('.waypoint-reorder-scroll-edge--left');
    const rightEdge = el.querySelector('.waypoint-reorder-scroll-edge--right');
    if (leftEdge) {
      leftEdge.setAttribute('aria-label', translatePhrase('向左捲動'));
      leftEdge.classList.remove('is-hover');
    }
    if (rightEdge) {
      rightEdge.setAttribute('aria-label', translatePhrase('向右捲動'));
      rightEdge.classList.remove('is-hover');
    }

    const track = el.querySelector('.waypoint-reorder-track');
    if (track) {
      const chipsHtml = [];
      for (let j = 0; j < total; j++) {
        if (j === dragIdx) continue;
        const color = mm.waypointColors[j] || interpolateRouteColor(total > 1 ? j / (total - 1) : 0);
        const rawLabel = mm.waypointLabels[j];
        const displayLabel = rawLabel ? rawLabel : `#${j + 1}`;
        chipsHtml.push(
          `<div class="waypoint-reorder-chip waypoint-reorder-wp" data-reorder-action="insert" data-target-index="${j}">` +
          `<span class="waypoint-reorder-num" style="background:${escapeHtml(color)}">${j + 1}</span>` +
          `<span class="waypoint-reorder-name">${escapeHtml(displayLabel)}</span>` +
          `</div>`
        );
      }
      track.innerHTML = chipsHtml.join('');
      track.scrollLeft = 0;
    }

    el.classList.remove('hidden', 'is-hover');
    el.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => this._syncReorderScrollEdges());
  }

  hideReorderDock() {
    this._stopReorderAutoScroll();
    if (!this.dockEl) return;
    this.dockEl.classList.add('hidden');
    this.dockEl.classList.remove('is-hover');
    this.dockEl.setAttribute('aria-hidden', 'true');
    this.dockEl.querySelectorAll('.is-hover').forEach((n) => n.classList.remove('is-hover'));
  }

  _syncReorderScrollEdges() {
    if (!this.dockEl || this.dockEl.classList.contains('hidden')) return;
    const track = this.dockEl.querySelector('.waypoint-reorder-track');
    const leftEdge = this.dockEl.querySelector('.waypoint-reorder-scroll-edge--left');
    const rightEdge = this.dockEl.querySelector('.waypoint-reorder-scroll-edge--right');
    if (!track || !leftEdge || !rightEdge) return;
    const hasOverflow = track.scrollWidth > track.clientWidth + 2;
    const canLeft = hasOverflow && track.scrollLeft > 1;
    const canRight = hasOverflow && (track.scrollLeft + track.clientWidth < track.scrollWidth - 1);
    leftEdge.classList.toggle('hidden', !canLeft);
    rightEdge.classList.toggle('hidden', !canRight);
  }

  _startReorderAutoScroll(dir) {
    if (this._scrollDir === dir && this._scrollRaf !== null) return;
    this._stopReorderAutoScroll();
    this._scrollDir = dir;
    const step = () => {
      if (!this.dockEl || this.dockEl.classList.contains('hidden') || this._scrollDir === 0) {
        this._stopReorderAutoScroll();
        return;
      }
      const track = this.dockEl.querySelector('.waypoint-reorder-track');
      if (!track) {
        this._stopReorderAutoScroll();
        return;
      }
      const before = track.scrollLeft;
      track.scrollLeft += this._scrollDir * DOCK_SCROLL_SPEED_PX;
      this._syncReorderScrollEdges();
      if (track.scrollLeft === before) {
        this._stopReorderAutoScroll();
        return;
      }
      this._scrollRaf = requestAnimationFrame(step);
    };
    this._scrollRaf = requestAnimationFrame(step);
  }

  _stopReorderAutoScroll() {
    this._scrollDir = 0;
    if (this._scrollRaf !== null) {
      cancelAnimationFrame(this._scrollRaf);
      this._scrollRaf = null;
    }
  }

  _hitTestReorderDock(clientX, clientY) {
    if (!this.dockEl || this.dockEl.classList.contains('hidden')) return null;
    const dockRect = this.dockEl.getBoundingClientRect();
    if (
      clientX < dockRect.left - 8 ||
      clientX > dockRect.right + 8 ||
      clientY < dockRect.top - 8 ||
      clientY > dockRect.bottom + 8
    ) {
      return null;
    }

    const track = this.dockEl.querySelector('.waypoint-reorder-track');
    const scrollWrap = this.dockEl.querySelector('.waypoint-reorder-scroll-wrap');
    const leftEdge = this.dockEl.querySelector('.waypoint-reorder-scroll-edge--left');
    const rightEdge = this.dockEl.querySelector('.waypoint-reorder-scroll-edge--right');

    if (track && scrollWrap && track.scrollWidth > track.clientWidth + 2) {
      const wrapRect = scrollWrap.getBoundingClientRect();
      const canLeft = track.scrollLeft > 1;
      const canRight = track.scrollLeft + track.clientWidth < track.scrollWidth - 1;
      if (canLeft && clientX >= wrapRect.left - 6 && clientX <= wrapRect.left + DOCK_SCROLL_EDGE_PX) {
        return { action: 'scroll-left', el: leftEdge };
      }
      if (canRight && clientX <= wrapRect.right + 6 && clientX >= wrapRect.right - DOCK_SCROLL_EDGE_PX) {
        return { action: 'scroll-right', el: rightEdge };
      }
    }

    const trackRect = track ? track.getBoundingClientRect() : null;
    const chips = this.dockEl.querySelectorAll('[data-reorder-action]');
    for (const chip of chips) {
      if (chip.classList.contains('is-disabled')) continue;
      const r = chip.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const inTrack = track && track.contains(chip);
      const minX = inTrack && trackRect ? Math.max(r.left, trackRect.left) : r.left;
      const maxX = inTrack && trackRect ? Math.min(r.right, trackRect.right) : r.right;
      if (maxX <= minX) continue;
      if (clientX >= minX - 2 && clientX <= maxX + 2 && clientY >= r.top - 6 && clientY <= r.bottom + 6) {
        const action = chip.dataset.reorderAction;
        if (action === 'insert') {
          return { action: 'insert', targetIndex: parseInt(chip.dataset.targetIndex, 10), el: chip };
        }
        return { action, el: chip };
      }
    }

    // Inside dock background / padding / disabled button
    return { action: 'dock', el: null };
  }

  _clearReorderDockHover() {
    this._stopReorderAutoScroll();
    this._lastReorderAction = null;
    if (this.dockEl) {
      this.dockEl.classList.remove('is-hover');
      this.dockEl.querySelectorAll('.is-hover').forEach((n) => n.classList.remove('is-hover'));
    }
    return null;
  }

  _updateReorderDockHover(clientX, clientY) {
    const hit = this._hitTestReorderDock(clientX, clientY);
    if (!hit) return this._clearReorderDockHover();

    this.dockEl?.classList.add('is-hover');
    this.dockEl?.querySelectorAll('.is-hover').forEach((n) => {
      if (n !== hit.el) n.classList.remove('is-hover');
    });
    if (hit.el) hit.el.classList.add('is-hover');

    if (hit.action === 'scroll-left') {
      this._startReorderAutoScroll(-1);
    } else if (hit.action === 'scroll-right') {
      this._startReorderAutoScroll(1);
    } else {
      this._stopReorderAutoScroll();
    }

    this._lastReorderAction = hit;
    return hit;
  }
}
