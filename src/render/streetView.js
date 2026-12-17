/* Procedural street-level Canvas renderer for AfterSight v2.
 * Paints warm painterly valley sky, layered hills, street asphalt/sidewalk,
 * recognizable state-reactive building facades, passing traffic matching town
 * ownership liveries, and expressive high-resolution resident characters.
 *
 * Performance: static hills, street, trees, and building facade are cached onto
 * an offscreen canvas per scene/resize; per-frame animation only blits the cache
 * and draws drifting clouds, subtle facade motion, passing traffic, and the
 * resident character with idle breathing/blinking.
 */

import { hash2 } from '../sim/rng.js';
import { getSeason, computeVitality } from '../sim/state.js';
import { LIVERIES, computeAutomationLevel, computeOwnershipSplit } from '../sim/ambientDirector.js';
import { getResidentAppearance } from '../data/residents.js';
import { mixColor, shade } from './iso.js';

const HOUSE_WALLS = ['#efe4cf', '#f4efe2', '#e4d0b5', '#d5dde3', '#ead4bf', '#dfe6db'];
const HOUSE_ROOFS = ['#cf4f37', '#37637b', '#e47c39', '#225b62', '#ab4536', '#8f4751'];
const AWNING_COLS = ['#cf543e', '#2f8c7a', '#d89b32', '#3c77b4'];
const HUMAN_CAR_COLS = ['#c85a3f', '#3b7c8a', '#d49a38', '#4a6b8c', '#6c8a5e', '#d9d2c0', '#8d515e'];

const SEASON_FOLIAGE = {
  spring: { main: '#6eb249', light: '#95cd62', dark: '#3f7c3c', blossom: '#ffa89a' },
  summer: { main: '#4f9c46', light: '#76bc57', dark: '#2c6934', blossom: null },
  autumn: { main: '#de9032', light: '#f4b84a', dark: '#a64d24', blossom: '#d9582e' },
  winter: { main: '#c5dbe3', light: '#e8f4f8', dark: '#6d94a0', blossom: null },
};

