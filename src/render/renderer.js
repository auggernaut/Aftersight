import { paintValley, drawBirds } from './valley.js';
import { hash2 } from '../sim/rng.js';
import { FLOOR_PX, TILE_H, TILE_W, box, drawTree, line3, makeProjector, mixColor, poly, quad, screenToTile, shade } from './iso.js';
import { drawLot } from './buildings.js';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { computeVitality, getSeason } from '../sim/state.js';

const SEASON_GRASS = {
  spring: { lush: '#9dc95d', dry: '#bf9e63' },
  summer: { lush: '#80ba54', dry: '#b09758' },
  autumn: { lush: '#d1b354', dry: '#aa834e' },
  winter: { lush: '#e1eff3', dry: '#babbad' },
};

const PULSE_COLORS = {
  coop: { stroke: '#2ce0a2', fill: 'rgba(44, 224, 162, 0.24)', badgeBg: '#16654c' },
  growth: { stroke: '#ffe26a', fill: 'rgba(255, 226, 106, 0.24)', badgeBg: '#7a5912' },
  corp: { stroke: '#be75ff', fill: 'rgba(190, 117, 255, 0.26)', badgeBg: '#4f267d' },
  warn: { stroke: '#ff7d5e', fill: 'rgba(255, 125, 94, 0.25)', badgeBg: '#8a2f1c' },
  expire: { stroke: '#f0b66c', fill: 'rgba(240, 182, 108, 0.20)', badgeBg: '#6e4c1e' },
};

const PIN_HIGHLIGHT_COLORS = {
  offer: { stroke: '#c5a6ff', fill: 'rgba(123, 76, 226, 0.28)' },
  request: { stroke: '#5ce8b8', fill: 'rgba(30, 142, 104, 0.28)' },
  ethics: { stroke: '#ff9a85', fill: 'rgba(214, 84, 61, 0.28)' },
  policy: { stroke: '#ffd37a', fill: 'rgba(207, 133, 29, 0.28)' },
};

const DRAG_THRESHOLD_PX = 8;
const WALKER_HIT_TOUCH_PX = 24;
const WALKER_HIT_MOUSE_PX = 16;

export class TownRenderer {
  constructor(
    canvas,
    { stageEl, onTapTile, onTapPin, onTapWalker, onTapHeadline, hasResidentNews, onFrameProject, cardHost } = {},
  ) {
    this.canvas = canvas;
    this.stageEl = stageEl || canvas;
    this.cardHost = cardHost;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.ctx = canvas.getContext('2d');
    this.onTapTile = onTapTile || (() => {});
    this.onTapPin = onTapPin || (() => {});
    this.onTapWalker = onTapWalker || (() => {});
    this.onTapHeadline = onTapHeadline || (() => {});
    this.hasResidentNews = hasResidentNews || (() => false);
    this.onFrameProject = onFrameProject || (() => {});

    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;

    this.title = true;
    this.backdrop = document.createElement('canvas');
    this.land = document.createElement('canvas');
    this.buildings = document.createElement('canvas');
    this.hasManualCamera = false;
    this.cardOpen = false;

    this.autoDayCycle = true;
    this.clock = 0;
    this.selectedTile = null;
    this.focusedPin = null;
    this.refitTimer = 0;
    this.pulses = [];
    this.residentScreenPos = new Map();
    this.activeResidentIds = new Set();
    this.sortedResidentWalkers = [];
    this.lastAgents = null;
    this.hoveringWalker = false;

    this.pointers = new Map();
    this.dragStart = null;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.movedDuringTap = false;
    this.multiTouchGesture = false;

    this.bindEvents();
    this.resize();
  }

  setCardOpen(open) {
    this.cardOpen = open;
    if (!open) {
      this.focusedPin = null;
    }
    this.fitCamera(true);
  }

  getFitZoom() {
    const { width, height, title } = this;
    const top = width < 840 ? 80 : 112;
    const availH = title ? height * 0.51 : Math.min(height * 0.74, (height - top) * 0.91);
    const availW = width * (!title && width < 640 ? 1.46 : 0.97);
    return Math.max(0.18, Math.min(availW / (GRID_SIZE * TILE_W), availH / (GRID_SIZE * TILE_H), 2.2));
  }

  // Ease the camera to center an active pin's tile in the unobstructed area and highlight it
  focusPin(pin, town) {
    if (!pin) return null;
    this.refitTimer = 0;
    this.focusedPin = { id: pin.id, u: pin.u, v: pin.v, kind: pin.kind };
    this.selectedTile = null;
    this.cardOpen = true;

    const { width, height } = this;
    const isMobile = width < 840;
    const tile = town?.get(pin.u, pin.v);
    const z = tile ? tile.elev + 0.3 : 0.3;
    const fitZoom = this.getFitZoom();
    const targetZoom = isMobile
      ? Math.max(this.zoom, Math.min(1.25, fitZoom * 1.18))
      : Math.max(this.zoom, Math.min(1.38, fitZoom * 1.06));

    let targetSX;
    let targetSY;
    if (isMobile) {
      const sheetH = Math.min(height * 0.54, this.cardHost?.offsetHeight || height * 0.48);
      const topSafe = 82;
      targetSX = width * 0.5;
      targetSY = topSafe + Math.max(54, (height - sheetH - topSafe) * 0.55);
    } else {
      const onRightHalf = pin.u - pin.v > 2;
      targetSX = onRightHalf ? width * 0.6 : width * 0.36;
      targetSY = height * 0.5;
    }

    const su = pin.u + 0.5;
    const sv = pin.v + 0.5;
    const panX = targetSX - width / 2 - (su - sv) * (TILE_W / 2) * targetZoom;
    const panY =
      targetSY -
      height / 2 +
      (GRID_SIZE * TILE_H * targetZoom) / 2 -
      (su + sv) * (TILE_H / 2) * targetZoom +
      z * FLOOR_PX * targetZoom;

    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;

    const target = { zoom: targetZoom, panX, panY };
    if (!this.reducedMotion.matches) {
      this.cameraTarget = target;
    } else {
      this.cameraTarget = null;
      Object.assign(this, target);
    }
    return { x: targetSX, y: targetSY };
  }

  clearPinFocus(mode = 'dismiss') {
    this.focusedPin = null;
    this.cardOpen = false;
    this.refitTimer = 0;
    if (mode === 'reset') {
      if (!this.hasManualCamera) this.fitCamera(true);
    } else if (mode === 'choice') {
      if (!this.hasManualCamera) this.refitTimer = 1.25;
    } else if (mode === 'dismiss') {
      if (!this.hasManualCamera) this.fitCamera(true);
    }
  }

  spawnExpiryPuff(u, v, agents, town) {
    this.pulses.push({
      u,
      v,
      tone: 'expire',
      label: '',
      age: 0,
      maxAge: 1.8,
    });
    if (agents && agents.puffs) {
      const tile = town?.get(u, v);
      const elev = tile ? tile.elev : 0;
      for (let i = 0; i < 5; i++) {
        agents.puffs.push({
          u: u + 0.25 + Math.random() * 0.5,
          v: v + 0.25 + Math.random() * 0.5,
          z: elev + 0.45 + i * 0.14,
          age: 0,
          maxAge: 1.45 + Math.random() * 0.4,
          kind: 'dust',
        });
      }
    }
  }

  toggleDayCycle() {
    this.autoDayCycle = !this.autoDayCycle;
    return this.autoDayCycle;
  }

  resetCamera() {
    this.hasManualCamera = false;
    this.nudgeX = 0;
    this.nudgeY = 0;
    this.targetNudgeX = 0;
    this.targetNudgeY = 0;
    this.nudgeHold = 0;
    this.fitCamera();
  }

