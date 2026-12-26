/* Map-anchored decision pins overlay for AfterSight v2.
 * Each pin tracks its isometric world tile every frame while keeping a >= 44x44 CSS px tap target,
 * separating nearby pins in screen space so clustered downtown decisions never overlap,
 * and docking off-screen pins to the viewport edge with a directional pointer.
 */

import { CARD_BY_ID } from '../data/cards.js';
import { PIN_LIFETIME_MONTHS } from '../sim/engine.js';

const ICON_SVG = {
  server: '<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/><circle cx="8" cy="7" r="1" fill="currentColor"/><circle cx="8" cy="17" r="1" fill="currentColor"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M6 10v9h12v-9"/>',
  water: '<path d="M12 3.5C8.5 8 6 11.2 6 14a6 6 0 0 0 12 0c0-2.8-2.5-6-6-10.5z"/>',
  energy: '<path d="M13 2.5L5.5 13h6l-1 8.5L18.5 11h-6z"/>',
  school: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6 11.5v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-5"/>',
  clinic: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  robot: '<rect x="5" y="7" width="14" height="11" rx="2.5"/><path d="M12 3.5V7M9 12h.01M15 12h.01M9 15.5h6"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3z"/>',
  shop: '<path d="M4 9l1.5-5h13L20 9"/><path d="M5 9v10h14V9"/><path d="M9 19v-5h6v5"/>',
  road: '<path d="M6 20L9 4M18 20L15 4M12 6v3M12 12v3M12 18v2"/>',
  farm: '<path d="M12 20V8"/><path d="M12 12c-3.5 0-6-2.5-6-6 3.5 0 6 2.5 6 6z"/><path d="M12 10c3.5 0 6-2.5 6-6-3.5 0-6 2.5-6 6z"/>',
  arts: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  money: '<path d="M12 3v18"/><path d="M16 7.5c0-1.7-1.8-3-4-3s-4 1.3-4 3 1.5 2.6 4 3.2 4 1.5 4 3.3-1.8 3-4 3-4-1.3-4-3"/>',
  alert: '<path d="M12 3.5L21 19H3z"/><path d="M12 9.5v4.5M12 16.5h.01"/>',
  spark: '<path d="M12 3l2.2 6.3L20.5 11.5l-6.3 2.2L12 20l-2.2-6.3-6.3-2.2 6.3-2.2z"/>',
  civic: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18"/>',
};

const KIND_COLORS = {
  offer: '#7b4ce2',
  request: '#1e8e68',
  ethics: '#d6543d',
  policy: '#cf851d',
};

const RING_CIRC = 2 * Math.PI * 17;
const PIN_CENTER_Y_OFFSET = 17; // 48px tall button with translate(-50%, -86%)
const MIN_PIN_SEPARATION = 48; // >= 48px center-to-center keeps 48x48 tap targets non-overlapping
const TETHER_MIN_PX = 9;

export class PinLayer {
  constructor({ onActivatePin } = {}) {
    this.host = document.getElementById('pinLayer');
    this.onActivatePin = onActivatePin || (() => {});
    this.elements = new Map(); // pinId -> button element
    this.pins = [];
    this.openPinId = null;
    this.screenPositions = new Map(); // pinId -> { x, y, ax, ay, offscreen }

    this.tetherSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.tetherSvg.setAttribute('class', 'pin-tethers');
    this.tetherSvg.setAttribute('preserveAspectRatio', 'none');
    this.tetherSvg.setAttribute('aria-hidden', 'true');
    this.host.appendChild(this.tetherSvg);
    this.hadTethers = false;
  }

  _clearTethers() {
    if (this.hadTethers || this.tetherSvg.childNodes.length > 0) {
      this.tetherSvg.innerHTML = '';
      this.hadTethers = false;
    }
  }

