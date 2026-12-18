/* Street-level HTML overlay controller & exit gestures.
 * Coordinates the continuous 3D camera swoop in TownRenderer, pauses the sim clock,
 * fades in/out the minimal "← Town" button and compact bottom card, and handles
 * wheel-out, Escape, Back button, and two-finger pinch-in exits.
 */

import { swallowGhostClick } from '../render/renderer.js';
import { renderResidentHistoryHtml } from './residentCard.js';

const STATUS_META = {
  thriving: { label: 'Thriving', tone: 'thriving' },
  staying: { label: 'Steady', tone: 'staying' },
  struggling: { label: 'Struggling', tone: 'struggling' },
  left: { label: 'Left town', tone: 'left' },
};

const FLIGHT_DURATION_S = 0.7;

export class StreetViewController {
  constructor({
    mapRenderer,
    onOpen,
    onClose,
    onSwoopIn,
    onSwoopOut,
    onSelectBuilding,
    onSelectResident,
    onMoveStep,
  } = {}) {
    this.mapRenderer = mapRenderer;
    this.onOpen = onOpen || (() => {});
    this.onClose = onClose || (() => {});
    this.onSwoopIn = onSwoopIn || (() => {});
    this.onSwoopOut = onSwoopOut || (() => {});
    this.onSelectBuilding = onSelectBuilding || (() => {});
    this.onSelectResident = onSelectResident || (() => {});
    this.onMoveStep = onMoveStep || (() => {});

    this.appEl = document.getElementById('app');
    this.host = document.getElementById('streetView');
    this.backBtn = document.getElementById('streetBack');
    this.infoEl = document.getElementById('streetInfo');

    this.phase = 'closed'; // 'closed' | 'entering' | 'open' | 'exiting'
    this.kind = null; // 'resident' | 'building' | null
    this.activeResidentId = null;
    this.activeU = null;
    this.activeV = null;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Pinch & look/tap gesture tracking (TouchEvents + PointerEvents fallback)
    this.activeTouchPinch = false;
    this.touchPinchStartDist = 0;
    this.touchPinchStartZoom = 1;
    this.pointers = new Map();
    this.ptrPinchStartDist = 0;
    this.ptrPinchStartZoom = 1;
    this.lookDrag = null;
    this.multiTouch = false;

    this.bindEvents();
  }

  isOpen() {
    return this.phase === 'entering' || this.phase === 'open';
  }

  isActive() {
    return this.phase !== 'closed';
  }

  isOpaque() {
    // 3D canvas always stays visible underneath the minimal HTML overlay
    return false;
  }

  isResidentOpen(residentId) {
    return this.isOpen() && this.kind === 'resident' && this.activeResidentId === residentId;
  }

  getState() {
    return {
      open: this.phase !== 'closed',
      kind: this.kind,
      id: this.kind === 'resident' ? this.activeResidentId : null,
      u: this.activeU,
      v: this.activeV,
      transitioning: this.phase === 'entering' || this.phase === 'exiting',
    };
  }

  openResident(resident, state, town, walkerWorldPos = null, { highlightNewest = false, suppressSwoopSfx = false } = {}) {
    if (!resident || !this.host) return;
    const tile = town?.get(resident.u, resident.v) || null;
    const worldU = walkerWorldPos ? walkerWorldPos.u : resident.u + 0.5;
    const worldV = walkerWorldPos ? walkerWorldPos.v : resident.v + 0.5;
    const worldZ = tile ? tile.elev + 0.25 : 0.25;

    this.enter({
      kind: 'resident',
      resident,
      highlightNewest: Boolean(highlightNewest),
      suppressSwoopSfx: Boolean(suppressSwoopSfx),
      tile,
      state,
      town,
      id: resident.id,
      u: resident.u,
      v: resident.v,
      worldU,
      worldV,
      worldZ,
    });
  }

  openBuilding(u, v, state, town) {
    if (!this.host || !town) return;
    const tile = town.get(u, v);
    if (!tile || !tile.lot) return;

    this.enter({
      kind: 'building',
      resident: null,
      tile,
      state,
      town,
      id: null,
      u,
      v,
      worldU: u + 0.5,
      worldV: v + 0.5,
      worldZ: tile.elev + 0.4,
    });
  }