  // Highlight changed building spots and gently nudge the camera toward the primary change
  focusAndPulse(spots) {
    if (!spots || !spots.length) return;
    const top = spots.slice(0, 6);
    for (let i = 0; i < top.length; i++) {
      const s = top[i];
      this.pulses.push({
        u: s.u,
        v: s.v,
        tone: s.tone || 'growth',
        label: i === 0 ? s.label : '',
        age: 0,
        maxAge: 3.6,
      });
    }
    if (this.pulses.length > 14) {
      this.pulses.splice(0, this.pulses.length - 14);
    }

    // Gentle camera nudge toward the primary changed landmark only if it's far from center
    if (!this.hasManualCamera && !this.reducedMotion.matches) {
      const lead = top[0];
      const { ox, oy } = this.getOrigin();
      const P = makeProjector(ox, oy, this.zoom);
      const [lx, ly] = P(lead.u + 0.5, lead.v + 0.5, 0.2);
      const offCenter = Math.hypot(lx - this.width / 2, ly - this.height / 2);
      if (offCenter > Math.min(this.width, this.height) * 0.34) {
        const hw = (TILE_W / 2) * this.zoom;
        const hh = (TILE_H / 2) * this.zoom;
        const centerU = GRID_SIZE / 2;
        const centerV = GRID_SIZE / 2;
        const dx = (lead.u + 0.5 - centerU - (lead.v + 0.5 - centerV)) * hw;
        const dy = (lead.u + 0.5 - centerU + (lead.v + 0.5 - centerV)) * hh;
        this.targetNudgeX = Math.max(-95, Math.min(95, -dx * 0.32));
        this.targetNudgeY = Math.max(-65, Math.min(65, -dy * 0.32));
        this.nudgeHold = 3.0;
      }
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.backdrop.width = this.canvas.width;
    this.backdrop.height = this.canvas.height;
    const bg = this.backdrop.getContext('2d');
    bg.scale(this.dpr, this.dpr);
    paintValley(bg, this.width, this.height);
    this.fitCamera();
  }

  fitCamera(animate = false) {
    const { width, height, title } = this;
    const sheet = this.cardOpen && width < 840;
    const side = this.cardOpen && !sheet ? (this.cardHost?.offsetWidth || 410) + 20 : 0;
    const bottom = sheet ? this.cardHost?.offsetHeight || height * 0.5 : 0;
    const top = width < 840 ? 80 : 112;
    const centerX = side / 2;
    const centerY = title ? height * 0.043 : sheet ? (top - bottom) / 2 - 4 : Math.min(47, 23 + Math.max(0, 760 - height) * 0.07);
    const availH = title ? height * 0.51 : Math.min(height * 0.74, (height - top - bottom) * 0.91);
    const availW = width * (!title && width < 640 ? 1.46 : 0.97) - side;
    const fit = Math.min(availW / (GRID_SIZE * TILE_W), availH / (GRID_SIZE * TILE_H), 2.2);
    // Keep the player's chosen view centered in the unobstructed area.
    const prev = this.cameraTarget || this;
    const target = this.hasManualCamera
      ? {
          zoom: prev.zoom,
          panX: prev.panX + centerX - this.centerX,
          panY: prev.panY + centerY - this.centerY,
        }
      : { zoom: Math.max(0.18, fit), panX: centerX, panY: centerY };
    this.centerX = centerX;
    this.centerY = centerY;
    this.cameraTarget = null;
    if (animate && !this.reducedMotion.matches) this.cameraTarget = target;
    else Object.assign(this, target);
  }

  zoomBy(factor, x = this.width / 2 + this.centerX, y = this.height / 2 + this.centerY) {
    this.cameraTarget = null;
    this.hasManualCamera = true;
    const old = this.zoom;
    this.zoom = Math.max(0.18, Math.min(3.2, old * factor));
    this.panX += (x - this.width / 2 - this.panX - this.nudgeX) * (1 - this.zoom / old);
    this.panY += (y - this.height / 2 - this.panY - this.nudgeY) * (1 - this.zoom / old);
  }

  getOrigin() {
    const mapH = GRID_SIZE * TILE_H * this.zoom;
    const ox = this.width / 2 + this.panX + this.nudgeX;
    const oy = this.height / 2 - mapH / 2 + this.panY + this.nudgeY;
    return { ox, oy };
  }

  bindEvents() {
    const el = this.stageEl;
    const resetGestureState = () => {
      this.dragStart = null;
      this.pinchStartDist = 0;
      this.movedDuringTap = false;
      this.multiTouchGesture = false;
    };
    const anchorPinch = () => {
      const pts = [...this.pointers.values()];
      this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.pinchStartZoom = this.zoom;
    };

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('blur', () => {
      this.pointers.clear();
      resetGestureState();
    });

    el.addEventListener('pointerdown', (e) => {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
      if (this.pointers.size === 0) {
        resetGestureState();
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        const pinEl = e.target && typeof e.target.closest === 'function' ? e.target.closest('.map-pin') : null;
        const pinId = pinEl ? pinEl.dataset.pinId : null;
        const hlEl = !pinEl && e.target && typeof e.target.closest === 'function' ? e.target.closest('.map-headline') : null;
        if (!pinId) {
          this.cameraTarget = null;
        }
        this.dragStart = {
          x: e.clientX,
          y: e.clientY,
          panX: this.panX,
          panY: this.panY,
          pinId,
          headlineHit: Boolean(hlEl),
        };
      } else {
        this.cameraTarget = null;
        this.movedDuringTap = true;
        this.multiTouchGesture = true;
        this.dragStart = null;
        if (this.pointers.size === 2) {
          anchorPinch();
        } else {
          this.pinchStartDist = 0;
        }
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse' && !this.title) {
          const rect = this.canvas.getBoundingClientRect();
          const hit = Boolean(this.hitTestResidentWalker(e.clientX - rect.left, e.clientY - rect.top, WALKER_HIT_MOUSE_PX));
          if (hit !== this.hoveringWalker) {
            this.hoveringWalker = hit;
            this.canvas.style.cursor = hit ? 'pointer' : '';
          }
        }
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.dragStart) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (this.movedDuringTap || Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
          this.movedDuringTap = true;
          this.cameraTarget = null;
          this.hasManualCamera = true;
          this.targetNudgeX = 0;
          this.targetNudgeY = 0;
          this.panX = this.dragStart.panX + dx;
          this.panY = this.dragStart.panY + dy;
        }
      } else if (this.pointers.size === 2) {
        this.movedDuringTap = true;
        this.cameraTarget = null;
        this.hasManualCamera = true;
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchStartDist <= 0) {
          if (dist > 0) {
            this.pinchStartDist = dist;
            this.pinchStartZoom = this.zoom;
          }
        } else if (dist > 0) {
          this.zoomBy(
            (this.pinchStartZoom * dist) / (this.pinchStartDist * this.zoom),
            (pts[0].x + pts[1].x) / 2,
            (pts[0].y + pts[1].y) / 2,
          );
        }
      }
    });

    const endPointer = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasSingleTap =
        e.type === 'pointerup' &&
        this.pointers.size === 1 &&
        !this.movedDuringTap &&
        !this.multiTouchGesture;
      const tappedPinId = this.dragStart?.pinId || null;
      const tappedHeadline = Boolean(this.dragStart?.headlineHit);
      this.pointers.delete(e.pointerId);

      if (this.pointers.size === 0) {
        resetGestureState();
      } else if (this.pointers.size === 1) {
        this.pinchStartDist = 0;
        const [rem] = this.pointers.values();
        this.dragStart = { x: rem.x, y: rem.y, panX: this.panX, panY: this.panY, pinId: null, headlineHit: false };
        if (this.multiTouchGesture) {
          this.movedDuringTap = true;
        }
      } else if (this.pointers.size === 2) {
        this.dragStart = null;
        anchorPinch();
      } else {
        this.dragStart = null;
        this.pinchStartDist = 0;
      }

      if (wasSingleTap) {
        if (tappedPinId) {
          this.onTapPin(tappedPinId);
          return;
        }
        if (tappedHeadline) {
          this.onTapHeadline();
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const hitRadius = e.pointerType === 'touch' || e.pointerType === 'pen' ? WALKER_HIT_TOUCH_PX : WALKER_HIT_MOUSE_PX;
        const hitWalker = this.hitTestResidentWalker(sx, sy, hitRadius);
        if (hitWalker) {
          this.selectedTile = null;
          this.onTapWalker(hitWalker.id, e.clientX, e.clientY);
          return;
        }
        const { ox, oy } = this.getOrigin();
        const hit = screenToTile(sx, sy, ox, oy, this.zoom);
        const u = Math.floor(hit.u);
        const v = Math.floor(hit.v);
        if (u >= 0 && v >= 0 && u < GRID_SIZE && v < GRID_SIZE) {
          this.selectedTile = { u, v };
          this.onTapTile(u, v, e.clientX, e.clientY);
        } else {
          this.selectedTile = null;
          this.onTapTile(-1, -1, e.clientX, e.clientY);
        }
      }
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);

    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.cameraTarget = null;
        this.hasManualCamera = true;
        const factor = e.deltaY > 0 ? 0.9 : 1.11;
        this.zoomBy(factor, e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  render(town, agents, state, dt) {
    const stepDt = Math.min(dt, 0.08);
    this.clock += stepDt;

    if (this.cameraTarget) {
      const k = 1 - Math.exp(-stepDt * 15);
      for (const key of ['zoom', 'panX', 'panY']) this[key] += (this.cameraTarget[key] - this[key]) * k;
      if (
        Math.abs(this.zoom - this.cameraTarget.zoom) < 0.001 &&
        Math.abs(this.panX - this.cameraTarget.panX) + Math.abs(this.panY - this.cameraTarget.panY) < 0.5
      ) {
        Object.assign(this, this.cameraTarget);
        this.cameraTarget = null;
      }
    }

    // Smooth camera return to valley overview after a choice pulse settles
    if (this.refitTimer > 0) {
      this.refitTimer -= stepDt;
      if (this.refitTimer <= 0) {
        this.refitTimer = 0;
        if (!this.hasManualCamera && !this.focusedPin) {
          this.fitCamera(true);
        }
      }
    }

    // Smooth camera nudge glide & return
    if (this.nudgeHold > 0) {
      this.nudgeHold -= stepDt;
      if (this.nudgeHold <= 0) {
        this.targetNudgeX = 0;
        this.targetNudgeY = 0;
      }
    }
    const ease = 1 - Math.exp(-stepDt * 3.8);
    this.nudgeX += (this.targetNudgeX - this.nudgeX) * ease;
    this.nudgeY += (this.targetNudgeY - this.nudgeY) * ease;

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i].age += stepDt;
      if (this.pulses[i].age >= this.pulses[i].maxAge) {
        this.pulses.splice(i, 1);
      }
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const season = getSeason(state.month);
    const vitality = computeVitality(state);
    const waterHealth = state.forces.energyWater;
    const hazeFactor =
      Math.max(0, (52 - waterHealth) / 52) + (state.flags.dcGasTurbines ? 0.2 : 0) + (state.flags.dieselEmergency ? 0.18 : 0);

    const cycleWave = this.autoDayCycle && !this.title ? (Math.sin(this.clock * 0.16 - 0.6) + 1) / 2 : 0;
    const dusk = this.autoDayCycle ? Math.max(0, (cycleWave - 0.52) / 0.48) * 0.72 : 0;

    const pal = SEASON_GRASS[season];
    ctx.drawImage(this.backdrop, 0, 0, this.width, this.height);
    drawBirds(ctx, this.width, this.height, this.reducedMotion.matches ? 0 : this.clock);
    if (dusk > 0) {
      ctx.fillStyle = `rgba(43, 30, 89, ${dusk})`;
      ctx.fillRect(0, 0, this.width, this.height);
      const starCount = state.flags.darkSky ? 165 : 95;
      for (let i = 0; i < starCount; i++) {
        ctx.fillStyle = `rgba(255,249,200,${Math.min(1, dusk * (state.flags.darkSky ? 0.85 : 0.64) + 0.35 * Math.cos(this.clock + i))})`;
        ctx.fillRect(hash2(i, 1) * this.width, hash2(i, 2) * this.height * (state.flags.darkSky ? 0.28 : 0.21), 1.6, 1.6);
      }
    }

    const { ox, oy } = this.getOrigin();
    const P = makeProjector(ox, oy, this.zoom);

    // Cache the painted town independently of traffic and camera movement.
    // Window lights switch on in two stages. The sky and water animate every frame.
    const light = dusk > 0.35 ? 0.6 : dusk > 0.2 ? 0.23 : 0;
    // Reuse the same raster during the camera glide, and cap GPU memory on phones.
    const resolution = (this.cameraTarget?.zoom ?? this.zoom) * this.dpr;
    const scale = Math.min(2.5, Math.max(1, Math.ceil(resolution * 2) / 2));
    const canopy = Boolean(state.flags.streetCanopy);
    const corpStreets = Boolean(state.flags.corpStreets);
    const muniFiber = Boolean(state.flags.muniFiber);
    const darkSky = Boolean(state.flags.darkSky);
    const envBits =
      (canopy ? 1 : 0) |
      (corpStreets ? 2 : 0) |
      (muniFiber ? 4 : 0) |
      (state.flags.noiseCapped ? 8 : 0) |
      (state.flags.commonsCharter || state.flags.postLaborCharter ? 16 : 0) |
      (darkSky ? 32 : 0);
    const key = [state.month, state.decisionsMade, light, scale, envBits].join('/');
    if (town !== this.lastTown || this.landKey !== key) {
      this.landKey = key;
      this.lastTown = town;
      this.land.width = Math.ceil((GRID_SIZE * TILE_W + 64) * scale);
      this.land.height = Math.ceil((GRID_SIZE * TILE_H + 160) * scale);
      this.buildings.width = this.land.width;
      this.buildings.height = this.land.height;
      const foreground = this.buildings.getContext('2d');
      foreground.scale(scale, scale);
      const terrain = this.land.getContext('2d');
      terrain.scale(scale, scale);
      const project = makeProjector((GRID_SIZE * TILE_W) / 2 + 32, 96, 1);
      const base = mixColor(pal.lush, pal.dry, (65 - vitality) / 50);
      const river = mixColor('#27b8ce', '#767d58', (70 - waterHealth) / 55);
      this.paintTown(terrain, foreground, project, town, base, river, {
        season,
        dusk: light,
        vitality,
        waterHealth,
        canopy,
        corpStreets,
        muniFiber,
        darkSky,
      });
    }
    const bounds = [
      ox - ((GRID_SIZE * TILE_W) / 2 + 32) * this.zoom,
      oy - 96 * this.zoom,
      (this.land.width * this.zoom) / scale,
      (this.land.height * this.zoom) / scale,
    ];
    ctx.drawImage(this.land, ...bounds);
    this.drawCurrent(ctx, P, town);
    this.drawBoats(ctx, P, agents, dusk);
    this.drawAgents(ctx, P, agents, dusk);
    ctx.drawImage(this.buildings, ...bounds);
    if (this.selectedTile) {
      const { u, v } = this.selectedTile;
      const z = town.get(u, v).elev + 0.04;
      poly(
        ctx,
        P,
        [
          [u, v, z],
          [u + 1, v, z],
          [u + 1, v + 1, z],
          [u, v + 1, z],
        ],
        '#ffe88c4a',
        '#fff5af',
        2,
      );
    }
    this.lastAgents = agents;
    this.drawPuffs(ctx, P, agents);
    this.drawDrones(ctx, P, agents, dusk);
    if (!this.title && agents?.residentWalkers?.length) {
      this.drawResidentWalkers(ctx, P, town, agents);
    } else {
      this.activeResidentIds.clear();
    }

    if (dusk > 0.05) {
      ctx.fillStyle = `rgba(18, 28, 52, ${(dusk * 0.53).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (hazeFactor > 0.25) {
      ctx.fillStyle = `rgba(128, 118, 96, ${Math.min(0.22, (hazeFactor - 0.2) * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (dusk > 0.2) {
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, size] of this.lights) {
        const radius = size * this.zoom;
        const px = ox + x * this.zoom,
          py = oy + y * this.zoom;
        const glow = ctx.createRadialGradient(px, py, 0, px, py, radius);
        glow.addColorStop(0, '#ffc457');
        glow.addColorStop(0.18, '#ffa43e6e');
        glow.addColorStop(1, '#ff762600');
        ctx.globalAlpha = (dusk - 0.2) * 1.25;
        ctx.fillStyle = glow;
        ctx.fillRect(px - radius, py - radius, 2 * radius, 2 * radius);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    this.drawPulses(ctx, P, town);
    if (this.focusedPin) {
      const fp = this.focusedPin;
      const tile = town.get(fp.u, fp.v);
      const z = tile ? tile.elev + 0.08 : 0.08;
      const pal = PIN_HIGHLIGHT_COLORS[fp.kind] || PIN_HIGHLIGHT_COLORS.request;
      const wave = (Math.sin(this.clock * 4.5) + 1) * 0.5;
      const pad = 0.06 + wave * 0.1;
      poly(
        ctx,
        P,
        [
          [fp.u - pad, fp.v - pad, z],
          [fp.u + 1 + pad, fp.v - pad, z],
          [fp.u + 1 + pad, fp.v + 1 + pad, z],
          [fp.u - pad, fp.v + 1 + pad, z],
        ],
        pal.fill,
        pal.stroke,
        2.6,
      );
    }
    ctx.restore();
    this.onFrameProject(P, town);
  }

  paintTown(ctx, foreground, P, town, grass, river, env) {
    const n = GRID_SIZE;
    ctx.lineJoin = 'round';
    // Strata along the cut faces, with a narrow grass lip and a cast shadow.
    for (const [depth, left, right] of [
      [4.1, '#0f495b55', '#0f495b55'],
      [3.45, '#604746', '#3c3943'],
      [2.8, '#995f45', '#69474a'],
      [1.85, '#bc8052', '#87584b'],
      [0.85, '#7b542f', '#564039'],
      [0.48, '#648936', '#3e6941'],
    ]) {
      poly(
        ctx,
        P,
        [
          [0, n, 0],
          [n, n, 0],
          [n, n, -depth],
          [0, n, -depth],
        ],
        left,
      );
      poly(
        ctx,
        P,
        [
          [n, 0, 0],
          [n, n, 0],
          [n, n, -depth],
          [n, 0, -depth],
        ],
        right,
      );
    }
    for (let i = 0; i < 230; i++) {
      const pos = hash2(i, 7) * n;
      const z = -0.7 - hash2(i, 9) * 2.45;
      const a = i % 2 ? [pos, n, z] : [n, pos, z];
      const b = i % 2 ? [pos + 0.13, n, z] : [n, pos + 0.13, z];
      line3(ctx, P, a, b, i % 3 ? '#40272e50' : '#ffe39861', 1 + hash2(i, 8) * 2);
    }
    this.lights = [];
    const origin = P(0, 0);
    const light = (u, v, z, size) => {
      const [x, y] = P(u, v, z);
      this.lights.push([x - origin[0], y - origin[1], size]);
    };
    const tiles = [...town.tiles].sort((a, b) => a.u + a.v - b.u - b.v);
    for (const tile of tiles) this.drawGroundTile(ctx, P, tile, town, grass, river);
    // Traffic belongs behind buildings and trees, even when their roofs overhang a road.
    ctx = foreground;
    ctx.lineJoin = 'round';
    for (const tile of tiles) {
      const { u, v, seed, elev } = tile;
      if (tile.kind === 'lot') {
        drawLot(ctx, P, tile, env);
        const lot = tile.lot;
        if (
          lot.level &&
          lot.condition !== 'boarded' &&
          lot.phase !== 'constructing' &&
          ['commercial', 'residential', 'civic_square', 'school', 'clinic'].includes(lot.role)
        ) {
          light(u + 0.58, v + 0.76, elev + 0.65, lot.archetype === 'supper_hall' ? 24 : 15);
        } else if (lot.archetype === 'bot_library' && lot.phase !== 'constructing') {
          light(u + 0.5, v + 0.78, elev + 0.6, 16);
        }
      }
      if (tile.kind === 'road' && (u + v) % 3 === 0) {
        const a = u + 0.09,
          b = v + 0.13;
        const poleCol = env.corpStreets ? '#2a2438' : '#293e4d';
        const lampCol = env.corpStreets
          ? env.dusk ? '#d19eff' : '#efe3ff'
          : env.darkSky
            ? env.dusk ? '#ffaa3b' : '#f2c77c'
            : env.dusk ? '#ffdb73' : '#fff8d7';
        line3(ctx, P, [a, b, elev], [a, b, elev + 1.24], poleCol, 1.6);
        box(ctx, P, a - 0.04, b - 0.04, a + 0.04, b + 0.04, elev + 1.18, elev + 1.48, lampCol);
        if (env.corpStreets) {
          box(ctx, P, a - 0.055, b - 0.055, a + 0.055, b + 0.055, elev + 0.68, elev + 0.94, '#9b52f5');
        } else if (env.muniFiber) {
          box(ctx, P, a - 0.045, b - 0.045, a + 0.045, b + 0.045, elev + 0.72, elev + 0.92, '#29a882');
        }
        light(a, b, elev + 1.33, 23);
      } else if (tile.kind === 'road' && env.canopy && (u + v) % 3 === 1 && elev < 0.2) {
        drawTree(ctx, P, u + 0.08, v + 0.08, elev, 0.44, env.season, false, seed);
      }
      if (tile.kind === 'trees' || tile.kind === 'grass') {
        const wooded = tile.kind === 'trees';
        const count = wooded ? 3 + Math.floor(seed * 3) : seed > 0.55 ? 1 : 0;
        for (let i = 0; i < count; i++) {
          const r = hash2(u + i * 24, v, 42);
          const a = 0.18 + 0.68 * r;
          const b = 0.14 + 0.72 * ((i + 0.5) / count);
          drawTree(
            ctx,
            P,
            u + a,
            v + b,
            elev,
            (wooded ? 0.86 : 0.67) + 0.6 * hash2(v, u, i),
            env.season,
            elev > 0.2 || r > 0.4,
            r,
          );
        }
      }
    }
    // Water falls down the exposed south bank.
    for (const { u, v, kind } of tiles) {
      if (kind !== 'water' || v !== n - 1) continue;
      for (let i = 0; i < 12; i++) {
        const a = u + i / 12,
          b = a + 0.095;
        poly(
          ctx,
          P,
          [
            [a, n, -0.3],
            [b, n, -0.3],
            [b, n, -3.8],
            [a, n, -3.8],
          ],
          shade(river, 1 + hash2(i, 3) * 0.64),
        );
        const [x, y] = P(a, n, -3.7);
        ctx.fillStyle = '#d7ffffc9';
        ctx.beginPath();
        ctx.ellipse(x, y, 5, 2 + hash2(i, 4) * 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawCurrent(ctx, P, town) {
    for (const { kind, u, v } of town.tiles) {
      if (kind !== 'water') continue;
      for (let i = 0; i < 4; i++) {
        const a = u + 0.14 + i * 0.2;
        const b = v + 0.1 + ((this.clock * 0.42 + hash2(i, v)) % 1) * 0.74;
        const alpha = 0.36 + Math.sin(this.clock * 2 + v + i) * 0.32;
        line3(ctx, P, [a, b, -0.31], [a, b + 0.14, -0.31], `rgba(232,255,255,${alpha})`, this.zoom);
        if (v === GRID_SIZE - 1) {
          const z = -0.36 - ((this.clock * 1.6 + hash2(i, 4)) % 1) * 2.4;
          line3(ctx, P, [a, v + 1, z], [a, v + 1, z - 0.7], '#ecffffbb', 1.6 * this.zoom);
        }
      }
    }
  }

  drawGroundTile(ctx, P, tile, town, baseGrass, riverCol) {
    const { u, v, elev: z, kind, seed } = tile;

    if (z > 0.05) {
      poly(
        ctx,
        P,
        [
          [u, v + 1, 0],
          [u + 1, v + 1, 0],
          [u + 1, v + 1, z],
          [u, v + 1, z],
        ],
        '#786e5c',
      );
      poly(
        ctx,
        P,
        [
          [u + 1, v, 0],
          [u + 1, v + 1, 0],
          [u + 1, v + 1, z],
          [u + 1, v, z],
        ],
        '#615849',
      );
    }

    if (kind === 'water') {
      quad(ctx, P, u, v, u + 1, v + 1, riverCol, z, riverCol);
      for (const side of [-1, 1]) {
        if (['water', 'bridge'].includes(town.get(u + side, v)?.kind)) continue;
        const a = side < 0 ? u : u + 1;
        const b = a - side * 0.15;
        quad(ctx, P, a, v, b, v + 1, shade(riverCol, side < 0 ? 0.78 : 1.31), z);
        line3(ctx, P, [a, v, z], [a, v + 1, z], '#d4f4cf', 1.5);
      }
      return;
    }

    if (kind === 'bridge') {
      quad(ctx, P, u, v, u + 1, v + 1, riverCol, -0.35, riverCol);
      quad(ctx, P, u, v + 0.08, u + 1, v + 0.92, '#7b7c80', 0.1, '#4c4d52');
      line3(ctx, P, [u, v + 0.08, 0.26], [u + 1, v + 0.08, 0.26], '#dad4c8', 1.6);
      line3(ctx, P, [u, v + 0.92, 0.26], [u + 1, v + 0.92, 0.26], '#dad4c8', 1.6);
      line3(ctx, P, [u + 0.1, v + 0.5, 0.12], [u + 0.9, v + 0.5, 0.12], '#e8cf78', 1);
      return;
    }

    if (kind === 'road') {
      quad(ctx, P, u, v, u + 1, v + 1, '#e7d4ad', z);
      quad(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.9, '#586070', z + 0.01);
      const eastRoad = isRoadTile(u + 1, v, town);
      const westRoad = isRoadTile(u - 1, v, town);
      const southRoad = isRoadTile(u, v + 1, town);
      const northRoad = isRoadTile(u, v - 1, town);
      if (eastRoad || (u === GRID_SIZE - 1 && westRoad)) quad(ctx, P, u + 0.88, v + 0.1, u + 1, v + 0.9, '#586070', z + 0.01);
      if (westRoad || (u === 0 && eastRoad)) quad(ctx, P, u, v + 0.1, u + 0.12, v + 0.9, '#586070', z + 0.01);
      if (southRoad || (v === GRID_SIZE - 1 && northRoad)) quad(ctx, P, u + 0.1, v + 0.88, u + 0.9, v + 1, '#586070', z + 0.01);
      if (northRoad || (v === 0 && southRoad)) quad(ctx, P, u + 0.1, v, u + 0.9, v + 0.12, '#586070', z + 0.01);

      const alongU = westRoad || eastRoad;
      const alongV = northRoad || southRoad;
      if (alongU && alongV) {
        for (let i = 0; i < 5; i++) {
          const a = 0.2 + i * 0.14;
          if (eastRoad) quad(ctx, P, u + 0.8, v + a, u + 0.96, v + a + 0.068, '#e3dec9', z + 0.02);
          if (southRoad) quad(ctx, P, u + a, v + 0.8, u + a + 0.068, v + 0.96, '#e3dec9', z + 0.02);
        }
      } else {
        for (const a of [0.08, 0.58]) {
          const color = v === 8 || u === 8 ? '#ffc856' : '#b6b8b8';
          if (alongU) line3(ctx, P, [u + a, v + 0.5, z + 0.02], [u + a + 0.29, v + 0.5, z + 0.02], color, 1.1);
          if (alongV) line3(ctx, P, [u + 0.5, v + a, z + 0.02], [u + 0.5, v + a + 0.29, z + 0.02], color, 1.1);
        }
      }
      return;
    }

    const tileCol = shade(baseGrass, 1 + (seed - 0.5) * 0.095);
    quad(ctx, P, u, v, u + 1, v + 1, tileCol, z, tileCol);
    for (let i = 0; i < 11; i++) {
      const a = u + 0.08 + 0.84 * hash2(u, v, i);
      const b = v + 0.08 + 0.84 * hash2(u, v, 35 + i);
      const [x, y] = P(a, b, z);
      ctx.fillStyle = i === 0 ? '#fff9bc' : i % 3 ? '#44793442' : '#ffffdb60';
      ctx.fillRect(x, y, i % 2 ? 1.8 : 3, 1.4);
    }
  }

  drawBoats(ctx, P, agents, dusk) {
    const boats = agents.boats || [];
    if (!boats.length) return;
    const z = -0.3;
    for (const b of boats) {
      // Glide cleanly underneath the Main Street river bridge deck
      if (b.v > 7.72 && b.v < 8.28) continue;
      const { u, v, dir } = b;
      const bob = Math.sin(b.phase) * 0.02;

      if (b.kind === 'kayak') {
        const len = 0.22;
        const wid = 0.075;
        // Delicate V-ripple behind canoe
        line3(ctx, P, [u, v - dir * len, z], [u - 0.1, v - dir * (len + 0.22), z], 'rgba(235, 255, 255, 0.55)', 1.0 * this.zoom);
        line3(ctx, P, [u, v - dir * len, z], [u + 0.1, v - dir * (len + 0.22), z], 'rgba(235, 255, 255, 0.55)', 1.0 * this.zoom);
        poly(
          ctx,
          P,
          [
            [u, v + dir * (len + 0.06), z + 0.08 + bob],
            [u + wid, v, z + 0.08 + bob],
            [u, v - dir * (len + 0.06), z + 0.08 + bob],
            [u - wid, v, z + 0.08 + bob],
          ],
          b.color,
          '#fff6dc',
          0.9,
        );
        const p = P(u, v, z + 0.18 + bob);
        ctx.fillStyle = '#f2cfb4';
        ctx.beginPath();
        ctx.arc(p[0], p[1], Math.max(1.3, 1.8 * this.zoom), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      const isCorp = b.kind === 'corp_barge';
      const len = isCorp ? 0.44 : 0.36;
      const wid = isCorp ? 0.17 : 0.15;

      // Trailing wake lines on the water surface
      const wakeAlpha = isCorp ? 0.62 : 0.44;
      const wakeSpread = isCorp ? 0.22 : 0.15;
      const wakeLen = isCorp ? 0.46 : 0.3;
      line3(ctx, P, [u - wid * 0.6, v - dir * len, z], [u - wakeSpread, v - dir * (len + wakeLen), z], `rgba(235,255,255,${wakeAlpha})`, (isCorp ? 1.8 : 1.2) * this.zoom);
      line3(ctx, P, [u + wid * 0.6, v - dir * len, z], [u + wakeSpread, v - dir * (len + wakeLen), z], `rgba(235,255,255,${wakeAlpha})`, (isCorp ? 1.8 : 1.2) * this.zoom);

      // Barge hull
      box(ctx, P, u - wid, v - len, u + wid, v + len, z + bob, z + 0.22 + bob, b.color, {
        top: isCorp ? '#596070' : '#d6b685',
        edge: 'rgba(18, 32, 42, 0.45)',
      });

      if (isCorp) {
        // Stacked industrial freight containers + beacon
        box(ctx, P, u - wid * 0.76, v - len * 0.65, u + wid * 0.76, v + len * 0.15, z + 0.22 + bob, z + 0.56 + bob, '#7d8799', { edge: null });
        box(ctx, P, u - wid * 0.66, v + len * 0.25, u + wid * 0.66, v + len * 0.78, z + 0.22 + bob, z + 0.48 + bob, '#9b52f5', { edge: null });
        const lamp = P(u, v + dir * (len * 0.85), z + 0.46 + bob);
        ctx.fillStyle = dusk > 0.18 ? '#ffcf66' : '#e6b8ff';
        ctx.beginPath();
        ctx.arc(lamp[0], lamp[1], Math.max(1.8, (dusk > 0.18 ? 3.0 : 2.0) * this.zoom), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Quiet co-op solar barge: timber & orchard crates + dark-blue solar canopy
        box(ctx, P, u - wid * 0.72, v - len * 0.68, u + wid * 0.72, v + len * 0.08, z + 0.22 + bob, z + 0.46 + bob, '#c97e42', { top: '#245880', edge: null });
        box(ctx, P, u - wid * 0.62, v + len * 0.18, u + wid * 0.62, v + len * 0.66, z + 0.22 + bob, z + 0.4 + bob, '#e3a844', { top: '#6cb858', edge: null });
        if (dusk > 0.18) {
          const lamp = P(u, v + dir * (len * 0.78), z + 0.34 + bob);
          ctx.fillStyle = '#ffe58a';
          ctx.beginPath();
          ctx.arc(lamp[0], lamp[1], Math.max(1.6, 2.2 * this.zoom), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawAgents(ctx, P, agents, dusk) {
    for (const veh of agents.vehicles) {
      const p = P(veh.u, veh.v, 0.14);
      const r = veh.kind === 'bot' ? 2.6 * this.zoom : 3.4 * this.zoom;

      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(p[0], p[1] + 1.5 * this.zoom, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      const shuttle = veh.kind === 'shuttle';
      const bot = veh.kind === 'bot';
      const length = shuttle ? 0.24 : bot ? 0.07 : 0.15;
      const w = bot ? 0.061 : 0.09;
      const dx = veh.du ? length : w,
        dy = veh.du ? w : length;
      const { u, v } = veh;
      const trim = shuttle && veh.botOwner === 'keystone' ? '#413953' : '#f9eed9';
      box(ctx, P, u - dx, v - dy, u + dx, v + dy, 0.06, 0.34, veh.color, { edge: null });
      box(ctx, P, u - dx * 0.76, v - dy * 0.76, u + dx * 0.76, v + dy * 0.76, 0.34, shuttle ? 0.78 : 0.55, '#23495d', {
        top: bot || shuttle ? trim : '#b7e0f1',
        edge: null,
      });
      if (dusk > 0.2) {
        ctx.fillStyle = '#fff1ae';
        const [x, y] = P(u + veh.du * length, v + veh.dv * length, 0.19);
        ctx.beginPath();
        ctx.arc(x, y, 1.8 * this.zoom, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const w of agents.walkers) {
      const bob = Math.abs(Math.sin(w.bobPhase)) * 0.08;
      const p = P(w.u, w.v, 0.08 + bob);
      const sz = Math.max(1.1, 2.1 * this.zoom);

      ctx.fillStyle = w.color;
      ctx.fillRect(p[0] - sz * 0.45, p[1] - sz * 1.7, sz * 0.9, sz * 1.4);
      ctx.fillStyle = '#f2cfb4';
      ctx.beginPath();
      ctx.arc(p[0], p[1] - sz * 2.1, sz * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPuffs(ctx, P, agents) {
    for (const puff of agents.puffs) {
      const t = puff.age / puff.maxAge;
      const p = P(puff.u, puff.v, puff.z);
      const radius = (puff.kind === 'dust' ? 3 + t * 6.5 : 4 + t * 11) * this.zoom;
      const alpha = (1 - t) * (puff.kind === 'diesel' ? 0.58 : puff.kind === 'smoke' ? 0.46 : puff.kind === 'dust' ? 0.44 : 0.38);
      if (puff.kind === 'diesel') {
        ctx.fillStyle = `rgba(48, 50, 56, ${alpha.toFixed(3)})`;
      } else if (puff.kind === 'smoke') {
        ctx.fillStyle = `rgba(92, 96, 104, ${alpha.toFixed(3)})`;
      } else if (puff.kind === 'dust') {
        ctx.fillStyle = `rgba(218, 194, 152, ${alpha.toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(240, 246, 252, ${alpha.toFixed(3)})`;
      }
      ctx.beginPath();
      ctx.arc(p[0], p[1], radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawDrones(ctx, P, agents, dusk) {
    const drones = agents.drones || [];
    if (!drones.length) return;
    for (const d of drones) {
      const bob = Math.sin(this.clock * 4.2 + d.phase) * 0.14;
      const z = d.z + bob;
      const ground = P(d.u, d.v, 0.05);
      const pos = P(d.u, d.v, z);
      const r = Math.max(2.6, 4.2 * this.zoom);

      // Soft shadow on the valley below
      ctx.fillStyle = 'rgba(12, 20, 28, 0.22)';
      ctx.beginPath();
      ctx.ellipse(ground[0], ground[1], r * 1.15, r * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle downward scanner cone for surveillance & insurer drones
      if (d.kind === 'patrol' || d.kind === 'insurer') {
        ctx.fillStyle = d.kind === 'patrol' ? 'rgba(158, 84, 245, 0.17)' : 'rgba(227, 85, 66, 0.15)';
        ctx.beginPath();
        ctx.moveTo(pos[0], pos[1]);
        ctx.lineTo(ground[0] - r * 2.4, ground[1]);
        ctx.lineTo(ground[0] + r * 2.4, ground[1]);
        ctx.closePath();
        ctx.fill();
      }

      // Quadrotor arms & body
      const arm = r * 1.45;
      ctx.strokeStyle = '#25303b';
      ctx.lineWidth = Math.max(1.1, 1.3 * this.zoom);
      ctx.beginPath();
      ctx.moveTo(pos[0] - arm, pos[1] - arm * 0.45);
      ctx.lineTo(pos[0] + arm, pos[1] + arm * 0.45);
      ctx.moveTo(pos[0] + arm, pos[1] - arm * 0.45);
      ctx.lineTo(pos[0] - arm, pos[1] + arm * 0.45);
      ctx.stroke();

      ctx.fillStyle = d.kind === 'fire_scout' ? '#24b887' : d.kind === 'patrol' ? '#f7f9fc' : '#e2e7ef';
      ctx.strokeStyle = 'rgba(22, 32, 42, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(pos[0], pos[1], r * 0.95, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Status beacon LED
      const blink = Math.sin(this.clock * 7 + d.phase) > -0.25 || dusk > 0.2;
      if (blink) {
        ctx.fillStyle = d.kind === 'fire_scout' ? '#ffbe42' : d.kind === 'patrol' ? '#9e54f5' : '#e35542';
        ctx.beginPath();
        ctx.arc(pos[0], pos[1], Math.max(1.4, 1.8 * this.zoom), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  projectTile(u, v, town) {
    const { ox, oy } = this.getOrigin();
    const P = makeProjector(ox, oy, this.zoom);
    const tile = town?.get(u, v);
    const elev = tile ? tile.elev : 0;
    const heightOffset =
      tile?.lot && tile.lot.level > 0 ? Math.min(2.4, 0.75 + tile.lot.level * 0.45) : 0.4;
    const [x, y] = P(u + 0.5, v + 0.5, elev + heightOffset);
    const [gx, gy] = P(u + 0.5, v + 0.5, elev);
    return { x, y, gx, gy };
  }

  hitTestResidentWalker(sx, sy, radius = WALKER_HIT_MOUSE_PX) {
    if (this.title || this.activeResidentIds.size === 0) return null;
    let best = null;
    let bestDist = radius;
    for (const id of this.activeResidentIds) {
      const p = this.residentScreenPos.get(id);
      if (!p) continue;
      const dBody = Math.hypot(sx - p.x, sy - p.y);
      const dFoot = Math.hypot(sx - p.gx, sy - p.gy);
      const d = dBody < dFoot ? dBody : dFoot;
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  getResidentScreenPos(id) {
    if (!id || !this.activeResidentIds.has(id)) return null;
    return this.residentScreenPos.get(id) || null;
  }

  getResidentWalkers(agents, town) {
    const walkers = agents?.residentWalkers || [];
    const { ox, oy } = this.getOrigin();
    const P = makeProjector(ox, oy, this.zoom);
    const sz = Math.max(1.85, 3.0 * this.zoom);
    const out = [];
    this.activeResidentIds.clear();
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
      const elev = tile ? tile.elev : 0;
      const bob = w.state === 'walking' ? Math.abs(Math.sin(w.bobPhase)) * 0.09 : 0;
      const [gx, gy] = P(w.u, w.v, elev + 0.02);
      const [px, py] = P(w.u, w.v, elev + 0.06 + bob);
      const cx = px;
      const cy = py - sz * 1.45;
      const topY = py - sz * 3.1;
      const hasNews = Boolean(this.hasResidentNews(w.id));
      let rec = this.residentScreenPos.get(w.id);
      if (!rec) {
        rec = { id: w.id, name: w.name, x: cx, y: cy, gx, gy, topY, u: w.u, v: w.v, status: w.status, hasNews };
        this.residentScreenPos.set(w.id, rec);
      } else {
        rec.name = w.name;
        rec.x = cx;
        rec.y = cy;
        rec.gx = gx;
        rec.gy = gy;
        rec.topY = topY;
        rec.u = w.u;
        rec.v = w.v;
        rec.status = w.status;
        rec.hasNews = hasNews;
      }
      this.activeResidentIds.add(w.id);
      out.push({
        id: w.id,
        name: w.name,
        x: cx,
        y: cy,
        gx,
        gy,
        u: w.u,
        v: w.v,
        status: w.status,
        hasNews,
      });
    }
    return out;
  }

  drawResidentWalkers(ctx, P, town, agents) {
    const walkers = agents.residentWalkers;
    const sorted = this.sortedResidentWalkers;
    sorted.length = 0;
    for (let i = 0; i < walkers.length; i++) {
      sorted.push(walkers[i]);
    }
    sorted.sort((a, b) => a.u + a.v - (b.u + b.v));

    this.activeResidentIds.clear();
    const sz = Math.max(1.85, 3.0 * this.zoom);
    const showNameTag = this.zoom >= 1.1 && (this.width >= 840 || this.zoom >= this.getFitZoom() * 1.4);

    ctx.save();
    if (showNameTag) {
      ctx.font = '700 10.5px "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    for (let i = 0; i < sorted.length; i++) {
      const w = sorted[i];
      const app = w.appearance;
      const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
      const elev = tile ? tile.elev : 0;
      const isWalking = w.state === 'walking';
      const bob = isWalking ? Math.abs(Math.sin(w.bobPhase)) * 0.09 : 0;
      const stride = isWalking ? Math.sin(w.bobPhase) * sz * 0.32 : 0;
      const [gx, gy] = P(w.u, w.v, elev + 0.02);
      const [px, py] = P(w.u, w.v, elev + 0.06 + bob);
      const facing = w.facingX >= 0 ? 1 : -1;

      // 1. Soft status ring under the walker (replaces static home dots)
      const ringFill =
        w.status === 'thriving'
          ? 'rgba(63, 208, 155, 0.28)'
          : w.status === 'struggling'
            ? 'rgba(255, 135, 92, 0.30)'
            : 'rgba(255, 224, 138, 0.28)';
      const ringStroke =
        w.status === 'thriving' ? '#3fd09b' : w.status === 'struggling' ? '#ff875c' : '#ffe08a';

      ctx.fillStyle = ringFill;
      ctx.beginPath();
      ctx.ellipse(gx, gy, sz * 1.6, sz * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = ringStroke;
      ctx.lineWidth = Math.max(1.2, 1.35 * this.zoom);
      ctx.beginPath();
      ctx.ellipse(gx, gy, sz * 1.28, sz * 0.68, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle ground foot shadow
      ctx.fillStyle = 'rgba(13, 26, 30, 0.28)';
      ctx.beginPath();
      ctx.ellipse(gx, gy + sz * 0.06, sz * 0.65, sz * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Little legs with subtle walking stride
      ctx.strokeStyle = '#24303c';
      ctx.lineWidth = Math.max(1.1, sz * 0.28);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - sz * 0.22, py - sz * 0.45);
      ctx.lineTo(px - sz * 0.22 - stride, py + sz * 0.02);
      ctx.moveTo(px + sz * 0.22, py - sz * 0.45);
      ctx.lineTo(px + sz * 0.22 + stride, py + sz * 0.02);
      ctx.stroke();

      // 3. Torso / outfit
      const bodyW = sz * 1.16;
      const bodyH = sz * 1.48;
      const bodyX = px - bodyW / 2;
      const bodyY = py - sz * 1.88;
      ctx.fillStyle = app.outfit;
      ctx.strokeStyle = 'rgba(16, 28, 34, 0.65)';
      ctx.lineWidth = Math.max(0.85, 0.9 * this.zoom);
      ctx.beginPath();
      ctx.roundRect(bodyX, bodyY, bodyW, bodyH, sz * 0.28);
      ctx.fill();
      ctx.stroke();

      // Role body accessories
      const prop = app.prop;
      if (prop === 'apron') {
        // Mei: white diner apron panel across lower torso
        ctx.fillStyle = app.accent;
        ctx.fillRect(px - bodyW * 0.36, bodyY + bodyH * 0.22, bodyW * 0.72, bodyH * 0.72);
      } else if (prop === 'nurse_cross') {
        // Rosa: white chest badge with red cross
        const bw = sz * 0.62;
        const bh = sz * 0.56;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - bw / 2, bodyY + sz * 0.28, bw, bh);
        ctx.fillStyle = app.accent;
        ctx.fillRect(px - sz * 0.08, bodyY + sz * 0.36, sz * 0.16, sz * 0.40);
        ctx.fillRect(px - sz * 0.20, bodyY + sz * 0.48, sz * 0.40, sz * 0.16);
      } else if (prop === 'book') {
        // Jaylen: book held under arm + varsity stripe
        ctx.fillStyle = app.accent;
        ctx.fillRect(px + facing * sz * 0.32 - sz * 0.22, bodyY + sz * 0.34, sz * 0.46, sz * 0.58);
        ctx.fillStyle = '#fff9ea';
        ctx.fillRect(px + facing * sz * 0.32 - sz * 0.14, bodyY + sz * 0.40, sz * 0.30, sz * 0.12);
      } else if (prop === 'laptop') {
        // Priya: tiny silver laptop with glowing cyan screen
        const lx = px + facing * sz * 0.34;
        const ly = bodyY + sz * 0.50;
        ctx.fillStyle = '#d7e3ec';
        ctx.fillRect(lx - sz * 0.30, ly, sz * 0.62, sz * 0.42);
        ctx.fillStyle = app.accent;
        ctx.fillRect(lx - sz * 0.22, ly + sz * 0.06, sz * 0.46, sz * 0.26);
      }

      // 4. Head
      const headY = py - sz * 2.42;
      const headR = sz * 0.58;
      ctx.fillStyle = app.skin;
      ctx.strokeStyle = 'rgba(20, 26, 30, 0.45)';
      ctx.lineWidth = Math.max(0.75, 0.8 * this.zoom);
      ctx.beginPath();
      ctx.arc(px, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 5. Hat / hair silhouette
      let hatTopY = headY - headR;
      if (prop === 'trucker_cap') {
        // Dale: rounded cap crown + forward visor
        ctx.fillStyle = app.accent;
        ctx.beginPath();
        ctx.arc(px, headY - headR * 0.12, headR * 1.04, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#203c58';
        ctx.fillRect(px - headR * 0.15 + facing * headR * 0.25, headY - headR * 0.24, headR * 1.15 * facing, headR * 0.28);
        hatTopY = headY - headR * 1.2;
      } else if (prop === 'straw_hat') {
        // Tessa: wide golden straw sun hat with dark ribbon band
        ctx.fillStyle = app.accent;
        ctx.strokeStyle = '#8f6324';
        ctx.lineWidth = Math.max(0.7, 0.75 * this.zoom);
        ctx.beginPath();
        ctx.ellipse(px, headY - headR * 0.42, headR * 1.65, headR * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px, headY - headR * 0.48, headR * 0.84, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#8a5024';
        ctx.fillRect(px - headR * 0.82, headY - headR * 0.62, headR * 1.64, headR * 0.22);
        hatTopY = headY - headR * 1.38;
      } else if (prop === 'nurse_cross') {
        // Rosa: dark hair + crisp white nurse cap with tiny red cross
        ctx.fillStyle = app.hair;
        ctx.beginPath();
        ctx.arc(px, headY - headR * 0.1, headR * 1.0, Math.PI * 0.95, Math.PI * 0.05);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(20, 42, 48, 0.45)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.roundRect(px - headR * 0.72, headY - headR * 1.38, headR * 1.44, headR * 0.66, sz * 0.12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = app.accent;
        ctx.fillRect(px - sz * 0.07, headY - headR * 1.24, sz * 0.14, sz * 0.28);
        ctx.fillRect(px - sz * 0.15, headY - headR * 1.14, sz * 0.30, sz * 0.12);
        hatTopY = headY - headR * 1.45;
      } else {
        // Hair crown for Jaylen, Mei, Priya & others
        ctx.fillStyle = app.hair;
        ctx.beginPath();
        ctx.arc(px, headY - headR * 0.15, headR * 1.02, Math.PI * 0.95, Math.PI * 0.05);
        ctx.closePath();
        ctx.fill();
        if (prop === 'apron') {
          // Mei: headband accent
          ctx.fillStyle = '#fff5df';
          ctx.fillRect(px - headR * 0.82, headY - headR * 0.56, headR * 1.64, headR * 0.2);
        }
        hatTopY = headY - headR * 1.18;
      }

      const hasNews = Boolean(this.hasResidentNews(w.id));
      let topY = hatTopY;

      // 6. Small name tag only when zoomed in enough to read cleanly
      let tagRight = px;
      let tagTop = hatTopY;
      if (showNameTag) {
        const label = w.name;
        const tw = ctx.measureText(label).width;
        const bw = tw + 10;
        const bh = 15;
        const bx = px - bw / 2;
        const by = hatTopY - bh - 4;
        ctx.fillStyle = 'rgba(13, 45, 51, 0.86)';
        ctx.strokeStyle = 'rgba(255, 251, 239, 0.28)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fffbef';
        ctx.fillText(label, px, by + bh / 2 + 0.5);
        topY = by;
        tagRight = bx + bw + 2.5;
        tagTop = by + 1.5;
      }

      // 7. "Has news" badge above head (or corner of name tag) until card is opened
      if (hasNews) {
        const pulse = (Math.sin(this.clock * 4.5 + i) + 1) * 0.5;
        const nx = showNameTag ? tagRight : px;
        const ny = showNameTag ? tagTop : hatTopY - Math.max(5.5, sz * 1.25) - pulse * 1.4;
        const nr = Math.max(3.3, Math.min(4.8, 3.6 * this.zoom));

        ctx.fillStyle = `rgba(255, 198, 72, ${(0.28 + pulse * 0.24).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(nx, ny, nr + 2.4 + pulse * 1.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ff6b4a';
        ctx.strokeStyle = '#fffbef';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(nx, ny, nr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (!showNameTag) {
          topY = ny - nr - 2;
        }
      }

      // Update cached screen position in place (no per-frame allocation)
      const cx = px;
      const cy = py - sz * 1.45;
      let rec = this.residentScreenPos.get(w.id);
      if (!rec) {
        rec = { id: w.id, name: w.name, x: cx, y: cy, gx, gy, topY, u: w.u, v: w.v, status: w.status, hasNews };
        this.residentScreenPos.set(w.id, rec);
      } else {
        rec.name = w.name;
        rec.x = cx;
        rec.y = cy;
        rec.gx = gx;
        rec.gy = gy;
        rec.topY = topY;
        rec.u = w.u;
        rec.v = w.v;
        rec.status = w.status;
        rec.hasNews = hasNews;
      }
      this.activeResidentIds.add(w.id);
    }
    ctx.restore();
  }

  drawPulses(ctx, P, town) {
    for (const pulse of this.pulses) {
      const tile = town.get(pulse.u, pulse.v);
      const z = tile ? tile.elev + 0.06 : 0.06;
      const t = pulse.age / pulse.maxAge;
      const fade = Math.max(0, 1 - Math.pow(t, 1.8));
      const pal = PULSE_COLORS[pulse.tone] || PULSE_COLORS.growth;
      const wave = (Math.sin(pulse.age * 6) + 1) * 0.5;
      const expand = 0.08 + wave * 0.14;

      ctx.save();
      ctx.globalAlpha = fade;
      poly(
        ctx,
        P,
        [
          [pulse.u - expand, pulse.v - expand, z],
          [pulse.u + 1 + expand, pulse.v - expand, z],
          [pulse.u + 1 + expand, pulse.v + 1 + expand, z],
          [pulse.u - expand, pulse.v + 1 + expand, z],
        ],
        pal.fill,
        pal.stroke,
        2.4,
      );

      // Crisp floating landmark badge above primary changed tile
      if (pulse.label) {
        const anchor = P(pulse.u + 0.5, pulse.v + 0.5, z + 2.8 + t * 0.35);
        ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const tw = ctx.measureText(pulse.label).width;
        const padX = 8;
        const bw = tw + padX * 2;
        const bh = 22;
        const bx = anchor[0] - bw / 2;
        const by = anchor[1] - bh / 2;

        ctx.fillStyle = pal.badgeBg;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 999);
        ctx.fill();
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pulse.label, anchor[0], anchor[1] + 0.5);
      }
      ctx.restore();
    }
  }
}
