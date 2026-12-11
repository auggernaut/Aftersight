import {
  TILE_H,
  TILE_W,
  drawTree,
  line3,
  makeProjector,
  mixColor,
  poly,
  quad,
  screenToTile,
  shade,
} from './iso.js';
import { drawLot } from './buildings.js';
import { GRID_SIZE, isRoadTile } from '../sim/town.js';
import { computeVitality, getSeason } from '../sim/state.js';

const SEASON_GRASS = {
  spring: { lush: '#7cb558', dry: '#9d976a', skyTop: '#9fd0e8', skyBot: '#e3f1f5' },
  summer: { lush: '#6ea84c', dry: '#a69662', skyTop: '#7cbbe3', skyBot: '#d9edf5' },
  autumn: { lush: '#89a350', dry: '#9e885d', skyTop: '#a4bdd6', skyBot: '#edd9bf' },
  winter: { lush: '#b9ccd1', dry: '#a8a69e', skyTop: '#a8bdcf', skyBot: '#dde7ed' },
};

const PULSE_COLORS = {
  coop: { stroke: '#2ce0a2', fill: 'rgba(44, 224, 162, 0.24)', badgeBg: '#16654c' },
  growth: { stroke: '#ffe26a', fill: 'rgba(255, 226, 106, 0.24)', badgeBg: '#7a5912' },
  corp: { stroke: '#be75ff', fill: 'rgba(190, 117, 255, 0.26)', badgeBg: '#4f267d' },
  warn: { stroke: '#ff7d5e', fill: 'rgba(255, 125, 94, 0.25)', badgeBg: '#8a2f1c' },
};

export class TownRenderer {
  constructor(canvas, { onTapTile } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTapTile = onTapTile || (() => {});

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

    this.hasManualCamera = false;
    this.cardOpen = false;

    this.autoDayCycle = true;
    this.clock = 0;
    this.selectedTile = null;
    this.pulses = [];

    this.pointers = new Map();
    this.dragStart = null;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.movedDuringTap = false;

    this.bindEvents();
    this.resize();
  }

  setCardOpen(open) {
    this.cardOpen = open;
    if (!this.hasManualCamera) {
      this.fitCamera();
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

    // Gentle camera nudge toward the primary changed landmark (clamped so valley stays framed)
    if (!this.hasManualCamera) {
      const lead = top[0];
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

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    if (!this.hasManualCamera) {
      this.fitCamera();
    }
  }

  fitCamera() {
    const isPhone = this.width < 640;
    const mapW = GRID_SIZE * TILE_W;
    const mapH = GRID_SIZE * TILE_H;
    const availH = isPhone && this.cardOpen ? this.height * 0.50 : this.height * 0.80;
    const availW = this.width * 0.94;

    const zoomFit = Math.min(availW / mapW, availH / mapH);
    this.zoom = Math.max(0.45, Math.min(1.45, zoomFit * (isPhone ? 1.08 : 0.98)));
    this.panX = 0;
    this.panY = isPhone && this.cardOpen ? -this.height * 0.18 : isPhone ? 10 : 28;
  }

  getOrigin() {
    const mapH = GRID_SIZE * TILE_H * this.zoom;
    const ox = this.width / 2 + this.panX + this.nudgeX;
    const oy = this.height / 2 - mapH / 2 + this.panY + this.nudgeY;
    return { ox, oy };
  }

  bindEvents() {
    const el = this.canvas;
    window.addEventListener('resize', () => this.resize());

    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.movedDuringTap = false;

      if (this.pointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY, panX: this.panX, panY: this.panY };
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchStartZoom = this.zoom;
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.dragStart) {
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (Math.hypot(dx, dy) > 6) {
          this.movedDuringTap = true;
          this.hasManualCamera = true;
          this.targetNudgeX = 0;
          this.targetNudgeY = 0;
          this.panX = this.dragStart.panX + dx;
          this.panY = this.dragStart.panY + dy;
        }
      } else if (this.pointers.size === 2 && this.pinchStartDist > 0) {
        this.movedDuringTap = true;
        this.hasManualCamera = true;
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.zoom = Math.max(0.45, Math.min(2.4, this.pinchStartZoom * (dist / this.pinchStartDist)));
      }
    });