  /** Switch focus to another building while staying in Street View (no zoom-out). */
  focusBuilding(u, v, state, town) {
    if (this.phase !== 'open' || !this.host || !town) return false;
    const tile = town.get(u, v);
    if (!tile || !tile.lot) return false;

    this.kind = 'building';
    this.activeResidentId = null;
    this.activeU = u;
    this.activeV = v;
    this.renderInfo({ kind: 'building', tile, state, town, u, v });
    this.host.dataset.kind = 'building';
    delete this.host.dataset.residentId;
    delete this.host.dataset.status;
    this.host.setAttribute('aria-label', `${tile.lot.label || 'Building'} street view`);
    this.mapRenderer?.streetFocusBuilding(u, v, town);
    return true;
  }

  /** Switch focus to a walking resident while staying in Street View (no zoom-out). */
  focusResident(resident, state, town, walkerWorldPos = null, { highlightNewest = false } = {}) {
    if (this.phase !== 'open' || !resident || !this.host) return false;
    const tile = town?.get(resident.u, resident.v) || null;
    const worldU = walkerWorldPos ? walkerWorldPos.u : resident.u + 0.5;
    const worldV = walkerWorldPos ? walkerWorldPos.v : resident.v + 0.5;

    this.kind = 'resident';
    this.activeResidentId = resident.id;
    this.activeU = resident.u;
    this.activeV = resident.v;
    this.renderInfo({
      kind: 'resident',
      resident,
      highlightNewest: Boolean(highlightNewest),
      tile,
      state,
      town,
    });
    this.host.dataset.kind = 'resident';
    this.host.dataset.residentId = resident.id;
    this.host.dataset.status = resident.status || 'staying';
    this.host.setAttribute('aria-label', `${resident.name} street view`);
    this.mapRenderer?.streetFocusResident(resident.id, worldU, worldV, resident.u, resident.v, town);
    return true;
  }

  enter(cfg) {
    this.resetPinchState();
    const wasClosed = this.phase === 'closed';

    this.kind = cfg.kind;
    this.activeResidentId = cfg.id;
    this.activeU = cfg.u;
    this.activeV = cfg.v;
    this.phase = 'entering';

    if (this.mapRenderer) {
      this.mapRenderer.setInputBlocked(true);
    }
    this.onOpen();
    if (wasClosed && !cfg.suppressSwoopSfx) {
      this.onSwoopIn(cfg);
    }

    if (this.appEl) {
      this.appEl.classList.add('street-view-active');
    }

    this.renderInfo(cfg);
    this.host.dataset.kind = cfg.kind;
    if (cfg.kind === 'resident' && cfg.resident) {
      this.host.dataset.residentId = cfg.resident.id;
      this.host.dataset.status = cfg.resident.status || 'staying';
      this.host.setAttribute('aria-label', `${cfg.resident.name} street view`);
    } else {
      delete this.host.dataset.residentId;
      delete this.host.dataset.status;
      this.host.setAttribute('aria-label', `${cfg.tile?.lot?.label || 'Building'} street view`);
    }

    // Show container at opacity 0; fade in smoothly as the 3D camera approaches landing
    this.host.classList.remove('hidden', 'is-exiting', 'is-visible');

    const instant = this.reducedMotion.matches;
    const reveal = () => {
      if (this.phase !== 'entering' && this.phase !== 'open') return;
      void this.host.offsetWidth;
      this.host.classList.add('is-visible');
    };
    const finishEnter = () => {
      if (this.phase !== 'entering') return;
      this.phase = 'open';
      this.host.classList.add('is-visible');
    };

    if (this.mapRenderer) {
      this.mapRenderer.flyToStreet(cfg, {
        duration: instant ? 0 : FLIGHT_DURATION_S,
        onMid: reveal,
        onDone: finishEnter,
      });
    } else {
      reveal();
      finishEnter();
    }
  }

  close() {
    if (this.phase === 'closed' || this.phase === 'exiting') return;
    this.resetPinchState();
    this.phase = 'exiting';
    this.onSwoopOut();

    // Fade out overlay chrome immediately as the camera lifts off
    this.host.classList.remove('is-visible');
    this.host.classList.add('is-exiting');

    const finishExit = () => {
      if (this.phase !== 'exiting') return;
      this.phase = 'closed';
      this.kind = null;
      this.activeResidentId = null;
      this.activeU = null;
      this.activeV = null;
      this.host.classList.add('hidden');
      this.host.classList.remove('is-visible', 'is-exiting');
      delete this.host.dataset.kind;
      delete this.host.dataset.residentId;
      delete this.host.dataset.status;
      if (this.infoEl) this.infoEl.innerHTML = '';
      if (this.appEl) {
        this.appEl.classList.remove('street-view-active');
      }
      if (this.mapRenderer) {
        this.mapRenderer.setInputBlocked(false);
      }
      this.onClose();
    };

    const instant = this.reducedMotion.matches;
    if (this.mapRenderer) {
      this.mapRenderer.flyBackToTown({
        duration: instant ? 0 : FLIGHT_DURATION_S,
        onDone: finishExit,
      });
    } else {
      finishExit();
    }
  }

