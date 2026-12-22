/* Map-anchored resident story pins overlay for AfterSight v2.
 * When a walking resident has unread story news, floats a compact tactile pin
 * (warm cream/amber/emerald/coral role-matched icon, zero prose text, >= 44x44px tap target)
 * smoothly above their head every frame.
 * Separates overlapping resident pins from each other and from higher-priority decision pins
 * with subtle tethers when nudged, stays clear of HUD/camera controls, and yields cleanly
 * while a decision card, meter panel, resident card, or street view is open.
 */

import { getResidentAppearance } from '../data/residents.js';

const ROLE_ICON_SVG = {
  // Dale / truckers & mechanics: compact delivery truck
  trucker_cap: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 8.5h10.5v7.5H3z"/>
      <path d="M13.5 10.5h4.2l2.3 2.5v3h-6.5z"/>
      <circle cx="7" cy="17.2" r="1.8"/>
      <circle cx="17" cy="17.2" r="1.8"/>
    </svg>
  `,
  // Rosa / nurses & clinic care: medical cross
  nurse_cross: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3.5"/>
      <path d="M12 8v8M8 12h8"/>
    </svg>
  `,
  // Tessa / farmers & orchard growers: valley sprout
  straw_hat: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 19.5V9.5"/>
      <path d="M12 13c-3.8 0-6.2-2.2-6.2-5.8 3.6 0 6.2 2.2 6.2 5.8z"/>
      <path d="M12 11c3.8 0 6.2-2.2 6.2-5.8-3.6 0-6.2 2.2-6.2 5.8z"/>
    </svg>
  `,
  // Jaylen / students & apprentices: open book
  book: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 6.5c2.8 0 5.7.9 8.5 2.7 2.8-1.8 5.7-2.7 8.5-2.7v11c-2.8 0-5.7.9-8.5 2.5-2.8-1.6-5.7-2.5-8.5-2.5z"/>
      <path d="M12 9.2V20"/>
    </svg>
  `,
  // Mei / Main St. shop owners & bakers: storefront awning
  apron: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9.5L5.6 5h12.8L20 9.5"/>
      <path d="M4 9.5c0 1.4 1.1 2.3 2.5 2.3S9 10.9 9 9.5c0 1.4 1.3 2.3 3 2.3s3-.9 3-2.3c0 1.4 1.1 2.3 2.5 2.3S20 10.9 20 9.5"/>
      <path d="M5.5 11.8V19h13v-7.2"/>
      <path d="M10 19v-4.2h4V19"/>
    </svg>
  `,
  // Priya / systems & grid techs: laptop terminal
  laptop: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5.5" width="14" height="9.5" rx="1.6"/>
      <path d="M3 18h18"/>
    </svg>
  `,
  default: `
    <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 6.5a2.5 2.5 0 0 1 2.5-2.5h10a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-4.6L8.5 19.6V16H7a2.5 2.5 0 0 1-2.5-2.5z"/>
      <circle cx="12" cy="8.6" r="1.75" fill="currentColor" stroke="none"/>
      <path d="M9.1 13.1c.45-1.5 1.55-2.2 2.9-2.2s2.45.7 2.9 2.2"/>
    </svg>
  `,
};

const STATUS_COLORS = {
  thriving: '#2c9874',
  staying: '#d99430',
  struggling: '#df6c3d',
};

const TETHER_MIN_PX = 10;

export class ResidentPinLayer {
  constructor({ onActivateResident } = {}) {
    this.host = document.getElementById('residentPinLayer');
    this.onActivateResident = onActivateResident || (() => {});
    this.elements = new Map(); // residentId -> button element
    this.screenPositions = new Map(); // residentId -> { id, name, x, y, anchorX, anchorY, width, height, visible, u, v }
    this.newsIds = new Set();
    this.residentsById = new Map();
    this.hadTethers = false;

    if (this.host) {
      this.tetherSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.tetherSvg.setAttribute('class', 'resident-pin-tethers');
      this.tetherSvg.setAttribute('preserveAspectRatio', 'none');
      this.tetherSvg.setAttribute('aria-hidden', 'true');
      this.host.appendChild(this.tetherSvg);
    } else {
      this.tetherSvg = null;
    }
  }