  _isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    if (
      el.classList.contains('hidden') ||
      el.classList.contains('pin-obscured') ||
      el.classList.contains('offscreen')
    ) {
      return false;
    }
    if (el.offsetWidth <= 0 || el.offsetHeight <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) {
      return false;
    }
    return true;
  }

  setVisible(visible) {
    this.host.classList.toggle('hidden', !visible);
    if (!visible) {
      this._clearTethers();
    }
  }

  sync(pins, openPinId, state) {
    this.pins = pins || [];
    this.openPinId = openPinId || null;
    const month = state?.month ?? 0;

    const activeIds = new Set(this.pins.map((p) => p.id));
    for (const [id, el] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.elements.delete(id);
        this.screenPositions.delete(id);
      }
    }

    if (!this.pins.length) {
      this._clearTethers();
    }

    for (const pin of this.pins) {
      let el = this.elements.get(pin.id);
      const card = CARD_BY_ID[pin.cardId];
      const title = card ? card.title : pin.placeName;
      const remaining = Math.max(0, pin.expiresMonth - month);
      const lifetime = Math.max(1, pin.expiresMonth - pin.spawnMonth || PIN_LIFETIME_MONTHS);
      const ratio = Math.max(0.08, Math.min(1, remaining / lifetime));
      const dashOffset = (RING_CIRC * (1 - ratio)).toFixed(1);

      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = `map-pin pin-kind-${pin.kind} pin-obscured`;
        el.dataset.pinId = pin.id;
        el.dataset.cardId = pin.cardId;
        el.dataset.kind = pin.kind;
        el.dataset.u = String(pin.u);
        el.dataset.v = String(pin.v);
        el.setAttribute('aria-label', `${pin.placeName}: ${title}`);
        el.title = `${pin.placeName} — ${title}`;

        const glyph = ICON_SVG[pin.icon] || ICON_SVG.civic;
        el.innerHTML = `
          <span class="pin-pulse" aria-hidden="true"></span>
          <span class="pin-arrow" aria-hidden="true"></span>
          <span class="pin-badge" aria-hidden="true">
            <svg class="pin-timer" viewBox="0 0 38 38">
              <circle class="pin-timer-track" cx="19" cy="19" r="17"/>
              <circle class="pin-timer-arc" cx="19" cy="19" r="17" stroke-dasharray="${RING_CIRC.toFixed(1)}" stroke-dashoffset="${dashOffset}"/>
            </svg>
            <svg class="pin-glyph" viewBox="0 0 24 24">${glyph}</svg>
          </span>
          <span class="pin-tip" aria-hidden="true"></span>
        `;

        // Keyboard accessibility (pointer taps are handled via unified map gesture threshold)
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.onActivatePin(pin.id);
          }
        });

        this.host.appendChild(el);
        this.elements.set(pin.id, el);
      } else {
        const arc = el.querySelector('.pin-timer-arc');
        if (arc) arc.setAttribute('stroke-dashoffset', dashOffset);
      }

      const isActive = pin.id === this.openPinId;
      el.classList.toggle('active', isActive);
      el.classList.toggle('urgent', remaining <= 1 && !isActive);
      el.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  getSafeLayout(vw, vh) {
    const isMobile = vw < 840;
    const safeLeft = isMobile ? 31 : 36;
    const safeRight = vw - (isMobile ? 31 : 36);
    const safeTop = isMobile ? 104 : 128;
    const safeBottom = vh - (isMobile ? 32 : 36);

    // Avoid overlapping the bottom-right camera pill (audio / rotate / + / - / fit)
    const camZone = isMobile
      ? { left: Math.max(safeLeft + 48, vw - 244), top: vh - 86 }
      : { left: Math.max(safeLeft + 48, vw - 92), top: vh - 252 };

    // Avoid overlapping the bottom-left Town Hall + Valley Outlook dock
    const dockZone = vw <= 374
      ? { right: Math.min(safeRight - 48, 200), top: vh - 200 }
      : vw <= 680
        ? { right: Math.min(safeRight - 48, 196), top: vh - 144 }
        : isMobile
          ? { right: Math.min(camZone.left - 8, 424), top: vh - 92 }
          : { right: Math.min(camZone.left - 8, 488), top: vh - 108 };

    return { safeLeft, safeRight, safeTop, safeBottom, camZone, dockZone };
  }

  clampToSafe(x, y, layout) {
    const { safeLeft, safeRight, safeTop, safeBottom, camZone, dockZone } = layout;
    let cx = Math.max(safeLeft, Math.min(safeRight, x));
    let cy = Math.max(safeTop, Math.min(safeBottom, y));

    // Keep clear of bottom corner controls (Town Hall / Outlook dock and camera pill) when no card is open
    if (!this.openPinId) {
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
    }
    return { x: cx, y: cy };
  }

  updatePositions(project, town, showPins = true) {
    if (!showPins || !this.pins.length || !this.host || !this.host.isConnected || this.host.classList.contains('hidden')) {
      this._clearTethers();
      return;
    }

    // Use the pin layer's own CSS layout dimensions so pin transforms and tether SVG share one coordinate space
    const vw = this.host.clientWidth;
    const vh = this.host.clientHeight;
    if (vw <= 0 || vh <= 0) {
      this._clearTethers();
      return;
    }

    const layout = this.getSafeLayout(vw, vh);
    const { safeLeft, safeRight, safeTop, safeBottom, camZone, dockZone } = layout;
    const midX = (safeLeft + safeRight) / 2;
    const midY = (safeTop + safeBottom) / 2;
    const hasOpen = Boolean(this.openPinId);

    const nodes = [];
    for (let i = 0; i < this.pins.length; i++) {
      const pin = this.pins[i];
      const el = this.elements.get(pin.id);
      if (!el) continue;

      const tile = town?.get(pin.u, pin.v);
      const elev = tile ? tile.elev : 0;
      const heightOffset = tile?.lot && tile.lot.level > 0 ? Math.min(2.4, 0.75 + tile.lot.level * 0.45) : 0.4;
      const [rawAx, rawAy] = project(pin.u + 0.5, pin.v + 0.5, elev + heightOffset);
      const validProj = Number.isFinite(rawAx) && Number.isFinite(rawAy) && rawAx > -9000 && rawAy > -9000;
      const ax = validProj ? rawAx : -9999;
      const ay = validProj ? rawAy : -9999;
      const rawCx = ax;
      const rawCy = ay - PIN_CENTER_Y_OFFSET;
      const isOpen = pin.id === this.openPinId;

      const outOfSafe =
        !validProj ||
        rawCx < safeLeft ||
        rawCx > safeRight ||
        rawCy < safeTop ||
        rawCy > safeBottom;
      const inCamZone = validProj && !hasOpen && rawCx > camZone.left && rawCy > camZone.top;
      const inDockZone = validProj && !hasOpen && rawCx < dockZone.right && rawCy > dockZone.top;

      let cx = rawCx;
      let cy = rawCy;
      let offscreen = false;
      let hiddenBehindCard = false;

      if (!validProj) {
        hiddenBehindCard = true;
      } else if (isOpen) {
        // Active open pin stays anchored cleanly on its highlighted tile; hide if panned completely off-screen
        offscreen = false;
        if (rawCx < -24 || rawCx > vw + 24 || rawCy < -24 || rawCy > vh + 24) {
          hiddenBehindCard = true;
        }
      } else if (hasOpen) {
        // When another card is open, hide off-screen indicators so the sheet stays uncluttered
        if (rawCx < -24 || rawCx > vw + 24 || rawCy < -24 || rawCy > vh + 24) {
          hiddenBehindCard = true;
        }
      } else if (outOfSafe) {
        // Dock off-screen pins along the ray from viewport center to the pin's true world spot
        offscreen = true;
        const dx = rawCx - midX;
        const dy = rawCy - midY;
        let t = 1;
        if (dx > 0.001) t = Math.min(t, (safeRight - midX) / dx);
        else if (dx < -0.001) t = Math.min(t, (safeLeft - midX) / dx);
        if (dy > 0.001) t = Math.min(t, (safeBottom - midY) / dy);
        else if (dy < -0.001) t = Math.min(t, (safeTop - midY) / dy);
        const clamped = this.clampToSafe(midX + dx * t, midY + dy * t, layout);
        cx = clamped.x;
        cy = clamped.y;
      } else if (inCamZone || inDockZone) {
        const clamped = this.clampToSafe(rawCx, rawCy, layout);
        cx = clamped.x;
        cy = clamped.y;
      }

      nodes.push({
        idx: i,
        pin,
        el,
        ax,
        ay,
        rawCx,
        rawCy,
        cx,
        cy,
        locked: isOpen,
        offscreen,
        hiddenBehindCard,
      });
    }

    // Screen-space collision separation so nearby pins never overlap or block each other's tap targets
    const visible = nodes.filter((n) => !n.hiddenBehindCard);
    if (visible.length > 1) {
      for (let iter = 0; iter < 12; iter++) {
        let moved = false;
        for (let i = 0; i < visible.length; i++) {
          for (let j = i + 1; j < visible.length; j++) {
            const a = visible[i];
            const b = visible[j];
            let dx = b.cx - a.cx;
            let dy = b.cy - a.cy;
            const dist = Math.hypot(dx, dy);
            if (dist >= MIN_PIN_SEPARATION) continue;

            moved = true;
            let nx;
            let ny;
            if (dist < 0.5) {
              const ang = (a.idx + b.idx) * 1.9 - 0.5;
              nx = Math.cos(ang);
              ny = Math.sin(ang);
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }
            const push = MIN_PIN_SEPARATION - dist + 0.5;
            if (a.locked && !b.locked) {
              b.cx += nx * push;
              b.cy += ny * push;
            } else if (b.locked && !a.locked) {
              a.cx -= nx * push;
              a.cy -= ny * push;
            } else if (!a.locked && !b.locked) {
              a.cx -= nx * push * 0.5;
              a.cy -= ny * push * 0.5;
              b.cx += nx * push * 0.5;
              b.cy += ny * push * 0.5;
            }
          }
        }
        for (const n of visible) {
          if (n.locked || hasOpen) continue;
          const clamped = this.clampToSafe(n.cx, n.cy, layout);
          n.cx = clamped.x;
          n.cy = clamped.y;
        }
        if (!moved) break;
      }
    }

    // Apply transforms, off-screen pointer angles, and subtle callout tethers for nudged visible pins
    const tethers = [];
    for (const n of nodes) {
      if (hasOpen && !n.locked && !n.hiddenBehindCard) {
        if (n.cx < -16 || n.cx > vw + 16 || n.cy < -16 || n.cy > vh + 16) {
          n.hiddenBehindCard = true;
        }
      }

      n.el.classList.toggle('offscreen', n.offscreen);
      n.el.classList.toggle('pin-obscured', n.hiddenBehindCard);
      n.el.dataset.offscreen = n.offscreen ? 'true' : 'false';

      if (n.hiddenBehindCard) {
        this.screenPositions.set(n.pin.id, { x: n.ax, y: n.ay, ax: n.ax, ay: n.ay, offscreen: true });
        continue;
      }

      if (n.offscreen) {
        const angleDeg = Math.atan2(n.rawCy - n.cy, n.rawCx - n.cx) * (180 / Math.PI);
        n.el.style.setProperty('--pin-angle', `${angleDeg.toFixed(1)}deg`);
        n.el.style.transform = `translate3d(${n.cx.toFixed(1)}px, ${n.cy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        this.screenPositions.set(n.pin.id, { x: n.cx, y: n.cy, ax: n.ax, ay: n.ay, offscreen: true });
      } else {
        const tipX = n.cx;
        const tipY = n.cy + PIN_CENTER_Y_OFFSET;
        n.el.style.transform = `translate3d(${tipX.toFixed(1)}px, ${tipY.toFixed(1)}px, 0) translate(-50%, -86%)`;
        this.screenPositions.set(n.pin.id, { x: tipX, y: tipY, ax: n.ax, ay: n.ay, offscreen: false });

        const shift = Math.hypot(tipX - n.ax, tipY - n.ay);
        const anchorOnScreen = n.ax >= 0 && n.ax <= vw && n.ay >= 0 && n.ay <= vh;
        const pinOnScreen = tipX >= 0 && tipX <= vw && tipY >= 0 && tipY <= vh;
        if (!n.locked && shift > TETHER_MIN_PX && anchorOnScreen && pinOnScreen && this._isElementVisible(n.el)) {
          const color = KIND_COLORS[n.pin.kind] || KIND_COLORS.request;
          tethers.push(
            `<line class="tether-glow" x1="${tipX.toFixed(1)}" y1="${(tipY - 2).toFixed(1)}" x2="${n.ax.toFixed(1)}" y2="${n.ay.toFixed(1)}"/>` +
            `<line class="tether-line" stroke="${color}" x1="${tipX.toFixed(1)}" y1="${(tipY - 2).toFixed(1)}" x2="${n.ax.toFixed(1)}" y2="${n.ay.toFixed(1)}"/>` +
            `<circle class="tether-dot" fill="${color}" cx="${n.ax.toFixed(1)}" cy="${n.ay.toFixed(1)}" r="3.2"/>`
          );
        }
      }
    }

    if (tethers.length > 0) {
      const hostCs = getComputedStyle(this.host);
      if (hostCs.display === 'none' || hostCs.visibility === 'hidden' || parseFloat(hostCs.opacity) <= 0.01) {
        this._clearTethers();
        return;
      }
      this.tetherSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      this.tetherSvg.innerHTML = tethers.join('');
      this.hadTethers = true;
    } else {
      this._clearTethers();
    }
  }

  getScreenPosition(pinId) {
    return this.screenPositions.get(pinId) || null;
  }

  getObstaclePositions() {
    const out = [];
    for (const pin of this.pins) {
      const el = this.elements.get(pin.id);
      if (!el || el.classList.contains('pin-obscured')) continue;
      const pos = this.screenPositions.get(pin.id);
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue;
      out.push({
        id: pin.id,
        x: pos.x,
        y: pos.offscreen ? pos.y : pos.y - PIN_CENTER_Y_OFFSET,
        offscreen: Boolean(pos.offscreen),
      });
    }
    return out;
  }
}
