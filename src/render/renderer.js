import { paintValley, drawBirds } from './valley.js';
import { hash2 } from '../sim/rng.js';
import { FLOOR_PX, TILE_H, TILE_W, box, drawTree, line3, makeProjector, mixColor, poly, quad, screenToTile, shade } from './iso.js';
import { drawLot, getLotVerticalBounds } from './buildings.js';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { computeVitality, getSeason } from '../sim/state.js';
import { LIVERIES } from '../sim/ambientDirector.js';

// Zero-allocation isometric box helper for hot per-frame agent draw loops
function fastIsoBox(ctx, ox, oy, hw, hh, fl, u0, v0, u1, v1, z0, z1, southCol, eastCol, topCol) {
  const x00 = ox + (u0 - v0) * hw;
  const x10 = ox + (u1 - v0) * hw;
  const x11 = ox + (u1 - v1) * hw;
  const x01 = ox + (u0 - v1) * hw;

  const y00b = oy + (u0 + v0) * hh - z0 * fl;
  const y10b = oy + (u1 + v0) * hh - z0 * fl;
  const y11b = oy + (u1 + v1) * hh - z0 * fl;
  const y01b = oy + (u0 + v1) * hh - z0 * fl;

  const dz = (z1 - z0) * fl;
  const y00t = y00b - dz;
  const y10t = y10b - dz;
  const y11t = y11b - dz;
  const y01t = y01b - dz;

  ctx.fillStyle = southCol;
  ctx.beginPath();
  ctx.moveTo(x01, y01b);
  ctx.lineTo(x11, y11b);
  ctx.lineTo(x11, y11t);
  ctx.lineTo(x01, y01t);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = eastCol;
  ctx.beginPath();
  ctx.moveTo(x10, y10b);
  ctx.lineTo(x11, y11b);
  ctx.lineTo(x11, y11t);
  ctx.lineTo(x10, y10t);
  ctx.closePath();
  ctx.fill();

  if (topCol) {
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(x00, y00t);
    ctx.lineTo(x10, y10t);
    ctx.lineTo(x11, y11t);
    ctx.lineTo(x01, y01t);
    ctx.closePath();
    ctx.fill();
  }
}

const CORP_PAL = {
  south: '#2f3647',
  east: '#1d222e',
  top: '#3e475c',
  stripeSouth: '#9652f0',
  stripeEast: '#7338c4',
  stripeTop: '#b87cff',
  glow: '#d4a6ff',
  accent: '#59637a',
};

const COOP_PAL = {
  south: '#f4f0e4',
  east: '#d6ceba',
  top: '#fffdf7',
  stripeSouth: '#25a87e',
  stripeEast: '#1b8261',
  stripeTop: '#32c797',
  glow: '#52e8b5',
  accent: '#eb8634',
};

const IDLE_MUTED_COLORS = ['#47525e', '#5e5347', '#3f4f5c', '#695b4e', '#485950'];
const GATHER_WARM_COLORS = ['#e05a42', '#e8a832', '#25a87e', '#3c84bd', '#d9763e', '#9b6bc7'];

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
const ATLAS_MAX_W = 1408;
const ATLAS_PAD = 2;

const DYN_VEHICLE = 0;
const DYN_DELIVERY_BOT = 1;
const DYN_WALKER = 2;
const DYN_SITE_EFFECT = 3;
const DYN_SITE_AGENT = 4;
const DYN_RESIDENT = 5;

function compareDepth(a, b) {
  return a.depth - b.depth || a.kind - b.kind || a.idx - b.idx;
}

function compareSpriteDepth(a, b) {
  return a.depth - b.depth || a.order - b.order;
}