    const endPointer = (e) => {
      const wasSingleTap = this.pointers.size === 1 && !this.movedDuringTap;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStartDist = 0;
      if (this.pointers.size === 0) this.dragStart = null;

      if (wasSingleTap) {
        const rect = el.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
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
        this.hasManualCamera = true;
        const factor = e.deltaY > 0 ? 0.9 : 1.11;
        this.zoom = Math.max(0.45, Math.min(2.4, this.zoom * factor));
      },
      { passive: false }
    );
  }

  render(town, agents, state, dt) {
    const stepDt = Math.min(dt, 0.08);
    this.clock += stepDt;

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
      Math.max(0, (52 - waterHealth) / 52) +
      (state.flags.dcGasTurbines ? 0.2 : 0) +
      (state.flags.dieselEmergency ? 0.18 : 0);

    const cycleWave = this.autoDayCycle ? (Math.sin(this.clock * 0.16 - 0.6) + 1) / 2 : 0;
    const dusk = this.autoDayCycle ? Math.max(0, (cycleWave - 0.52) / 0.48) * 0.72 : 0;

    const pal = SEASON_GRASS[season];
    const skyTop = dusk > 0.15 ? mixColor(pal.skyTop, '#24344d', dusk) : hazeFactor > 0.2 ? mixColor(pal.skyTop, '#a8a293', Math.min(0.55, hazeFactor)) : pal.skyTop;
    const skyBot = dusk > 0.15 ? mixColor(pal.skyBot, '#5c4b61', dusk * 0.85) : hazeFactor > 0.2 ? mixColor(pal.skyBot, '#cbc0ab', Math.min(0.6, hazeFactor)) : pal.skyBot;
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, skyTop);
    grad.addColorStop(1, skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    const { ox, oy } = this.getOrigin();
    const P = makeProjector(ox, oy, this.zoom);

    this.drawValleySkirt(ctx, P);

    const dryBlend = Math.max(0, Math.min(1, (65 - vitality) / 50));
    const baseGrass = mixColor(pal.lush, pal.dry, dryBlend);
    const riverCol = mixColor('#3e98c4', '#70775e', Math.max(0, Math.min(1, (70 - waterHealth) / 55)));
    const env = { season, dusk, vitality, waterHealth };

    for (let sum = 0; sum <= (GRID_SIZE - 1) * 2; sum++) {
      for (let u = 0; u < GRID_SIZE; u++) {
        const v = sum - u;
        if (v < 0 || v >= GRID_SIZE) continue;
        const tile = town.get(u, v);
        if (!tile) continue;

        this.drawGroundTile(ctx, P, tile, town, baseGrass, riverCol, dusk);

        if (tile.kind === 'lot') {
          drawLot(ctx, P, tile, env);
        } else if (tile.kind === 'trees') {
          const isPine = tile.elev > 0.2 || tile.seed > 0.55;
          drawTree(ctx, P, u + 0.35, v + 0.42, tile.elev, 0.76, season, isPine, tile.seed);
          if (tile.seed > 0.42) {
            drawTree(ctx, P, u + 0.7, v + 0.72, tile.elev, 0.64, season, isPine, tile.seed + 0.3);
          }
        }

        if (this.selectedTile && this.selectedTile.u === u && this.selectedTile.v === v) {
          poly(
            ctx,
            P,
            [[u, v, tile.elev + 0.04], [u + 1, v, tile.elev + 0.04], [u + 1, v + 1, tile.elev + 0.04], [u, v + 1, tile.elev + 0.04]],
            'rgba(255,232,140,0.22)',
            '#ffe580',
            1.8
          );
        }
      }
    }

    this.drawAgents(ctx, P, agents, dusk);
    this.drawPuffs(ctx, P, agents);
    this.drawPulses(ctx, P, town);
    this.drawClouds(ctx, P, agents, dusk);

    if (dusk > 0.05) {
      ctx.fillStyle = `rgba(18, 28, 52, ${(dusk * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    if (hazeFactor > 0.25) {
      ctx.fillStyle = `rgba(128, 118, 96, ${Math.min(0.22, (hazeFactor - 0.2) * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
  }

  drawValleySkirt(ctx, P) {
    const n = GRID_SIZE;
    const depth = -1.35;
    poly(ctx, P, [[0, n, 0], [n, n, 0], [n, n, depth], [0, n, depth]], '#6e5c4b', '#4d3f33', 1);
    poly(ctx, P, [[n, 0, 0], [n, n, 0], [n, n, depth], [n, 0, depth]], '#544639', '#3d3228', 1);
  }

  drawGroundTile(ctx, P, tile, town, baseGrass, riverCol, dusk) {
    const { u, v, elev: z, kind, seed } = tile;

    if (z > 0.05) {
      poly(ctx, P, [[u, v + 1, 0], [u + 1, v + 1, 0], [u + 1, v + 1, z], [u, v + 1, z]], '#786e5c');
      poly(ctx, P, [[u + 1, v, 0], [u + 1, v + 1, 0], [u + 1, v + 1, z], [u + 1, v, z]], '#615849');
    }

    if (kind === 'water') {
      poly(ctx, P, [[u, v, 0], [u + 1, v, 0], [u + 1, v, z], [u, v, z]], '#7f725c');
      poly(ctx, P, [[u, v, 0], [u, v + 1, 0], [u, v + 1, z], [u, v, z]], '#6e624e');
      quad(ctx, P, u, v, u + 1, v + 1, riverCol, z);
      const wave = (Math.sin(this.clock * 2.2 + v * 0.9 + u) + 1) * 0.5;
      if (wave > 0.4) {
        line3(
          ctx,
          P,
          [u + 0.25, v + 0.2 + wave * 0.3, z + 0.02],
          [u + 0.72, v + 0.3 + wave * 0.3, z + 0.02],
          'rgba(230,248,255,0.42)',
          1.1
        );
      }
      return;
    }

    if (kind === 'bridge') {
      quad(ctx, P, u, v, u + 1, v + 1, riverCol, -0.35);
      quad(ctx, P, u, v + 0.08, u + 1, v + 0.92, '#7b7c80', 0.1, '#4c4d52');
      line3(ctx, P, [u, v + 0.08, 0.26], [u + 1, v + 0.08, 0.26], '#dad4c8', 1.6);
      line3(ctx, P, [u, v + 0.92, 0.26], [u + 1, v + 0.92, 0.26], '#dad4c8', 1.6);
      line3(ctx, P, [u + 0.1, v + 0.5, 0.12], [u + 0.9, v + 0.5, 0.12], '#e8cf78', 1);
      return;
    }

    if (kind === 'road') {
      quad(ctx, P, u, v, u + 1, v + 1, '#beb8aa', z);
      quad(ctx, P, u + 0.1, v + 0.1, u + 0.9, v + 0.9, '#575a61', z + 0.01);
      if (isRoadTile(u + 1, v, town)) quad(ctx, P, u + 0.88, v + 0.1, u + 1, v + 0.9, '#575a61', z + 0.01);
      if (isRoadTile(u - 1, v, town)) quad(ctx, P, u, v + 0.1, u + 0.12, v + 0.9, '#575a61', z + 0.01);
      if (isRoadTile(u, v + 1, town)) quad(ctx, P, u + 0.1, v + 0.88, u + 0.9, v + 1, '#575a61', z + 0.01);
      if (isRoadTile(u, v - 1, town)) quad(ctx, P, u + 0.1, v, u + 0.9, v + 0.12, '#575a61', z + 0.01);

      if (v === 8 && u % 2 === 0) {
        line3(ctx, P, [u + 0.25, v + 0.5, z + 0.02], [u + 0.75, v + 0.5, z + 0.02], '#e5cd77', 1);
      } else if (u === 8 && v % 2 === 0) {
        line3(ctx, P, [u + 0.5, v + 0.25, z + 0.02], [u + 0.5, v + 0.75, z + 0.02], '#e5cd77', 1);
      }

      if (v === 8 && u % 2 === 1 && u >= 2 && u <= 13) {
        const lampBase = P(u + 0.14, v + 0.12, z);
        const lampTop = P(u + 0.14, v + 0.12, z + 0.95);
        ctx.strokeStyle = '#3b424d';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(lampBase[0], lampBase[1]);
        ctx.lineTo(lampTop[0], lampTop[1]);
        ctx.stroke();
        if (dusk > 0.2) {
          ctx.fillStyle = `rgba(255, 224, 130, ${(dusk * 0.75).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(lampTop[0], lampTop[1], 5.5 * this.zoom, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    const variance = (seed - 0.5) * 0.08 + ((u + v) % 2 === 0 ? 0.015 : -0.015);
    const tileCol = shade(baseGrass, 1 + variance);
    quad(ctx, P, u, v, u + 1, v + 1, tileCol, z, 'rgba(30,45,25,0.06)');
  }

  drawAgents(ctx, P, agents, dusk) {
    for (const veh of agents.vehicles) {
      const p = P(veh.u, veh.v, 0.14);
      const r = veh.kind === 'bot' ? 2.6 * this.zoom : 3.4 * this.zoom;

      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(p[0], p[1] + 1.5 * this.zoom, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      if (veh.kind === 'shuttle') {
        const sr = 4.1 * this.zoom;
        ctx.fillStyle = veh.botOwner === 'coop' ? '#f5efe2' : '#2a2e38';
        ctx.fillRect(p[0] - sr, p[1] - sr * 0.95, sr * 2, sr * 1.15);
        ctx.fillStyle = veh.color;
        ctx.fillRect(p[0] - sr, p[1] - sr * 0.35, sr * 2, sr * 0.38);
        ctx.fillStyle = 'rgba(210,242,255,0.85)';
        ctx.fillRect(p[0] - sr * 0.72, p[1] - sr * 0.82, sr * 1.44, sr * 0.36);
      } else if (veh.kind === 'bot') {
        ctx.fillStyle = '#e8eef2';
        ctx.fillRect(p[0] - r, p[1] - r * 1.1, r * 2, r * 1.35);
        ctx.fillStyle = veh.color;
        ctx.fillRect(p[0] - r * 0.7, p[1] - r * 0.9, r * 1.4, r * 0.55);
      } else {
        ctx.fillStyle = veh.color;
        ctx.beginPath();
        ctx.ellipse(p[0], p[1] - r * 0.2, r * 1.15, r * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(235,245,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(p[0], p[1] - r * 0.45, r * 0.58, r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        if (dusk > 0.25) {
          ctx.fillStyle = 'rgba(255, 240, 165, 0.7)';
          ctx.beginPath();
          ctx.arc(p[0] + veh.du * 3 * this.zoom, p[1] + veh.dv * 1.5 * this.zoom, 2.2 * this.zoom, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (const w of agents.walkers) {
      const bob = Math.abs(Math.sin(w.bobPhase)) * 0.08;
      const p = P(w.u, w.v, 0.08 + bob);
      const sz = Math.max(1.8, 2.1 * this.zoom);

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
        2.4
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

  drawClouds(ctx, P, agents, dusk) {
    ctx.fillStyle = dusk > 0.3 ? 'rgba(215, 196, 218, 0.14)' : 'rgba(255, 255, 255, 0.28)';
    for (const c of agents.clouds) {
      const p = P(c.u, c.v, 7.2);
      const rx = 28 * c.size * this.zoom;
      const ry = 10 * c.size * this.zoom;
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
