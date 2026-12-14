/* Map-anchored decision pins overlay for AfterSight v2.
 * Each pin tracks its isometric world tile every frame while keeping a >= 44x44 CSS px tap target.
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

const RING_CIRC = 2 * Math.PI * 17;

export class PinLayer {
  constructor({ onActivatePin } = {}) {
    this.host = document.getElementById('pinLayer');
    this.onActivatePin = onActivatePin || (() => {});
    this.elements = new Map(); // pinId -> button element
    this.pins = [];
    this.openPinId = null;
    this.screenPositions = new Map(); // pinId -> { x, y }
  }

  setVisible(visible) {
    this.host.classList.toggle('hidden', !visible);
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
        el.className = `map-pin pin-kind-${pin.kind}`;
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

  updatePositions(project, town) {
    if (!this.pins.length || this.host.classList.contains('hidden')) return;
    for (const pin of this.pins) {
      const el = this.elements.get(pin.id);
      if (!el) continue;
      const tile = town?.get(pin.u, pin.v);
      const elev = tile ? tile.elev : 0;
      const heightOffset = tile?.lot && tile.lot.level > 0 ? Math.min(2.4, 0.75 + tile.lot.level * 0.45) : 0.4;
      const [x, y] = project(pin.u + 0.5, pin.v + 0.5, elev + heightOffset);
      this.screenPositions.set(pin.id, { x, y });
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -86%)`;
    }
  }

  getScreenPosition(pinId) {
    return this.screenPositions.get(pinId) || null;
  }
}