function compareSpritePack(a, b) {
  return b.h - a.h || b.w - a.w;
}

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
    this.sprites = [];
    this.dynamicPool = [];
    this.dynamicItems = [];
    this.lastAgents = null;
    this.hoveringWalker = false;
    this.inputBlocked = false;
    this.cameraTween = null;
    this.tweenRasterScale = null;

    this.pointers = new Map();
    this.dragStart = null;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.movedDuringTap = false;
    this.multiTouchGesture = false;

    this.bindEvents();
    this.resize();
  }

  setInputBlocked(blocked) {
    this.inputBlocked = Boolean(blocked);
    if (this.inputBlocked) {
      this.pointers.clear();
      this.dragStart = null;
      this.pinchStartDist = 0;
      this.movedDuringTap = false;
      this.multiTouchGesture = false;
      this.hoveringWalker = false;
      this.canvas.style.cursor = '';
    }
  }

  getCameraState() {
    const base = this.cameraTarget || this;
    return {
      zoom: base.zoom,
      panX: base.panX,
      panY: base.panY,
      hasManualCamera: this.hasManualCamera,
      nudgeX: this.nudgeX,
      nudgeY: this.nudgeY,
    };
  }

  cancelCameraTween() {
    this.cameraTween = null;
    this.tweenRasterScale = null;
  }

  zoomToWorldPoint(u, v, z = 0, { duration = 0.48, targetZoom = null, onDone = null } = {}) {
    this.cameraTarget = null;
    this.refitTimer = 0;
    const { width, height } = this;
    const startZoom = this.zoom;
    const endZoom = targetZoom != null ? targetZoom : Math.max(startZoom * 2.4, Math.min(3.4, this.getFitZoom() * 2.8));

    const { ox, oy } = this.getOrigin();
    const P0 = makeProjector(ox, oy, startZoom);
    const [sx0, sy0] = P0(u, v, z);

    const endPanX = -(u - v) * (TILE_W / 2) * endZoom;
    const endPanY =
      (GRID_SIZE * TILE_H * endZoom) / 2 -
      (u + v) * (TILE_H / 2) * endZoom +
      z * FLOOR_PX * endZoom;

    if (this.reducedMotion.matches || duration <= 0) {
      this.cameraTween = null;
      this.tweenRasterScale = null;
      this.zoom = endZoom;
      this.panX = endPanX;
      this.panY = endPanY;
      this.nudgeX = 0;
      this.nudgeY = 0;
      this.targetNudgeX = 0;
      this.targetNudgeY = 0;
      this.nudgeHold = 0;
      if (onDone) onDone();
      return;
    }

    const res = this.zoom * this.dpr;
    this.tweenRasterScale = Math.min(2.5, Math.max(1, Math.ceil(res * 2) / 2));
    this.cameraTween = {
      mode: 'dive',
      elapsed: 0,
      duration,
      u,
      v,
      z,
      sx0,
      sy0,
      sx1: width / 2,
      sy1: height / 2,
      startZoom,
      endZoom,
      startNudgeX: this.nudgeX,
      startNudgeY: this.nudgeY,
      endPanX,
      endPanY,
      onDone,
    };
  }

  restoreCameraState(saved, { duration = 0.4, onDone = null } = {}) {
    if (!saved) {
      this.cameraTween = null;
      this.tweenRasterScale = null;
      if (onDone) onDone();
      return;
    }
    this.cameraTarget = null;
    this.refitTimer = 0;

    if (this.reducedMotion.matches || duration <= 0) {
      this.cameraTween = null;
      this.tweenRasterScale = null;
      this.zoom = saved.zoom;
      this.panX = saved.panX;
      this.panY = saved.panY;
      this.hasManualCamera = Boolean(saved.hasManualCamera);
      this.nudgeX = saved.nudgeX || 0;
      this.nudgeY = saved.nudgeY || 0;
      this.targetNudgeX = 0;
      this.targetNudgeY = 0;
      this.nudgeHold = 0;
      if (onDone) onDone();
      return;
    }

    if (this.tweenRasterScale == null) {
      const res = saved.zoom * this.dpr;
      this.tweenRasterScale = Math.min(2.5, Math.max(1, Math.ceil(res * 2) / 2));
    }
    this.cameraTween = {
      mode: 'restore',
      elapsed: 0,
      duration,
      startZoom: this.zoom,
      endZoom: saved.zoom,
      startPanX: this.panX,
      startPanY: this.panY,
      endPanX: saved.panX,
      endPanY: saved.panY,
      startNudgeX: this.nudgeX,
      startNudgeY: this.nudgeY,
      endNudgeX: saved.nudgeX || 0,
      endNudgeY: saved.nudgeY || 0,
      savedHasManual: Boolean(saved.hasManualCamera),
      onDone,
    };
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
      if (this.inputBlocked) return;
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
      if (this.inputBlocked) return;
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
        const tapX = e.clientX;
        const tapY = e.clientY;
        const swallowGhostClick = () => {
          const tapAt = performance.now();
          let cleaned = false;
          const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            clearTimeout(timer);
            window.removeEventListener('click', onGhostClick, true);
          };
          const onGhostClick = (ev) => {
            cleanup();
            if (
              performance.now() - tapAt < 240 &&
              Math.hypot(ev.clientX - tapX, ev.clientY - tapY) <= 10
            ) {
              ev.preventDefault();
              ev.stopPropagation();
            }
          };
          const timer = setTimeout(cleanup, 260);
          window.addEventListener('click', onGhostClick, true);
        };

        if (tappedPinId) {
          swallowGhostClick();
          this.onTapPin(tappedPinId);
          return;
        }
        if (tappedHeadline) {
          swallowGhostClick();
          this.onTapHeadline();
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const hitRadius = e.pointerType === 'touch' || e.pointerType === 'pen' ? WALKER_HIT_TOUCH_PX : WALKER_HIT_MOUSE_PX;
        const hitWalker = this.hitTestResidentWalker(sx, sy, hitRadius);
        if (hitWalker) {
          swallowGhostClick();
          this.selectedTile = null;
          this.onTapWalker(hitWalker.id, e.clientX, e.clientY);
          return;
        }
        const { ox, oy } = this.getOrigin();
        const hit = screenToTile(sx, sy, ox, oy, this.zoom);
        const u = Math.floor(hit.u);
        const v = Math.floor(hit.v);
        if (u >= 0 && v >= 0 && u < GRID_SIZE && v < GRID_SIZE) {
          swallowGhostClick();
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
        if (this.inputBlocked) return;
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

    if (this.cameraTween) {
      const tw = this.cameraTween;
      tw.elapsed += stepDt;
      const rawT = Math.min(1, tw.elapsed / Math.max(0.001, tw.duration));
      // Smooth cubic ease-in-out
      const e = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const zRatio = tw.endZoom / Math.max(0.05, tw.startZoom);
      const curZoom = tw.startZoom * Math.pow(zRatio, e);
      this.zoom = curZoom;
      if (tw.mode === 'dive') {
        const sx = tw.sx0 + (tw.sx1 - tw.sx0) * e;
        const sy = tw.sy0 + (tw.sy1 - tw.sy0) * e;
        this.nudgeX = tw.startNudgeX * (1 - e);
        this.nudgeY = tw.startNudgeY * (1 - e);
        this.panX = sx - this.width / 2 - this.nudgeX - (tw.u - tw.v) * (TILE_W / 2) * curZoom;
        this.panY =
          sy -
          this.height / 2 -
          this.nudgeY +
          (GRID_SIZE * TILE_H * curZoom) / 2 -
          (tw.u + tw.v) * (TILE_H / 2) * curZoom +
          tw.z * FLOOR_PX * curZoom;
      } else {
        const panE = Math.abs(tw.endZoom - tw.startZoom) > 0.001
          ? (curZoom - tw.startZoom) / (tw.endZoom - tw.startZoom)
          : e;
        this.panX = tw.startPanX + (tw.endPanX - tw.startPanX) * panE;
        this.panY = tw.startPanY + (tw.endPanY - tw.startPanY) * panE;
        this.nudgeX = tw.startNudgeX + (tw.endNudgeX - tw.startNudgeX) * e;
        this.nudgeY = tw.startNudgeY + (tw.endNudgeY - tw.startNudgeY) * e;
      }
      if (rawT >= 1) {
        this.zoom = tw.endZoom;
        this.panX = tw.endPanX;
        this.panY = tw.endPanY;
        if (tw.mode === 'restore') {
          this.nudgeX = tw.endNudgeX;
          this.nudgeY = tw.endNudgeY;
          this.hasManualCamera = tw.savedHasManual;
        } else {
          this.nudgeX = 0;
          this.nudgeY = 0;
        }
        const cb = tw.onDone;
        this.cameraTween = null;
        this.tweenRasterScale = null;
        if (cb) cb();
      }
    } else if (this.cameraTarget) {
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
    const scale =
      this.tweenRasterScale != null
        ? this.tweenRasterScale
        : Math.min(2.5, Math.max(1, Math.ceil(resolution * 2) / 2));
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
      const terrain = this.land.getContext('2d');
      terrain.scale(scale, scale);
      const project = makeProjector((GRID_SIZE * TILE_W) / 2 + 32, 96, 1);
      const base = mixColor(pal.lush, pal.dry, (65 - vitality) / 50);
      const river = mixColor('#27b8ce', '#767d58', (70 - waterHealth) / 55);
      this.paintTown(
        terrain,
        project,
        town,
        base,
        river,
        {
          season,
          dusk: light,
          vitality,
          waterHealth,
          canopy,
          corpStreets,
          muniFiber,
          darkSky,
        },
        scale,
      );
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
    this.lastAgents = agents;
    this.drawDepthPass(ctx, ox, oy, town, agents, dusk);
    this.drawPuffs(ctx, P, agents);
    this.drawDrones(ctx, ox, oy, agents, dusk);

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
    if (!this.title && agents?.residentWalkers?.length) {
      this.drawResidentWalkerOverlays(ctx, agents);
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

  paintTown(ctx, P, town, grass, river, env, scale) {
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

    // Water falls down the exposed south bank (part of terrain below z = 0).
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

    // Collect per-tile vertical sprites (buildings, trees, road lamps & canopy) so they can
    // be cached once on a single packed atlas canvas and interleaved with moving entities
    // in true isometric back-to-front order each frame.
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const sprites = [];
    const lotSprites = new Map();
    const roadSprites = new Map();
    const treeSprites = new Map();
    let orderSeq = 0;

    const addSprite = (depth, refU, refV, refZ, minX, maxX, minY, maxY, extra = null) => {
      const refWX = (refU - refV) * hw;
      const refWY = (refU + refV) * hh - refZ * FLOOR_PX;
      const worldX = Math.floor((refWX + minX) / 2) * 2;
      const worldY = Math.floor((refWY + minY) / 2) * 2;
      const worldR = Math.ceil((refWX + maxX) / 2) * 2;
      const worldB = Math.ceil((refWY + maxY) / 2) * 2;
      const sp = {
        depth,
        order: orderSeq++,
        worldX,
        worldY,
        w: Math.max(2, worldR - worldX),
        h: Math.max(2, worldB - worldY),
        ax: 0,
        ay: 0,
        sx: 0,
        sy: 0,
        sw: 0,
        sh: 0,
        extra,
      };
      sprites.push(sp);
      return sp;
    };

    for (const tile of tiles) {
      const { u, v, seed, elev } = tile;
      if (tile.kind === 'lot') {
        const b = getLotVerticalBounds(tile);
        if (b) {
          lotSprites.set(tile, addSprite(u + v + 1, u, v, elev, b.minX, b.maxX, b.minY, b.maxY));
        }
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
        const a = u + 0.09;
        const b = v + 0.13;
        roadSprites.set(tile, addSprite(a + b, a, b, elev, -8, 8, -22, 6, 'lamp'));
        light(a, b, elev + 1.33, 23);
      } else if (tile.kind === 'road' && env.canopy && (u + v) % 3 === 1 && elev < 0.2) {
        const a = u + 0.08;
        const b = v + 0.08;
        roadSprites.set(tile, addSprite(a + b, a, b, elev, -8, 10, -18, 6, 'canopy'));
      }
      if (tile.kind === 'trees' || tile.kind === 'grass') {
        const wooded = tile.kind === 'trees';
        const count = wooded ? 3 + Math.floor(seed * 3) : seed > 0.55 ? 1 : 0;
        if (count > 0) {
          const list = [];
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (let i = 0; i < count; i++) {
            const r = hash2(u + i * 24, v, 42);
            const a = 0.18 + 0.68 * r;
            const b = 0.14 + 0.72 * ((i + 0.5) / count);
            const ts = (wooded ? 0.86 : 0.67) + 0.6 * hash2(v, u, i);
            const pine = elev > 0.2 || r > 0.4;
            list.push({ a, b, ts, pine, r });
            const tx = (a - b) * hw;
            const ty = (a + b) * hh;
            if (tx - 12 * ts - 1 < minX) minX = tx - 12 * ts - 1;
            if (tx + 16 * ts + 1 > maxX) maxX = tx + 16 * ts + 1;
            if (ty - 31 * ts - 1 < minY) minY = ty - 31 * ts - 1;
            if (ty + 6 * ts + 1 > maxY) maxY = ty + 6 * ts + 1;
          }
          treeSprites.set(tile, addSprite(u + v + 1, u, v, elev, minX, maxX, minY, maxY, list));
        }
      }
    }

    // Shelf-pack all sprites onto the single offscreen sprite atlas canvas
    const packOrder = [...sprites].sort(compareSpritePack);
    let curX = 0;
    let curY = 0;
    let rowH = 0;
    let atlasW = 2;
    for (let i = 0; i < packOrder.length; i++) {
      const sp = packOrder[i];
      if (curX > 0 && curX + sp.w > ATLAS_MAX_W) {
        curX = 0;
        curY += rowH + ATLAS_PAD;
        rowH = 0;
      }
      sp.ax = curX;
      sp.ay = curY;
      curX += sp.w + ATLAS_PAD;
      if (curX - ATLAS_PAD > atlasW) atlasW = curX - ATLAS_PAD;
      if (sp.h > rowH) rowH = sp.h;
    }
    const atlasH = Math.max(2, curY + rowH);
    const atlasScale =
      Math.ceil(atlasH * scale) > 4096
        ? Math.max(1, Math.floor((4096 / atlasH) * 2) / 2)
        : scale;

    this.buildings.width = Math.ceil(atlasW * atlasScale);
    this.buildings.height = Math.ceil(atlasH * atlasScale);
    const atlasCtx = this.buildings.getContext('2d');
    atlasCtx.scale(atlasScale, atlasScale);
    atlasCtx.lineJoin = 'round';

    for (let i = 0; i < sprites.length; i++) {
      const sp = sprites[i];
      sp.sx = sp.ax * atlasScale;
      sp.sy = sp.ay * atlasScale;
      sp.sw = sp.w * atlasScale;
      sp.sh = sp.h * atlasScale;
    }

    const groundTarget = { ctx, P };
    for (const tile of tiles) {
      const { u, v, seed, elev } = tile;
      if (tile.kind === 'lot') {
        const sp = lotSprites.get(tile);
        if (sp) {
          atlasCtx.save();
          atlasCtx.beginPath();
          atlasCtx.rect(sp.ax, sp.ay, sp.w, sp.h);
          atlasCtx.clip();
          const spP = makeProjector(sp.ax - sp.worldX, sp.ay - sp.worldY, 1);
          drawLot(atlasCtx, spP, tile, env, groundTarget);
          atlasCtx.restore();
        } else {
          drawLot(null, null, tile, env, groundTarget);
        }
      }

      const roadSp = roadSprites.get(tile);
      if (roadSp) {
        atlasCtx.save();
        atlasCtx.beginPath();
        atlasCtx.rect(roadSp.ax, roadSp.ay, roadSp.w, roadSp.h);
        atlasCtx.clip();
        const spP = makeProjector(roadSp.ax - roadSp.worldX, roadSp.ay - roadSp.worldY, 1);
        if (roadSp.extra === 'lamp') {
          const a = u + 0.09,
            b = v + 0.13;
          const poleCol = env.corpStreets ? '#2a2438' : '#293e4d';
          const lampCol = env.corpStreets
            ? env.dusk ? '#d19eff' : '#efe3ff'
            : env.darkSky
              ? env.dusk ? '#ffaa3b' : '#f2c77c'
              : env.dusk ? '#ffdb73' : '#fff8d7';
          line3(atlasCtx, spP, [a, b, elev], [a, b, elev + 1.24], poleCol, 1.6);
          box(atlasCtx, spP, a - 0.04, b - 0.04, a + 0.04, b + 0.04, elev + 1.18, elev + 1.48, lampCol);
          if (env.corpStreets) {
            box(atlasCtx, spP, a - 0.055, b - 0.055, a + 0.055, b + 0.055, elev + 0.68, elev + 0.94, '#9b52f5');
          } else if (env.muniFiber) {
            box(atlasCtx, spP, a - 0.045, b - 0.045, a + 0.045, b + 0.045, elev + 0.72, elev + 0.92, '#29a882');
          }
        } else {
          drawTree(atlasCtx, spP, u + 0.08, v + 0.08, elev, 0.44, env.season, false, seed);
        }
        atlasCtx.restore();
        roadSp.extra = null;
      }

      const treeSp = treeSprites.get(tile);
      if (treeSp) {
        atlasCtx.save();
        atlasCtx.beginPath();
        atlasCtx.rect(treeSp.ax, treeSp.ay, treeSp.w, treeSp.h);
        atlasCtx.clip();
        const spP = makeProjector(treeSp.ax - treeSp.worldX, treeSp.ay - treeSp.worldY, 1);
        const list = treeSp.extra;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          drawTree(atlasCtx, spP, u + t.a, v + t.b, elev, t.ts, env.season, t.pine, t.r);
        }
        atlasCtx.restore();
        treeSp.extra = null;
      }
    }

    sprites.sort(compareSpriteDepth);
    this.sprites = sprites;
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
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      // Glide cleanly underneath the Main Street river bridge deck
      if (b.v > 7.72 && b.v < 8.28) continue;
      const { u, v, dir } = b;
      const bob = Math.sin(b.phase) * 0.02;

      if (b.kind === 'kayak') {
        const len = 0.22;
        const wid = 0.075;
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
      const len = isCorp ? 0.44 : 0.38;
      const wid = isCorp ? 0.17 : 0.15;

      // Trailing wake lines on the water surface
      const wakeAlpha = isCorp ? 0.62 : 0.44;
      const wakeSpread = isCorp ? 0.22 : 0.15;
      const wakeLen = isCorp ? 0.46 : 0.3;
      line3(ctx, P, [u - wid * 0.6, v - dir * len, z], [u - wakeSpread, v - dir * (len + wakeLen), z], `rgba(235,255,255,${wakeAlpha})`, (isCorp ? 1.8 : 1.2) * this.zoom);
      line3(ctx, P, [u + wid * 0.6, v - dir * len, z], [u + wakeSpread, v - dir * (len + wakeLen), z], `rgba(235,255,255,${wakeAlpha})`, (isCorp ? 1.8 : 1.2) * this.zoom);

      // Unified ownership livery hulls (corp: graphite + violet, coop: warm white + emerald + orange)
      if (isCorp) {
        box(ctx, P, u - wid, v - len, u + wid, v + len, z + bob, z + 0.22 + bob, LIVERIES.corp.body, {
          top: '#444c5e',
          edge: 'rgba(14, 18, 28, 0.55)',
        });
        box(ctx, P, u - wid * 0.78, v - len * 0.65, u + wid * 0.78, v + len * 0.15, z + 0.22 + bob, z + 0.56 + bob, '#343b4a', { edge: null });
        box(ctx, P, u - wid * 0.72, v + len * 0.22, u + wid * 0.72, v + len * 0.78, z + 0.22 + bob, z + 0.52 + bob, LIVERIES.corp.stripe, { edge: null });
        const lamp = P(u, v + dir * (len * 0.85), z + 0.5 + bob);
        ctx.fillStyle = dusk > 0.18 ? '#ffcf66' : LIVERIES.corp.glow;
        ctx.beginPath();
        ctx.arc(lamp[0], lamp[1], Math.max(1.8, (dusk > 0.18 ? 3.0 : 2.1) * this.zoom), 0, Math.PI * 2);
        ctx.fill();
      } else {
        box(ctx, P, u - wid, v - len, u + wid, v + len, z + bob, z + 0.22 + bob, LIVERIES.coop.body, {
          top: '#eae3d2',
          edge: 'rgba(18, 38, 34, 0.45)',
        });
        box(ctx, P, u - wid * 0.78, v - len * 0.68, u + wid * 0.78, v + len * 0.12, z + 0.22 + bob, z + 0.48 + bob, LIVERIES.coop.stripe, { top: '#245880', edge: null });
        box(ctx, P, u - wid * 0.64, v + len * 0.2, u + wid * 0.64, v + len * 0.68, z + 0.22 + bob, z + 0.42 + bob, LIVERIES.coop.accent, { top: '#f5b259', edge: null });
        if (dusk > 0.18) {
          const lamp = P(u, v + dir * (len * 0.78), z + 0.36 + bob);
          ctx.fillStyle = '#ffe58a';
          ctx.beginPath();
          ctx.arc(lamp[0], lamp[1], Math.max(1.6, 2.2 * this.zoom), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawDepthPass(ctx, ox, oy, town, agents, dusk) {
    const zoom = this.zoom;
    const hw = (TILE_W / 2) * zoom;
    const hh = (TILE_H / 2) * zoom;
    const fl = FLOOR_PX * zoom;
    const clock = this.clock;
    const atlas = this.buildings;
    const sprites = this.sprites;
    const viewW = this.width;
    const viewH = this.height;

    const pool = this.dynamicPool;
    const dyn = this.dynamicItems;
    let dynCount = 0;

    const pushDyn = (depth, kind, ref, idx) => {
      let item = pool[dynCount];
      if (!item) {
        item = { depth, kind, ref, idx };
        pool[dynCount] = item;
      } else {
        item.depth = depth;
        item.kind = kind;
        item.ref = ref;
        item.idx = idx;
      }
      dyn[dynCount++] = item;
    };

    if (agents) {
      const vehicles = agents.vehicles;
      if (vehicles) {
        for (let i = 0; i < vehicles.length; i++) {
          const veh = vehicles[i];
          pushDyn(veh.u + veh.v, DYN_VEHICLE, veh, i);
        }
      }

      const dBots = agents.deliveryBots;
      if (dBots) {
        for (let i = 0; i < dBots.length; i++) {
          const b = dBots[i];
          pushDyn(b.u + b.v, DYN_DELIVERY_BOT, b, i);
        }
      }

      const walkers = agents.walkers;
      if (walkers) {
        for (let i = 0; i < walkers.length; i++) {
          const w = walkers[i];
          pushDyn(w.u + w.v, DYN_WALKER, w, i);
        }
      }

      const effects = agents.siteEffects;
      if (effects) {
        for (let i = 0; i < effects.length; i++) {
          const ef = effects[i];
          pushDyn(ef.u + ef.v + 1.02, DYN_SITE_EFFECT, ef, i);
        }
      }

      const siteAgents = agents.siteAgents;
      if (siteAgents) {
        for (let i = 0; i < siteAgents.length; i++) {
          const a = siteAgents[i];
          let d = a.u + a.v;
          if (a.kind !== 'idle' && !(a.kind === 'gather' && a.subRole === 'plaza')) {
            const minOwnTile = a.tileU + a.tileV + 1.01;
            if (d < minOwnTile) d = minOwnTile;
          }
          pushDyn(d, DYN_SITE_AGENT, a, i);
        }
      }

      const resWalkers = !this.title ? agents.residentWalkers : null;
      this.activeResidentIds.clear();
      if (resWalkers && resWalkers.length) {
        for (let i = 0; i < resWalkers.length; i++) {
          const w = resWalkers[i];
          pushDyn(w.u + w.v, DYN_RESIDENT, w, i);
        }
      }
    } else {
      this.activeResidentIds.clear();
    }

    dyn.length = dynCount;
    if (dynCount > 1) dyn.sort(compareDepth);

    const wsz = Math.max(1.15, 2.1 * zoom);
    const siteSz = Math.max(1.75, 2.75 * zoom);
    const resSz = Math.max(1.85, 3.0 * zoom);

    const drawDyn = (item) => {
      switch (item.kind) {
        case DYN_VEHICLE:
          this.drawVehicle(ctx, ox, oy, hw, hh, fl, zoom, town, item.ref, dusk);
          break;
        case DYN_DELIVERY_BOT:
          this.drawDeliveryBot(ctx, ox, oy, hw, hh, fl, zoom, town, item.ref);
          break;
        case DYN_WALKER:
          this.drawWalker(ctx, ox, oy, hw, hh, fl, town, item.ref, wsz);
          break;
        case DYN_SITE_EFFECT:
          this.drawSiteEffect(ctx, ox, oy, hw, hh, fl, zoom, clock, item.ref, item.idx);
          break;
        case DYN_SITE_AGENT:
          this.drawSiteAgent(ctx, ox, oy, hw, hh, fl, zoom, town, item.ref, item.idx, siteSz, dusk);
          break;
        case DYN_RESIDENT:
          this.drawResidentWalkerBody(ctx, ox, oy, hw, hh, fl, zoom, town, item.ref, resSz);
          break;
        default:
          break;
      }
    };

    const drawSprite = (sp) => {
      const dx = ox + sp.worldX * zoom;
      const dy = oy + sp.worldY * zoom;
      const dw = sp.w * zoom;
      const dh = sp.h * zoom;
      if (dx + dw < 0 || dy + dh < 0 || dx > viewW || dy > viewH) return;
      ctx.drawImage(atlas, sp.sx, sp.sy, sp.sw, sp.sh, dx, dy, dw, dh);
    };

    const sLen = sprites.length;
    let si = 0;
    let di = 0;
    while (si < sLen && di < dynCount) {
      if (sprites[si].depth <= dyn[di].depth) {
        drawSprite(sprites[si++]);
      } else {
        drawDyn(dyn[di++]);
      }
    }
    while (si < sLen) drawSprite(sprites[si++]);
    while (di < dynCount) drawDyn(dyn[di++]);
  }

  drawVehicle(ctx, ox, oy, hw, hh, fl, zoom, town, veh, dusk) {
    const u = veh.u;
    const v = veh.v;
    const tile = town?.get(Math.floor(u), Math.floor(v));
    const elev = tile ? tile.elev : 0;
    const px = ox + (u - v) * hw;
    const py = oy + (u + v) * hh - (elev + 0.12) * fl;
    const alongU = Math.abs(veh.du) >= Math.abs(veh.dv);
    const kind = veh.kind;

    // Ground shadow
    const sr = (kind === 'autoTruck' || kind === 'humanTruck' || kind === 'fuelTanker' || kind === 'shuttle' ? 4.8 : 3.4) * zoom;
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(px, py + 1.5 * zoom, sr * 1.18, sr * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    if (kind === 'car') {
      const len = 0.15;
      const wid = 0.088;
      const dx = alongU ? len : wid;
      const dy = alongU ? wid : len;
      const col = veh.color;
      fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.06, elev + 0.34, col, '#2b3340', col);
      fastIsoBox(
        ctx, ox, oy, hw, hh, fl,
        u - dx * 0.72, v - dy * 0.72, u + dx * 0.72, v + dy * 0.72,
        elev + 0.34, elev + 0.56,
        dusk > 0.2 ? '#ffe18c' : '#96c9e0', '#2b4a5e', '#f5efe0',
        );
      } else if (kind === 'humanTruck') {
        const len = 0.23;
        const wid = 0.105;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        // Rear cargo box
        const cabSign = alongU ? (veh.du >= 0 ? 1 : -1) : (veh.dv >= 0 ? 1 : -1);
        const cu = alongU ? u + cabSign * 0.11 : u;
        const cv = alongU ? v : v + cabSign * 0.11;
        const bu = alongU ? u - cabSign * 0.07 : u;
        const bv = alongU ? v : v - cabSign * 0.07;
        const bdx = alongU ? 0.14 : wid;
        const bdy = alongU ? wid : 0.14;
        const cdx = alongU ? 0.08 : wid * 0.92;
        const cdy = alongU ? wid * 0.92 : 0.08;
        // Cargo trailer (warm everyday panel)
        fastIsoBox(ctx, ox, oy, hw, hh, fl, bu - bdx, bv - bdy, bu + bdx, bv + bdy, elev + 0.08, elev + 0.68, '#e3dac8', '#bfb49f', '#f4eee0');
        // Human cab with lit windshield window
        fastIsoBox(ctx, ox, oy, hw, hh, fl, cu - cdx, cv - cdy, cu + cdx, cv + cdy, elev + 0.08, elev + 0.42, veh.color, '#3b424d', veh.color);
        fastIsoBox(
          ctx, ox, oy, hw, hh, fl,
          cu - cdx * 0.85, cv - cdy * 0.85, cu + cdx * 0.85, cv + cdy * 0.85,
          elev + 0.42, elev + 0.62,
          dusk > 0.2 ? '#ffe496' : '#bce6fa', '#78acc4', veh.color,
        );
      } else if (kind === 'autoTruck') {
        // Driverless autonomous truck: NO lit cab window + bold livery stripe + roof sensor dome
        const pal = veh.owner === 'corp' ? CORP_PAL : COOP_PAL;
        const len = 0.25;
        const wid = 0.115;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        // Lower chassis
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.07, elev + 0.28, pal.south, pal.east, null);
        // Prominent livery mid-stripe (bold emerald on co-op, vivid violet on corp)
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 1.02, v - dy * 1.02, u + dx * 1.02, v + dy * 1.02, elev + 0.28, elev + 0.50, pal.stripeSouth, pal.stripeEast, null);
        // Upper sealed cabless cargo shell (dark sensor visor, zero lit cab glass)
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.94, v - dy * 0.94, u + dx * 0.94, v + dy * 0.94, elev + 0.50, elev + 0.74, pal.south, pal.east, pal.top);
        // Roof livery stripe & orange safety accent on co-op trucks
        if (veh.owner === 'coop') {
          fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.5, v - dy * 0.5, u + dx * 0.5, v + dy * 0.5, elev + 0.74, elev + 0.78, pal.stripeSouth, pal.stripeEast, pal.stripeTop);
          const fx = ox + (u + veh.du * len * 0.85 - (v + veh.dv * len * 0.85)) * hw;
          const fy = oy + (u + veh.du * len * 0.85 + (v + veh.dv * len * 0.85)) * hh - (elev + 0.26) * fl;
          ctx.fillStyle = pal.accent;
          ctx.fillRect(fx - 2.3 * zoom, fy - 1.5 * zoom, 4.6 * zoom, 3.0 * zoom);
        }
        // Rooftop lidar sensor dome
        const domeX = ox + (u + veh.du * 0.09 - (v + veh.dv * 0.09)) * hw;
        const domeY = oy + (u + veh.du * 0.09 + (v + veh.dv * 0.09)) * hh - (elev + 0.82) * fl;
        const dr = Math.max(2.0, 2.7 * zoom);
        ctx.fillStyle = '#181e28';
        ctx.beginPath();
        ctx.arc(domeX, domeY, dr * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.glow;
        ctx.beginPath();
        ctx.arc(domeX, domeY - 0.5 * zoom, dr * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'robotaxi') {
        // Sleek dark graphite + Keystone violet driverless pod with roof lidar puck
        const pal = CORP_PAL;
        const len = 0.17;
        const wid = 0.092;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.06, elev + 0.28, pal.south, pal.east, null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 1.02, v - dy * 1.02, u + dx * 1.02, v + dy * 1.02, elev + 0.28, elev + 0.42, pal.stripeSouth, pal.stripeEast, null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.76, v - dy * 0.76, u + dx * 0.76, v + dy * 0.76, elev + 0.42, elev + 0.60, '#1e2230', '#141722', pal.top);
        const domeX = ox + (u - v) * hw;
        const domeY = oy + (u + v) * hh - (elev + 0.67) * fl;
        ctx.fillStyle = pal.glow;
        ctx.beginPath();
        ctx.arc(domeX, domeY, Math.max(1.6, 2.2 * zoom), 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'shuttle') {
        // Warm-white + emerald + orange co-op community shuttle with visible lit passenger windows
        const pal = COOP_PAL;
        const len = 0.26;
        const wid = 0.112;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.06, elev + 0.34, pal.stripeSouth, pal.stripeEast, null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.96, v - dy * 0.96, u + dx * 0.96, v + dy * 0.96, elev + 0.34, elev + 0.58, '#bfe8f5', '#76acc4', null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.92, v - dy * 0.92, u + dx * 0.92, v + dy * 0.92, elev + 0.58, elev + 0.76, pal.south, pal.east, pal.top);
        // Bold emerald roof stripe so co-op shuttle reads from above too
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.52, v - dy * 0.52, u + dx * 0.52, v + dy * 0.52, elev + 0.76, elev + 0.80, pal.stripeSouth, pal.stripeEast, pal.stripeTop);
        // Tiny rider heads visible inside shuttle windows + orange front accent
        const r1x = ox + (u - veh.du * 0.06 - (v - veh.dv * 0.06)) * hw;
        const r1y = oy + (u - veh.du * 0.06 + (v - veh.dv * 0.06)) * hh - (elev + 0.46) * fl;
        const r2x = ox + (u + veh.du * 0.06 - (v + veh.dv * 0.06)) * hw;
        const r2y = oy + (u + veh.du * 0.06 + (v + veh.dv * 0.06)) * hh - (elev + 0.46) * fl;
        ctx.fillStyle = '#384654';
        ctx.beginPath();
        ctx.arc(r1x, r1y, Math.max(1.1, 1.4 * zoom), 0, Math.PI * 2);
        ctx.arc(r2x, r2y, Math.max(1.1, 1.4 * zoom), 0, Math.PI * 2);
        ctx.fill();
        const bx = ox + (u + veh.du * len * 0.85 - (v + veh.dv * len * 0.85)) * hw;
        const by = oy + (u + veh.du * len * 0.85 + (v + veh.dv * len * 0.85)) * hh - (elev + 0.28) * fl;
        ctx.fillStyle = pal.accent;
        ctx.fillRect(bx - 2.2 * zoom, by - 1.5 * zoom, 4.4 * zoom, 3.0 * zoom);
      } else if (kind === 'serviceVan') {
        const pal = veh.owner === 'corp' ? CORP_PAL : COOP_PAL;
        const len = 0.19;
        const wid = 0.095;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.06, elev + 0.30, pal.south, pal.east, null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 1.01, v - dy * 1.01, u + dx * 1.01, v + dy * 1.01, elev + 0.30, elev + 0.44, pal.stripeSouth, pal.stripeEast, null);
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx * 0.94, v - dy * 0.94, u + dx * 0.94, v + dy * 0.94, elev + 0.44, elev + 0.64, pal.south, pal.east, pal.top);
        const rx = ox + (u - v) * hw;
        const ry = oy + (u + v) * hh - (elev + 0.69) * fl;
        ctx.fillStyle = veh.owner === 'corp' ? pal.glow : pal.accent;
        ctx.fillRect(rx - 2.2 * zoom, ry - 1.1 * zoom, 4.4 * zoom, 2.0 * zoom);
      } else if (kind === 'fuelTanker') {
        const isDiesel = veh.style === 'diesel';
        const len = 0.25;
        const wid = 0.105;
        const dx = alongU ? len : wid;
        const dy = alongU ? wid : len;
        // Chassis
        fastIsoBox(ctx, ox, oy, hw, hh, fl, u - dx, v - dy, u + dx, v + dy, elev + 0.06, elev + 0.26, '#2e333d', '#1c2029', '#3f4654');
        // Tank cylinder body with bold hazard stripe
        fastIsoBox(
          ctx, ox, oy, hw, hh, fl,
          u - dx * 0.88, v - dy * 0.88, u + dx * 0.88, v + dy * 0.88,
          elev + 0.26, elev + 0.56,
          isDiesel ? '#d9a42b' : '#858d9c',
          isDiesel ? '#a67919' : '#59606e',
          isDiesel ? '#f0c451' : '#b2bac9',
        );
        fastIsoBox(
          ctx, ox, oy, hw, hh, fl,
          u - dx * 0.42, v - dy * 0.42, u + dx * 0.42, v + dy * 0.42,
          elev + 0.26, elev + 0.58,
          isDiesel ? '#30343c' : CORP_PAL.stripeSouth,
          isDiesel ? '#1d2026' : CORP_PAL.stripeEast,
          isDiesel ? '#4a4f5c' : CORP_PAL.stripeTop,
        );
      }

      if (dusk > 0.2) {
        const hx = ox + (u + veh.du * 0.16 - (v + veh.dv * 0.16)) * hw;
        const hy = oy + (u + veh.du * 0.16 + (v + veh.dv * 0.16)) * hh - (elev + 0.18) * fl;
      ctx.fillStyle = kind === 'robotaxi' || (kind === 'autoTruck' && veh.owner === 'corp') ? '#d8b0ff' : '#fff1ae';
      ctx.beginPath();
      ctx.arc(hx, hy, 1.8 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawDeliveryBot(ctx, ox, oy, hw, hh, fl, zoom, town, b) {
    const u = b.u;
    const v = b.v;
    const tile = town?.get(Math.floor(u), Math.floor(v));
    const elev = tile ? tile.elev : 0;
    const pal = b.owner === 'corp' ? CORP_PAL : COOP_PAL;
    const px = ox + (u - v) * hw;
    const py = oy + (u + v) * hh - (elev + 0.08) * fl;
    const sz = Math.max(2.6, 3.8 * zoom);

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(px, py + sz * 0.28, sz * 1.18, sz * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3 visible wheels along lower chassis edge (reads as 6-wheel rover)
    ctx.fillStyle = '#181c24';
    const wr = Math.max(0.85, sz * 0.25);
    ctx.beginPath();
    ctx.arc(px - sz * 0.68, py + sz * 0.08, wr, 0, Math.PI * 2);
    ctx.arc(px, py + sz * 0.18, wr, 0, Math.PI * 2);
    ctx.arc(px + sz * 0.68, py + sz * 0.08, wr, 0, Math.PI * 2);
    ctx.fill();

    // Boxy cargo body with high-contrast livery lid/band
    const bw = sz * 1.82;
    const bh = sz * 1.2;
    ctx.fillStyle = pal.south;
    ctx.strokeStyle = b.owner === 'coop' ? 'rgba(15, 58, 46, 0.82)' : 'rgba(16, 20, 30, 0.85)';
    ctx.lineWidth = Math.max(0.85, 0.9 * zoom);
    ctx.fillRect(px - bw * 0.5, py - bh, bw, bh);
    ctx.strokeRect(px - bw * 0.5, py - bh, bw, bh);

    // Bold livery stripe across top half
    ctx.fillStyle = pal.stripeSouth;
    ctx.fillRect(px - bw * 0.5, py - bh, bw, bh * 0.48);

    // Orange safety bumper/tab on co-op bots
    if (b.owner === 'coop') {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(px + bw * 0.16, py - bh * 0.52, bw * 0.34, bh * 0.50);
    }
    // Tiny mast & beacon LED
    const mastTop = py - bh - sz * 0.72;
    ctx.strokeStyle = '#2b3442';
    ctx.lineWidth = Math.max(0.75, 0.85 * zoom);
    ctx.beginPath();
    ctx.moveTo(px - bw * 0.22, py - bh);
    ctx.lineTo(px - bw * 0.22, mastTop);
    ctx.stroke();

    ctx.fillStyle = pal.glow;
    ctx.beginPath();
    ctx.arc(px - bw * 0.22, mastTop, Math.max(1.15, sz * 0.32), 0, Math.PI * 2);
    ctx.fill();
  }

  drawWalker(ctx, ox, oy, hw, hh, fl, town, w, wsz) {
    const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
    const elev = tile ? tile.elev : 0;
    const bob = Math.abs(Math.sin(w.bobPhase)) * 0.08;
    const px = ox + (w.u - w.v) * hw;
    const py = oy + (w.u + w.v) * hh - (elev + 0.08 + bob) * fl;

    ctx.fillStyle = w.color;
    ctx.fillRect(px - wsz * 0.45, py - wsz * 1.7, wsz * 0.9, wsz * 1.4);
    ctx.fillStyle = '#f2cfb4';
    ctx.beginPath();
    ctx.arc(px, py - wsz * 2.1, wsz * 0.45, 0, Math.PI * 2);
    ctx.fill();

    // Bot Library signature: pedestrian walking alongside a tiny warm-white + emerald + orange shared bot
    if (w.carryingBot) {
      const bx = px + wsz * 1.35;
      const by = py - wsz * 0.2;
      ctx.fillStyle = COOP_PAL.south;
      ctx.fillRect(bx - wsz * 0.55, by - wsz * 0.85, wsz * 1.1, wsz * 0.85);
      ctx.fillStyle = COOP_PAL.stripeSouth;
      ctx.fillRect(bx - wsz * 0.55, by - wsz * 0.85, wsz * 1.1, wsz * 0.36);
      ctx.fillStyle = COOP_PAL.accent;
      ctx.fillRect(bx + wsz * 0.18, by - wsz * 0.42, wsz * 0.35, wsz * 0.35);
    }
  }

  drawSiteEffect(ctx, ox, oy, hw, hh, fl, zoom, clock, ef, i) {
    if (ef.kind === 'river_pulse') {
      // Pipe-side water pulse along the cooling tower base & ridge outflow
      const t = (clock * 1.15 + i * 0.37) % 1;
      const rx = ox + (ef.u + 0.38 - (ef.v + 0.82)) * hw;
      const ry = oy + (ef.u + 0.38 + (ef.v + 0.82)) * hh - (ef.elev + 0.12) * fl;
      ctx.strokeStyle = `rgba(110, 232, 255, ${(1 - t) * 0.85})`;
      ctx.lineWidth = Math.max(1.1, 1.5 * zoom);
      ctx.beginPath();
      ctx.ellipse(rx, ry, (3.2 + t * 8.5) * zoom, (1.6 + t * 4.2) * zoom, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary intake shimmer bead along cooling tower
      const t2 = (clock * 1.6 + i * 0.5) % 1;
      const px = ox + (ef.u + 0.52 - (ef.v + 0.68)) * hw;
      const py = oy + (ef.u + 0.52 + (ef.v + 0.68)) * hh - (ef.elev + ef.h + 0.35 + t2 * 0.45) * fl;
      ctx.fillStyle = `rgba(175, 244, 255, ${(1 - t2) * 0.7})`;
      ctx.beginPath();
      ctx.arc(px, py, (1.8 + t2 * 2.4) * zoom, 0, Math.PI * 2);
      ctx.fill();
    } else if (ef.kind === 'fan_shimmer') {
      // Gentle closed-loop dry-cooler spinning fan blades & cool air shimmer on roof
      const topZ = ef.elev + ef.h + 0.35;
      const ang = clock * 4.8 + i * 1.4;
      for (let f = 0; f < 2; f++) {
        const fu = ef.u + 0.34 + f * 0.30;
        const fv = ef.v + 0.65;
        const fx = ox + (fu - fv) * hw;
        const fy = oy + (fu + fv) * hh - topZ * fl;
        const rad = Math.max(2.0, 3.2 * zoom);
        ctx.strokeStyle = 'rgba(185, 236, 255, 0.72)';
        ctx.lineWidth = Math.max(0.9, 1.1 * zoom);
        ctx.beginPath();
        ctx.ellipse(fx, fy, rad, rad * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Spinning rotor cross
        const ca = Math.cos(ang + f) * rad * 0.85;
        const sa = Math.sin(ang + f) * rad * 0.44;
        ctx.strokeStyle = 'rgba(225, 248, 255, 0.85)';
        ctx.beginPath();
        ctx.moveTo(fx - ca, fy - sa);
        ctx.lineTo(fx + ca, fy + sa);
        ctx.stroke();
      }
    }
  }

  drawSiteAgent(ctx, ox, oy, hw, hh, fl, zoom, town, a, i, sz, dusk) {
    const tile = town?.get(Math.floor(a.tileU), Math.floor(a.tileV));
    const elev = tile ? tile.elev : 0;
    const baseZ = elev + (a.zOff || 0.04);
    const px = ox + (a.u - a.v) * hw;
    const py = oy + (a.u + a.v) * hh - baseZ * fl;

    if (a.kind === 'crewBot') {
        // Articulated utility work robot with bob + swinging arm + unmistakable livery
        const pal = a.owner === 'corp' ? CORP_PAL : COOP_PAL;
        const bob = Math.abs(Math.sin(a.phase)) * sz * 0.34;
        const armAng = Math.sin(a.phase * 1.45) * 0.7;
        const by = py - bob;

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.12, sz * 1.1, sz * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tracked base
        ctx.fillStyle = '#1b2029';
        ctx.fillRect(px - sz * 0.75, py - sz * 0.36, sz * 1.5, sz * 0.36);

        // Boxy robot torso
        const rw = sz * 1.32;
        const rh = sz * 1.38;
        ctx.fillStyle = pal.south;
        ctx.strokeStyle = a.owner === 'coop' ? 'rgba(15, 58, 46, 0.85)' : 'rgba(14, 18, 28, 0.85)';
        ctx.lineWidth = Math.max(0.8, 0.85 * zoom);
        ctx.fillRect(px - rw * 0.5, by - rh - sz * 0.26, rw, rh);
        ctx.strokeRect(px - rw * 0.5, by - rh - sz * 0.26, rw, rh);

        // Bold livery chest/head band
        ctx.fillStyle = pal.stripeSouth;
        ctx.fillRect(px - rw * 0.5, by - rh - sz * 0.26, rw, rh * 0.48);

        // Articulated swinging boom arm
        const ax0 = px + rw * 0.45;
        const ay0 = by - rh * 0.72 - sz * 0.26;
        const ax1 = ax0 + Math.cos(armAng) * sz * 1.1;
        const ay1 = ay0 - Math.sin(armAng) * sz * 0.9 - sz * 0.25;
        ctx.strokeStyle = a.owner === 'coop' ? pal.accent : '#646e87';
        ctx.lineWidth = Math.max(1.3, sz * 0.38);
        ctx.beginPath();
        ctx.moveTo(ax0, ay0);
        ctx.lineTo(ax1, ay1);
        ctx.stroke();

        // Tool tip / tiny welding or sensor glint
        const spark = Math.sin(a.phase * 2.2) > 0.35;
        ctx.fillStyle = spark ? (a.owner === 'corp' ? pal.glow : '#ffcf56') : pal.accent;
        ctx.beginPath();
        ctx.arc(ax1, ay1, Math.max(1.0, sz * (spark ? 0.36 : 0.24)), 0, Math.PI * 2);
        ctx.fill();

        // Top optical sensor beacon
        ctx.fillStyle = pal.glow;
        ctx.beginPath();
        ctx.arc(px, by - rh - sz * 0.48, Math.max(1.05, sz * 0.3), 0, Math.PI * 2);
        ctx.fill();
      } else if (a.kind === 'solarCrew') {
        // Co-op solar maintenance technician in emerald vest + orange stripe (+ rolling utility cart)
        const bob = Math.abs(Math.sin(a.phase * 2.1)) * sz * 0.25;
        const pyb = py - bob;

        if (a.hasCart) {
          // Small warm-white & emerald utility cart rolling beside tech 0
          const cx = px - sz * 1.95;
          const cy = py + sz * 0.1;
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + sz * 0.15, sz * 1.1, sz * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COOP_PAL.south;
          ctx.strokeStyle = 'rgba(20, 35, 30, 0.7)';
          ctx.lineWidth = 0.75;
          ctx.fillRect(cx - sz * 0.95, cy - sz * 0.95, sz * 1.9, sz * 0.85);
          ctx.strokeRect(cx - sz * 0.95, cy - sz * 0.95, sz * 1.9, sz * 0.85);
          ctx.fillStyle = COOP_PAL.stripeSouth;
          ctx.fillRect(cx - sz * 0.95, cy - sz * 0.95, sz * 1.9, sz * 0.34);
          ctx.fillStyle = COOP_PAL.accent;
          ctx.fillRect(cx - sz * 0.3, cy - sz * 1.25, sz * 0.65, sz * 0.32);
          ctx.fillStyle = '#1b2029';
          ctx.beginPath();
          ctx.arc(cx - sz * 0.55, cy, Math.max(0.8, sz * 0.24), 0, Math.PI * 2);
          ctx.arc(cx + sz * 0.55, cy, Math.max(0.8, sz * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }

        // Shadow & legs
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.1, sz * 0.65, sz * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d3a46';
        ctx.fillRect(px - sz * 0.36, pyb - sz * 0.55, sz * 0.28, sz * 0.55);
        ctx.fillRect(px + sz * 0.08, pyb - sz * 0.55, sz * 0.28, sz * 0.55);
        // Emerald safety vest + orange high-vis stripe
        ctx.fillStyle = COOP_PAL.stripeSouth;
        ctx.fillRect(px - sz * 0.52, pyb - sz * 1.72, sz * 1.04, sz * 1.22);
        ctx.fillStyle = COOP_PAL.accent;
        ctx.fillRect(px - sz * 0.52, pyb - sz * 1.12, sz * 1.04, sz * 0.26);
        // Head + warm-white hard hat
        ctx.fillStyle = '#f2cfb4';
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 2.12, sz * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COOP_PAL.top;
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 2.24, sz * 0.48, Math.PI, 0);
        ctx.fill();
      } else if (a.kind === 'worker') {
        // Co-op workshop / farm worker in emerald vest working alongside co-op bots
        const bob = Math.abs(Math.sin(a.phase * 2.0)) * sz * 0.24;
        const pyb = py - bob;
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.1, sz * 0.6, sz * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#33414e';
        ctx.fillRect(px - sz * 0.32, pyb - sz * 0.52, sz * 0.64, sz * 0.52);
        ctx.fillStyle = COOP_PAL.stripeSouth;
        ctx.fillRect(px - sz * 0.48, pyb - sz * 1.68, sz * 0.96, sz * 1.18);
        ctx.fillStyle = COOP_PAL.accent;
        ctx.fillRect(px - sz * 0.48, pyb - sz * 1.05, sz * 0.96, sz * 0.24);
        ctx.fillStyle = '#f0ccb0';
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 2.08, sz * 0.43, 0, Math.PI * 2);
        ctx.fill();
      } else if (a.kind === 'picket') {
        // Union striker pacing with a raised picket placard bobbing overhead
        const bob = Math.abs(Math.sin(a.phase * 2.2)) * sz * 0.32;
        const pyb = py - bob;
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.1, sz * 0.65, sz * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        // Torso
        ctx.fillStyle = a.color;
        ctx.fillRect(px - sz * 0.46, pyb - sz * 1.65, sz * 0.92, sz * 1.3);
        // Head
        ctx.fillStyle = '#f2cfb4';
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 2.04, sz * 0.43, 0, Math.PI * 2);
        ctx.fill();
        // Raised picket stick & placard sign
        const sx = px + sz * 0.62;
        const sy = pyb - sz * 2.85 - Math.sin(a.phase * 2.2) * sz * 0.18;
        ctx.strokeStyle = '#6b4d32';
        ctx.lineWidth = Math.max(0.85, 0.9 * zoom);
        ctx.beginPath();
        ctx.moveTo(sx, pyb - sz * 0.9);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.fillStyle = '#fff9ec';
        ctx.strokeStyle = '#2d2926';
        ctx.lineWidth = Math.max(0.6, 0.65 * zoom);
        ctx.fillRect(sx - sz * 0.78, sy - sz * 0.82, sz * 1.56, sz * 0.95);
        ctx.strokeRect(sx - sz * 0.78, sy - sz * 0.82, sz * 1.56, sz * 0.95);
        ctx.fillStyle = a.signColor || '#e35542';
        ctx.fillRect(sx - sz * 0.62, sy - sz * 0.56, sz * 1.24, sz * 0.36);
      } else if (a.kind === 'idle') {
        // Idle person lingering/sitting on Town Square plaza
        const sway = Math.sin(a.phase) * sz * 0.1;
        const jacket = a.relaxed
          ? GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length]
          : IDLE_MUTED_COLORS[i % IDLE_MUTED_COLORS.length];
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.08, sz * 0.62, sz * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = jacket;
        ctx.strokeStyle = 'rgba(18, 24, 30, 0.58)';
        ctx.lineWidth = Math.max(0.65, 0.7 * zoom);
        ctx.fillRect(px - sz * 0.44 + sway, py - sz * 1.48, sz * 0.88, sz * 1.22);
        ctx.strokeRect(px - sz * 0.44 + sway, py - sz * 1.48, sz * 0.88, sz * 1.22);
        ctx.fillStyle = '#efd0b6';
        ctx.beginPath();
        ctx.arc(px + sway, py - sz * 1.88, sz * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (a.kind === 'gather') {
        // High-mood lively social cluster person at Town Square / Supper Hall / Co-op Market
        const bob = Math.abs(Math.sin(a.phase)) * sz * 0.22;
        const pyb = py - bob;
        const outfit = GATHER_WARM_COLORS[i % GATHER_WARM_COLORS.length];
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(px, py + sz * 0.08, sz * 0.64, sz * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = outfit;
        ctx.strokeStyle = 'rgba(18, 26, 32, 0.55)';
        ctx.lineWidth = Math.max(0.65, 0.7 * zoom);
        ctx.fillRect(px - sz * 0.46, pyb - sz * 1.62, sz * 0.92, sz * 1.32);
        ctx.strokeRect(px - sz * 0.46, pyb - sz * 1.62, sz * 0.92, sz * 1.32);
        ctx.fillStyle = '#f2cfb4';
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 2.02, sz * 0.43, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      if (dusk > 0.22 && a.subRole === 'supper') {
        ctx.fillStyle = 'rgba(255, 214, 112, 0.22)';
        ctx.beginPath();
        ctx.arc(px, pyb - sz * 1.2, sz * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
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

  drawDrones(ctx, ox, oy, agents, dusk) {
    const drones = agents.drones || [];
    if (!drones.length) return;
    const zoom = this.zoom;
    const hw = (TILE_W / 2) * zoom;
    const hh = (TILE_H / 2) * zoom;
    const fl = FLOOR_PX * zoom;

    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const isCoop = d.owner === 'coop' || d.kind === 'fire_scout';
      const pal = isCoop ? COOP_PAL : CORP_PAL;
      const bob = Math.sin(this.clock * 4.2 + d.phase) * 0.14;
      const z = d.z + bob;
      const gx = ox + (d.u - d.v) * hw;
      const gy = oy + (d.u + d.v) * hh - 0.05 * fl;
      const px = gx;
      const py = oy + (d.u + d.v) * hh - z * fl;
      const r = Math.max(2.6, (d.kind === 'harvester' ? 4.8 : 4.2) * zoom);

      // Soft shadow on the valley below
      ctx.fillStyle = 'rgba(12, 20, 28, 0.22)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, r * 1.15, r * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

      // Downward scanner / crop-sweep cone for corporate drones
      if (d.kind === 'patrol' || d.kind === 'insurer' || d.kind === 'harvester') {
        ctx.fillStyle =
          d.kind === 'insurer'
            ? 'rgba(227, 85, 66, 0.16)'
            : d.kind === 'harvester'
              ? 'rgba(139, 75, 224, 0.18)'
              : 'rgba(158, 84, 245, 0.17)';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(gx - r * 2.4, gy);
        ctx.lineTo(gx + r * 2.4, gy);
        ctx.closePath();
        ctx.fill();
      }

      // Quadrotor arms & body in unified corp/co-op livery
      const arm = r * (d.kind === 'harvester' ? 1.7 : 1.45);
      ctx.strokeStyle = isCoop ? '#2d453d' : '#1b202b';
      ctx.lineWidth = Math.max(1.1, 1.35 * zoom);
      ctx.beginPath();
      ctx.moveTo(px - arm, py - arm * 0.45);
      ctx.lineTo(px + arm, py + arm * 0.45);
      ctx.moveTo(px + arm, py - arm * 0.45);
      ctx.lineTo(px - arm, py + arm * 0.45);
      ctx.stroke();

      // Body shell
      ctx.fillStyle = isCoop ? pal.south : pal.south;
      ctx.strokeStyle = isCoop ? pal.stripeSouth : pal.stripeSouth;
      ctx.lineWidth = Math.max(1.1, 1.25 * zoom);
      ctx.beginPath();
      ctx.ellipse(px, py, r * 0.98, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Livery accent stripe / status beacon LED
      const blink = Math.sin(this.clock * 7 + d.phase) > -0.25 || dusk > 0.2;
      if (blink) {
        ctx.fillStyle = isCoop ? pal.accent : d.kind === 'insurer' ? '#ff6452' : pal.glow;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.4, 1.9 * zoom), 0, Math.PI * 2);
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

  drawResidentWalkerBody(ctx, ox, oy, hw, hh, fl, zoom, town, w, sz) {
    const app = w.appearance;
    const tile = town?.get(Math.floor(w.u), Math.floor(w.v));
    const elev = tile ? tile.elev : 0;
    const isWalking = w.state === 'walking';
    const bob = isWalking ? Math.abs(Math.sin(w.bobPhase)) * 0.09 : 0;
    const stride = isWalking ? Math.sin(w.bobPhase) * sz * 0.32 : 0;
    const gx = ox + (w.u - w.v) * hw;
    const gy = oy + (w.u + w.v) * hh - (elev + 0.02) * fl;
    const px = gx;
    const py = oy + (w.u + w.v) * hh - (elev + 0.06 + bob) * fl;
    const facing = w.facingX >= 0 ? 1 : -1;

    // 1. Soft status ring under the walker (occluded with the character)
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
    ctx.lineWidth = Math.max(1.2, 1.35 * zoom);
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
    ctx.lineCap = 'butt';

    // 3. Torso / outfit
    const bodyW = sz * 1.16;
    const bodyH = sz * 1.48;
    const bodyX = px - bodyW / 2;
    const bodyY = py - sz * 1.88;
    ctx.fillStyle = app.outfit;
    ctx.strokeStyle = 'rgba(16, 28, 34, 0.65)';
    ctx.lineWidth = Math.max(0.85, 0.9 * zoom);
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
    ctx.lineWidth = Math.max(0.75, 0.8 * zoom);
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
      ctx.lineWidth = Math.max(0.7, 0.75 * zoom);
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

    // Update cached screen position in place (no per-frame allocation)
    const hasNews = Boolean(this.hasResidentNews(w.id));
    const cx = px;
    const cy = py - sz * 1.45;
    let rec = this.residentScreenPos.get(w.id);
    if (!rec) {
      rec = {
        id: w.id,
        name: w.name,
        x: cx,
        y: cy,
        gx,
        gy,
        px,
        hatTopY,
        topY: hatTopY,
        u: w.u,
        v: w.v,
        status: w.status,
        hasNews,
      };
      this.residentScreenPos.set(w.id, rec);
    } else {
      rec.name = w.name;
      rec.x = cx;
      rec.y = cy;
      rec.gx = gx;
      rec.gy = gy;
      rec.px = px;
      rec.hatTopY = hatTopY;
      rec.topY = hatTopY;
      rec.u = w.u;
      rec.v = w.v;
      rec.status = w.status;
      rec.hasNews = hasNews;
    }
    this.activeResidentIds.add(w.id);
  }

  drawResidentWalkerOverlays(ctx, agents) {
    const walkers = agents.residentWalkers;
    if (!walkers || !walkers.length) return;
    const sz = Math.max(1.85, 3.0 * this.zoom);
    const showNameTag = this.zoom >= 1.1 && (this.width >= 840 || this.zoom >= this.getFitZoom() * 1.4);

    ctx.save();
    if (showNameTag) {
      ctx.font = '700 10.5px "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const rec = this.residentScreenPos.get(w.id);
      if (!rec) continue;
      const px = rec.px;
      const hatTopY = rec.hatTopY;
      const hasNews = rec.hasNews;
      let topY = hatTopY;

      // Small name tag above buildings when zoomed in enough to read cleanly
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

      // "Has news" badge above head (or corner of name tag) until card is opened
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

      rec.topY = topY;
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