  _clearTethers() {
    if (!this.tetherSvg) return;
    if (this.hadTethers || this.tetherSvg.childNodes.length > 0) {
      this.tetherSvg.innerHTML = '';
      this.hadTethers = false;
    }
  }

  setVisible(visible) {
    if (!this.host) return;
    this.host.classList.toggle('hidden', !visible);
    if (!visible) {
      this._clearTethers();
    }
  }

  sync(newsIds, residents = []) {
    if (!this.host) return;
    this.newsIds = new Set(newsIds || []);
    this.residentsById.clear();
    for (const r of residents || []) {
      if (r && r.id) this.residentsById.set(r.id, r);
    }

    // Remove pins for residents whose news has been read or who left town
    for (const [id, el] of this.elements.entries()) {
      const res = this.residentsById.get(id);
      if (!this.newsIds.has(id) || (res && res.status === 'left')) {
        el.remove();
        this.elements.delete(id);
        this.screenPositions.delete(id);
      }
    }

    if (this.elements.size === 0) {
      this._clearTethers();
    }

    for (const id of this.newsIds) {
      const res = this.residentsById.get(id);
      if (res && res.status === 'left') continue;
      let el = this.elements.get(id);
      const name = res?.name || id;
      const status = res?.status || 'staying';
      const prop = getResidentAppearance(res).prop || 'default';
      const glyphSvg = ROLE_ICON_SVG[prop] || ROLE_ICON_SVG.default;

      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = `resident-pin resident-pin-status-${status} resident-pin-hidden`;
        el.dataset.residentId = id;
        el.dataset.status = status;
        el.dataset.prop = prop;
        el.setAttribute('aria-label', `${name} has news`);
        el.title = name;
        el.innerHTML = `
          <span class="resident-pin-pulse" aria-hidden="true"></span>
          <span class="resident-pin-badge" aria-hidden="true">${glyphSvg}</span>
          <span class="resident-pin-tip" aria-hidden="true"></span>
        `;

        // Keyboard accessibility (pointer taps are handled via unified map gesture priority)
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.onActivateResident(id);
          }
        });

        this.host.appendChild(el);
        this.elements.set(id, el);
      } else {
        const wasHidden = el.classList.contains('resident-pin-hidden');
        el.dataset.status = status;
        el.className = `resident-pin resident-pin-status-${status}${wasHidden ? ' resident-pin-hidden' : ''}`;
        el.setAttribute('aria-label', `${name} has news`);
        el.title = name;
        if (el.dataset.prop !== prop) {
          el.dataset.prop = prop;
          const badge = el.querySelector('.resident-pin-badge');
          if (badge) badge.innerHTML = glyphSvg;
        }
      }
    }
  }

  getSafeLayout(vw, vh) {
    const isMobile = vw < 840;
    const safeLeft = isMobile ? 24 : 30;
    const safeRight = vw - (isMobile ? 24 : 30);
    const safeTop = isMobile ? 100 : 122;
    const safeBottom = vh - (isMobile ? 26 : 30);
    const camZone = isMobile
      ? { left: Math.max(safeLeft + 44, vw - 240), top: vh - 82 }
      : { left: Math.max(safeLeft + 44, vw - 88), top: vh - 248 };
    const dockZone = vw <= 374
      ? { right: Math.min(safeRight - 44, 196), top: vh - 196 }
      : vw <= 680
        ? { right: Math.min(safeRight - 44, 192), top: vh - 140 }
        : isMobile
          ? { right: Math.min(camZone.left - 8, 420), top: vh - 88 }
          : { right: Math.min(camZone.left - 8, 484), top: vh - 104 };
    return { isMobile, safeLeft, safeRight, safeTop, safeBottom, camZone, dockZone };
  }

  clampToSafe(x, y, layout) {
    const { safeLeft, safeRight, safeTop, safeBottom, camZone, dockZone } = layout;
    let cx = Math.max(safeLeft, Math.min(safeRight, x));
    let cy = Math.max(safeTop, Math.min(safeBottom, y));

    if (cx < dockZone.right && cy > dockZone.top) {
      const dx = dockZone.right - cx;
      const dy = cy - dockZone.top;
      const hitsCam = dockZone.right > camZone.left && cy > camZone.top;
      if (hitsCam || dy <= dx) {
        cy = Math.max(safeTop, dockZone.top);
      } else {
        cx = Math.min(safeRight, dockZone.right);
      }
    }
    if (cx > camZone.left && cy > camZone.top) {
      const dx = cx - camZone.left;
      const dy = cy - camZone.top;
      const hitsDock = camZone.left < dockZone.right && cy > dockZone.top;
      if (hitsDock || dy <= dx) {
        cy = Math.max(safeTop, camZone.top);
      } else {
        cx = Math.max(safeLeft, camZone.left);
      }
    }
    return { x: cx, y: cy };
  }

  updatePositions(getResidentPos, showPins = true, { obstacles = [], suppressed = false } = {}) {
    if (!this.host || this.host.classList.contains('hidden')) {
      this._clearTethers();
      this.screenPositions.clear();
      return;
    }

    this.host.classList.toggle('resident-pins-suppressed', Boolean(suppressed));

    const vw = this.host.clientWidth;
    const vh = this.host.clientHeight;
    if (!showPins || suppressed || vw <= 0 || vh <= 0 || this.elements.size === 0) {
      this._clearTethers();
      for (const [id, el] of this.elements.entries()) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
      }
      return;
    }

    const layout = this.getSafeLayout(vw, vh);
    const { isMobile } = layout;
    const pinSize = isMobile ? 44 : 46;
    // translate(-50%, -92%) places button center at y - 0.42 * pinSize
    const centerYOffset = pinSize * 0.42;
    const resSep = isMobile ? 36 : 42;
    const decSep = isMobile ? 42 : 48;
    const maxDx = isMobile ? 30 : 38;
    const maxUp = isMobile ? 46 : 54;
    const maxDown = isMobile ? 28 : 34;

    const nodes = [];
    let idx = 0;
    for (const [id, el] of this.elements.entries()) {
      const rec = typeof getResidentPos === 'function' ? getResidentPos(id) : null;
      if (!rec || rec.behind || !Number.isFinite(rec.px) || !Number.isFinite(rec.hatTopY)) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
        continue;
      }

      const ax = rec.px;
      const ay = rec.hatTopY - 4;
      const offscreen = ax < 0 || ax > vw || ay < 0 || ay > vh;
      if (offscreen) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
        continue;
      }

      const rawCx = ax;
      const rawCy = ay - centerYOffset;
      const clampedStart = this.clampToSafe(rawCx, rawCy, layout);

      nodes.push({
        idx: idx++,
        id,
        el,
        rec,
        status: el.dataset.status || 'staying',
        ax,
        ay,
        rawCx,
        rawCy,
        cx: clampedStart.x,
        cy: clampedStart.y,
      });
    }

    // Separate resident pins cleanly from higher-priority decision pins and from each other
    if (nodes.length > 0 && (nodes.length > 1 || obstacles.length > 0)) {
      for (let iter = 0; iter < 12; iter++) {
        let moved = false;

        // 1. Yield to immovable decision pins (higher priority)
        if (obstacles.length > 0) {
          for (const n of nodes) {
            for (let k = 0; k < obstacles.length; k++) {
              const ob = obstacles[k];
              const dx = n.cx - ob.x;
              const dy = n.cy - ob.y;
              const dist = Math.hypot(dx, dy);
              if (dist >= decSep) continue;

              moved = true;
              let nx;
              let ny;
              if (dist < 0.5) {
                const ang = (n.idx * 2.1 + k * 1.3) - 1.2;
                nx = Math.cos(ang);
                ny = Math.sin(ang);
              } else {
                nx = dx / dist;
                ny = dy / dist;
              }
              const push = decSep - dist + 0.5;
              n.cx += nx * push;
              n.cy += ny * push;
            }
          }
        }

        // 2. Spread overlapping resident pins apart symmetrically
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i];
            const b = nodes[j];
            const dx = b.cx - a.cx;
            const dy = b.cy - a.cy;
            const dist = Math.hypot(dx, dy);
            if (dist >= resSep) continue;

            moved = true;
            let nx;
            let ny;
            if (dist < 0.5) {
              const ang = (a.idx + b.idx) * 1.85 - 0.8;
              nx = Math.cos(ang);
              ny = Math.sin(ang);
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }
            const push = (resSep - dist + 0.5) * 0.5;
            a.cx -= nx * push;
            a.cy -= ny * push;
            b.cx += nx * push;
            b.cy += ny * push;
          }
        }

        // 3. Keep every resident pin close to its walker head & inside safe viewport bounds
        for (const n of nodes) {
          const dx = Math.max(-maxDx, Math.min(maxDx, n.cx - n.rawCx));
          const dy = Math.max(-maxUp, Math.min(maxDown, n.cy - n.rawCy));
          const clamped = this.clampToSafe(n.rawCx + dx, n.rawCy + dy, layout);
          n.cx = clamped.x;
          n.cy = clamped.y;
        }

        if (!moved) break;
      }
    }

    // Apply transforms without reading getBoundingClientRect (avoids per-frame layout thrashing)
    const tethers = [];
    for (const n of nodes) {
      const tipX = n.cx;
      const tipY = n.cy + centerYOffset;
      n.el.classList.remove('resident-pin-hidden');
      n.el.style.transform = `translate3d(${tipX.toFixed(1)}px, ${tipY.toFixed(1)}px, 0) translate(-50%, -92%)`;

      this.screenPositions.set(n.id, {
        id: n.id,
        name: n.rec.name,
        x: +n.cx.toFixed(1),
        y: +n.cy.toFixed(1),
        anchorX: +n.ax.toFixed(1),
        anchorY: +n.ay.toFixed(1),
        width: pinSize,
        height: pinSize,
        visible: true,
        u: n.rec.u,
        v: n.rec.v,
      });

      const shift = Math.hypot(tipX - n.ax, tipY - n.ay);
      const anchorOnScreen = n.ax >= 0 && n.ax <= vw && n.ay >= 0 && n.ay <= vh;
      const pinOnScreen = tipX >= 0 && tipX <= vw && tipY >= 0 && tipY <= vh;
      if (shift > TETHER_MIN_PX && anchorOnScreen && pinOnScreen) {
        const color = STATUS_COLORS[n.status] || STATUS_COLORS.staying;
        tethers.push(
          `<line class="rtether-glow" x1="${tipX.toFixed(1)}" y1="${(tipY - 2).toFixed(1)}" x2="${n.ax.toFixed(1)}" y2="${n.ay.toFixed(1)}"/>` +
          `<line class="rtether-line" stroke="${color}" x1="${tipX.toFixed(1)}" y1="${(tipY - 2).toFixed(1)}" x2="${n.ax.toFixed(1)}" y2="${n.ay.toFixed(1)}"/>` +
          `<circle class="rtether-dot" fill="${color}" cx="${n.ax.toFixed(1)}" cy="${n.ay.toFixed(1)}" r="2.6"/>`,
        );
      }
    }

    if (this.tetherSvg && tethers.length > 0) {
      this.tetherSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      this.tetherSvg.innerHTML = tethers.join('');
      this.hadTethers = true;
    } else {
      this._clearTethers();
    }
  }

  getVisiblePins() {
    return [...this.screenPositions.values()];
  }
}
