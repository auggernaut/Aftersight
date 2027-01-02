import { formatMonth } from '../sim/state.js';
import { getResidentAppearance } from '../data/residents.js';

const STATUS_META = {
  thriving: { label: 'Thriving', tone: 'thriving' },
  staying: { label: 'Steady', tone: 'staying' },
  struggling: { label: 'Struggling', tone: 'struggling' },
  left: { label: 'Left town', tone: 'left' },
};

export class ResidentCard {
  constructor({ onClose } = {}) {
    this.host = document.getElementById('residentPanel');
    this.pulseStrip = document.getElementById('pulseStrip');
    this.onClose = onClose || (() => {});
    this.activeResidentId = null;
    this.anchorPos = null;
    this.highlightNewest = false;
    this.openedAt = 0;

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) {
        this.close();
      }
    });

    document.addEventListener('click', (e) => {
      if (!this.isOpen()) return;
      if (performance.now() - this.openedAt < 140) return;
      if (this.host.contains(e.target)) return;
      if (e.target.closest && e.target.closest('#mapStage')) return;
      this.close();
    });
  }

  isOpen() {
    return Boolean(this.activeResidentId && this.host && !this.host.classList.contains('hidden'));
  }

  open(resident, state, anchorPos = null, { highlightNewest = false } = {}) {
    if (!resident || !this.host) return;
    this.activeResidentId = resident.id;
    this.anchorPos = anchorPos ? { x: anchorPos.x, y: anchorPos.y } : null;
    this.highlightNewest = Boolean(highlightNewest);
    this.openedAt = performance.now();
    this.render(resident, state, { highlightNewest: this.highlightNewest });
    this.host.classList.remove('hidden');
    this.position(this.anchorPos);
  }

  refresh(state, anchorPos = this.anchorPos) {
    if (!this.isOpen() || !state) return;
    const resident = (state.residents || []).find((r) => r.id === this.activeResidentId);
    if (!resident) {
      this.close();
      return;
    }
    this.anchorPos = anchorPos || this.anchorPos;
    this.render(resident, state, { highlightNewest: this.highlightNewest });
    this.position(this.anchorPos);
  }

  close() {
    if (!this.activeResidentId && (!this.host || this.host.classList.contains('hidden'))) return;
    this.activeResidentId = null;
    this.anchorPos = null;
    this.highlightNewest = false;
    if (this.host) {
      this.host.classList.add('hidden');
      this.host.innerHTML = '';
      this.host.style.left = '';
      this.host.style.top = '';
      this.host.style.bottom = '';
      delete this.host.dataset.residentId;
      delete this.host.dataset.status;
      delete this.host.dataset.layout;
    }
    this.onClose();
  }

  position(anchorPos = this.anchorPos) {
    if (!this.isOpen()) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (vw < 840) {
      this.host.style.left = '';
      this.host.style.top = '';
      this.host.style.bottom = '';
      this.host.dataset.layout = 'sheet';
      return;
    }

    const rect = this.host.getBoundingClientRect();
    const panelW = rect.width || 324;
    const panelH = rect.height || 230;
    const margin = 14;
    const stripRect = this.pulseStrip?.getBoundingClientRect();
    const topSafe = Math.max(108, (stripRect ? stripRect.bottom : 100) + 10);

    const ax = anchorPos?.x ?? vw * 0.5;
    const ay = anchorPos?.y ?? vh * 0.5;
    const gap = 28;

    let left;
    if (ax + gap + panelW + margin <= vw) {
      left = ax + gap;
    } else if (ax - gap - panelW >= margin) {
      left = ax - gap - panelW;
    } else {
      left = Math.max(margin, Math.min(vw - panelW - margin, ax - panelW / 2));
    }

    const top = Math.max(topSafe, Math.min(vh - panelH - margin, ay - panelH * 0.42));

    this.host.style.left = `${Math.round(left)}px`;
    this.host.style.top = `${Math.round(top)}px`;
    this.host.style.bottom = 'auto';
    this.host.dataset.layout = 'popover';
  }

  render(resident, _state, { highlightNewest = false } = {}) {
    const statusKey = resident.status || 'staying';
    const meta = STATUS_META[statusKey] || STATUS_META.staying;
    const app = getResidentAppearance(resident);
    const historyHtml = renderResidentHistoryHtml(resident, { highlightNewest });

    const roleMeta = resident.placeName
      ? `${resident.job} · ${resident.placeName}`
      : resident.job;

    this.host.dataset.residentId = resident.id;
    this.host.dataset.status = meta.tone;
    this.host.setAttribute('aria-label', `${resident.name} details`);
    this.host.innerHTML = `
      <div class="resident-card" data-status="${meta.tone}" data-resident-id="${escapeHtml(resident.id)}">
        <div class="resident-head">
          ${renderMiniWalkerAvatar(app, statusKey)}
          <div class="resident-title-group">
            <div class="resident-name-row">
              <h2 class="resident-name">${escapeHtml(resident.name)}</h2>
              <span class="resident-status" data-status="${meta.tone}">${escapeHtml(meta.label)}</span>
            </div>
            <div class="resident-role">${escapeHtml(roleMeta)}</div>
          </div>
          <button class="resident-close" type="button" title="Close" aria-label="Close">&times;</button>
        </div>
        <p class="resident-situation">${escapeHtml(resident.situation)}</p>
        <div class="resident-section">
          <div class="resident-section-title">Recent story</div>
          ${historyHtml}
        </div>
      </div>
    `;

    const closeBtn = this.host.querySelector('.resident-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
    }
  }
}

