/* Street-level view controller, DOM chrome, transitions & zoom-out gestures.
 * Manages enter/exit dive-in + cross-fade with TownRenderer, pauses sim clock,
 * hides map overlays while active, and renders compact bottom info panels.
 */

import { formatMonth } from '../sim/state.js';
import { StreetViewRenderer } from '../render/streetView.js';

const STATUS_META = {
  thriving: { label: 'Thriving', tone: 'thriving' },
  staying: { label: 'Steady', tone: 'staying' },
  struggling: { label: 'Struggling', tone: 'struggling' },
  left: { label: 'Left town', tone: 'left' },
};

const ENTER_ZOOM_S = 0.48;
const ENTER_FADE_DELAY_MS = 200;
const ENTER_TOTAL_MS = 500;
const EXIT_RESTORE_S = 0.38;
const EXIT_TOTAL_MS = 390;

export class StreetViewController {
  constructor({ mapRenderer, onOpen, onClose } = {}) {
    this.mapRenderer = mapRenderer;
    this.onOpen = onOpen || (() => {});
    this.onClose = onClose || (() => {});

    this.appEl = document.getElementById('app');
    this.host = document.getElementById('streetView');
    this.canvas = document.getElementById('streetCanvas');
    this.backBtn = document.getElementById('streetBack');
    this.infoEl = document.getElementById('streetInfo');
    this.renderer = this.canvas ? new StreetViewRenderer(this.canvas) : null;

    this.phase = 'closed'; // 'closed' | 'entering' | 'open' | 'exiting'
    this.kind = null; // 'resident' | 'building' | null
    this.activeResidentId = null;
    this.activeU = null;
    this.activeV = null;
    this.savedCamera = null;
    this.rafId = 0;
    this.lastFrameTime = 0;
    this.timers = [];
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Pinch gesture tracking (TouchEvents + PointerEvents fallback)
    this.activeTouchPinch = false;
    this.touchPinchStartDist = 0;
    this.touchPinchStartZoom = 1;
    this.pointers = new Map();
    this.ptrPinchStartDist = 0;
    this.ptrPinchStartZoom = 1;

    this.bindEvents();
  }

  isOpen() {
    return this.phase === 'entering' || this.phase === 'open';
  }

  isActive() {
    return this.phase !== 'closed';
  }