const SKY_BY_SEASON = {
  spring: ['#68bed3', '#bee9e0', '#ffe7bd', '#ffc792'],
  summer: ['#56b2cf', '#b4e4e2', '#fff0c8', '#ffd096'],
  autumn: ['#5a9eb8', '#b8d7d6', '#ffdca8', '#f5a976'],
  winter: ['#7ea9c4', '#cce2ec', '#f2e8da', '#e5cbb6'],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class StreetViewRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.staticCanvas = document.createElement('canvas');
    this.staticCtx = this.staticCanvas.getContext('2d');

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.time = 0;
    this.sceneZoom = 1;
    this.targetSceneZoom = 1;
    this.safeBottom = 100;

    this.scene = null; // { kind, resident, tile, state, town }
    this.layout = null;
    this.clouds = [];
    this.traffic = [];
    this.fxAnchors = []; // animated building details (fans, steam, flags, beacons)
    this.skyGrad = null;
    this.hazeAlpha = 0;
    this.sunPos = { x: 0, y: 0, r: 24 };
    this.needsStaticRebuild = true;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  }

  setScene(scene, safeBottom = null) {
    this.scene = scene;
    if (typeof safeBottom === 'number' && safeBottom > 0) {
      this.safeBottom = safeBottom;
    }
    this.sceneZoom = 1;
    this.targetSceneZoom = 1;
    this.time = 0;
    this.initClouds();
    this.initTraffic();
    this.needsStaticRebuild = true;
  }

  setSafeBottom(px) {
    if (typeof px === 'number' && Math.abs(px - this.safeBottom) > 3) {
      this.safeBottom = px;
      this.needsStaticRebuild = true;
    }
  }

  setTargetZoom(z) {
    this.targetSceneZoom = clamp(z, 1, 1.28);
  }

  getTargetZoom() {
    return this.targetSceneZoom;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.width && h === this.height && dpr === this.dpr && !this.needsStaticRebuild) {
      return;
    }
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.staticCanvas.width = this.canvas.width;
    this.staticCanvas.height = this.canvas.height;
    this.needsStaticRebuild = true;
  }

  computeLayout() {
    const w = this.width;
    const h = this.height;
    const isPhone = w < 640;
    const isResident = this.scene?.kind === 'resident';
    const bottomPad = clamp(this.safeBottom, isResident ? (isPhone ? 210 : 185) : 74, h * 0.45);
    const usableH = h - bottomPad;

    // Far sidewalk line where building facades sit
    const groundY = isResident
      ? Math.round(clamp(usableH * (isPhone ? 0.64 : 0.66), h * 0.34, usableH - 110))
      : Math.round(clamp(usableH * (isPhone ? 0.75 : 0.79), h * 0.46, usableH - 72));

    const sidewalkH = Math.round(clamp(h * 0.042, 20, 32));
    const streetTop = groundY + sidewalkH;
    const streetH = Math.round(clamp(h * (isResident ? 0.13 : 0.16), isResident ? 58 : 70, isResident ? 96 : 128));
    const streetBottom = Math.min(isResident ? usableH - 22 : h + 20, streetTop + streetH);
    const horizonY = Math.round(groundY - clamp(h * 0.16, 68, 126));

    // Building horizontal framing (keeps entire facade crisp & unclipped on 390px phone!)
    const maxFacadeW = isPhone ? w * 0.88 : Math.min(w * 0.66, 720);
    const maxFacadeH = Math.max(120, groundY - (isPhone ? 68 : 74));

    this.layout = {
      w,
      h,
      isPhone,
      isResident,
      bottomPad,
      usableH,
      groundY,
      sidewalkH,
      streetTop,
      streetH,
      streetBottom,
      horizonY,
      cx: w * 0.5,
      maxFacadeW,
      maxFacadeH,
    };
  }

  initClouds() {
    const seed = (this.scene?.tile?.u || 5) * 13 + (this.scene?.tile?.v || 7) * 29 + 17;
    this.clouds = [];
    for (let i = 0; i < 4; i++) {
      const r1 = hash2(seed + i, 11);
      const r2 = hash2(seed + i, 23);
      const r3 = hash2(seed + i, 37);
      this.clouds.push({
        x: r1, // normalized 0..1
        y: 0.08 + r2 * 0.19,
        w: 0.16 + r3 * 0.16,
        speed: 0.0045 + r2 * 0.0055,
        seed: seed + i * 7,
      });
    }
  }

  initTraffic() {
    this.traffic = [];
    const state = this.scene?.state;
    if (!state) return;
    const flags = state.flags || {};
    const autoLevel = computeAutomationLevel(state);
    const split = computeOwnershipSplit(state);
    const corpShare = split.corpShare ?? 0.5;
    const coopShare = split.coopShare ?? 0.5;

    const pool = [];
    if (flags.corpRobotaxis || (autoLevel > 0.35 && corpShare > 0.56)) {
      pool.push({ kind: 'robotaxi', livery: 'corp', lane: 0 });
    }
    if (flags.shuttleCoop || (autoLevel > 0.35 && coopShare > 0.56)) {
      pool.push({ kind: 'shuttle', livery: 'coop', lane: 1 });
    }
    if (flags.dcGasTurbines || flags.dieselEmergency) {
      pool.push({ kind: 'tanker', livery: flags.dcApproved ? 'corp' : 'human', lane: 0 });
    }
    if (flags.solarCoop) {
      pool.push({ kind: 'solar_van', livery: 'coop', lane: 1 });
    }
    if (flags.robotCrewsCorp || flags.corpWarehouses || flags.lightsOutFactory) {
      pool.push({ kind: 'sidewalk_bot', livery: 'corp', lane: 2 });
    }
    if (flags.robotCrewsCoop || flags.botLibrary || flags.coopMarket || flags.agriCoop) {
      pool.push({ kind: 'sidewalk_bot', livery: 'coop', lane: 2 });
    }

    // Always include ordinary human cars/trucks unless fully lights-out corporate
    if (!flags.lightsOutFactory || pool.length < 2) {
      pool.push({ kind: 'car', livery: 'human', lane: 0, colorIdx: 0 });
      pool.push({ kind: 'pickup', livery: 'human', lane: 1, colorIdx: 2 });
    }

    const count = Math.min(3, Math.max(2, pool.length));
    for (let i = 0; i < count; i++) {
      const spec = pool[i % pool.length];
      const dir = spec.lane === 1 ? -1 : i % 2 === 0 ? 1 : -1;
      const isBot = spec.kind === 'sidewalk_bot';
      this.traffic.push({
        kind: spec.kind,
        livery: spec.livery,
        lane: spec.lane,
        dir,
        x: (i * 0.42 + 0.15) % 1.2 - 0.1, // normalized -0.2..1.2
        speed: isBot ? 0.042 + i * 0.008 : 0.11 + (i % 2) * 0.045,
        color: HUMAN_CAR_COLS[(i * 3 + (spec.colorIdx || 0) + (this.scene?.tile?.u || 0)) % HUMAN_CAR_COLS.length],
        phase: i * 1.9,
      });
    }
  }

  rebuildStatic() {
    this.computeLayout();
    const { w, h, groundY, horizonY } = this.layout;
    const state = this.scene?.state;
    const season = state ? getSeason(state.month) : 'spring';
    const envScore = state?.forces?.energyWater ?? 74;
    const moodScore = state?.forces?.mood ?? 60;
    const flags = state?.flags || {};

    // Prepare sky gradient & haze parameters (drawn live behind clouds)
    const baseSky = SKY_BY_SEASON[season] || SKY_BY_SEASON.spring;
    const smog = clamp(
      Math.max(0, (54 - envScore) / 54) * 0.55 +
        (flags.dcGasTurbines ? 0.16 : 0) +
        (flags.dieselEmergency ? 0.16 : 0),
      0,
      0.72,
    );
    const gloom = clamp(Math.max(0, (48 - moodScore) / 48) * 0.32, 0, 0.34);
    this.hazeAlpha = smog;

    const skyGrad = this.ctx.createLinearGradient(0, 0, 0, groundY);
    const skyColors = baseSky.map((c, idx) => {
      let col = c;
      if (smog > 0.02) col = mixColor(col, idx < 2 ? '#989484' : '#c9b18f', smog * 0.72);
      if (gloom > 0.02) col = mixColor(col, '#889aa6', gloom * 0.65);
      return col;
    });
    skyColors.forEach((c, i) => skyGrad.addColorStop(i / (skyColors.length - 1), c));
    this.skyGrad = skyGrad;

    const s = Math.min(w, h);
    this.sunPos = {
      x: w * 0.18,
      y: Math.max(46, horizonY * 0.45),
      r: clamp(s * 0.055, 18, 34),
      glowR: clamp(s * 0.28, 95, 220),
    };

    // Paint static transparent-sky scene onto offscreen canvas
    const ctx = this.staticCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.staticCanvas.width, this.staticCanvas.height);
    ctx.scale(this.dpr, this.dpr);

    this.fxAnchors = [];
    this.paintDistantHills(ctx, season, smog, gloom);
    this.paintSideScenery(ctx, season);
    this.paintStreetBase(ctx, season, flags);
    this.paintBuildingFacade(ctx, season, state);
    this.paintStreetFurniture(ctx, season, flags);

    this.needsStaticRebuild = false;
  }

  paintDistantHills(ctx, season, smog, gloom) {
    const { w, groundY, horizonY } = this.layout;
    const tile = this.scene?.tile;
    const seed = (tile ? tile.u * 19 + tile.v * 31 : 41) + 7;
    const winter = season === 'winter';

    const layers = [
      { top: winter ? '#97b0c2' : '#7a9ca8', base: winter ? '#d4e2ea' : '#d8c5b4', y: horizonY - 22, amp: 24, freq: 2.1, pines: false },
      { top: winter ? '#6c8ea0' : '#4a7f89', base: winter ? '#aac2cc' : '#96b8ab', y: horizonY + 8, amp: 18, freq: 3.3, pines: true },
      { top: winter ? '#456f7c' : '#2a6568', base: winter ? '#789da6' : '#53897a', y: horizonY + 34, amp: 12, freq: 4.5, pines: true },
    ];

    for (let li = 0; li < layers.length; li++) {
      const L = layers[li];
      let topCol = L.top;
      let baseCol = L.base;
      if (smog > 0.05) {
        topCol = mixColor(topCol, '#8d8c7c', smog * 0.5);
        baseCol = mixColor(baseCol, '#c4b89c', smog * 0.5);
      }
      if (gloom > 0.05) {
        topCol = mixColor(topCol, '#6f818c', gloom * 0.45);
      }
      const grad = ctx.createLinearGradient(0, L.y - L.amp, 0, groundY);
      grad.addColorStop(0, topCol);
      grad.addColorStop(1, baseCol);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-4, groundY + 4);
      const pts = [];
      for (let x = -4; x <= w + 8; x += 12) {
        const t = x / Math.max(1, w);
        const ridge =
          Math.sin(t * Math.PI * L.freq + seed * 0.3 + li * 2.1) * L.amp +
          Math.cos(t * Math.PI * (L.freq * 2.3) + li * 1.4) * (L.amp * 0.35);
        const py = L.y + ridge;
        pts.push([x, py]);
        ctx.lineTo(x, py);
      }
      ctx.lineTo(w + 8, groundY + 4);
      ctx.closePath();
      ctx.fill();

      // Subtle ridge pines
      if (L.pines) {
        ctx.fillStyle = topCol;
        for (let i = 0; i < pts.length; i += 2) {
          const [px, py] = pts[i];
          const ph = 7 + hash2(i + seed, li + 5) * (li === 2 ? 12 : 7);
          ctx.beginPath();
          ctx.moveTo(px, py - ph);
          ctx.lineTo(px - ph * 0.28, py + 3);
          ctx.lineTo(px + ph * 0.28, py + 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Soft valley ground strip behind sidewalk
    const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;
    ctx.fillStyle = season === 'winter' ? '#d4e2e6' : mixColor(fol.main, '#a8b074', 0.35);
    ctx.fillRect(0, groundY - 26, w, 30);
  }

  paintSideScenery(ctx, season) {
    const { w, groundY, maxFacadeW, cx } = this.layout;
    const role = this.scene?.tile?.lot?.role;
    const isRuralOrOpen = ['farm_barn', 'farm_field', 'wetland_bank', 'energy_site', 'tech_plateau'].includes(role);

    // Subtle solid neighboring town rooflines on wide screens (only for town/street lots)
    if (!isRuralOrOpen && w > maxFacadeW + 180) {
      const leftEdge = cx - maxFacadeW * 0.5;
      const rightEdge = cx + maxFacadeW * 0.5;
      const drawNeighbor = (nx, nw, nh, wallCol, roofCol) => {
        ctx.fillStyle = wallCol;
        ctx.strokeStyle = 'rgba(38, 46, 52, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.fillRect(nx, groundY - nh, nw, nh);
        ctx.strokeRect(nx, groundY - nh, nw, nh);
        // Subtle gable or cornice roof
        ctx.fillStyle = roofCol;
        ctx.beginPath();
        ctx.moveTo(nx - 6, groundY - nh + 2);
        ctx.lineTo(nx + nw * 0.5, groundY - nh - 24);
        ctx.lineTo(nx + nw + 6, groundY - nh + 2);
        ctx.closePath();
        ctx.fill();
        // Soft muted windows
        ctx.fillStyle = '#9bb8c4';
        const cols = nw > 95 ? 2 : 1;
        for (let c = 0; c < cols; c++) {
          const wx = nx + (nw / (cols + 1)) * (c + 1) - 10;
          ctx.fillRect(wx, groundY - nh + 20, 20, 24);
          ctx.fillRect(wx, groundY - 40, 20, 24);
        }
      };

      if (leftEdge > 70) {
        const nw = Math.min(120, leftEdge - 36);
        drawNeighbor(leftEdge - nw - 26, nw, 88, '#ddd3c2', '#5b7a84');
      }
      if (w - rightEdge > 70) {
        const nw = Math.min(120, w - rightEdge - 36);
        drawNeighbor(rightEdge + 26, nw, 94, '#d8cebc', '#6e7f7b');
      }
    }

    // Background flank trees framing left and right edges (skip in open farm fields where fence leads)
    if (!['farm_field'].includes(role)) {
      const leftTreeX = Math.max(24, cx - maxFacadeW * 0.5 - 22);
      const rightTreeX = Math.min(w - 24, cx + maxFacadeW * 0.5 + 22);
      this.drawStreetTree(ctx, leftTreeX, groundY + 2, 1.05, season, false, 0.32);
      this.drawStreetTree(ctx, rightTreeX, groundY + 2, 0.96, season, (this.scene?.tile?.u || 0) % 2 === 0, 0.74);
    }
  }

  paintStreetBase(ctx, season, flags) {
    const { w, h, groundY, sidewalkH, streetTop, streetBottom } = this.layout;
    const winter = season === 'winter';

    // Far sidewalk
    const swGrad = ctx.createLinearGradient(0, groundY, 0, streetTop);
    swGrad.addColorStop(0, winter ? '#e3eaec' : '#dfd7c8');
    swGrad.addColorStop(1, winter ? '#cfd9dd' : '#cbc2b2');
    ctx.fillStyle = swGrad;
    ctx.fillRect(0, groundY, w, sidewalkH);

    // Subtle sidewalk paver seams
    ctx.strokeStyle = 'rgba(58, 52, 44, 0.16)';
    ctx.lineWidth = 1;
    const step = 46;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x - 6, streetTop - 4);
      ctx.stroke();
    }

    // Stone curb face
    ctx.fillStyle = winter ? '#aebbc2' : '#afa696';
    ctx.fillRect(0, streetTop - 5, w, 6);
    ctx.fillStyle = 'rgba(20, 24, 28, 0.22)';
    ctx.fillRect(0, streetTop + 1, w, 3);

    // Street asphalt
    const roadGrad = ctx.createLinearGradient(0, streetTop, 0, streetBottom);
    roadGrad.addColorStop(0, flags.corpStreets ? '#3d4350' : '#586068');
    roadGrad.addColorStop(0.55, flags.corpStreets ? '#323845' : '#4a525a');
    roadGrad.addColorStop(1, flags.corpStreets ? '#2a2f3b' : '#414850');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, streetTop + 1, w, h - streetTop);

    // Subtle crosswalk or road lane markings
    const midRoadY = streetTop + (streetBottom - streetTop) * 0.48;
    ctx.fillStyle = flags.corpStreets ? 'rgba(182, 134, 255, 0.65)' : '#e6c465';
    const dashW = 36;
    const dashGap = 28;
    for (let x = 14; x < w; x += dashW + dashGap) {
      ctx.fillRect(x, midRoadY - 2, dashW, 4);
    }

    // Road edge line
    ctx.fillStyle = 'rgba(240, 236, 224, 0.35)';
    ctx.fillRect(0, streetTop + 8, w, 2);

    // Near sidewalk strip at bottom of street
    if (streetBottom < h) {
      ctx.fillStyle = winter ? '#b8c4ca' : '#b7ae9e';
      ctx.fillRect(0, streetBottom - 4, w, 5);
      ctx.fillStyle = winter ? '#d7e1e6' : '#d5cdbe';
      ctx.fillRect(0, streetBottom, w, h - streetBottom);
    }
  }

  paintStreetFurniture(ctx, season, flags) {
    const { w, groundY, cx, maxFacadeW, isPhone } = this.layout;
    const lampOffset = Math.min(w * 0.44, maxFacadeW * 0.5 + (isPhone ? 8 : 34));
    const lampPositions = isPhone ? [cx - lampOffset] : [cx - lampOffset, cx + lampOffset];

    for (const lx of lampPositions) {
      if (lx < 14 || lx > w - 14) continue;
      this.drawStreetLamp(ctx, lx, groundY + 12, flags.corpStreets);
    }

    // Lush street canopy branches at upper corners if streetCanopy is active
    if (flags.streetCanopy) {
      const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;
      ctx.save();
      for (const side of [-1, 1]) {
        const bx = side < 0 ? 0 : w;
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i % 2 === 0 ? fol.main : fol.light;
          ctx.beginPath();
          ctx.arc(bx - side * (16 + i * 22), 18 + (i % 2) * 14, 28 - i * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  drawStreetLamp(ctx, x, baseY, isCorp) {
    const h = 88;
    // Shadow
    ctx.fillStyle = 'rgba(20, 26, 30, 0.18)';
    ctx.beginPath();
    ctx.ellipse(x + 6, baseY + 2, 12, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base & pole
    ctx.fillStyle = isCorp ? '#2d3340' : '#2d3b42';
    ctx.fillRect(x - 4, baseY - 12, 8, 12);
    ctx.fillRect(x - 2, baseY - h, 4, h - 10);

    if (isCorp) {
      // Sleek modern cantilevered sensor lamp
      ctx.fillRect(x - 2, baseY - h, 18, 3.5);
      ctx.fillStyle = '#c491ff';
      ctx.fillRect(x + 6, baseY - h + 3, 10, 2.5);
    } else {
      // Classic valley lantern head
      ctx.fillStyle = '#26343b';
      ctx.beginPath();
      ctx.moveTo(x - 8, baseY - h);
      ctx.lineTo(x + 8, baseY - h);
      ctx.lineTo(x + 5, baseY - h - 13);
      ctx.lineTo(x - 5, baseY - h - 13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff0b8';
      ctx.fillRect(x - 4.5, baseY - h - 10, 9, 8);
      ctx.fillStyle = '#26343b';
      ctx.beginPath();
      ctx.moveTo(x - 9, baseY - h - 12);
      ctx.lineTo(x + 9, baseY - h - 12);
      ctx.lineTo(x, baseY - h - 18);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawStreetTree(ctx, x, baseY, scale, season, pine, seed) {
    const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);

    // Shadow
    ctx.fillStyle = 'rgba(20, 32, 30, 0.16)';
    ctx.beginPath();
    ctx.ellipse(6, 2, 24, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#6b4a36';
    ctx.fillRect(-4.5, -46, 9, 48);

    if (pine) {
      const dark = season === 'winter' ? '#658d94' : '#1f5b4d';
      const lit = season === 'winter' ? '#c8dfe4' : '#2e7d62';
      for (let layer = 0; layer < 4; layer++) {
        const w = 30 - layer * 5;
        const y = -22 - layer * 22;
        ctx.fillStyle = layer % 2 === 0 ? lit : dark;
        ctx.beginPath();
        ctx.moveTo(0, y - 34);
        ctx.lineTo(-w, y);
        ctx.lineTo(w, y);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const base = seed < 0.16 && fol.blossom ? fol.blossom : fol.main;
      const puffs = [
        [-18, -56, 20, shade(base, 0.85)],
        [18, -54, 19, shade(base, 0.78)],
        [0, -76, 25, base],
        [-10, -84, 17, shade(base, 1.14)],
        [12, -72, 16, shade(base, 0.94)],
      ];
      for (const [px, py, r, col] of puffs) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ==================== BUILDING FACADES ==================== */

  paintBuildingFacade(ctx, season, state) {
    const tile = this.scene?.tile;
    const lot = tile?.lot;
    const { cx, groundY, maxFacadeW, maxFacadeH } = this.layout;
    const flags = state?.flags || {};

    if (!lot) {
      // Generic charming small-town street backdrop if no specific lot
      this.drawHouseFacade(ctx, cx, groundY, maxFacadeW * 0.7, maxFacadeH * 0.72, {
        level: 1,
        condition: 'good',
        seed: 0.35,
        solar: Boolean(flags.solarCoop),
      }, season);
      return;
    }

    // Active construction site
    if (lot.phase === 'constructing' && lot.level > 0) {
      this.drawConstructionFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot);
      return;
    }

    // Ruin / vacant weeds / teardown
    if (lot.condition === 'ruin' || lot.condition === 'vacant_weeds' || lot.phase === 'teardown') {
      this.drawRuinFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season);
      return;
    }

    switch (lot.role) {
      case 'civic_square':
        this.drawCivicFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'tech_plateau':
        this.drawTechPlateauFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'commercial':
        this.drawCommercialFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'clinic':
        this.drawClinicFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'school':
        this.drawSchoolFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'farm_barn':
      case 'farm_field':
        this.drawFarmFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'coop_site':
        this.drawCoopSiteFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'depot':
        this.drawDepotFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'residential':
        this.drawHouseFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'wetland_bank':
        this.drawWetlandFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      case 'energy_site':
        this.drawEnergyFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
      default:
        this.drawHouseFacade(ctx, cx, groundY, maxFacadeW, maxFacadeH, lot, season, flags);
        break;
    }
  }

  drawRoofSolarArray(ctx, x, y, w, h = 16, count = 4) {
    const gap = 4;
    const pw = (w - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const px = x + i * (pw + gap);
      // Support strut
      ctx.fillStyle = '#6c7a86';
      ctx.fillRect(px + pw * 0.2, y - 4, 2.5, 6);
      ctx.fillRect(px + pw * 0.8 - 2, y - 4, 2.5, 6);
      // Angled PV panel
      ctx.fillStyle = '#1b3d74';
      ctx.strokeStyle = '#9ac4ef';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + 3, y - h);
      ctx.lineTo(px + pw - 1, y - h);
      ctx.lineTo(px + pw, y - 2);
      ctx.lineTo(px, y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Cell grid lines
      ctx.strokeStyle = 'rgba(175, 215, 255, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + pw * 0.5, y - h);
      ctx.lineTo(px + pw * 0.5, y - 2);
      ctx.moveTo(px + 1, y - h * 0.5 - 1);
      ctx.lineTo(px + pw - 1, y - h * 0.5 - 1);
      ctx.stroke();
    }
  }

  drawFacadeWindow(ctx, x, y, w, h, { lit = true, boarded = false, worn = false, arched = false, mullions = true } = {}) {
    ctx.save();
    if (arched) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + w * 0.5);
      ctx.arc(x + w * 0.5, y + w * 0.5, w * 0.5, Math.PI, 0);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
    } else {
      roundRectPath(ctx, x, y, w, h, 2.5);
    }

    if (boarded) {
      ctx.fillStyle = '#6b533c';
      ctx.fill();
      ctx.strokeStyle = '#3f2e1f';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Wooden X-planks
      ctx.strokeStyle = '#8f6e4e';
      ctx.lineWidth = Math.max(3, w * 0.14);
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 3);
      ctx.lineTo(x + w - 2, y + h - 3);
      ctx.moveTo(x + w - 2, y + 3);
      ctx.lineTo(x + 2, y + h - 3);
      ctx.stroke();
      ctx.strokeStyle = '#3b2919';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    } else {
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      if (lit) {
        grad.addColorStop(0, '#ffe9a8');
        grad.addColorStop(1, '#d8e8ef');
      } else {
        grad.addColorStop(0, worn ? '#566470' : '#4e6f85');
        grad.addColorStop(1, worn ? '#6e7c85' : '#85a9bd');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Soft sky glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + w * 0.58, y + 2);
      ctx.lineTo(x + 2, y + h * 0.55);
      ctx.closePath();
      ctx.fill();

      // Frame & mullions
      ctx.strokeStyle = worn ? '#4f4a44' : '#f4efe6';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (mullions && w >= 16) {
        ctx.strokeStyle = worn ? 'rgba(60,55,50,0.6)' : 'rgba(245,240,232,0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5, y);
        ctx.lineTo(x + w * 0.5, y + h);
        ctx.moveTo(x, y + h * 0.5);
        ctx.lineTo(x + w, y + h * 0.5);
        ctx.stroke();
      }
    }
    // Sill
    ctx.fillStyle = worn ? '#8d857b' : '#dcd4c6';
    ctx.fillRect(x - 2, y + h, w + 4, 3.5);
    ctx.restore();
  }

  drawConstructionFacade(ctx, cx, groundY, maxW, maxH, lot) {
    const prog = clamp(lot.buildProgress ?? 0.5, 0.25, 0.95);
    const w = Math.min(maxW * 0.82, 360);
    const h = Math.min(maxH * 0.72, 130 + prog * 95);
    const x = cx - w * 0.5;
    const isCoop = lot.owner === 'coop';
    const isCorp = lot.owner === 'keystone';
    const wallCol = isCoop ? '#c7dfd2' : isCorp ? '#596173' : '#d2c2a9';
    const accent = isCoop ? LIVERIES.coop.stripe : isCorp ? LIVERIES.corp.stripe : '#e8a82e';

    // Dirt pad & fence
    ctx.fillStyle = '#a8906e';
    ctx.fillRect(x - 16, groundY - 8, w + 32, 10);

    // Rising structural frame
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = 'rgba(35, 32, 28, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h, w, h);
    ctx.strokeRect(x, groundY - h, w, h);

    // Exposed floor slabs & columns
    const floors = Math.max(2, Math.round(h / 56));
    ctx.fillStyle = 'rgba(35, 42, 50, 0.28)';
    for (let f = 1; f < floors; f++) {
      const fy = groundY - (f * h) / floors;
      ctx.fillRect(x, fy - 3, w, 6);
    }

    // Yellow tower crane behind
    const craneX = x + 28;
    const craneTop = Math.max(44, groundY - h - 72);
    ctx.strokeStyle = '#e5ae24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(craneX, groundY);
    ctx.lineTo(craneX, craneTop);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(craneX - 42, craneTop + 10);
    ctx.lineTo(x + w + 26, craneTop + 10);
    ctx.stroke();
    // Hanging cable
    ctx.strokeStyle = '#3c4048';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.28, craneTop + 10);
    ctx.lineTo(cx + w * 0.28, groundY - h - 14);
    ctx.stroke();

    // Timber/steel scaffolding grid
    ctx.strokeStyle = '#7c5d3a';
    ctx.lineWidth = 2.5;
    const cols = 5;
    for (let i = 0; i <= cols; i++) {
      const px = x - 8 + ((w + 16) * i) / cols;
      ctx.beginPath();
      ctx.moveTo(px, groundY);
      ctx.lineTo(px, groundY - h - 18);
      ctx.stroke();
    }
    for (let row = 1; row <= 3; row++) {
      const ry = groundY - (h * row) / 3.2;
      ctx.beginPath();
      ctx.moveTo(x - 10, ry);
      ctx.lineTo(x + w + 10, ry);
      ctx.stroke();
    }

    // Site banner + orange safety cones
    ctx.fillStyle = accent;
    roundRectPath(ctx, cx - 72, groundY - 46, 144, 24, 4);
    ctx.fill();
    ctx.fillStyle = '#fffdf8';
    ctx.font = '700 11px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('UNDER CONSTRUCTION', cx, groundY - 30);

    for (const ox of [x - 18, x + w + 18, cx - 64, cx + 64]) {
      ctx.fillStyle = '#f26a21';
      ctx.beginPath();
      ctx.moveTo(ox, groundY - 14);
      ctx.lineTo(ox - 6, groundY + 2);
      ctx.lineTo(ox + 6, groundY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox - 3.5, groundY - 7, 7, 2.5);
    }
  }

  drawRuinFacade(ctx, cx, groundY, maxW, maxH, lot, season) {
    const w = Math.min(maxW * 0.8, 340);
    const x = cx - w * 0.5;
    const isRuin = lot.condition === 'ruin';

    // Crumbled brick walls if ruin
    if (isRuin) {
      ctx.fillStyle = '#8b7365';
      ctx.beginPath();
      ctx.moveTo(x + 24, groundY);
      ctx.lineTo(x + 24, groundY - 82);
      ctx.lineTo(x + 68, groundY - 76);
      ctx.lineTo(x + 92, groundY - 46);
      ctx.lineTo(x + 152, groundY - 58);
      ctx.lineTo(x + 190, groundY - 90);
      ctx.lineTo(x + w - 34, groundY - 68);
      ctx.lineTo(x + w - 34, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 30, 24, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Overgrown weeds & wildflowers
    const weedCol = season === 'winter' ? '#9ea89f' : '#6c8a47';
    ctx.strokeStyle = weedCol;
    ctx.lineWidth = 2;
    for (let i = 0; i < 28; i++) {
      const wx = x + (w * i) / 27;
      const wh = 14 + hash2(i, 41) * 26;
      ctx.beginPath();
      ctx.moveTo(wx, groundY);
      ctx.quadraticCurveTo(wx + (i % 2 ? 5 : -5), groundY - wh * 0.6, wx + (i % 2 ? 8 : -8), groundY - wh);
      ctx.stroke();
    }

    // Chain-link fence along sidewalk
    ctx.strokeStyle = '#6f7980';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 10, groundY - 42);
    ctx.lineTo(x + w + 10, groundY - 42);
    ctx.stroke();
    for (let px = x - 10; px <= x + w + 10; px += 48) {
      ctx.beginPath();
      ctx.moveTo(px, groundY);
      ctx.lineTo(px, groundY - 46);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(95, 108, 118, 0.35)';
    ctx.lineWidth = 1;
    for (let px = x - 10; px < x + w + 10; px += 14) {
      ctx.beginPath();
      ctx.moveTo(px, groundY);
      ctx.lineTo(px + 14, groundY - 42);
      ctx.moveTo(px + 14, groundY);
      ctx.lineTo(px, groundY - 42);
      ctx.stroke();
    }
  }

  drawCivicFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    if (lot.archetype === 'storage_units') {
      const w = Math.min(maxW * 0.86, 390);
      const h = Math.min(maxH * 0.48, 116);
      const x = cx - w * 0.5;
      ctx.fillStyle = '#c4c7cc';
      ctx.fillRect(x, groundY - h, w, h);
      ctx.fillStyle = '#53606e';
      ctx.fillRect(x - 6, groundY - h - 10, w + 12, 12);
      const bays = 4;
      const bw = (w - 30) / bays;
      for (let i = 0; i < bays; i++) {
        const bx = x + 12 + i * (bw + 2);
        ctx.fillStyle = '#e07a34';
        ctx.fillRect(bx, groundY - h + 24, bw - 6, h - 24);
        ctx.strokeStyle = 'rgba(40,30,20,0.35)';
        for (let ry = groundY - h + 32; ry < groundY; ry += 8) {
          ctx.beginPath();
          ctx.moveTo(bx, ry);
          ctx.lineTo(bx + bw - 6, ry);
          ctx.stroke();
        }
      }
      return;
    }

    if (lot.archetype === 'corp_conference') {
      const w = Math.min(maxW * 0.88, 420);
      const h = Math.min(maxH * 0.68, 178);
      const x = cx - w * 0.5;
      ctx.fillStyle = '#2d3544';
      ctx.fillRect(x, groundY - h, w, h);
      ctx.fillStyle = LIVERIES.corp.stripe;
      ctx.fillRect(x, groundY - h, w, 9);
      ctx.fillStyle = '#52708f';
      ctx.fillRect(x + 18, groundY - h + 24, w - 36, h - 42);
      ctx.fillStyle = '#1b202b';
      ctx.fillRect(cx - 28, groundY - 48, 56, 48);
      return;
    }

    // Town Square park / plaza (slotIndex > 0)
    if (lot.slotIndex > 0) {
      const w = Math.min(maxW * 0.92, 460);
      const x = cx - w * 0.5;
      const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;

      // Lush park lawn & stone plaza
      ctx.fillStyle = season === 'winter' ? '#dbe8ec' : fol.main;
      ctx.fillRect(x, groundY - 22, w, 24);
      ctx.fillStyle = '#d6cfc0';
      ctx.beginPath();
      ctx.ellipse(cx, groundY - 4, w * 0.34, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Park trees behind
      this.drawStreetTree(ctx, cx - w * 0.36, groundY - 8, 1.05, season, false, 0.14);
      this.drawStreetTree(ctx, cx + w * 0.36, groundY - 8, 1.0, season, false, 0.55);

      // Central tiered stone fountain
      ctx.fillStyle = '#cbc3b2';
      ctx.strokeStyle = 'rgba(42, 46, 52, 0.35)';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, cx - 54, groundY - 26, 108, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6ec8d8';
      ctx.fillRect(cx - 46, groundY - 24, 92, 6);
      ctx.fillStyle = '#d8d0c0';
      ctx.fillRect(cx - 12, groundY - 62, 24, 38);
      ctx.beginPath();
      ctx.ellipse(cx, groundY - 58, 28, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      this.fxAnchors.push({ type: 'fountain', x: cx, y: groundY - 64 });

      // Wooden park benches
      for (const bx of [cx - 106, cx + 68]) {
        if (bx < x + 6 || bx + 38 > x + w - 6) continue;
        ctx.fillStyle = '#8b5b38';
        ctx.fillRect(bx, groundY - 18, 38, 6);
        ctx.fillRect(bx, groundY - 11, 38, 4);
        ctx.fillStyle = '#333b42';
        ctx.fillRect(bx + 4, groundY - 12, 3, 12);
        ctx.fillRect(bx + 31, groundY - 12, 3, 12);
      }

      // Festive string lights when vibrant or festival
      if (lot.festival || lot.condition === 'vibrant') {
        ctx.strokeStyle = '#3a424a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.36, groundY - 94);
        ctx.quadraticCurveTo(cx, groundY - 72, cx + w * 0.36, groundY - 94);
        ctx.stroke();
        const bulbCols = ['#ffd65c', '#ff7d5e', '#46e2ad', '#ffd65c', '#63c6ff'];
        for (let i = 1; i <= 7; i++) {
          const t = i / 8;
          const bx = cx - w * 0.36 + w * 0.72 * t;
          const by = groundY - 94 + Math.sin(t * Math.PI) * 12;
          ctx.fillStyle = bulbCols[i % bulbCols.length];
          ctx.beginPath();
          ctx.arc(bx, by + 3, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // TOWN HALL with iconic clock tower!
    const isCommons = lot.archetype === 'commons_hall';
    const vibrant = lot.condition === 'vibrant';
    const worn = lot.condition === 'worn';
    const w = Math.min(maxW * 0.88, 390);
    const bodyH = Math.min(maxH * 0.56, 152);
    const x = cx - w * 0.5;
    const wallCol = isCommons ? '#f5efe2' : worn ? '#cfc6b5' : '#ece4d4';
    const roofCol = isCommons ? '#178168' : '#235667';

    // Steps & foundation
    ctx.fillStyle = '#c8bfb0';
    ctx.fillRect(x - 6, groundY - 12, w + 12, 12);
    ctx.fillStyle = '#d7cfc0';
    ctx.fillRect(cx - 56, groundY - 16, 112, 16);

    // Main masonry body
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = 'rgba(34, 38, 42, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - bodyH, w, bodyH - 12);
    ctx.strokeRect(x, groundY - bodyH, w, bodyH - 12);

    // Roof cornice & pitched roof
    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(x - 10, groundY - bodyH);
    ctx.lineTo(x + 26, groundY - bodyH - 26);
    ctx.lineTo(x + w - 26, groundY - bodyH - 26);
    ctx.lineTo(x + w + 10, groundY - bodyH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rooftop solar on wings if solar built
    if (lot.solar || flags.solarCoop) {
      this.drawRoofSolarArray(ctx, x + 18, groundY - bodyH - 8, w * 0.28, 12, 2);
      this.drawRoofSolarArray(ctx, x + w - 18 - w * 0.28, groundY - bodyH - 8, w * 0.28, 12, 2);
    }

    // Tall central CLOCK TOWER
    const tw = Math.min(72, w * 0.22);
    const towerH = Math.min(maxH - bodyH - 22, 108);
    const towerTop = groundY - bodyH - towerH;
    ctx.fillStyle = shade(wallCol, 1.03);
    ctx.fillRect(cx - tw * 0.5, towerTop + 26, tw, towerH - 24);
    ctx.strokeRect(cx - tw * 0.5, towerTop + 26, tw, towerH - 24);

    // Spire / cupola roof
    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(cx - tw * 0.62, towerTop + 28);
    ctx.lineTo(cx, towerTop - 6);
    ctx.lineTo(cx + tw * 0.62, towerTop + 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Flagpole on top
    ctx.strokeStyle = '#3c4852';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, towerTop - 6);
    ctx.lineTo(cx, towerTop - 28);
    ctx.stroke();
    this.fxAnchors.push({
      type: 'flag',
      x: cx,
      y: towerTop - 27,
      color: isCommons ? '#25a87e' : '#d8663a',
    });

    // Clock face
    const clockR = Math.min(18, tw * 0.34);
    const clockY = towerTop + 28 + Math.min(28, towerH * 0.34);
    ctx.fillStyle = '#fffdf4';
    ctx.strokeStyle = '#2d4550';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, clockY, clockR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Clock ticks & hands
    ctx.strokeStyle = '#22343d';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, clockY);
    ctx.lineTo(cx, clockY - clockR * 0.62);
    ctx.moveTo(cx, clockY);
    ctx.lineTo(cx + clockR * 0.45, clockY + clockR * 0.12);
    ctx.stroke();

    // Central columned portico & triangular pediment
    const portW = Math.min(136, w * 0.42);
    ctx.fillStyle = '#f8f4ea';
    ctx.beginPath();
    ctx.moveTo(cx - portW * 0.54, groundY - bodyH + 22);
    ctx.lineTo(cx, groundY - bodyH - 4);
    ctx.lineTo(cx + portW * 0.54, groundY - bodyH + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 4 fluted white columns
    const colXs = [-0.42, -0.18, 0.18, 0.42];
    ctx.fillStyle = '#faf6ee';
    for (const f of colXs) {
      const px = cx + portW * f;
      ctx.fillRect(px - 5, groundY - bodyH + 22, 10, bodyH - 38);
      ctx.strokeRect(px - 5, groundY - bodyH + 22, 10, bodyH - 38);
    }

    // Grand arched double doors
    ctx.fillStyle = '#5a3d2b';
    roundRectPath(ctx, cx - 18, groundY - 56, 36, 40, 14);
    ctx.fill();
    ctx.strokeStyle = '#d9b574';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, groundY - 56);
    ctx.lineTo(cx, groundY - 16);
    ctx.stroke();

    // Wing windows (2 rows)
    const wingW = (w - portW) * 0.5;
    const winW = Math.min(22, wingW * 0.32);
    const winH = Math.min(30, bodyH * 0.22);
    for (const side of [-1, 1]) {
      const wxCenter = cx + side * (portW * 0.5 + wingW * 0.5);
      for (const dx of [-winW * 0.72, winW * 0.72]) {
        if (Math.abs(wxCenter + dx - cx) + winW * 0.5 > w * 0.48) continue;
        this.drawFacadeWindow(ctx, wxCenter + dx - winW * 0.5, groundY - bodyH + 26, winW, winH, { lit: true, arched: true, worn });
        this.drawFacadeWindow(ctx, wxCenter + dx - winW * 0.5, groundY - bodyH + 74, winW, winH, { lit: vibrant, worn });
      }
    }

    // Festive banners if vibrant or commons
    if (vibrant || isCommons) {
      ctx.fillStyle = isCommons ? '#25a87e' : '#e07a34';
      ctx.fillRect(cx - portW * 0.34, groundY - bodyH + 34, 8, 28);
      ctx.fillRect(cx + portW * 0.34 - 8, groundY - bodyH + 34, 8, 28);
    }
  }

  drawTechPlateauFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    // Unbuilt wooded Cedar Ridge Overlook
    if (lot.level === 0 || lot.archetype === 'woods') {
      const w = Math.min(maxW * 0.92, 460);
      const x = cx - w * 0.5;
      // Rocky bluff & pines
      ctx.fillStyle = '#75827c';
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x + 36, groundY - 42);
      ctx.lineTo(cx, groundY - 58);
      ctx.lineTo(x + w - 30, groundY - 38);
      ctx.lineTo(x + w, groundY);
      ctx.closePath();
      ctx.fill();

      for (const [dx, sc] of [[-0.36, 1.15], [-0.16, 1.3], [0.06, 1.2], [0.28, 1.1], [0.4, 0.9]]) {
        this.drawStreetTree(ctx, cx + w * dx, groundY - 12, sc, season, true, 0.5);
      }

      // Wooden overlook railing
      ctx.strokeStyle = '#7c5a3c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x + 24, groundY - 26);
      ctx.lineTo(x + w - 24, groundY - 26);
      ctx.moveTo(x + 24, groundY - 14);
      ctx.lineTo(x + w - 24, groundY - 14);
      ctx.stroke();
      for (let px = x + 28; px <= x + w - 28; px += 46) {
        ctx.fillStyle = '#6b4b30';
        ctx.fillRect(px - 3, groundY - 30, 6, 30);
      }
      return;
    }

    // DATA CENTER FACADE
    const isCoop = lot.owner === 'coop' || Boolean(flags.equityDeal && lot.owner !== 'keystone');
    const pal = isCoop ? LIVERIES.coop : LIVERIES.corp;
    const w = Math.min(maxW * 0.92, 440);
    const h = Math.min(maxH * 0.62, 112 + Math.min(lot.level || 1, 4) * 20);
    const x = cx - w * 0.5;

    // Power: Gas turbines stacks behind left side
    const hasGas = lot.power === 'gas' || flags.dcGasTurbines;
    if (hasGas) {
      const sx = x + 16;
      ctx.fillStyle = '#565d68';
      ctx.fillRect(sx, groundY - h - 54, 16, 56);
      ctx.fillRect(sx + 24, groundY - h - 46, 16, 48);
      ctx.fillStyle = '#d4583c';
      ctx.fillRect(sx, groundY - h - 46, 16, 6);
      ctx.fillRect(sx + 24, groundY - h - 38, 16, 6);
      this.fxAnchors.push({ type: 'exhaust', x: sx + 8, y: groundY - h - 56 });
      this.fxAnchors.push({ type: 'exhaust', x: sx + 32, y: groundY - h - 48 });
    }

    // Cooling & Rooftop Solar (positioned cleanly so they never overlap even on 390px phone!)
    const hasRiverCool = lot.cooling === 'river' || flags.dcRiverCooling;
    const hasClosedCool = lot.cooling === 'closed' || flags.dcClosedLoop || !hasRiverCool;
    const hasSolar = lot.solar || lot.power === 'solar' || flags.dcSolarPowered;

    if (hasRiverCool) {
      const towerCount = hasSolar ? 2 : 3;
      const startX = hasSolar ? x + 28 : cx - 72;
      for (let i = 0; i < towerCount; i++) {
        const tx = startX + i * 52;
        ctx.fillStyle = '#8b949e';
        ctx.beginPath();
        ctx.moveTo(tx, groundY - h);
        ctx.lineTo(tx + 5, groundY - h - 32);
        ctx.lineTo(tx + 35, groundY - h - 32);
        ctx.lineTo(tx + 40, groundY - h);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,36,42,0.4)';
        ctx.stroke();
        this.fxAnchors.push({ type: 'steam', x: tx + 20, y: groundY - h - 34 });
      }
    } else if (hasClosedCool) {
      const unitCount = hasSolar ? 2 : 3;
      const startX = hasSolar ? x + 22 : cx - 84;
      const step = hasSolar ? 56 : 62;
      for (let i = 0; i < unitCount; i++) {
        const ux = startX + i * step;
        ctx.fillStyle = '#b4bcc4';
        ctx.strokeStyle = '#525b66';
        ctx.lineWidth = 1.2;
        ctx.fillRect(ux, groundY - h - 22, 46, 22);
        ctx.strokeRect(ux, groundY - h - 22, 46, 22);
        this.fxAnchors.push({ type: 'fan', x: ux + 23, y: groundY - h - 11, r: 8 });
      }
    }

    if (hasSolar) {
      const solarW = Math.min(126, w * 0.42);
      this.drawRoofSolarArray(ctx, x + w - solarW - 14, groundY - h + 2, solarW, 14, 3);
    }

    // Main hyperscale hall body
    ctx.fillStyle = pal.body;
    ctx.strokeStyle = 'rgba(18, 22, 28, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.fillRect(x, groundY - h, w, h);
    ctx.strokeRect(x, groundY - h, w, h);

    // Ribbed architectural paneling
    ctx.strokeStyle = isCoop ? 'rgba(40, 56, 52, 0.14)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let px = x + 16; px < x + w; px += 16) {
      ctx.beginPath();
      ctx.moveTo(px, groundY - h);
      ctx.lineTo(px, groundY);
      ctx.stroke();
    }

    // Ownership livery stripe & glowing LED bars
    ctx.fillStyle = pal.stripe;
    ctx.fillRect(x, groundY - h + 14, w, 10);
    if (isCoop) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x, groundY - h + 24, w, 4);
    }

    // Server louver bays & glowing indicator strips
    const bays = 4;
    const bayW = (w - 90) / bays;
    for (let i = 0; i < bays; i++) {
      const bx = x + 22 + i * (bayW + 14);
      ctx.fillStyle = isCoop ? '#d8d2c4' : '#1d222d';
      ctx.fillRect(bx, groundY - h + 40, bayW, h - 62);
      // Louver slats
      ctx.strokeStyle = isCoop ? '#9ca69e' : '#384054';
      ctx.lineWidth = 1.5;
      for (let ly = groundY - h + 48; ly < groundY - 26; ly += 8) {
        ctx.beginPath();
        ctx.moveTo(bx + 4, ly);
        ctx.lineTo(bx + bayW - 4, ly);
        ctx.stroke();
      }
      this.fxAnchors.push({
        type: 'led',
        x: bx + bayW - 8,
        y: groundY - h + 46,
        color: pal.glow,
        phase: i * 1.3,
      });
    }

    // Entry glass vestibule
    ctx.fillStyle = isCoop ? '#5ca7a8' : '#3a4864';
    ctx.fillRect(cx - 28, groundY - 46, 56, 46);
    ctx.strokeStyle = pal.stripe;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 28, groundY - 46, 56, 46);

    // Side battery containers if solar powered
    if (hasSolar && w > 280) {
      ctx.fillStyle = '#eff3f5';
      ctx.strokeStyle = '#627380';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x + w - 58, groundY - 34, 48, 34);
      ctx.strokeRect(x + w - 58, groundY - 34, 48, 34);
      ctx.fillStyle = '#25a87e';
      ctx.fillRect(x + w - 52, groundY - 26, 36, 4);
    }
  }

  drawCommercialFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    const boarded = lot.condition === 'boarded';
    const worn = lot.condition === 'worn';
    const vibrant = lot.condition === 'vibrant';

    // Tall modern tower (enterprise_tower / luxury_lofts / level >= 4)
    if (lot.archetype === 'enterprise_tower' || lot.archetype === 'luxury_lofts' || (lot.level || 1) >= 4) {
      const isEnterprise = lot.archetype === 'enterprise_tower';
      const w = Math.min(maxW * 0.72, 290);
      const h = Math.min(maxH * 0.94, 290);
      const x = cx - w * 0.5;
      ctx.fillStyle = isEnterprise ? '#354154' : '#516272';
      ctx.fillRect(x, groundY - h, w, h);
      ctx.fillStyle = isEnterprise ? '#9c56eb' : '#58b4e3';
      ctx.fillRect(x, groundY - h, w, 10);

      const floors = 5;
      const fh = (h - 56) / floors;
      for (let f = 0; f < floors; f++) {
        const fy = groundY - h + 22 + f * fh;
        for (let c = 0; c < 4; c++) {
          const wx = x + 16 + c * ((w - 32) / 4);
          this.drawFacadeWindow(ctx, wx, fy, (w - 56) / 4, fh * 0.62, {
            lit: (f + c) % 2 === 0,
            boarded,
            mullions: false,
          });
        }
      }
      // Glass lobby
      ctx.fillStyle = '#8cc0d8';
      ctx.fillRect(x + 22, groundY - 42, w - 44, 42);
      return;
    }

    // Co-op Market Hall
    if (lot.archetype === 'coop_market') {
      const w = Math.min(maxW * 0.88, 410);
      const h = Math.min(maxH * 0.64, 168);
      const x = cx - w * 0.5;
      ctx.fillStyle = '#ebe1d0';
      ctx.strokeStyle = 'rgba(38, 34, 28, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, groundY - h + 28, w, h - 28);
      ctx.strokeRect(x, groundY - h + 28, w, h - 28);
      // Arched market roof
      ctx.fillStyle = '#25a87e';
      ctx.beginPath();
      ctx.moveTo(x - 8, groundY - h + 30);
      ctx.quadraticCurveTo(cx, groundY - h - 26, x + w + 8, groundY - h + 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Big market arch windows
      for (let i = 0; i < 3; i++) {
        const wx = x + 22 + i * ((w - 44) / 3);
        this.drawFacadeWindow(ctx, wx + 4, groundY - h + 46, (w - 68) / 3, h - 88, {
          lit: true,
          arched: true,
          boarded,
        });
      }
      // Striped emerald/orange awning & produce crates
      this.drawStripedAwning(ctx, x + 10, groundY - 46, w - 20, 18, '#25a87e', '#eb8634');
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#d88c3a' : '#74a846';
        ctx.fillRect(x + 24 + i * 32, groundY - 16, 22, 16);
      }
      if (lot.solar || flags.solarCoop) {
        this.drawRoofSolarArray(ctx, cx - 54, groundY - h + 6, 108, 12, 3);
      }
      return;
    }

    // Classic Main Street Shop / Diner / Supper Hall / Chain Strip
    const storeys = clamp(lot.level || 1, 1, 3);
    const isSupper = lot.archetype === 'supper_hall';
    const isChain = lot.archetype === 'chain_strip';
    const w = Math.min(maxW * 0.84, 360);
    const h = Math.min(maxH * 0.78, 96 + storeys * 46);
    const x = cx - w * 0.5;
    const brickPalette = ['#c97b5d', '#d8b98c', '#b86858', '#d5c7b0'];
    const wallCol = isChain
      ? '#cfd2d8'
      : isSupper
        ? '#c67c4e'
        : worn || boarded
          ? '#a89a8c'
          : brickPalette[Math.floor((lot.seed || 0.2) * brickPalette.length) % brickPalette.length];

    // Building facade
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = 'rgba(34, 28, 24, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h, w, h);
    ctx.strokeRect(x, groundY - h, w, h);

    // Decorative parapet / cornice
    ctx.fillStyle = isChain ? '#6b47a8' : shade(wallCol, 0.76);
    ctx.fillRect(x - 5, groundY - h - 10, w + 10, 14);
    ctx.strokeRect(x - 5, groundY - h - 10, w + 10, 14);

    if (lot.solar) {
      this.drawRoofSolarArray(ctx, cx - w * 0.34, groundY - h - 10, w * 0.68, 13, 3);
    }

    // Upper storey windows
    for (let fl = 1; fl < storeys; fl++) {
      const fy = groundY - 82 - fl * 46;
      if (fy < groundY - h + 14) continue;
      const cols = 4;
      const cw = (w - 40) / cols;
      for (let c = 0; c < cols; c++) {
        this.drawFacadeWindow(ctx, x + 24 + c * cw, fy, cw - 12, 30, {
          lit: !boarded && (c + fl) % 2 === 0,
          boarded,
          worn,
        });
      }
    }

    // Ground floor storefront display windows & door
    const doorW = 36;
    const doorX = cx - doorW * 0.5;
    const winW = (w - doorW - 44) * 0.5;
    this.drawFacadeWindow(ctx, x + 16, groundY - 58, winW, 44, { lit: !boarded, boarded, worn, mullions: false });
    this.drawFacadeWindow(ctx, doorX + doorW + 10, groundY - 58, winW, 44, { lit: !boarded, boarded, worn, mullions: false });

    // Storefront entrance door
    ctx.fillStyle = boarded ? '#5c4632' : '#3c4d5a';
    ctx.fillRect(doorX, groundY - 56, doorW, 56);
    if (!boarded) {
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(doorX + 6, groundY - 50, doorW - 12, 26);
    }

    // Striped awning over storefront
    const awningCol = isChain
      ? '#7c4dcc'
      : isSupper
        ? '#d87a34'
        : AWNING_COLS[(lot.awning || 0) % AWNING_COLS.length];
    this.drawStripedAwning(ctx, x + 8, groundY - 76, w - 16, 20, boarded ? '#7a7268' : awningCol, '#fff7ea');

    // Fascia signboard
    ctx.fillStyle = boarded ? '#8a7e72' : '#233c44';
    roundRectPath(ctx, cx - Math.min(110, w * 0.36), groundY - 98, Math.min(220, w * 0.72), 18, 3);
    ctx.fill();
    ctx.fillStyle = '#fff9eb';
    ctx.font = '700 10px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    const shortSign = boarded
      ? 'FOR LEASE'
      : String(lot.label || 'MAIN ST. SHOP').toUpperCase().slice(0, 22);
    ctx.fillText(shortSign, cx, groundY - 86);

    // Warm string lights on vibrant / supper hall
    if ((vibrant || isSupper) && !boarded) {
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = '#ffdf78';
        ctx.beginPath();
        ctx.arc(x + 20 + ((w - 40) * i) / 6, groundY - 54, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawStripedAwning(ctx, x, y, w, h, colA, colB) {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colA : colB;
      ctx.beginPath();
      ctx.moveTo(x + i * sw, y);
      ctx.lineTo(x + (i + 1) * sw, y);
      ctx.lineTo(x + (i + 1) * sw + 2, y + h);
      ctx.lineTo(x + i * sw - 2, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(28, 24, 20, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }

  drawClinicFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    if (lot.archetype === 'soccer_park') {
      const w = Math.min(maxW * 0.9, 440);
      const x = cx - w * 0.5;
      ctx.fillStyle = season === 'winter' ? '#d4e5e8' : '#58a84b';
      ctx.fillRect(x, groundY - 26, w, 28);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - 48, groundY - 62, 96, 44);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1;
      for (let gx = cx - 40; gx < cx + 48; gx += 10) {
        ctx.beginPath();
        ctx.moveTo(gx, groundY - 62);
        ctx.lineTo(gx, groundY - 18);
        ctx.stroke();
      }
      return;
    }

    const boarded = lot.condition === 'boarded';
    const isAiKiosk = lot.archetype === 'ai_kiosk';
    const w = Math.min(maxW * 0.84, isAiKiosk ? 270 : 370);
    const h = Math.min(maxH * 0.6, isAiKiosk ? 116 : 138 + (lot.level > 1 ? 26 : 0));
    const x = cx - w * 0.5;

    ctx.fillStyle = isAiKiosk ? '#2c3342' : '#f4f2ec';
    ctx.strokeStyle = 'rgba(30, 38, 44, 0.35)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, groundY - h, w, h, isAiKiosk ? 10 : 4);
    ctx.fill();
    ctx.stroke();

    // Accent top trim
    const accent = isAiKiosk ? LIVERIES.corp.stripe : lot.owner === 'coop' ? '#25a87e' : '#2d8fa8';
    ctx.fillStyle = accent;
    ctx.fillRect(x, groundY - h, w, 12);

    if (lot.solar || flags.solarCoop) {
      this.drawRoofSolarArray(ctx, cx - w * 0.3, groundY - h, w * 0.6, 12, 3);
    }

    // Prominent Medical Cross sign (+)
    const crossCol = isAiKiosk ? '#c68eff' : '#d9453c';
    const crossY = groundY - h + 34;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, crossY, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = crossCol;
    ctx.fillRect(cx - 4, crossY - 11, 8, 22);
    ctx.fillRect(cx - 11, crossY - 4, 22, 8);

    // Glass clinic canopy & entrance doors
    ctx.fillStyle = isAiKiosk ? '#455473' : '#8ec4d6';
    ctx.fillRect(cx - 32, groundY - 54, 64, 54);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, groundY - 54);
    ctx.lineTo(cx, groundY);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 44, groundY - 60, 88, 8);

    // Side windows
    if (!isAiKiosk) {
      const sideW = (w - 112) * 0.5;
      if (sideW > 24) {
        this.drawFacadeWindow(ctx, x + 16, groundY - 64, sideW - 10, 34, { lit: !boarded, boarded });
        this.drawFacadeWindow(ctx, x + w - sideW - 6, groundY - 64, sideW - 10, 34, { lit: !boarded, boarded });
      }
    }
  }

  drawSchoolFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    const w = Math.min(maxW * 0.88, 410);
    const h = Math.min(maxH * 0.66, 162);
    const x = cx - w * 0.5;
    const isOpenAi = lot.archetype === 'school_open_ai';
    const isHelix = lot.archetype === 'school_helix';
    const wallCol = isOpenAi ? '#d47b59' : isHelix ? '#5e6b7c' : '#bd6952';

    // Main red-brick school building
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = 'rgba(35, 28, 24, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h, w, h);
    ctx.strokeRect(x, groundY - h, w, h);

    // Cream stone belt course & roof trim
    ctx.fillStyle = '#ede5d6';
    ctx.fillRect(x - 4, groundY - h - 8, w + 8, 12);
    ctx.fillRect(x, groundY - h * 0.5, w, 6);

    // Central pediment
    ctx.fillStyle = '#f3ece0';
    ctx.beginPath();
    ctx.moveTo(cx - 56, groundY - h - 6);
    ctx.lineTo(cx, groundY - h - 36);
    ctx.lineTo(cx + 56, groundY - h - 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent strip (co-op emerald vs helix violet)
    if (isOpenAi || isHelix) {
      ctx.fillStyle = isOpenAi ? '#25a87e' : '#8b4be0';
      ctx.fillRect(x, groundY - h + 4, w, 6);
    }
    if (lot.solar || flags.solarCoop || isOpenAi) {
      this.drawRoofSolarArray(ctx, x + w - 110, groundY - h - 8, 96, 12, 2);
    }

    // Classroom windows (2 floors)
    const cols = 4;
    for (let r = 0; r < 2; r++) {
      const wy = r === 0 ? groundY - h + 22 : groundY - h * 0.5 + 16;
      for (let c = 0; c < cols; c++) {
        const wx = x + 18 + c * ((w - 36) / cols);
        if (Math.abs(wx + 16 - cx) < 38 && r === 1) continue;
        this.drawFacadeWindow(ctx, wx, wy, Math.min(34, (w - 86) / cols), 34, { lit: true });
      }
    }

    // Double entry doors & stone arch
    ctx.fillStyle = '#4c382c';
    ctx.fillRect(cx - 24, groundY - 52, 48, 52);
    ctx.fillStyle = '#f3ece0';
    ctx.fillRect(cx - 30, groundY - 58, 60, 8);

    // School flagpole out front
    const fx = x - 18;
    if (fx > 14) {
      ctx.strokeStyle = '#c8d0d6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(fx, groundY + 4);
      ctx.lineTo(fx, groundY - h - 20);
      ctx.stroke();
      this.fxAnchors.push({ type: 'flag', x: fx, y: groundY - h - 18, color: '#3b79a8' });
    }
  }

  drawFarmFacade(ctx, cx, groundY, maxW, maxH, lot, season) {
    const parched = lot.condition === 'parched';
    const w = Math.min(maxW * 0.96, 520);
    const x = cx - w * 0.5;

    // Perspective crop rows stretching behind road
    const fieldTop = groundY - 82;
    const soilCol = parched
      ? '#b5976d'
      : season === 'winter'
        ? '#d4e2e6'
        : season === 'autumn'
          ? '#c9a24b'
          : '#78ab4a';
    ctx.fillStyle = soilCol;
    ctx.fillRect(0, fieldTop, this.width, groundY - fieldTop + 4);

    // Converging furrows / crops (or cracked parched soil)
    if (parched) {
      ctx.strokeStyle = 'rgba(92, 66, 38, 0.45)';
      ctx.lineWidth = 1.4;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 24, fieldTop);
        ctx.lineTo(cx + i * 56, groundY);
        ctx.stroke();
      }
      // Dry cracks
      for (let i = 0; i < 12; i++) {
        const px = x + hash2(i, 71) * w;
        const py = fieldTop + 18 + hash2(i, 73) * 54;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 12, py + 6);
        ctx.lineTo(px + 6, py + 15);
        ctx.stroke();
      }
    } else {
      const rowCol = season === 'autumn' ? '#e3b548' : season === 'winter' ? '#b4c9cf' : '#538e3d';
      for (let i = -6; i <= 6; i++) {
        ctx.strokeStyle = rowCol;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx + i * 20, fieldTop);
        ctx.lineTo(cx + i * 54, groundY);
        ctx.stroke();
      }
    }

    // Agrivoltaic elevated solar racks over the crops (flanking the barn if barn is present)
    if ((lot.agrivoltaics || lot.solar) && !parched) {
      const hasBarn = lot.role === 'farm_barn' || lot.archetype === 'barn' || lot.archetype === 'robot_barn';
      const rackXs = hasBarn
        ? [cx - Math.min(260, w * 0.48), cx + Math.min(185, w * 0.34)]
        : [cx - 125, cx - 30, cx + 65];
      for (const rx of rackXs) {
        if (rx < 8 || rx + 68 > this.width - 8) continue;
        ctx.strokeStyle = '#6c7a86';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(rx + 12, groundY - 4);
        ctx.lineTo(rx + 12, groundY - 46);
        ctx.moveTo(rx + 56, groundY - 4);
        ctx.lineTo(rx + 56, groundY - 46);
        ctx.stroke();
        this.drawRoofSolarArray(ctx, rx, groundY - 40, 68, 16, 2);
      }
    }

    // Farm barn / silo / greenhouse focal structure
    if (lot.role === 'farm_barn' || lot.archetype === 'barn' || lot.archetype === 'robot_barn') {
      const bw = Math.min(maxW * 0.66, 250);
      const bh = Math.min(maxH * 0.56, 134);
      const bx = cx - bw * 0.5 - 16;
      const isRobotBarn = lot.archetype === 'robot_barn';

      // Silo beside barn
      const siloX = bx + bw - 6;
      ctx.fillStyle = isRobotBarn ? '#9faab6' : '#c8c4bc';
      ctx.strokeStyle = 'rgba(40, 38, 36, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(siloX, groundY - bh - 34, 42, bh + 34);
      ctx.strokeRect(siloX, groundY - bh - 34, 42, bh + 34);
      ctx.beginPath();
      ctx.arc(siloX + 21, groundY - bh - 34, 21, Math.PI, 0);
      ctx.fillStyle = isRobotBarn ? '#25a87e' : '#8c969e';
      ctx.fill();
      ctx.stroke();

      // Gambrel barn body
      ctx.fillStyle = isRobotBarn ? '#b4483a' : '#a83c32';
      ctx.beginPath();
      ctx.moveTo(bx, groundY);
      ctx.lineTo(bx, groundY - bh * 0.58);
      ctx.lineTo(bx + bw * 0.16, groundY - bh * 0.88);
      ctx.lineTo(bx + bw * 0.5, groundY - bh);
      ctx.lineTo(bx + bw * 0.84, groundY - bh * 0.88);
      ctx.lineTo(bx + bw, groundY - bh * 0.58);
      ctx.lineTo(bx + bw, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White roof trim
      ctx.strokeStyle = '#f5f0e6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx - 4, groundY - bh * 0.58);
      ctx.lineTo(bx + bw * 0.16, groundY - bh * 0.88);
      ctx.lineTo(bx + bw * 0.5, groundY - bh);
      ctx.lineTo(bx + bw * 0.84, groundY - bh * 0.88);
      ctx.lineTo(bx + bw + 4, groundY - bh * 0.58);
      ctx.stroke();

      // White X-braced barn double doors
      const dw = 68;
      const dh = 62;
      ctx.fillStyle = '#8b2f27';
      ctx.fillRect(bx + bw * 0.5 - dw * 0.5, groundY - dh, dw, dh);
      ctx.strokeStyle = '#f5f0e6';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx + bw * 0.5 - dw * 0.5, groundY - dh, dw, dh);
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.5, groundY - dh);
      ctx.lineTo(bx + bw * 0.5, groundY);
      ctx.moveTo(bx + bw * 0.5 - dw * 0.5, groundY - dh);
      ctx.lineTo(bx + bw * 0.5 + dw * 0.5, groundY);
      ctx.moveTo(bx + bw * 0.5 + dw * 0.5, groundY - dh);
      ctx.lineTo(bx + bw * 0.5 - dw * 0.5, groundY);
      ctx.stroke();

      // Hayloft window
      ctx.fillStyle = '#33241c';
      ctx.fillRect(bx + bw * 0.5 - 14, groundY - bh + 22, 28, 22);
      ctx.strokeRect(bx + bw * 0.5 - 14, groundY - bh + 22, 28, 22);
    } else if (lot.archetype === 'greenhouse' && !parched) {
      const gw = Math.min(maxW * 0.72, 290);
      const gh = 92;
      ctx.fillStyle = 'rgba(205, 240, 244, 0.72)';
      ctx.strokeStyle = '#eef5f6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - gw * 0.5, groundY);
      ctx.lineTo(cx - gw * 0.5, groundY - gh * 0.5);
      ctx.quadraticCurveTo(cx, groundY - gh * 1.25, cx + gw * 0.5, groundY - gh * 0.5);
      ctx.lineTo(cx + gw * 0.5, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (lot.archetype === 'agritech_silo') {
      ctx.fillStyle = LIVERIES.corp.body;
      ctx.fillRect(cx - 46, groundY - 160, 92, 160);
      ctx.fillStyle = LIVERIES.corp.stripe;
      ctx.fillRect(cx - 46, groundY - 134, 92, 10);
    }

    // Split-rail wooden farm fence along road edge
    ctx.strokeStyle = '#8b6a48';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(12, groundY - 18);
    ctx.lineTo(this.width - 12, groundY - 18);
    ctx.moveTo(12, groundY - 9);
    ctx.lineTo(this.width - 12, groundY - 9);
    ctx.stroke();
    for (let px = 22; px < this.width; px += 58) {
      ctx.fillStyle = '#745538';
      ctx.fillRect(px - 2.5, groundY - 24, 5, 24);
    }
  }

  drawCoopSiteFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    const boarded = lot.condition === 'boarded';
    const isBotLib = lot.archetype === 'bot_library';
    const isCommons = lot.archetype === 'coop_commons' || lot.archetype === 'coop_annex';
    const w = Math.min(maxW * 0.88, 395);
    const h = Math.min(maxH * 0.62, isCommons ? 158 : 132);
    const x = cx - w * 0.5;

    if (isBotLib) {
      // BOT LENDING SHED with co-op robots parked in bays!
      ctx.fillStyle = '#f3ede0';
      ctx.strokeStyle = 'rgba(35, 42, 40, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, groundY - h, w, h);
      ctx.strokeRect(x, groundY - h, w, h);

      // Sloped green shed roof + orange accent
      ctx.fillStyle = '#25a87e';
      ctx.beginPath();
      ctx.moveTo(x - 10, groundY - h + 6);
      ctx.lineTo(x + w + 10, groundY - h - 18);
      ctx.lineTo(x + w + 10, groundY - h - 2);
      ctx.lineTo(x - 10, groundY - h + 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#eb8634';
      ctx.fillRect(x, groundY - h + 18, w, 6);

      // Sign
      ctx.fillStyle = '#184b44';
      roundRectPath(ctx, cx - 82, groundY - h + 30, 164, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#fffef8';
      ctx.font = '700 10.5px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOT LENDING SHED', cx, groundY - h + 44);

      // 3 open roll-up bays with friendly parked co-op robots
      const bays = 3;
      const bw = (w - 44) / bays;
      for (let i = 0; i < bays; i++) {
        const bx = x + 16 + i * (bw + 6);
        ctx.fillStyle = '#33454a';
        ctx.fillRect(bx, groundY - 66, bw, 66);
        // Rolled door header
        ctx.fillStyle = '#d4cab6';
        ctx.fillRect(bx, groundY - 66, bw, 12);
        // Cute co-op bot silhouette inside bay
        const rx = bx + bw * 0.5;
        ctx.fillStyle = LIVERIES.coop.body;
        roundRectPath(ctx, rx - 14, groundY - 36, 28, 24, 7);
        ctx.fill();
        ctx.fillStyle = LIVERIES.coop.stripe;
        ctx.fillRect(rx - 14, groundY - 26, 28, 6);
        ctx.fillStyle = LIVERIES.coop.accent;
        ctx.beginPath();
        ctx.arc(rx, groundY - 40, 5, 0, Math.PI * 2);
        ctx.fill();
        // Wheels
        ctx.fillStyle = '#242a30';
        ctx.beginPath();
        ctx.arc(rx - 8, groundY - 8, 5, 0, Math.PI * 2);
        ctx.arc(rx + 8, groundY - 8, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (lot.solar || flags.solarCoop) {
        this.drawRoofSolarArray(ctx, cx - 54, groundY - h - 8, 108, 12, 3);
      }
      return;
    }

    if (isCommons) {
      // Co-op Compute Commons / Annex
      ctx.fillStyle = '#eee6d6';
      ctx.strokeStyle = 'rgba(32, 38, 38, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, groundY - h, w, h);
      ctx.strokeRect(x, groundY - h, w, h);
      ctx.fillStyle = '#25a87e';
      ctx.fillRect(x - 6, groundY - h - 10, w + 12, 14);
      ctx.fillStyle = '#eb8634';
      ctx.fillRect(x, groundY - h + 4, w, 5);
      for (let i = 0; i < 4; i++) {
        this.drawFacadeWindow(ctx, x + 20 + i * ((w - 40) / 4), groundY - h + 28, (w - 76) / 4, 42, { lit: true });
      }
      ctx.fillStyle = '#5ca7a8';
      ctx.fillRect(cx - 34, groundY - 54, 68, 54);
      this.drawRoofSolarArray(ctx, cx - w * 0.34, groundY - h - 10, w * 0.68, 14, 3);
      return;
    }

    // Old Rail Shed (weathered historic brick shed)
    ctx.fillStyle = boarded ? '#8f7265' : '#a96250';
    ctx.strokeStyle = 'rgba(34, 24, 20, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h + 22, w, h - 22);
    ctx.strokeRect(x, groundY - h + 22, w, h - 22);
    // Pitched corrugated roof
    ctx.fillStyle = '#5c6a72';
    ctx.beginPath();
    ctx.moveTo(x - 10, groundY - h + 24);
    ctx.lineTo(cx, groundY - h - 16);
    ctx.lineTo(x + w + 10, groundY - h + 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Two arched rail freight doors
    for (const dx of [-w * 0.24, w * 0.24]) {
      this.drawFacadeWindow(ctx, cx + dx - 34, groundY - 78, 68, 78, {
        lit: false,
        boarded,
        arched: true,
        worn: true,
      });
    }
  }

  drawDepotFacade(ctx, cx, groundY, maxW, maxH, lot, season, flags) {
    const isCorp =
      lot.archetype === 'lights_out_factory' ||
      lot.archetype === 'corp_warehouse' ||
      lot.archetype === 'robot_corp' ||
      lot.owner === 'keystone';
    const isCoop = lot.archetype === 'robot_coop' || lot.archetype === 'makers_guild' || lot.owner === 'coop';
    const boarded = lot.condition === 'boarded';
    const w = Math.min(maxW * 0.88, 410);
    const h = Math.min(maxH * 0.6, 138);
    const x = cx - w * 0.5;

    if (isCorp) {
      // Windowless dark-graphite corporate monolith
      ctx.fillStyle = LIVERIES.corp.body;
      ctx.strokeStyle = '#151922';
      ctx.lineWidth = 1.6;
      ctx.fillRect(x, groundY - h, w, h);
      ctx.strokeRect(x, groundY - h, w, h);
      ctx.fillStyle = LIVERIES.corp.stripe;
      ctx.fillRect(x, groundY - h + 16, w, 9);

      // Sealed loading bays
      for (let i = 0; i < 3; i++) {
        const bx = x + 22 + i * ((w - 44) / 3);
        ctx.fillStyle = '#1b202b';
        ctx.fillRect(bx, groundY - 64, (w - 72) / 3, 64);
        ctx.fillStyle = '#e8b338';
        ctx.fillRect(bx, groundY - 68, (w - 72) / 3, 4);
      }
      this.fxAnchors.push({ type: 'led', x: x + w - 18, y: groundY - h + 36, color: LIVERIES.corp.glow, phase: 0.4 });
      return;
    }

    // Sawtooth roof for co-op workshop / machine shop
    ctx.fillStyle = isCoop ? '#ece5d6' : '#b7aba0';
    ctx.strokeStyle = 'rgba(34, 32, 28, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h + 22, w, h - 22);
    ctx.strokeRect(x, groundY - h + 22, w, h - 22);

    const teeth = 3;
    const tw = w / teeth;
    for (let i = 0; i < teeth; i++) {
      const tx = x + i * tw;
      ctx.fillStyle = isCoop ? '#25a87e' : '#5f6b73';
      ctx.beginPath();
      ctx.moveTo(tx, groundY - h + 22);
      ctx.lineTo(tx + tw * 0.25, groundY - h - 10);
      ctx.lineTo(tx + tw, groundY - h + 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (isCoop) {
      ctx.fillStyle = '#eb8634';
      ctx.fillRect(x, groundY - h + 24, w, 5);
    }

    // Open work bay & windows
    ctx.fillStyle = boarded ? '#5c4936' : '#3a4954';
    ctx.fillRect(x + 22, groundY - 68, 92, 68);
    if (!boarded && isCoop) {
      // Friendly co-op bot inside workshop
      ctx.fillStyle = LIVERIES.coop.body;
      roundRectPath(ctx, x + 52, groundY - 32, 30, 22, 6);
      ctx.fill();
      ctx.fillStyle = LIVERIES.coop.stripe;
      ctx.fillRect(x + 52, groundY - 23, 30, 5);
    }
    this.drawFacadeWindow(ctx, x + 132, groundY - 72, Math.max(40, w - 156), 36, { lit: !boarded, boarded });
    if (lot.solar || flags.solarCoop) {
      this.drawRoofSolarArray(ctx, cx - 50, groundY - h - 4, 100, 12, 3);
    }
  }

  drawHouseFacade(ctx, cx, groundY, maxW, maxH, lot, season) {
    const boarded = lot.condition === 'boarded';
    const worn = lot.condition === 'worn';
    const seed = lot.seed ?? 0.3;
    const wallCol = boarded || worn
      ? '#b8ae9f'
      : HOUSE_WALLS[Math.floor(seed * HOUSE_WALLS.length) % HOUSE_WALLS.length];
    const roofCol = HOUSE_ROOFS[Math.floor((seed * 7) % HOUSE_ROOFS.length) % HOUSE_ROOFS.length];

    // Multi-storey Apartment / Eco-Apt (level >= 3 or eco_apt)
    if (((lot.level || 1) >= 3 || lot.archetype === 'eco_apt') && !boarded) {
      const isEco = lot.archetype === 'eco_apt';
      const w = Math.min(maxW * 0.8, 330);
      const h = Math.min(maxH * 0.82, 210);
      const x = cx - w * 0.5;
      ctx.fillStyle = isEco ? '#e9e4d4' : wallCol;
      ctx.strokeStyle = 'rgba(35, 32, 28, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, groundY - h, w, h);
      ctx.strokeRect(x, groundY - h, w, h);
      ctx.fillStyle = isEco ? '#25a87e' : roofCol;
      ctx.fillRect(x - 6, groundY - h - 10, w + 12, 12);

      if (lot.solar || isEco) {
        this.drawRoofSolarArray(ctx, cx - w * 0.34, groundY - h - 10, w * 0.68, 13, 3);
      }

      for (let fl = 0; fl < 3; fl++) {
        const fy = groundY - h + 22 + fl * 58;
        for (let c = 0; c < 3; c++) {
          const wx = x + 22 + c * ((w - 44) / 3);
          if (fl === 2 && c === 1) continue;
          this.drawFacadeWindow(ctx, wx, fy, (w - 84) / 3, 34, { lit: (fl + c) % 2 === 0 });
          if (fl < 2) {
            // Balcony railing
            ctx.strokeStyle = '#6f5c4a';
            ctx.lineWidth = 1.8;
            ctx.strokeRect(wx - 4, fy + 24, (w - 84) / 3 + 8, 12);
          }
        }
      }
      ctx.fillStyle = '#4e3c2e';
      ctx.fillRect(cx - 20, groundY - 52, 40, 52);
      return;
    }

    // Cozy valley cottage / duplex / mcmansion
    const isBig = lot.archetype === 'mcmansion' || (lot.level || 1) === 2;
    const w = Math.min(maxW * 0.78, isBig ? 320 : 265);
    const h = Math.min(maxH * 0.56, isBig ? 132 : 108);
    const x = cx - w * 0.5;
    const roofRise = Math.min(maxH - h - 20, 62);

    // Chimney
    ctx.fillStyle = '#9a5848';
    ctx.fillRect(x + w * 0.74, groundY - h - roofRise * 0.9, 20, roofRise * 0.7);

    // Clapboard house body
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = 'rgba(36, 30, 24, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, groundY - h, w, h);
    ctx.strokeRect(x, groundY - h, w, h);

    // Horizontal siding lines
    ctx.strokeStyle = 'rgba(50, 42, 34, 0.09)';
    ctx.lineWidth = 1;
    for (let sy = groundY - h + 10; sy < groundY; sy += 10) {
      ctx.beginPath();
      ctx.moveTo(x, sy);
      ctx.lineTo(x + w, sy);
      ctx.stroke();
    }

    // Gabled roof
    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(x - 14, groundY - h + 4);
    ctx.lineTo(cx, groundY - h - roofRise);
    ctx.lineTo(x + w + 14, groundY - h + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(32, 24, 20, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Solar panels on roof
    if (lot.solar) {
      this.drawRoofSolarArray(ctx, cx - 44, groundY - h - roofRise * 0.25, 88, 13, 2);
    }

    // Front porch overhang & posts
    const porchW = w * 0.68;
    const porchX = cx - porchW * 0.5;
    ctx.fillStyle = shade(roofCol, 0.85);
    ctx.fillRect(porchX - 6, groundY - 62, porchW + 12, 9);
    ctx.fillStyle = '#f5f0e6';
    for (const px of [porchX + 6, porchX + porchW - 10]) {
      ctx.fillRect(px, groundY - 53, 5, 45);
    }
    // Porch deck & steps
    ctx.fillStyle = '#a88c6c';
    ctx.fillRect(porchX, groundY - 10, porchW, 10);

    // Front door & windows
    ctx.fillStyle = boarded ? '#5c4632' : '#4a6978';
    ctx.fillRect(cx - 14, groundY - 52, 28, 42);
    if (!boarded) {
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(cx - 9, groundY - 46, 18, 16);
    }

    const winW = Math.min(34, w * 0.16);
    this.drawFacadeWindow(ctx, x + 22, groundY - 50, winW, 30, { lit: !boarded, boarded, worn });
    this.drawFacadeWindow(ctx, x + w - 22 - winW, groundY - 50, winW, 30, { lit: !boarded, boarded, worn });

    if (isBig) {
      this.drawFacadeWindow(ctx, cx - winW * 0.5, groundY - h + 16, winW, 28, { lit: !boarded, boarded, worn });
    }

    // Front garden flowers or leaning FOR SALE sign if boarded
    if (boarded) {
      ctx.save();
      ctx.translate(x + w - 18, groundY);
      ctx.rotate(0.08);
      ctx.fillStyle = '#6c5238';
      ctx.fillRect(-2, -36, 4, 36);
      ctx.fillStyle = '#fff9f0';
      ctx.strokeStyle = '#c84838';
      ctx.lineWidth = 2;
      ctx.fillRect(-24, -44, 48, 22);
      ctx.strokeRect(-24, -44, 48, 22);
      ctx.fillStyle = '#c84838';
      ctx.font = '700 8.5px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FOR SALE', 0, -30);
      ctx.restore();
    } else if (lot.garden && season !== 'winter') {
      const blooms = ['#e86850', '#f4c84b', '#db78a4', '#68b86a'];
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = '#4e8a42';
        ctx.beginPath();
        ctx.arc(x + 12 + i * (w / 8), groundY - 4, 8, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = blooms[i % blooms.length];
        ctx.beginPath();
        ctx.arc(x + 12 + i * (w / 8), groundY - 9, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawWetlandFacade(ctx, cx, groundY, maxW, maxH, lot, season) {
    // River water band behind boardwalk/pavilion
    const riverTop = groundY - 76;
    const riverGrad = ctx.createLinearGradient(0, riverTop, 0, groundY);
    riverGrad.addColorStop(0, '#5ac4d6');
    riverGrad.addColorStop(1, '#26899e');
    ctx.fillStyle = riverGrad;
    ctx.fillRect(0, riverTop, this.width, 78);

    // Sparkling water glints
    ctx.fillStyle = 'rgba(255, 250, 215, 0.45)';
    for (let i = 0; i < 16; i++) {
      const gx = hash2(i, 91) * this.width;
      const gy = riverTop + 10 + hash2(i, 93) * 52;
      ctx.fillRect(gx, gy, 18 + hash2(i, 95) * 26, 2);
    }

    // Cultural / Science / Corporate riverfront pavilion
    if (
      ['music_theater', 'arts_conservatory', 'science_lab', 'climate_river_hall', 'hologram_arena', 'private_spa'].includes(
        lot.archetype,
      )
    ) {
      const isCorp = lot.archetype === 'hologram_arena' || lot.archetype === 'private_spa';
      const w = Math.min(maxW * 0.84, 380);
      const h = Math.min(maxH * 0.6, 148);
      const x = cx - w * 0.5;
      ctx.fillStyle = isCorp ? '#2d3545' : '#e8dcc8';
      ctx.strokeStyle = 'rgba(30,36,42,0.35)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, groundY - h + 24, w, h - 24);
      ctx.strokeRect(x, groundY - h + 24, w, h - 24);
      ctx.fillStyle = isCorp ? LIVERIES.corp.stripe : '#25a87e';
      ctx.beginPath();
      ctx.moveTo(x - 14, groundY - h + 26);
      ctx.quadraticCurveTo(cx, groundY - h - 24, x + w + 14, groundY - h + 26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isCorp ? '#4a5a7a' : '#8ed0dc';
      ctx.fillRect(x + 22, groundY - h + 42, w - 44, h - 54);
      return;
    }

    // Natural riverbank / Wetland Boardwalk Park
    const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;
    this.drawStreetTree(ctx, cx - Math.min(150, maxW * 0.36), groundY - 6, 1.12, season, false, 0.2);
    this.drawStreetTree(ctx, cx + Math.min(150, maxW * 0.36), groundY - 6, 1.04, season, false, 0.6);

    // Reeds & cattails
    for (let i = 0; i < 20; i++) {
      const rx = cx - 180 + i * 19;
      if (rx < 10 || rx > this.width - 10) continue;
      ctx.strokeStyle = season === 'winter' ? '#9fa99f' : fol.dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx, groundY - 4);
      ctx.lineTo(rx + (i % 2 ? 3 : -3), groundY - 34 - (i % 3) * 8);
      ctx.stroke();
      if (i % 3 === 0) {
        ctx.fillStyle = '#6c4428';
        ctx.fillRect(rx - 2, groundY - 36, 4, 11);
      }
    }

    // Wooden boardwalk railing & park bench
    ctx.strokeStyle = '#8b6845';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(16, groundY - 24);
    ctx.lineTo(this.width - 16, groundY - 24);
    ctx.stroke();
    for (let px = 26; px < this.width - 16; px += 52) {
      ctx.fillStyle = '#755436';
      ctx.fillRect(px - 2.5, groundY - 28, 5, 28);
    }
  }

  drawEnergyFacade(ctx, cx, groundY, maxW, maxH, lot, season) {
    const w = Math.min(maxW * 0.92, 460);
    const x = cx - w * 0.5;

    if (lot.archetype === 'solar_field') {
      // Sweeping rows of blue photovoltaic solar panels + white battery inverters
      for (let row = 0; row < 2; row++) {
        const ry = groundY - 12 - row * 38;
        const rw = w * (row === 0 ? 0.92 : 0.78);
        this.drawRoofSolarArray(ctx, cx - rw * 0.5, ry, rw, 22 - row * 4, 5);
      }
      // White battery storage cabinet
      ctx.fillStyle = '#f2f5f7';
      ctx.strokeStyle = '#5c6e7a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(x + w - 74, groundY - 56, 62, 56);
      ctx.strokeRect(x + w - 74, groundY - 56, 62, 56);
      ctx.fillStyle = '#25a87e';
      ctx.fillRect(x + w - 64, groundY - 44, 42, 6);
      return;
    }

    if (lot.archetype === 'diesel_yard' || lot.archetype === 'gas_peaker') {
      // Industrial diesel/gas generator yard & smokestacks
      ctx.fillStyle = '#68717a';
      ctx.fillRect(x + 20, groundY - 76, w * 0.52, 76);
      ctx.fillStyle = '#c45c3c';
      ctx.fillRect(x + 20, groundY - 76, w * 0.52, 10);
      // Fuel tanks
      ctx.fillStyle = '#b4bcc2';
      roundRectPath(ctx, x + w * 0.6, groundY - 54, 96, 46, 18);
      ctx.fill();
      // Exhaust stacks
      for (const sx of [x + 48, x + 84]) {
        ctx.fillStyle = '#484f57';
        ctx.fillRect(sx, groundY - 134, 14, 60);
        this.fxAnchors.push({ type: 'exhaust', x: sx + 7, y: groundY - 136 });
      }
      return;
    }

    // Open sunny energy meadow
    const fol = SEASON_FOLIAGE[season] || SEASON_FOLIAGE.spring;
    ctx.fillStyle = season === 'winter' ? '#d8e6ea' : fol.light;
    ctx.fillRect(0, groundY - 42, this.width, 46);
    if (season !== 'winter') {
      const wilds = ['#f5d24c', '#fff6dc', '#f08c68', '#a0c8ff'];
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = wilds[i % wilds.length];
        ctx.beginPath();
        ctx.arc(x + hash2(i, 51) * w, groundY - 8 - hash2(i, 53) * 26, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Wooden pasture fence
    ctx.strokeStyle = '#8b6a48';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, groundY - 18);
    ctx.lineTo(this.width - 20, groundY - 18);
    ctx.stroke();
  }

  /* ==================== DYNAMIC PER-FRAME LAYERS ==================== */

  render(dt) {
    if (!this.scene) return;
    if (this.needsStaticRebuild) {
      this.rebuildStatic();
    }

    const stepDt = Math.min(dt, 0.05);
    const animDt = this.reducedMotion.matches ? 0 : stepDt;
    this.time += animDt;
    this.sceneZoom += (this.targetSceneZoom - this.sceneZoom) * Math.min(1, stepDt * 12);

    const ctx = this.ctx;
    const { w, h } = this.layout;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(this.dpr, this.dpr);

    // Optional gentle zoom-in inside street view
    if (Math.abs(this.sceneZoom - 1) > 0.001) {
      const pivotY = this.layout.groundY * 0.72;
      ctx.translate(w * 0.5, pivotY);
      ctx.scale(this.sceneZoom, this.sceneZoom);
      ctx.translate(-w * 0.5, -pivotY);
    }

    // 1. Live sky + drifting clouds (behind cached hills & buildings)
    this.drawSkyAndClouds(ctx, animDt);

    // 2. Cached static hills, street, trees, and building facade
    ctx.drawImage(this.staticCanvas, 0, 0, w, h);

    // 3. Subtle animated facade FX (fans, steam, exhaust, flags, fountain, LEDs)
    this.drawFacadeFx(ctx);

    // 4. Passing street traffic matching town state & liveries
    this.updateAndDrawTraffic(ctx, animDt);

    // 5. High-resolution resident character in foreground (if resident view & not left town)
    if (this.scene.kind === 'resident' && this.scene.resident && this.scene.resident.status !== 'left') {
      this.drawResidentCharacter(ctx, this.scene.resident);
    }

    ctx.restore();
  }

  drawSkyAndClouds(ctx, animDt) {
    const { w, groundY } = this.layout;
    ctx.fillStyle = this.skyGrad;
    ctx.fillRect(0, 0, w, groundY + 4);

    // Sun halo & disc
    const { x: sx, y: sy, r: sr, glowR } = this.sunPos;
    const sunGlow = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, glowR);
    sunGlow.addColorStop(0, 'rgba(255, 254, 218, 0.92)');
    sunGlow.addColorStop(0.32, 'rgba(255, 232, 168, 0.42)');
    sunGlow.addColorStop(1, 'rgba(255, 224, 172, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(sx - glowR, sy - glowR, glowR * 2, glowR * 2);

    ctx.fillStyle = '#fffee4';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();

    // Drifting painterly clouds (separate subpaths per puff so ellipses blend cleanly with zero notches)
    const cloudBase = this.hazeAlpha > 0.35 ? 'rgba(226, 214, 194, 0.72)' : 'rgba(255, 240, 214, 0.84)';
    const cloudTop = this.hazeAlpha > 0.35 ? 'rgba(240, 234, 218, 0.78)' : 'rgba(255, 252, 238, 0.92)';
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * animDt;
      if (c.x > 1.25) c.x = -0.25;
      const cx = c.x * w;
      const cy = c.y * groundY;
      const cw = c.w * Math.max(w, 420);
      const ch = cw * 0.22;

      const puffs = [
        [cx - cw * 0.24, cy + ch * 0.16, cw * 0.28, ch * 0.44],
        [cx + cw * 0.25, cy + ch * 0.18, cw * 0.3, ch * 0.42],
        [cx, cy + ch * 0.06, cw * 0.42, ch * 0.56],
      ];
      ctx.fillStyle = cloudBase;
      for (const [px, py, rx, ry] of puffs) {
        ctx.beginPath();
        ctx.ellipse(px, py + 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = cloudTop;
      for (const [px, py, rx, ry] of puffs) {
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 0.94, ry * 0.88, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle atmospheric haze veil when environment is strained
    if (this.hazeAlpha > 0.08) {
      ctx.fillStyle = `rgba(196, 178, 146, ${(this.hazeAlpha * 0.28).toFixed(2)})`;
      ctx.fillRect(0, 0, w, groundY);
    }
  }

  drawFacadeFx(ctx) {
    const t = this.time;
    for (let i = 0; i < this.fxAnchors.length; i++) {
      const fx = this.fxAnchors[i];
      if (fx.type === 'fan') {
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(t * 5.2 + i);
        ctx.strokeStyle = '#3c4854';
        ctx.lineWidth = 2;
        for (let b = 0; b < 3; b++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(fx.r, 0);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.type === 'steam' || fx.type === 'exhaust') {
        const isDark = fx.type === 'exhaust';
        for (let p = 0; p < 3; p++) {
          const cycle = (t * 0.45 + p / 3 + i * 0.21) % 1;
          const px = fx.x + Math.sin(cycle * 4 + i) * 8 + cycle * 14;
          const py = fx.y - cycle * 44;
          const r = 6 + cycle * 15;
          const a = (1 - cycle) * (isDark ? 0.36 : 0.44);
          ctx.fillStyle = isDark ? `rgba(74, 78, 86, ${a.toFixed(2)})` : `rgba(248, 250, 252, ${a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (fx.type === 'flag') {
        const wave = Math.sin(t * 3.4) * 3;
        ctx.fillStyle = fx.color || '#d8663a';
        ctx.beginPath();
        ctx.moveTo(fx.x, fx.y);
        ctx.quadraticCurveTo(fx.x + 10, fx.y - 2 + wave, fx.x + 20, fx.y + 2 - wave * 0.6);
        ctx.lineTo(fx.x + 20, fx.y + 11 - wave * 0.6);
        ctx.quadraticCurveTo(fx.x + 10, fx.y + 8 + wave, fx.x, fx.y + 10);
        ctx.closePath();
        ctx.fill();
      } else if (fx.type === 'fountain') {
        ctx.strokeStyle = 'rgba(218, 248, 255, 0.78)';
        ctx.lineWidth = 2;
        const pulse = Math.sin(t * 5) * 2;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(fx.x, fx.y);
          ctx.quadraticCurveTo(fx.x + dir * 16, fx.y - 18 - pulse, fx.x + dir * 28, fx.y + 12);
          ctx.stroke();
        }
      } else if (fx.type === 'led') {
        const blink = 0.45 + 0.55 * Math.sin(t * 3.2 + (fx.phase || 0));
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = blink;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  updateAndDrawTraffic(ctx, animDt) {
    const { w, groundY, streetTop, streetH } = this.layout;
    for (let i = 0; i < this.traffic.length; i++) {
      const v = this.traffic[i];
      v.x += v.dir * v.speed * animDt;
      if (v.dir > 0 && v.x > 1.24) v.x = -0.24;
      if (v.dir < 0 && v.x < -0.24) v.x = 1.24;

      const px = v.x * w;
      if (px < -110 || px > w + 110) continue;

      if (v.kind === 'sidewalk_bot') {
        this.drawSidewalkBot(ctx, px, groundY + 14, v.dir, v.livery);
      } else {
        const laneY = v.lane === 0 ? streetTop + streetH * 0.34 : streetTop + streetH * 0.72;
        this.drawVehicle(ctx, px, laneY, v.dir, v.kind, v.livery, v.color);
      }
    }
  }

  drawSidewalkBot(ctx, x, y, dir, livery) {
    const pal = livery === 'corp' ? LIVERIES.corp : LIVERIES.coop;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    ctx.fillStyle = 'rgba(20, 26, 30, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 14, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rounded autonomous delivery / helper bot body
    ctx.fillStyle = pal.body;
    ctx.strokeStyle = 'rgba(20, 24, 30, 0.45)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -13, -18, 26, 15, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.stripe;
    ctx.fillRect(-13, -12, 26, 4);

    // Sensor eye / flag
    ctx.fillStyle = pal.glow;
    ctx.beginPath();
    ctx.arc(9, -14, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // 3 small wheels
    ctx.fillStyle = '#1f242c';
    for (const wx of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.arc(wx, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawVehicle(ctx, x, y, dir, kind, livery, humanColor) {
    const pal = livery === 'corp' ? LIVERIES.corp : livery === 'coop' ? LIVERIES.coop : null;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    const isBig = kind === 'shuttle' || kind === 'tanker' || kind === 'solar_van';
    const vw = isBig ? 86 : 66;
    const vh = isBig ? 34 : 26;

    // Ground shadow
    ctx.fillStyle = 'rgba(18, 22, 28, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 3, vw * 0.52, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (kind === 'robotaxi') {
      // Sleek graphite & violet autonomous pod with roof lidar puck
      ctx.fillStyle = pal.body;
      ctx.strokeStyle = '#151924';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, -34, -22, 68, 18, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38465e';
      ctx.beginPath();
      ctx.moveTo(-20, -21);
      ctx.lineTo(-10, -32);
      ctx.lineTo(14, -32);
      ctx.lineTo(24, -21);
      ctx.closePath();
      ctx.fill();
      // Violet livery stripe + lidar puck
      ctx.fillStyle = pal.stripe;
      ctx.fillRect(-32, -13, 64, 4);
      ctx.fillStyle = pal.bodyLight;
      roundRectPath(ctx, -6, -37, 12, 5, 2);
      ctx.fill();
      ctx.fillStyle = pal.glow;
      ctx.fillRect(-4, -35.5, 8, 2);
    } else if (kind === 'shuttle') {
      // Warm-white + emerald + orange electric co-op shuttle
      ctx.fillStyle = pal.body;
      ctx.strokeStyle = 'rgba(26, 36, 36, 0.4)';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, -43, -34, 86, 30, 8);
      ctx.fill();
      ctx.stroke();
      // Lit passenger windows
      ctx.fillStyle = '#ffe9a8';
      for (let i = 0; i < 3; i++) {
        roundRectPath(ctx, -34 + i * 23, -29, 18, 12, 3);
        ctx.fill();
      }
      ctx.fillStyle = pal.stripe;
      ctx.fillRect(-43, -13, 86, 5);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(-43, -8, 86, 2.5);
    } else if (kind === 'tanker') {
      // Fuel / diesel tanker truck
      ctx.fillStyle = pal ? pal.body : '#5d6670';
      roundRectPath(ctx, 14, -30, 26, 26, 4);
      ctx.fill();
      ctx.fillStyle = '#c8cfd6';
      roundRectPath(ctx, -42, -32, 54, 24, 10);
      ctx.fill();
      ctx.fillStyle = pal ? pal.stripe : '#d65b36';
      ctx.fillRect(-40, -22, 50, 5);
    } else if (kind === 'solar_van') {
      ctx.fillStyle = pal.body;
      roundRectPath(ctx, -38, -30, 76, 26, 6);
      ctx.fill();
      ctx.fillStyle = pal.stripe;
      ctx.fillRect(-38, -14, 76, 5);
      // Roof solar rack
      ctx.fillStyle = '#1b3d74';
      ctx.fillRect(-26, -34, 42, 4);
    } else {
      // Everyday human car / pickup truck
      ctx.fillStyle = humanColor;
      ctx.strokeStyle = 'rgba(25, 28, 34, 0.38)';
      ctx.lineWidth = 1.3;
      roundRectPath(ctx, -32, -18, 64, 14, 5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      if (kind === 'pickup') {
        ctx.moveTo(-4, -18);
        ctx.lineTo(0, -29);
        ctx.lineTo(18, -29);
        ctx.lineTo(24, -18);
      } else {
        ctx.moveTo(-20, -18);
        ctx.lineTo(-10, -29);
        ctx.lineTo(14, -29);
        ctx.lineTo(22, -18);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glass
      ctx.fillStyle = '#b9d8e6';
      ctx.fillRect(-8, -26.5, 20, 8.5);
    }

    // Headlight
    ctx.fillStyle = '#fff5be';
    ctx.fillRect(vw * 0.5 - 4, -13, 4, 4);

    // Wheels
    const wheelOff = vw * 0.3;
    for (const wx of [-wheelOff, wheelOff]) {
      ctx.fillStyle = '#20242b';
      ctx.beginPath();
      ctx.arc(wx, -3, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa4ad';
      ctx.beginPath();
      ctx.arc(wx, -3, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /* ==================== HIGH-RES RESIDENT CHARACTER ==================== */

  drawResidentCharacter(ctx, resident) {
    const { cx, usableH, streetBottom, isPhone } = this.layout;
    const app = getResidentAppearance(resident);
    const status = resident.status || 'staying';
    const prop = app.prop || 'trucker_cap';

    // Stand firmly on the near sidewalk (below streetBottom, cleanly above bottom info card)
    const topSafe = isPhone ? 68 : 76;
    const feetY = Math.round(clamp(streetBottom + (isPhone ? 20 : 28), usableH - 18, usableH - 2));
    const availH = Math.max(175, feetY - topSafe);
    const scale = clamp(availH / 238, 0.82, 1.52);

    // Gentle idle breathing & natural blink
    const breath = Math.sin(this.time * 2.1) * 1.6;
    const sway = Math.sin(this.time * 1.05) * 0.012;
    const blinkCycle = this.time % 4.3;
    const isBlinking = blinkCycle > 4.08 && blinkCycle < 4.24;

    // Posture offsets from resident status
    const slumpY = status === 'struggling' ? 7 : status === 'thriving' ? -3 : 0;
    const headTilt = status === 'struggling' ? 0.07 : status === 'thriving' ? -0.02 : 0;
    const shoulderDrop = status === 'struggling' ? 5 : 0;

    const ink = 'rgba(26, 30, 38, 0.52)';
    const outfitCol = app.outfit || '#3b7aa8';
    const accentCol = app.accent || '#f0c24b';
    const skinCol = app.skin || '#f0c4a2';
    const hairCol = app.hair || '#3b2d24';
    const pantsCol =
      prop === 'nurse_cross'
        ? shade(outfitCol, 0.86)
        : prop === 'straw_hat'
          ? '#3b5778'
          : '#34404e';

    const nameLow = String(resident.name || '').toLowerCase();
    const hairStyle = this.inferHairStyle(resident.id, nameLow, prop);
    const hasGlasses = nameLow === 'priya' || nameLow === 'anika' || nameLow === 'nora';
    const hasStubble = nameLow === 'dale' || nameLow === 'ben' || nameLow === 'gabe' || nameLow === 'owen';

    ctx.save();
    ctx.translate(cx, feetY);
    ctx.scale(scale, scale);

    // Soft sidewalk shadow under feet
    ctx.fillStyle = 'rgba(18, 26, 30, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, -2, 46, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // --- LEGS & SHOES ---
    // Left & right legs
    ctx.fillStyle = pantsCol;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    roundRectPath(ctx, -26, -86, 22, 74, 9);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 4, -86, 22, 74, 9);
    ctx.fill();
    ctx.stroke();

    // Boots / sneakers
    const shoeCol = prop === 'straw_hat' ? '#6b4528' : prop === 'nurse_cross' ? '#f2f4f5' : '#2e343c';
    ctx.fillStyle = shoeCol;
    roundRectPath(ctx, -31, -18, 30, 16, 7);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 2, -18, 30, 16, 7);
    ctx.fill();
    ctx.stroke();
    if (prop === 'straw_hat') {
      // Sturdy farm boot cuffs
      ctx.fillStyle = '#5a3820';
      ctx.fillRect(-26, -28, 22, 12);
      ctx.fillRect(4, -28, 22, 12);
    }

    // --- UPPER BODY (with idle breathing & subtle sway) ---
    ctx.save();
    ctx.translate(0, -82 + breath * 0.5 + slumpY * 0.4);
    ctx.rotate(sway);

    // Backpack behind shoulders for Jaylen / youth / students
    if (prop === 'book') {
      ctx.fillStyle = shade(accentCol, 0.85);
      roundRectPath(ctx, -46, -74 + shoulderDrop, 92, 62, 16);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Torso / shirt / jacket / scrubs
    ctx.fillStyle = outfitCol;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-38, -66 + shoulderDrop);
    ctx.quadraticCurveTo(0, -78 + shoulderDrop, 38, -66 + shoulderDrop);
    ctx.lineTo(34, 6);
    ctx.lineTo(-34, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle side shading on torso
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.beginPath();
    ctx.moveTo(14, -70 + shoulderDrop);
    ctx.lineTo(38, -66 + shoulderDrop);
    ctx.lineTo(34, 6);
    ctx.lineTo(14, 6);
    ctx.closePath();
    ctx.fill();

    // --- OUTFIT DETAILS & ROLE PROPS ---
    if (prop === 'trucker_cap') {
      // Hi-vis reflective vest stripes + work jacket collar
      ctx.fillStyle = '#f2c849';
      ctx.fillRect(-28, -68 + shoulderDrop, 12, 70);
      ctx.fillRect(16, -68 + shoulderDrop, 12, 70);
      ctx.fillStyle = '#fff9df';
      ctx.fillRect(-25, -66 + shoulderDrop, 5, 66);
      ctx.fillRect(19, -66 + shoulderDrop, 5, 66);
      // Inner tee & zipper
      ctx.fillStyle = '#e8dfd1';
      ctx.beginPath();
      ctx.moveTo(-11, -72 + shoulderDrop);
      ctx.lineTo(0, -54 + shoulderDrop);
      ctx.lineTo(11, -72 + shoulderDrop);
      ctx.closePath();
      ctx.fill();
    } else if (prop === 'nurse_cross') {
      // V-neck medical scrubs + stethoscope draped around neck
      ctx.fillStyle = shade(outfitCol, 0.72);
      ctx.beginPath();
      ctx.moveTo(-12, -73 + shoulderDrop);
      ctx.lineTo(0, -54 + shoulderDrop);
      ctx.lineTo(12, -73 + shoulderDrop);
      ctx.closePath();
      ctx.fill();
      // Stethoscope tubing
      ctx.strokeStyle = '#252c34';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-15, -72 + shoulderDrop);
      ctx.bezierCurveTo(-24, -46, -16, -26, -10, -24);
      ctx.moveTo(15, -72 + shoulderDrop);
      ctx.bezierCurveTo(22, -46, 18, -32, 16, -24);
      ctx.stroke();
      // Silver stethoscope chestpiece
      ctx.fillStyle = '#dce4ea';
      ctx.strokeStyle = '#303a44';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(16, -22, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Clinic ID badge with red cross
      ctx.fillStyle = '#ffffff';
      roundRectPath(ctx, -24, -44 + shoulderDrop, 16, 12, 2.5);
      ctx.fill();
      ctx.fillStyle = accentCol;
      ctx.fillRect(-17.5, -42 + shoulderDrop, 3, 8);
      ctx.fillRect(-20, -39.5 + shoulderDrop, 8, 3);
    } else if (prop === 'straw_hat') {
      // Denim overalls over work shirt
      ctx.fillStyle = '#405f85';
      ctx.fillRect(-22, -48 + shoulderDrop, 44, 54);
      ctx.fillRect(-22, -70 + shoulderDrop, 9, 26);
      ctx.fillRect(13, -70 + shoulderDrop, 9, 26);
      ctx.fillStyle = '#e5b84b';
      ctx.beginPath();
      ctx.arc(-17.5, -45 + shoulderDrop, 2.5, 0, Math.PI * 2);
      ctx.arc(17.5, -45 + shoulderDrop, 2.5, 0, Math.PI * 2);
      ctx.fill();
      // Front bib pocket
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-11, -40 + shoulderDrop, 22, 16);
    } else if (prop === 'book') {
      // Hoodie drawstrings, front kangaroo pocket & backpack shoulder straps
      ctx.fillStyle = shade(outfitCol, 0.85);
      roundRectPath(ctx, -24, -22 + shoulderDrop, 48, 22, 8);
      ctx.fill();
      // Drawstrings
      ctx.strokeStyle = '#f5f0e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -68 + shoulderDrop);
      ctx.lineTo(-8, -46 + shoulderDrop);
      ctx.moveTo(6, -68 + shoulderDrop);
      ctx.lineTo(8, -46 + shoulderDrop);
      ctx.stroke();
      // Backpack straps
      ctx.fillStyle = '#2d3540';
      ctx.fillRect(-28, -70 + shoulderDrop, 8, 52);
      ctx.fillRect(20, -70 + shoulderDrop, 8, 52);
    } else if (prop === 'apron') {
      // Shopkeeper canvas apron with neck loop & pocket
      ctx.fillStyle = accentCol;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -25, -52 + shoulderDrop, 50, 62, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shade(accentCol, 0.78);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-16, -52 + shoulderDrop);
      ctx.lineTo(-10, -72 + shoulderDrop);
      ctx.moveTo(16, -52 + shoulderDrop);
      ctx.lineTo(10, -72 + shoulderDrop);
      ctx.stroke();
      // Apron pocket
      ctx.strokeStyle = 'rgba(40,34,28,0.28)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-14, -26 + shoulderDrop, 28, 16);
    } else if (prop === 'laptop') {
      // Smart-casual cardigan + conference/tech lanyard with badge
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(-12, -72 + shoulderDrop, 24, 78);
      // Lanyard strap
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, -72 + shoulderDrop);
      ctx.lineTo(0, -34 + shoulderDrop);
      ctx.lineTo(12, -72 + shoulderDrop);
      ctx.stroke();
      // Badge
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, -8, -35 + shoulderDrop, 16, 20, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = outfitCol;
      ctx.fillRect(-5, -31 + shoulderDrop, 10, 6);
    }

    // --- ARMS & HANDS ---
    const armCol = shade(outfitCol, 0.94);
    ctx.fillStyle = armCol;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    if (status === 'struggling') {
      // Slumped arms close to sides with hands visible
      roundRectPath(ctx, -45, -62 + shoulderDrop, 16, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skinCol;
      ctx.beginPath();
      ctx.arc(-37, -7 + shoulderDrop, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = armCol;
      roundRectPath(ctx, 29, -62 + shoulderDrop, 16, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skinCol;
      ctx.beginPath();
      ctx.arc(37, -7 + shoulderDrop, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Smoothly joined shoulders & natural relaxed arms
      ctx.save();
      ctx.translate(-35, -62 + shoulderDrop);
      ctx.rotate(status === 'thriving' ? 0.1 : 0.05);
      roundRectPath(ctx, -9, 0, 17, 56, 8.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skinCol;
      ctx.beginPath();
      ctx.arc(-0.5, 58, 7.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(35, -62 + shoulderDrop);
      ctx.rotate(status === 'thriving' ? -0.14 : -0.06);
      roundRectPath(ctx, -8, 0, 17, 56, 8.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skinCol;
      ctx.beginPath();
      ctx.arc(0.5, 58, 7.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Held props in hand/arm
    if (prop === 'laptop') {
      // Sleek tucked laptop under right arm
      ctx.fillStyle = '#dce4ec';
      ctx.strokeStyle = '#25313e';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, 18, -32 + shoulderDrop, 34, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accentCol;
      ctx.beginPath();
      ctx.arc(35, -20 + shoulderDrop, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop === 'book') {
      // Sketchbook / notebook tucked under arm
      ctx.fillStyle = accentCol;
      ctx.strokeStyle = '#242e38';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, 18, -30 + shoulderDrop, 26, 30, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9ee';
      ctx.fillRect(22, -26 + shoulderDrop, 18, 22);
    } else if (prop === 'apron') {
      // Warm ceramic mug in hand
      ctx.fillStyle = '#fffdf6';
      ctx.strokeStyle = '#38302a';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, 26, -24 + shoulderDrop, 16, 17, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fffdf6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(43, -15 + shoulderDrop, 4.5, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
    }

    // --- NECK & HEAD ---
    ctx.save();
    ctx.translate(0, -76 + slumpY * 0.6 + breath * 0.3);
    ctx.rotate(headTilt);

    // Back hair (for longer styles)
    if (hairStyle === 'bob') {
      ctx.fillStyle = hairCol;
      ctx.beginPath();
      ctx.ellipse(0, -32, 34, 36, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (hairStyle === 'wavy') {
      ctx.fillStyle = hairCol;
      ctx.beginPath();
      ctx.ellipse(0, -28, 36, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-26, -12, 13, 0, Math.PI * 2);
      ctx.arc(26, -12, 13, 0, Math.PI * 2);
      ctx.fill();
    } else if (hairStyle === 'bun') {
      ctx.fillStyle = hairCol;
      ctx.beginPath();
      ctx.arc(0, -68, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Neck
    ctx.fillStyle = shade(skinCol, 0.92);
    roundRectPath(ctx, -10, -14, 20, 22, 6);
    ctx.fill();

    // Ears
    ctx.fillStyle = skinCol;
    ctx.beginPath();
    ctx.ellipse(-26, -33, 5.5, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(26, -33, 5.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Face / head
    ctx.fillStyle = skinCol;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, -34, 26, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft cheek warmth
    ctx.fillStyle = 'rgba(225, 118, 96, 0.16)';
    ctx.beginPath();
    ctx.ellipse(-13, -27, 6.5, 3.8, 0, 0, Math.PI * 2);
    ctx.ellipse(13, -27, 6.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Light stubble for bearded/stubbled characters
    if (hasStubble) {
      ctx.fillStyle = hairCol;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(0, -26, 22, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Eyes (with natural blink)
    if (isBlinking) {
      ctx.strokeStyle = '#1e1b18';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-14, -35);
      ctx.lineTo(-6, -35);
      ctx.moveTo(6, -35);
      ctx.lineTo(14, -35);
      ctx.stroke();
    } else {
      for (const ex of [-10, 10]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(ex, -35, 4.2, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f1b18';
        ctx.beginPath();
        ctx.arc(ex, -35, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 0.9, -36.1, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Eyebrows reflecting status
    ctx.strokeStyle = hairCol;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    if (status === 'struggling') {
      // Worried inner-raised brows
      ctx.beginPath();
      ctx.moveTo(-16, -42);
      ctx.lineTo(-6, -45);
      ctx.moveTo(16, -42);
      ctx.lineTo(6, -45);
      ctx.stroke();
    } else if (status === 'thriving') {
      ctx.beginPath();
      ctx.moveTo(-16, -43);
      ctx.quadraticCurveTo(-10, -47, -5, -43);
      ctx.moveTo(5, -43);
      ctx.quadraticCurveTo(10, -47, 16, -43);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-15, -43);
      ctx.lineTo(-6, -43.5);
      ctx.moveTo(6, -43.5);
      ctx.lineTo(15, -43);
      ctx.stroke();
    }

    // Glasses
    if (hasGlasses) {
      ctx.strokeStyle = '#232c38';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, -18, -40.5, 14, 10, 3);
      ctx.stroke();
      roundRectPath(ctx, 4, -40.5, 14, 10, 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, -35.5);
      ctx.lineTo(4, -35.5);
      ctx.stroke();
    }

    // Subtle nose
    ctx.strokeStyle = shade(skinCol, 0.72);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.quadraticCurveTo(2.5, -28, -1, -26.5);
    ctx.stroke();

    // Mouth reflecting status
    ctx.strokeStyle = '#6b3e30';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (status === 'thriving') {
      // Warm bright smile
      ctx.moveTo(-9, -20);
      ctx.quadraticCurveTo(0, -12, 9, -20);
      ctx.stroke();
      ctx.fillStyle = '#fff9f2';
      ctx.beginPath();
      ctx.moveTo(-7, -19.5);
      ctx.quadraticCurveTo(0, -14.5, 7, -19.5);
      ctx.closePath();
      ctx.fill();
    } else if (status === 'struggling') {
      // Worried downturned mouth
      ctx.moveTo(-8, -17);
      ctx.quadraticCurveTo(0, -22, 8, -17);
      ctx.stroke();
    } else {
      // Calm neutral gentle smile
      ctx.moveTo(-7.5, -19);
      ctx.quadraticCurveTo(0, -16, 7.5, -19);
      ctx.stroke();
    }

    // Hair top (full crown covering scalp cleanly)
    ctx.fillStyle = hairCol;
    if (hairStyle === 'curly') {
      for (const [hx, hy, hr] of [[-19, -50, 12], [-8, -60, 14], [8, -60, 14], [19, -50, 12], [0, -64, 13]]) {
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(-27.5, -36);
      ctx.bezierCurveTo(-30, -76, 30, -76, 27.5, -36);
      ctx.quadraticCurveTo(12, -52, -4, -49);
      ctx.quadraticCurveTo(-18, -46, -27.5, -36);
      ctx.closePath();
      ctx.fill();
    }

    // Headgear props (Trucker cap / Farm straw hat)
    if (prop === 'trucker_cap') {
      // Crown
      ctx.fillStyle = accentCol;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -45, 27, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // White mesh front patch
      ctx.fillStyle = '#fff9ec';
      roundRectPath(ctx, -11, -63, 22, 13, 3);
      ctx.fill();
      // Curved navy brim
      ctx.fillStyle = '#1f3b58';
      ctx.beginPath();
      ctx.ellipse(6, -45, 31, 6.5, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (prop === 'straw_hat') {
      // Wide woven straw farm hat
      ctx.fillStyle = accentCol;
      ctx.strokeStyle = '#8b6226';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -48, 46, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-24, -49);
      ctx.quadraticCurveTo(-22, -74, 0, -74);
      ctx.quadraticCurveTo(22, -74, 24, -49);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Ribbon band
      ctx.fillStyle = '#8b4d26';
      ctx.fillRect(-23, -55, 46, 6);
    }

    ctx.restore(); // head
    ctx.restore(); // upper body
    ctx.restore(); // character root
  }

  inferHairStyle(id, nameLow, prop) {
    if (nameLow === 'jaylen' || nameLow === 'devon') return 'curly';
    if (nameLow === 'rosa' || nameLow === 'nora' || nameLow === 'hannah') return 'bun';
    if (nameLow === 'mei' || nameLow === 'lina' || nameLow === 'carla') return 'bob';
    if (nameLow === 'priya' || nameLow === 'maya' || nameLow === 'anika' || nameLow === 'tessa') return 'wavy';
    if (prop === 'nurse_cross') return 'bun';
    if (prop === 'apron') return 'bob';
    return 'short';
  }
}
