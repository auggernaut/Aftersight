/* Map-anchored resident story pins overlay for AfterSight v2.
 * When a walking resident has unread story news, floats a compact tactile pin
 * (warm cream/amber/sage speech+person icon, zero prose text, >= 44x44px tap target)
 * smoothly above their head every frame. Hidden in street view and off-screen.
 */

const STORY_ICON_SVG = `
  <svg class="resident-pin-glyph" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4.5 6.5a2.5 2.5 0 0 1 2.5-2.5h10a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-4.6L8.5 19.6V16H7a2.5 2.5 0 0 1-2.5-2.5z"/>
    <circle cx="12" cy="8.6" r="1.75" fill="currentColor" stroke="none"/>
    <path d="M9.1 13.1c.45-1.5 1.55-2.2 2.9-2.2s2.45.7 2.9 2.2"/>
  </svg>
`;

export class ResidentPinLayer {
  constructor({ onActivateResident } = {}) {
    this.host = document.getElementById('residentPinLayer');
    this.onActivateResident = onActivateResident || (() => {});
    this.elements = new Map(); // residentId -> button element
    this.screenPositions = new Map(); // residentId -> { id, name, x, y, width, height, visible, u, v }
    this.newsIds = new Set();
    this.residentsById = new Map();
  }

  setVisible(visible) {
    if (!this.host) return;
    this.host.classList.toggle('hidden', !visible);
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

    for (const id of this.newsIds) {
      const res = this.residentsById.get(id);
      if (res && res.status === 'left') continue;
      let el = this.elements.get(id);
      const name = res?.name || id;
      const status = res?.status || 'staying';

      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = `resident-pin resident-pin-status-${status}`;
        el.dataset.residentId = id;
        el.dataset.status = status;
        el.setAttribute('aria-label', `${name} has news`);
        el.title = name;
        el.innerHTML = `
          <span class="resident-pin-pulse" aria-hidden="true"></span>
          <span class="resident-pin-badge" aria-hidden="true">${STORY_ICON_SVG}</span>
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
        el.dataset.status = status;
        el.className = `resident-pin resident-pin-status-${status}`;
        el.setAttribute('aria-label', `${name} has news`);
        el.title = name;
      }
    }
  }

  updatePositions(getResidentPos, showPins = true) {
    if (!this.host || this.host.classList.contains('hidden')) {
      this.screenPositions.clear();
      return;
    }

    const vw = this.host.clientWidth;
    const vh = this.host.clientHeight;
    if (!showPins || vw <= 0 || vh <= 0) {
      for (const [id, el] of this.elements.entries()) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
      }
      return;
    }

    for (const [id, el] of this.elements.entries()) {
      const rec = typeof getResidentPos === 'function' ? getResidentPos(id) : null;
      if (!rec || rec.behind || !Number.isFinite(rec.px) || !Number.isFinite(rec.hatTopY)) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
        continue;
      }

      const x = rec.px;
      const y = rec.hatTopY - 4;
      const offscreen = x < 0 || x > vw || y < 0 || y > vh;
      if (offscreen) {
        el.classList.add('resident-pin-hidden');
        this.screenPositions.delete(id);
        continue;
      }

      el.classList.remove('resident-pin-hidden');
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -92%)`;

      const rect = el.getBoundingClientRect();
      this.screenPositions.set(id, {
        id,
        name: rec.name,
        x: +(rect.left + rect.width * 0.5).toFixed(1),
        y: +(rect.top + rect.height * 0.5).toFixed(1),
        anchorX: +x.toFixed(1),
        anchorY: +y.toFixed(1),
        width: +rect.width.toFixed(1),
        height: +rect.height.toFixed(1),
        visible: true,
        u: rec.u,
        v: rec.v,
      });
    }
  }

  getVisiblePins() {
    return [...this.screenPositions.values()];
  }
}
