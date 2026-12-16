/* Map-anchored one-line news headline overlay for AfterSight v2.
 * Shows at most ONE compact speech-bubble news chip at a time, anchored above
 * its relevant tile, following camera pan/zoom, clamped clear of HUD & choice sheet,
 * with a bounded priority queue for simultaneous events and instant resident tap inspect.
 */

const MAX_QUEUE = 4;
const DEFAULT_DURATION_MS = 7500;
const INSPECT_DURATION_MS = 7500;
const FADE_MS = 220;

function sanitizeLine(text) {
  return String(text ?? '')
    .trim()
    .replace(/!+/g, '.');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class HeadlineLayer {
  constructor({ onHeadlineEnd } = {}) {
    this.host = document.getElementById('headlineLayer');
    this.pulseStrip = document.getElementById('pulseStrip');
    this.onHeadlineEnd = onHeadlineEnd || (() => {});
    this.active = null;
    this.activeEl = null;
    this.activeScreen = null;
    this.queue = [];
    this.timer = null;
    this.fadeTimer = null;
    this.seq = 1;
    this.lastProject = null;
    this.lastTown = null;
    this.lastCardHost = null;
    this.lastMeterHost = null;
    this.lastResidentHost = null;
    this.lastGetResidentPos = null;
  }

  setVisible(visible) {
    if (!this.host) return;
    this.host.classList.toggle('hidden', !visible);
  }

  clear() {
    clearTimeout(this.timer);
    clearTimeout(this.fadeTimer);
    this.timer = null;
    this.fadeTimer = null;
    this.active = null;
    this.activeScreen = null;
    this.queue = [];
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
    if (this.host) this.host.innerHTML = '';
  }

  clearInspect() {
    if (this.active && this.active.kind === 'inspect') {
      this.dismissActive();
    }
  }

  push(raw) {
    if (!raw || !raw.text || !this.host) return null;
    const rawDuration = typeof raw.durationMs === 'number' ? raw.durationMs : DEFAULT_DURATION_MS;
    const item = {
      id: `hl_${this.seq++}`,
      text: sanitizeLine(raw.text),
      html: raw.html || null,
      u: Number.isFinite(raw.u) ? raw.u : 9,
      v: Number.isFinite(raw.v) ? raw.v : 6,
      placeName: raw.placeName || 'Cedar Valley',
      kind: raw.kind || 'choice',
      source: raw.source || raw.kind || 'choice',
      status: raw.status || '',
      residentId: raw.residentId || '',
      priority: typeof raw.priority === 'number' ? raw.priority : 2,
      durationMs: Math.max(DEFAULT_DURATION_MS, rawDuration),
      endedNotified: false,
    };

    // Inspect chips interrupt immediately; gameplay news also supersedes an inspect chip
    if (item.kind === 'inspect' || (this.active && this.active.kind === 'inspect')) {
      this.showNow(item);
      return item;
    }

    if (!this.active) {
      this.showNow(item);
      return item;
    }

    // Deduplicate identical text already active or queued
    if (this.active.text === item.text || this.queue.some((q) => q.text === item.text)) {
      return item;
    }

    this.queue.push(item);
    while (this.queue.length > MAX_QUEUE) {
      // Drop the oldest lowest-priority queued headline
      let dropIdx = 0;
      for (let i = 1; i < this.queue.length; i++) {
        if (this.queue[i].priority < this.queue[dropIdx].priority) {
          dropIdx = i;
        }
      }
      this.queue.splice(dropIdx, 1);
    }
    return item;
  }

  showInspect(resident) {
    if (!resident || !this.host) return null;
    const rolePart = resident.status === 'left' ? 'moved away' : resident.job;
    const plain = `${resident.name} · ${rolePart} — ${resident.situation}`;
    const html = `<strong class="hl-name">${escapeHtml(resident.name)}</strong><span class="hl-meta"> · ${escapeHtml(rolePart)}</span><span class="hl-sep"> — </span><span class="hl-body">${escapeHtml(resident.situation)}</span>`;
    return this.push({
      text: plain,
      html,
      u: resident.u,
      v: resident.v,
      placeName: resident.placeName,
      kind: 'inspect',
      source: 'inspect',
      status: resident.status || 'staying',
      residentId: resident.id,
      priority: 4,
      durationMs: INSPECT_DURATION_MS,
    });
  }

  notifyHeadlineEnd(item) {
    if (!item || item.endedNotified || item.kind === 'inspect') return;
    item.endedNotified = true;
    this.onHeadlineEnd(item);
  }

  showNow(item) {
    const prev = this.active;
    clearTimeout(this.timer);
    clearTimeout(this.fadeTimer);
    this.timer = null;
    this.fadeTimer = null;

    if (prev && prev !== item) {
      this.notifyHeadlineEnd(prev);
    }

    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
    // Enforce invariant: max ONE headline node in DOM
    this.host.innerHTML = '';

    const el = document.createElement('div');
    el.className = `map-headline headline-kind-${item.kind}`;
    if (item.status) el.classList.add(`headline-status-${item.status}`);
    el.dataset.headlineId = item.id;
    el.dataset.kind = item.kind;
    el.dataset.source = item.source;
    el.dataset.u = String(item.u);
    el.dataset.v = String(item.v);
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Dismiss news');
    if (item.residentId) el.dataset.residentId = item.residentId;
    if (item.status) el.dataset.status = item.status;

    const inner = item.html
      ? item.html
      : `<span class="hl-body">${escapeHtml(item.text)}</span>`;
    el.innerHTML = `<span class="hl-dot" aria-hidden="true"></span><span class="hl-text">${inner}</span><span class="hl-tail" aria-hidden="true"></span>`;

    this.host.appendChild(el);
    this.active = item;
    this.activeEl = el;

    if (this.lastProject && this.lastTown) {
      this.updatePositions(
        this.lastProject,
        this.lastTown,
        this.lastCardHost,
        this.lastMeterHost,
        this.lastResidentHost,
        this.lastGetResidentPos,
      );
    }

    this.timer = setTimeout(() => {
      this.dismissActive();
    }, item.durationMs);
  }

  dismissActive() {
    clearTimeout(this.timer);
    clearTimeout(this.fadeTimer);
    this.timer = null;
    const dyingItem = this.active;
    const dyingEl = this.activeEl;
    if (dyingItem) {
      this.notifyHeadlineEnd(dyingItem);
    }
    if (!dyingEl) {
      this.active = null;
      this.activeScreen = null;
      this.pumpQueue();
      return;
    }
    dyingEl.classList.add('fade-out');
    this.fadeTimer = setTimeout(() => {
      if (dyingEl.parentNode) dyingEl.remove();
      if (this.activeEl === dyingEl) {
        this.activeEl = null;
        this.active = null;
        this.activeScreen = null;
      }
      this.pumpQueue();
    }, FADE_MS);
  }

  pumpQueue() {
    if (this.active || this.queue.length === 0) return;
    // Pick highest priority (preserving FIFO order within same priority)
    let bestIdx = 0;
    for (let i = 1; i < this.queue.length; i++) {
      if (this.queue[i].priority > this.queue[bestIdx].priority) {
        bestIdx = i;
      }
    }
    const [next] = this.queue.splice(bestIdx, 1);
    if (next) this.showNow(next);
  }

  updatePositions(
    project,
    town,
    cardHost = null,
    meterHost = null,
    residentHost = null,
    getResidentPos = null,
  ) {
    this.lastProject = project;
    this.lastTown = town;
    this.lastCardHost = cardHost;
    this.lastMeterHost = meterHost;
    this.lastResidentHost = residentHost;
    this.lastGetResidentPos = getResidentPos;

    if (!this.active || !this.activeEl || !this.host || this.host.classList.contains('hidden')) {
      return;
    }

    const item = this.active;
    const el = this.activeEl;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 840;
    const margin = isMobile ? 10 : 14;

    let ax;
    let ay;
    let followingWalker = false;
    const walkerPos = item.residentId && typeof getResidentPos === 'function' ? getResidentPos(item.residentId) : null;
    if (walkerPos) {
      ax = walkerPos.x;
      ay = walkerPos.topY;
      followingWalker = true;
    } else {
      const tile = town?.get(item.u, item.v);
      const elev = tile ? tile.elev : 0;
      const heightOffset =
        tile?.lot && tile.lot.level > 0 ? Math.min(2.4, 0.75 + tile.lot.level * 0.45) : 0.4;
      [ax, ay] = project(item.u + 0.5, item.v + 0.5, elev + heightOffset);
    }

    const w = el.offsetWidth || Math.min(310, vw - margin * 2);
    const h = el.offsetHeight || 34;
    const halfW = w / 2;

    const pulseRect =
      this.pulseStrip && !this.pulseStrip.classList.contains('hidden')
        ? this.pulseStrip.getBoundingClientRect()
        : null;
    const topSafe = Math.max(isMobile ? 76 : 112, (pulseRect ? pulseRect.bottom : 0) + 12);
    let bottomSafe = vh - (isMobile ? 16 : 20);

    let blockerRect = null;
    if (cardHost && !cardHost.classList.contains('hidden')) {
      const cardEl = cardHost.querySelector('.decision-card');
      if (cardEl) {
        blockerRect = cardEl.getBoundingClientRect();
        if (isMobile) {
          bottomSafe = Math.min(bottomSafe, blockerRect.top - 10);
        }
      }
    } else if (meterHost && !meterHost.classList.contains('hidden')) {
      const meterEl = meterHost.querySelector('.meter-card');
      if (meterEl) {
        blockerRect = meterEl.getBoundingClientRect();
        if (isMobile) {
          bottomSafe = Math.min(bottomSafe, blockerRect.top - 10);
        }
      }
    } else if (residentHost && !residentHost.classList.contains('hidden')) {
      const resEl = residentHost.querySelector('.resident-card');
      if (resEl) {
        blockerRect = resEl.getBoundingClientRect();
        if (isMobile) {
          bottomSafe = Math.min(bottomSafe, blockerRect.top - 10);
        }
      }
    }

    // Ideal anchor: centered above walker head or tile roof with small gap for tail
    let cx = ax;
    let bottomY = ay - (followingWalker ? 10 : 14);

    // Clamp horizontally
    const minCx = margin + halfW;
    const maxCx = Math.max(minCx, vw - margin - halfW);
    cx = Math.max(minCx, Math.min(maxCx, cx));

    // Clamp vertically (chip's top is bottomY - h)
    const minBottomY = topSafe + h;
    const maxBottomY = Math.max(minBottomY, bottomSafe);
    bottomY = Math.max(minBottomY, Math.min(maxBottomY, bottomY));

    // Desktop: keep clear of open decision card, meter details, or resident card if overlapping
    if (blockerRect && !isMobile) {
      const left = cx - halfW;
      const right = cx + halfW;
      const top = bottomY - h;
      const overlaps =
        right > blockerRect.left - 8 &&
        left < blockerRect.right + 8 &&
        bottomY > blockerRect.top - 8 &&
        top < blockerRect.bottom + 8;
      if (overlaps) {
        if (blockerRect.right + halfW + 12 <= vw - margin && ax >= blockerRect.left + blockerRect.width * 0.5) {
          cx = blockerRect.right + halfW + 12;
        } else if (blockerRect.left - halfW - 12 >= margin) {
          cx = blockerRect.left - halfW - 12;
        } else if (blockerRect.right + halfW + 12 <= vw - margin) {
          cx = blockerRect.right + halfW + 12;
        } else {
          bottomY = Math.max(minBottomY, blockerRect.top - 12);
        }
      }
    }

    const tailDelta = Math.max(-halfW + 16, Math.min(halfW - 16, ax - cx));
    const showTail = Math.hypot(ax - cx, ay - bottomY) < 160;
    el.style.setProperty('--tail-x', `${tailDelta.toFixed(1)}px`);
    el.classList.toggle('no-tail', !showTail);
    el.dataset.following = followingWalker ? 'walker' : 'tile';
    el.style.transform = `translate3d(${cx.toFixed(1)}px, ${bottomY.toFixed(1)}px, 0) translate(-50%, -100%)`;

    this.activeScreen = {
      x: cx,
      y: bottomY - h / 2,
      bottomY,
      ax,
      ay,
      u: item.u,
      v: item.v,
      kind: item.kind,
      source: item.source,
      residentId: item.residentId,
      followingWalker,
      text: item.text,
      queueLength: this.queue.length,
    };
  }

  getActiveState() {
    return this.activeScreen ? { ...this.activeScreen } : null;
  }
}