function renderMiniWalkerAvatar(app, statusKey) {
  const prop = app.prop;
  let propSvg = '';
  if (prop === 'trucker_cap') {
    propSvg = `<path d="M12 13a6 6 0 0 1 12 0z" fill="${app.accent}"/><rect x="17" y="11.5" width="9" height="2.4" rx="1" fill="#203c58"/>`;
  } else if (prop === 'straw_hat') {
    propSvg = `<ellipse cx="18" cy="11.5" rx="10" ry="2.8" fill="${app.accent}" stroke="#8f6324" stroke-width="0.9"/><path d="M13 11.2a5 5 0 0 1 10 0z" fill="${app.accent}"/><rect x="13.2" y="9.8" width="9.6" height="1.6" fill="#8a5024"/>`;
  } else if (prop === 'nurse_cross') {
    propSvg = `<rect x="13" y="6.8" width="10" height="4.5" rx="1.2" fill="#ffffff" stroke="rgba(20,42,48,0.4)" stroke-width="0.8"/><rect x="17.2" y="7.7" width="1.6" height="2.8" fill="${app.accent}"/><rect x="16.6" y="8.4" width="2.8" height="1.4" fill="${app.accent}"/>`;
  } else if (prop === 'apron') {
    propSvg = `<rect x="13" y="24" width="10" height="10" rx="1.5" fill="${app.accent}"/>`;
  } else if (prop === 'book') {
    propSvg = `<rect x="23" y="23" width="6" height="8" rx="1" fill="${app.accent}" stroke="#20303c" stroke-width="0.7"/>`;
  } else if (prop === 'laptop') {
    propSvg = `<rect x="21" y="24" width="9" height="6" rx="1" fill="#d7e3ec" stroke="#243542" stroke-width="0.7"/><rect x="22.3" y="25.2" width="6.4" height="3.6" fill="${app.accent}"/>`;
  }

  const ringColor =
    statusKey === 'thriving'
      ? '#3fd09b'
      : statusKey === 'struggling'
        ? '#ff875c'
        : statusKey === 'left'
          ? '#9aa3a8'
          : '#f0b429';

  return `
    <svg class="resident-avatar" viewBox="0 0 36 36" width="38" height="38" aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" rx="10" fill="rgba(18, 62, 68, 0.06)" stroke="${ringColor}" stroke-width="1.6"/>
      <rect x="10.5" y="21" width="15" height="13" rx="4.5" fill="${app.outfit}"/>
      <circle cx="18" cy="14.5" r="5.5" fill="${app.skin}"/>
      <path d="M12.5 13.8a5.5 5.5 0 0 1 11 0z" fill="${app.hair}"/>
      ${propSvg}
    </svg>
  `;
}

export function renderResidentHistoryHtml(resident, { highlightNewest = false } = {}) {
  const statusKey = resident?.status || 'staying';
  const recentEvents = Array.isArray(resident?.history)
    ? resident.history.slice(-3).reverse()
    : [];

  if (recentEvents.length === 0) {
    return `<p class="resident-empty">${
      statusKey === 'left'
        ? 'Moved out of Cedar Valley.'
        : 'Living in Cedar Valley since Mar 2026.'
    }</p>`;
  }

  return `<ul class="resident-history">${recentEvents
    .map((ev, idx) => {
      const isNewest = highlightNewest && idx === 0;
      const dateStr = typeof ev.month === 'number' ? formatMonth(ev.month) : '';
      const text = String(ev.text || '').trim();
      const badge = isNewest
        ? '<span class="resident-just-happened">Just happened</span>'
        : '';
      return `
        <li class="resident-event${isNewest ? ' is-newest' : ''}"${isNewest ? ' data-newest="true"' : ''}>
          ${badge}<span class="resident-event-date">${escapeHtml(dateStr)}</span>
          <span class="resident-event-sep" aria-hidden="true">—</span>
          <span class="resident-event-text">${escapeHtml(text)}</span>
        </li>`;
    })
    .join('')}</ul>`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