  closeImmediate() {
    if (this.phase === 'closed') return;
    this.resetPinchState();
    this.phase = 'closed';
    this.kind = null;
    this.activeResidentId = null;
    this.activeU = null;
    this.activeV = null;
    if (this.host) {
      this.host.classList.add('hidden');
      this.host.classList.remove('is-visible', 'is-exiting');
      delete this.host.dataset.kind;
      delete this.host.dataset.residentId;
      delete this.host.dataset.status;
    }
    if (this.infoEl) this.infoEl.innerHTML = '';
    if (this.appEl) {
      this.appEl.classList.remove('street-view-active');
    }
    if (this.mapRenderer) {
      this.mapRenderer.cancelCameraTween();
      this.mapRenderer.setInputBlocked(false);
    }
    this.onClose();
  }

  handleResize() {
    // 3D canvas handles resize directly
  }

  renderInfo(cfg) {
    if (!this.infoEl) return;
    if (cfg.kind === 'resident' && cfg.resident) {
      const resident = cfg.resident;
      const statusKey = resident.status || 'staying';
      const meta = STATUS_META[statusKey] || STATUS_META.staying;
      const roleMeta = resident.placeName
        ? `${resident.job} · ${resident.placeName}`
        : resident.job;
      const historyHtml = renderResidentHistoryHtml(resident, {
        highlightNewest: Boolean(cfg.highlightNewest),
      });

      this.infoEl.className = 'street-info street-info-resident';
      this.infoEl.dataset.status = meta.tone;
      this.infoEl.dataset.hasNewest = cfg.highlightNewest ? 'true' : 'false';
      this.infoEl.innerHTML = `
        <div class="street-res-head">
          <div class="resident-name-row">
            <h2 class="resident-name">${escapeHtml(resident.name)}</h2>
            <span class="resident-status" data-status="${meta.tone}">${escapeHtml(meta.label)}</span>
          </div>
          <div class="resident-role">${escapeHtml(roleMeta)}</div>
        </div>
        <p class="resident-situation">${escapeHtml(resident.situation)}</p>
        <div class="resident-section">
          <div class="resident-section-title">Recent story</div>
          ${historyHtml}
        </div>
      `;
    } else {
      const lot = cfg.tile?.lot;
      const title = lot?.label || cfg.tile?.label || 'Cedar Valley';
      const sub = buildBuildingCaption(lot, cfg.state);
      this.infoEl.className = 'street-info street-info-building';
      delete this.infoEl.dataset.status;
      this.infoEl.innerHTML = `
        <div class="street-bldg-title">${escapeHtml(title)}</div>
        <div class="street-bldg-sub">${escapeHtml(sub)}</div>
      `;
    }
  }

  resetPinchState() {
    this.activeTouchPinch = false;
    this.touchPinchStartDist = 0;
    this.touchPinchStartZoom = 1;
    this.pointers.clear();
    this.ptrPinchStartDist = 0;
    this.ptrPinchStartZoom = 1;
    this.lookDrag = null;
    this.multiTouch = false;
    if (this.host) this.host.style.cursor = '';
    this.mapRenderer?.clearStreetHover();
    this.mapRenderer?.clearStreetKeys();
  }

  _getZoom() {
    return this.mapRenderer ? this.mapRenderer.getStreetZoom() : 1;
  }

  _setZoom(z) {
    if (this.mapRenderer) this.mapRenderer.setStreetZoom(z);
  }

