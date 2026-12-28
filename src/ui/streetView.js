/* Street-level HTML overlay controller & exit gestures.
 * Coordinates the continuous 3D camera swoop in TownRenderer, pauses the sim clock,
 * fades in/out the minimal "← Town" button and compact bottom card, and handles
 * wheel-out, Escape, Back button, and two-finger pinch-in exits.
 */

import { swallowGhostClick } from '../render/renderer.js';
import { renderResidentHistoryHtml } from './residentCard.js';
import { describePerception } from '../sim/perception.js';
import './streetOpinion.css';

const STATUS_META = {
  thriving: { label: 'Thriving', tone: 'thriving' },
  staying: { label: 'Steady', tone: 'staying' },
  struggling: { label: 'Struggling', tone: 'struggling' },
  left: { label: 'Left town', tone: 'left' },
};

const FLIGHT_DURATION_S = 0.7;

const VEHICLE_NAMES = {
  car: 'Car', autoTruck: 'Autonomous freight', humanTruck: 'Freight truck',
  robotaxi: 'Glider robotaxi', shuttle: 'Arc shuttle', serviceVan: 'Service van',
  fuelTanker: 'Fuel tanker', deliveryBot: 'Delivery robot',
};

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
    this.kind = null;
    this.speaker = null;
    this.tip = document.getElementById('streetHint');
    this.wayfinder = document.getElementById('streetLocation');
    this.compass = document.getElementById('streetNeedle');
    if (mapRenderer) mapRenderer.onStreetNavigate = () => this.clearFocus();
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
      id: this.kind === 'resident' ? this.activeResidentId : this.vehicle?.id ?? null,
      u: this.activeU,
      v: this.activeV,
      transitioning: this.phase === 'entering' || this.phase === 'exiting',
    };
  }

  openResident(resident, state, town, walker = null, { highlightNewest = false, suppressSwoopSfx = false } = {}) {
    if (!resident || !this.host) return;
    const tile = town?.get(resident.u, resident.v) || null;
    const worldU = walker ? walker.u : resident.u + 0.5;
    const worldV = walker ? walker.v : resident.v + 0.5;
    const worldZ = tile ? tile.elev + 0.25 : 0.25;

    this.enter({
      kind: 'resident',
      resident,
      walker,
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

  openTrip(vehicle, town) {
    this.enter({
      kind: 'vehicle', vehicle, town,
      u: Math.floor(vehicle.u), v: Math.floor(vehicle.v),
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

    this.mapRenderer?.clearStreetKeys();
    this.setSpeaker(null);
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
  focusResident(resident, state, town, walker = null, { highlightNewest = false } = {}) {
    if (this.phase !== 'open' || !resident || !this.host) return false;
    const tile = town?.get(resident.u, resident.v) || null;
    const worldU = walker ? walker.u : resident.u + 0.5;
    const worldV = walker ? walker.v : resident.v + 0.5;

    this.mapRenderer?.clearStreetKeys();
    this.setSpeaker(walker);
    this.kind = 'resident';
    this.activeResidentId = resident.id;
    this.activeU = resident.u;
    this.activeV = resident.v;
    this.renderInfo({
      kind: 'resident',
      resident,
      walker,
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

    this.setSpeaker(cfg.walker);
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
      if (!cfg.vehicle) this.host.setAttribute('aria-label', `${cfg.tile?.lot?.label || 'Building'} street view`);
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
    this.setSpeaker(null);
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
    this.setSpeaker(null);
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

  setSpeaker(walker) {
    if (this.speaker) this.speaker.talking = false;
    this.vehicle = null;
    this.speaker = walker || null;
    if (this.speaker) this.speaker.talking = true;
    if (this.mapRenderer) this.mapRenderer.speaker = this.speaker;
    this.hideHint();
  }

  clearFocus() {
    if (this.phase !== 'open' || !this.kind) return;
    this.setSpeaker(null);
    this.kind = null;
    this.activeResidentId = null;
    this.activeU = this.activeV = null;
    this.infoEl.replaceChildren();
    delete this.host.dataset.kind;
    delete this.host.dataset.residentId;
    delete this.host.dataset.status;
    this.host.setAttribute('aria-label', 'Street view');
    this.mapRenderer.releaseStreetFocus();
  }

  inspectTrip(vehicle) {
    this.mapRenderer?.clearStreetKeys();
    this.clearFocus();
    this.kind = 'vehicle';
    this.host.dataset.kind = 'vehicle';
    this.renderTrip(vehicle);
  }

  renderTrip(vehicle) {
    this.vehicle = vehicle;
    this.tripDestination = vehicle.destination;
    this.host.setAttribute('aria-label', 'Trip to ' + vehicle.destination.label);
    this.infoEl.className = 'street-info street-info-building';
    const name = vehicle.humanoid ? 'Stride courier' : vehicle.pickup ? 'Orchard pickup' : VEHICLE_NAMES[vehicle.kind] || 'Delivery robot';
    this.infoEl.innerHTML = `
      <div class="street-bldg-title">${name}</div>
      <div class="street-trip">${escapeHtml(vehicle.origin.label)} <span aria-hidden="true">→</span> ${escapeHtml(vehicle.destination.label)}</div>
      <div class="street-bldg-sub">${escapeHtml(vehicle.purpose)}</div>
    `;
  }

  hideHint() {
    this.tip.hidden = true;
    this.hover = null;
    this.mapRenderer?.clearStreetHover();
    this.host.style.cursor = '';
  }

  // Recheck the target under a stationary pointer as traffic passes by.
  update(now, town) {
    if (this.phase !== 'open') return;
    const rig = this.mapRenderer.streetRig;
    if (!rig) return;
    if (this.vehicle && this.vehicle.destination !== this.tripDestination) this.renderTrip(this.vehicle);
    const tile = town.get(Math.floor(rig.pos.x), Math.floor(rig.pos.z));
    const label = tile?.lot?.label || tile?.label || 'Cedar Valley';
    if (this.wayfinder.textContent !== label) this.wayfinder.textContent = label;
    this.compass.style.transform = `rotate(${rig.yaw + Math.PI}rad)`;
    if (!this.hover || now < this.nextHoverAt) return;
    this.nextHoverAt = now + 100;
    const { x, y } = this.hover;
    const hit = this.mapRenderer.updateStreetHover(x, y);
    this.host.style.cursor = hit ? 'pointer' : 'grab';
    const text = hit?.kind === 'resident' ? `View ${hit.name}`
      : hit?.kind === 'vehicle' ? 'See trip'
      : hit?.kind === 'building' ? town.get(hit.u, hit.v)?.lot?.label : '';
    this.tip.hidden = !text;
    if (text) {
      this.tip.textContent = text;
      this.tip.style.left = Math.min(window.innerWidth - this.tip.offsetWidth - 10, x + 14) + 'px';
      this.tip.style.top = (y < 60 ? y + 18 : y - 38) + 'px';
    }
  }

  renderInfo(cfg) {
    if (!this.infoEl) return;
    this.infoEl.scrollTop = 0;
    if (cfg.vehicle) return this.renderTrip(cfg.vehicle);
    if (cfg.kind === 'resident' && cfg.resident) {
      const resident = cfg.resident;
      const statusKey = resident.status || 'staying';
      const meta = STATUS_META[statusKey] || STATUS_META.staying;
      const home = cfg.walker?.homeTile;
      const place = resident.placeName || (home && cfg.town.get(home.u, home.v)?.lot?.label);
      const roleMeta = place ? `${resident.job} · ${place}` : resident.job;
      const line = cfg.walker?.purpose;
      const showStatus = !resident.neighbor;
      const opinion = showStatus && cfg.state && statusKey !== 'left'
        ? describePerception(cfg.state).residents.find(r => r.id === resident.id) : null;
      const history = resident.history || [];
      const latest = history.at(-1)?.text;
      const situation = resident.situation || (resident.neighbor ? line : null);
      const covered = situation && (latest === situation || latest === `${resident.name}: ${situation}`);
      const opinionHtml = opinion ? `<aside class="street-opinion" aria-label="View of Town Hall">
          <div><strong>Support for Town Hall · ${opinion.support}/100</strong></div>
          <q>${escapeHtml(opinion.reason)}</q>
          ${opinion.memory ? `<small>${escapeHtml(opinion.memory)}</small>` : ''}
        </aside>` : '';
      const historyHtml = history.length ? `<div class="resident-section">
          <div class="resident-section-title">Recent story</div>
          ${renderResidentHistoryHtml(resident, { highlightNewest: Boolean(cfg.highlightNewest) })}
        </div>` : '';
      this.infoEl.className = 'street-info street-info-resident';
      this.infoEl.dataset.status = showStatus ? meta.tone : 'neighbor';
      this.infoEl.dataset.hasNewest = cfg.highlightNewest ? 'true' : 'false';
      this.infoEl.innerHTML = `
        <div class="street-res-head">
          <div class="resident-name-row">
            <h2 class="resident-name">${escapeHtml(resident.name)}</h2>
            ${showStatus ? `<span class="resident-status" data-status="${meta.tone}">${meta.label}</span>` : ''}
          </div>
          <div class="resident-role">${escapeHtml(roleMeta)}</div>
          <button type="button" class="street-dismiss" aria-label="Close profile">×</button>
        </div>
        ${situation && !covered ? `<p class="resident-situation">${escapeHtml(situation)}${/[.!?]$/.test(situation) ? '' : '.'}</p>` : ''}
        ${line && line !== situation ? `<p class="resident-activity"><span>Now</span> ${escapeHtml(line)}</p>` : ''}
        ${cfg.highlightNewest ? `${historyHtml}${opinionHtml}` : `${opinionHtml}${historyHtml}`}
      `;
      this.infoEl.querySelector('.street-dismiss').addEventListener('click', () => this.clearFocus());
      if (cfg.walker) this.mapRenderer.speechStart = this.mapRenderer.clock;
    } else {
      const lot = cfg.tile?.lot;
      const title = lot?.label || cfg.tile?.label || 'Cedar Valley';
      const sub = buildBuildingCaption(lot, cfg.state);
      this.infoEl.className = 'street-info street-info-building';
      delete this.infoEl.dataset.status;
      this.infoEl.innerHTML = `
        <div class="street-bldg-title">${escapeHtml(title)}</div>
        <div class="street-bldg-sub">${escapeHtml(sub)}</div>
        ${cfg.tile?.u === 9 && cfg.tile?.v === 6 ? '<button type="button" data-town-office>Open Town Hall</button>' : ''}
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
    this.hideHint();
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

    let backPtrId = null;
    if (this.backBtn) {
      this.backBtn.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'open') return;
        e.stopPropagation();
        backPtrId = e.isPrimary ? e.pointerId : null;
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
        if (this.multiTouch && e.detail !== 0) return;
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
        if (this.infoEl.contains(e.target) && this.infoEl.scrollHeight > this.infoEl.clientHeight) return;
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
          backPtrId = null;
          // The second finger may start on the card, outside the world’s
          // pointer handler. Never promote the remaining finger to a tap.
          this.lookDrag = null;
          this.multiTouch = true;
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
          this.lookDrag = null;
          this.multiTouch = true;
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
      if (isChromeTarget(e.target) || e.button !== 0) return;
      this.hideHint();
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
          // Use the moving target the player pressed, even if it walks away before release.
          hit: this.mapRenderer?.pickStreetTarget(e.clientX, e.clientY, { pointerType: e.pointerType }),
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
            this.hideHint();
            return;
          }
          this.hover = { x: e.clientX, y: e.clientY };
          this.nextHoverAt = 0;
        }
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.lookDrag && this.lookDrag.id === e.pointerId && !this.activeTouchPinch) {
        const totalDist = Math.hypot(e.clientX - this.lookDrag.startX, e.clientY - this.lookDrag.startY);
        if (!this.lookDrag.moved && totalDist > (e.pointerType === 'mouse' ? 4 : 9)) {
          this.lookDrag.moved = true;
          this.mapRenderer?.clearStreetHover();
          this.host.style.cursor = 'grabbing';
        }
        if (this.lookDrag.moved) {
          const dx = e.clientX - this.lookDrag.lastX;
          const dy = e.clientY - this.lookDrag.lastY;
          const sens = (window.innerWidth < 640 ? 0.0052 : 0.0038) / this._getZoom();
          this.mapRenderer?.streetLook(dx * sens, dy * sens, { immediate: true });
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
      const hit = this.lookDrag?.hit;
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
        if (!hit) return this.clearFocus();
        if (hit.kind === 'resident') {
          this.onSelectResident(hit.id);
        } else if (hit.kind === 'building') {
          this.onSelectBuilding(hit.u, hit.v);
        } else if (hit.kind === 'vehicle') {
          this.inspectTrip(hit.vehicle);
        } else if (hit.kind === 'ground') {
          this.clearFocus();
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
        this.hideHint();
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