  isOpaque() {
    return this.phase === 'open';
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

  clearTimers() {
    for (const id of this.timers) {
      clearTimeout(id);
    }
    this.timers.length = 0;
  }

  schedule(fn, ms) {
    const id = setTimeout(() => {
      const idx = this.timers.indexOf(id);
      if (idx >= 0) this.timers.splice(idx, 1);
      fn();
    }, ms);
    this.timers.push(id);
    return id;
  }

  startLoop() {
    if (this.rafId || !this.renderer) return;
    this.lastFrameTime = performance.now();
    const tick = (now) => {
      this.rafId = 0;
      if (this.phase === 'closed') return;
      const dt = Math.min(0.08, Math.max(0, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.renderer.render(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  openResident(resident, state, town, walkerWorldPos = null) {
    if (!resident || !this.host || !this.renderer) return;
    const tile = town?.get(resident.u, resident.v) || null;
    const worldU = walkerWorldPos ? walkerWorldPos.u : resident.u + 0.5;
    const worldV = walkerWorldPos ? walkerWorldPos.v : resident.v + 0.5;
    const worldZ = tile ? tile.elev + 0.25 : 0.25;

    this.enter({
      kind: 'resident',
      resident,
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
    if (!this.host || !this.renderer || !town) return;
    const tile = town.get(u, v);
    if (!tile || !tile.lot) return;
    const worldU = u + 0.5;
    const worldV = v + 0.5;
    const worldZ = tile.elev + 0.4;

    this.enter({
      kind: 'building',
      resident: null,
      tile,
      state,
      town,
      id: null,
      u,
      v,
      worldU,
      worldV,
      worldZ,
    });
  }

  enter(cfg) {
    this.clearTimers();
    this.resetPinchState();

    // Preserve pre-entry camera state if entering from closed or from a mid-exit restore
    if (!this.savedCamera) {
      this.savedCamera = this.mapRenderer ? this.mapRenderer.getCameraState() : null;
    }

    this.kind = cfg.kind;
    this.activeResidentId = cfg.id;
    this.activeU = cfg.u;
    this.activeV = cfg.v;
    this.phase = 'entering';

    if (this.mapRenderer) {
      this.mapRenderer.setInputBlocked(true);
    }
    this.onOpen();

    if (this.appEl) {
      this.appEl.classList.add('street-view-active');
    }

    // Populate DOM info panel before measuring safeBottom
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

    // Prepare overlay (still opacity 0 until cross-fade begins)
    this.host.classList.remove('hidden', 'is-exiting');
    this.host.classList.remove('is-visible');

    const measuredSafeBottom = this.measureSafeBottom(cfg.kind);
    this.renderer.setScene(
      {
        kind: cfg.kind,
        resident: cfg.resident,
        tile: cfg.tile,
        state: cfg.state,
        town: cfg.town,
      },
      measuredSafeBottom,
    );
    this.renderer.resize();

    const instant = this.reducedMotion.matches;
    if (this.mapRenderer) {
      this.mapRenderer.zoomToWorldPoint(cfg.worldU, cfg.worldV, cfg.worldZ, {
        duration: instant ? 0 : ENTER_ZOOM_S,
      });
    }

    const reveal = () => {
      if (this.phase !== 'entering') return;
      this.renderer.setSafeBottom(this.measureSafeBottom(cfg.kind));
      this.renderer.resize();
      this.renderer.render(0);
      this.startLoop();
      // Force layout before adding is-visible so CSS opacity transition always triggers
      void this.host.offsetWidth;
      this.host.classList.add('is-visible');
    };

    const finishEnter = () => {
      if (this.phase !== 'entering') return;
      this.phase = 'open';
      this.renderer.setSafeBottom(this.measureSafeBottom(cfg.kind));
    };

    if (instant) {
      reveal();
      finishEnter();
    } else {
      this.schedule(reveal, ENTER_FADE_DELAY_MS);
      this.schedule(finishEnter, ENTER_TOTAL_MS);
    }
  }

  close() {
    if (this.phase === 'closed' || this.phase === 'exiting') return;
    this.clearTimers();
    this.resetPinchState();
    this.phase = 'exiting';

    const instant = this.reducedMotion.matches;
    this.host.classList.remove('is-visible');
    this.host.classList.add('is-exiting');

    const saved = this.savedCamera;
    if (this.mapRenderer && saved) {
      this.mapRenderer.restoreCameraState(saved, {
        duration: instant ? 0 : EXIT_RESTORE_S,
      });
    }

    const finishExit = () => {
      if (this.phase !== 'exiting') return;
      this.stopLoop();
      this.phase = 'closed';
      this.kind = null;
      this.activeResidentId = null;
      this.activeU = null;
      this.activeV = null;
      this.savedCamera = null;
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

    if (instant) {
      finishExit();
    } else {
      this.schedule(finishExit, EXIT_TOTAL_MS);
    }
  }

  closeImmediate() {
    if (this.phase === 'closed') return;
    this.clearTimers();
    this.stopLoop();
    this.resetPinchState();
    this.phase = 'closed';
    this.kind = null;
    this.activeResidentId = null;
    this.activeU = null;
    this.activeV = null;
    this.savedCamera = null;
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
    if (!this.isActive() || !this.renderer) return;
    this.renderer.setSafeBottom(this.measureSafeBottom(this.kind));
    this.renderer.resize();
  }

  measureSafeBottom(kind) {
    if (!this.infoEl) return kind === 'resident' ? 230 : 96;
    const rect = this.infoEl.getBoundingClientRect();
    const isPhone = window.innerWidth < 640;
    const pad = isPhone ? 12 : 24;
    if (rect.height > 10) {
      return Math.round(rect.height + pad);
    }
    return kind === 'resident' ? (isPhone ? 245 : 205) : 96;
  }

  renderInfo(cfg) {
    if (!this.infoEl) return;
    if (cfg.kind === 'resident' && cfg.resident) {
      const resident = cfg.resident;
      const statusKey = resident.status || 'staying';
      const meta = STATUS_META[statusKey] || STATUS_META.staying;
      const recentEvents = Array.isArray(resident.history)
        ? resident.history.slice(-3).reverse()
        : [];
      const roleMeta = resident.placeName
        ? `${resident.job} · ${resident.placeName}`
        : resident.job;

      const historyHtml =
        recentEvents.length > 0
          ? `<ul class="resident-history">${recentEvents
              .map((ev) => {
                const dateStr = typeof ev.month === 'number' ? formatMonth(ev.month) : '';
                const text = String(ev.text || '').trim();
                return `
                  <li class="resident-event">
                    <span class="resident-event-date">${escapeHtml(dateStr)}</span>
                    <span class="resident-event-sep" aria-hidden="true">—</span>
                    <span class="resident-event-text">${escapeHtml(text)}</span>
                  </li>`;
              })
              .join('')}</ul>`
          : `<p class="resident-empty">${
              statusKey === 'left'
                ? 'Moved out of Cedar Valley.'
                : 'Living in Cedar Valley since Mar 2026.'
            }</p>`;

      this.infoEl.className = 'street-info street-info-resident';
      this.infoEl.dataset.status = meta.tone;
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
  }

  bindEvents() {
    if (!this.host) return;

    if (this.backBtn) {
      this.backBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) {
        e.preventDefault();
        this.close();
      }
    });

    // Desktop wheel: scroll-out exits back to town; scroll-in gently zooms inside street view
    this.host.addEventListener(
      'wheel',
      (e) => {
        if (!this.isOpen()) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.deltaY > 0) {
          const cur = this.renderer.getTargetZoom();
          if (cur > 1.04) {
            this.renderer.setTargetZoom(Math.max(1, cur - 0.14));
          } else {
            this.close();
          }
        } else if (e.deltaY < 0) {
          const cur = this.renderer.getTargetZoom();
          this.renderer.setTargetZoom(Math.min(1.28, cur + 0.08));
        }
      },
      { passive: false },
    );

    // Prevent Safari/iOS page pinch zoom
    const preventGesture = (e) => {
      if (this.isActive()) e.preventDefault();
    };
    this.host.addEventListener('gesturestart', preventGesture, { passive: false });
    this.host.addEventListener('gesturechange', preventGesture, { passive: false });
    this.host.addEventListener('gestureend', preventGesture, { passive: false });

    // TouchEvents pinch handling (works on phones & CDP Input.dispatchTouchEvent / synthetic TouchEvents)
    this.host.addEventListener(
      'touchstart',
      (e) => {
        if (!this.isActive()) return;
        if (e.touches.length >= 2) {
          e.preventDefault();
          this.activeTouchPinch = true;
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          this.touchPinchStartDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          this.touchPinchStartZoom = this.renderer.getTargetZoom();
        }
      },
      { passive: false },
    );

    this.host.addEventListener(
      'touchmove',
      (e) => {
        if (!this.isActive()) return;
        if (e.touches.length >= 2) {
          e.preventDefault();
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          if (!this.activeTouchPinch || this.touchPinchStartDist <= 0) {
            this.activeTouchPinch = true;
            this.touchPinchStartDist = dist;
            this.touchPinchStartZoom = this.renderer.getTargetZoom();
            return;
          }
          const ratio = dist / Math.max(1, this.touchPinchStartDist);
          const nextZoom = this.touchPinchStartZoom * ratio;
          if (
            this.isOpen() &&
            (nextZoom < 0.9 || (this.touchPinchStartZoom <= 1.03 && (ratio < 0.86 || this.touchPinchStartDist - dist > 22)))
          ) {
            this.close();
            return;
          }
          if (ratio > 1) {
            this.renderer.setTargetZoom(Math.min(1.28, nextZoom));
          } else {
            this.renderer.setTargetZoom(Math.max(1, nextZoom));
          }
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

    // PointerEvent 2-finger pinch fallback (if PointerEvents are dispatched without TouchEvents)
    this.host.addEventListener('pointerdown', (e) => {
      if (!this.isActive()) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2 && !this.activeTouchPinch) {
        const pts = [...this.pointers.values()];
        this.ptrPinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.ptrPinchStartZoom = this.renderer.getTargetZoom();
      }
    });

    this.host.addEventListener('pointermove', (e) => {
      if (!this.isActive() || !this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2 && !this.activeTouchPinch && this.ptrPinchStartDist > 0) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const ratio = dist / Math.max(1, this.ptrPinchStartDist);
        const nextZoom = this.ptrPinchStartZoom * ratio;
        if (
          this.isOpen() &&
          (nextZoom < 0.9 || (this.ptrPinchStartZoom <= 1.03 && (ratio < 0.86 || this.ptrPinchStartDist - dist > 22)))
        ) {
          this.close();
          return;
        }
        this.renderer.setTargetZoom(ratio > 1 ? Math.min(1.28, nextZoom) : Math.max(1, nextZoom));
      }
    });

    const endPtr = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) {
        this.ptrPinchStartDist = 0;
      }
    };
    this.host.addEventListener('pointerup', endPtr);
    this.host.addEventListener('pointercancel', endPtr);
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