  bindEvents() {
    if (!this.host) return;

    if (this.backBtn) {
      let backPtrId = null;
      this.backBtn.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'open') return;
        e.stopPropagation();
        backPtrId = e.pointerId;
      });
      this.backBtn.addEventListener('pointerup', (e) => {
        if (backPtrId !== e.pointerId) return;
        backPtrId = null;
        e.stopPropagation();
        if (this.phase === 'open') {
          swallowGhostClick(e.clientX, e.clientY);
          this.close();
        }
      });
      this.backBtn.addEventListener('pointercancel', () => {
        backPtrId = null;
      });
      this.backBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (this.phase === 'open') {
          swallowGhostClick(e.clientX, e.clientY);
          this.close();
        }
      });
    }

    const isTypingTarget = (target) => {
      const tag = target?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);
    };
    const isChromeTarget = (target) => Boolean(target && typeof target.closest === 'function' && target.closest('#streetBack, #streetInfo'));

    const updateNavKey = (e, down) => {
      if (this.phase !== 'open') return;
      if (down && (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target))) return;
      let handled = true;
      switch (e.key) {
        case 'w':
        case 'W':
        case 'ArrowUp':
          this.mapRenderer?.setStreetKeys({ forward: down });
          break;
        case 's':
        case 'S':
        case 'ArrowDown':
          this.mapRenderer?.setStreetKeys({ back: down });
          break;
        case 'a':
        case 'A':
          this.mapRenderer?.setStreetKeys({ strafeLeft: down });
          break;
        case 'd':
        case 'D':
          this.mapRenderer?.setStreetKeys({ strafeRight: down });
          break;
        case 'ArrowLeft':
          this.mapRenderer?.setStreetKeys({ turnLeft: down });
          break;
        case 'ArrowRight':
          this.mapRenderer?.setStreetKeys({ turnRight: down });
          break;
        default:
          handled = false;
      }
      if (handled && down) {
        e.preventDefault();
      }
    };

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.phase === 'open') {
        e.preventDefault();
        this.close();
        return;
      }
      updateNavKey(e, true);
    });
    document.addEventListener('keyup', (e) => {
      updateNavKey(e, false);
    });
    window.addEventListener('blur', () => {
      if (this.phase === 'open') {
        this.resetPinchState();
      }
    });
    this.host.addEventListener('contextmenu', (e) => {
      if (this.isActive()) e.preventDefault();
    });

    // Desktop wheel: scroll-out exits back to town; scroll-in nudges slightly closer without exiting
    this.host.addEventListener(
      'wheel',
      (e) => {
        if (this.phase !== 'open') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.deltaY > 0) {
          const cur = this._getZoom();
          if (cur > 1.04) {
            this._setZoom(Math.max(1, cur - 0.14));
          } else {
            this.close();
          }
        } else if (e.deltaY < 0) {
          const cur = this._getZoom();
          this._setZoom(Math.min(1.28, cur + 0.08));
        }
      },
      { passive: false },
    );

    const preventGesture = (e) => {
      if (this.isActive()) e.preventDefault();
    };
    this.host.addEventListener('gesturestart', preventGesture, { passive: false });
    this.host.addEventListener('gesturechange', preventGesture, { passive: false });
    this.host.addEventListener('gestureend', preventGesture, { passive: false });

    // TouchEvents pinch handling (phones & CDP Input.dispatchTouchEvent)
    this.host.addEventListener(
      'touchstart',
      (e) => {
        if (this.phase !== 'open') return;
        if (e.touches.length >= 2) {
          e.preventDefault();
          this.activeTouchPinch = true;
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          this.touchPinchStartDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          this.touchPinchStartZoom = this._getZoom();
        }
      },
      { passive: false },
    );

    this.host.addEventListener(
      'touchmove',
      (e) => {
        if (this.phase !== 'open') return;
        if (e.touches.length >= 2) {
          e.preventDefault();
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          if (!this.activeTouchPinch || this.touchPinchStartDist <= 0) {
            this.activeTouchPinch = true;
            this.touchPinchStartDist = dist;
            this.touchPinchStartZoom = this._getZoom();
            return;
          }
          const ratio = dist / Math.max(1, this.touchPinchStartDist);
          const nextZoom = this.touchPinchStartZoom * ratio;
          if (
            nextZoom < 0.9 ||
            (this.touchPinchStartZoom <= 1.03 && (ratio < 0.86 || this.touchPinchStartDist - dist > 22))
          ) {
            this.close();
            return;
          }
          this._setZoom(ratio > 1 ? Math.min(1.28, nextZoom) : Math.max(1, nextZoom));
        }
      },
      { passive: false },
    );

    const endTouch = (e) => {
      if (e.touches.length < 2) {
        this.activeTouchPinch = false;
        this.touchPinchStartDist = 0;
      }
    };
    this.host.addEventListener('touchend', endTouch, { passive: true });
    this.host.addEventListener('touchcancel', endTouch, { passive: true });

    // PointerEvent drag-to-look, tap-to-walk/click building/resident, hover ring & 2-finger pinch fallback
    this.host.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'open') return;
      if (isChromeTarget(e.target)) return;
      try {
        this.host.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
      if (this.pointers.size === 0) {
        this.multiTouch = false;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        this.lookDrag = {
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
          pointerType: e.pointerType || 'mouse',
        };
      } else {
        this.lookDrag = null;
        this.multiTouch = true;
        this.mapRenderer?.clearStreetHover();
        if (this.pointers.size === 2 && !this.activeTouchPinch) {
          const pts = [...this.pointers.values()];
          this.ptrPinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          this.ptrPinchStartZoom = this._getZoom();
        }
      }
    });

    this.host.addEventListener('pointermove', (e) => {
      if (this.phase !== 'open') return;
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') {
          if (isChromeTarget(e.target)) {
            this.mapRenderer?.clearStreetHover();
            this.host.style.cursor = '';
            return;
          }
          const hoverKind = this.mapRenderer?.updateStreetHover(e.clientX, e.clientY);
          this.host.style.cursor = hoverKind ? 'pointer' : 'grab';
        }
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.lookDrag && this.lookDrag.id === e.pointerId && !this.activeTouchPinch) {
        const totalDist = Math.hypot(e.clientX - this.lookDrag.startX, e.clientY - this.lookDrag.startY);
        if (!this.lookDrag.moved && totalDist > 9) {
          this.lookDrag.moved = true;
          this.mapRenderer?.clearStreetHover();
          this.host.style.cursor = 'grabbing';
        }
        if (this.lookDrag.moved) {
          const dx = e.clientX - this.lookDrag.lastX;
          const dy = e.clientY - this.lookDrag.lastY;
          const sens = window.innerWidth < 640 ? 0.0052 : 0.0038;
          this.mapRenderer?.streetLook(dx * sens, dy * sens);
        }
        this.lookDrag.lastX = e.clientX;
        this.lookDrag.lastY = e.clientY;
      } else if (this.pointers.size === 2 && !this.activeTouchPinch && this.ptrPinchStartDist > 0) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const ratio = dist / Math.max(1, this.ptrPinchStartDist);
        const nextZoom = this.ptrPinchStartZoom * ratio;
        if (
          nextZoom < 0.9 ||
          (this.ptrPinchStartZoom <= 1.03 && (ratio < 0.86 || this.ptrPinchStartDist - dist > 22))
        ) {
          this.close();
          return;
        }
        this._setZoom(ratio > 1 ? Math.min(1.28, nextZoom) : Math.max(1, nextZoom));
      }
    });

    const endPtr = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasTap =
        e.type === 'pointerup' &&
        this.phase === 'open' &&
        this.pointers.size === 1 &&
        !this.multiTouch &&
        !this.activeTouchPinch &&
        this.lookDrag &&
        this.lookDrag.id === e.pointerId &&
        !this.lookDrag.moved;
      const tapPointerType = this.lookDrag?.pointerType || e.pointerType || 'mouse';
      this.pointers.delete(e.pointerId);

      if (this.pointers.size === 0) {
        this.lookDrag = null;
        this.multiTouch = false;
        this.ptrPinchStartDist = 0;
        this.host.style.cursor = '';
      } else if (this.pointers.size < 2) {
        this.ptrPinchStartDist = 0;
        this.lookDrag = null;
      }

      if (wasTap) {
        swallowGhostClick(e.clientX, e.clientY);
        const hit = this.mapRenderer?.pickStreetTarget(e.clientX, e.clientY, { pointerType: tapPointerType });
        if (!hit) return;
        if (hit.kind === 'resident') {
          this.onSelectResident(hit.id);
        } else if (hit.kind === 'building') {
          this.onSelectBuilding(hit.u, hit.v);
        } else if (hit.kind === 'ground') {
          if (this.mapRenderer?.streetMoveTo(hit.x, hit.z)) {
            this.onMoveStep();
          }
        }
      }
    };
    this.host.addEventListener('pointerup', endPtr);
    this.host.addEventListener('pointercancel', endPtr);
    this.host.addEventListener('pointerleave', () => {
      if (this.pointers.size === 0) {
        this.mapRenderer?.clearStreetHover();
        this.host.style.cursor = '';
      }
    });
  }
}

function buildBuildingCaption(lot, state) {
  if (!lot) return 'Cedar Valley';
  if (lot.statusText && String(lot.statusText).trim()) {
    return String(lot.statusText).trim();
  }
  if (lot.phase === 'constructing') return 'Active construction site';
  if (lot.condition === 'boarded') return 'Shuttered building';
  if (lot.condition === 'ruin') return 'Weathered former lot';
  if (lot.condition === 'parched') return 'Dry valley soil';
  if (lot.owner === 'coop') return 'Community co-op site';
  if (lot.owner === 'keystone') return 'Corporate compute site';
  if (lot.solar || state?.flags?.solarCoop) return 'Solar-equipped valley lot';
  return 'Cedar Valley';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
