import { renderPortraitSVG } from '../render/portraits.js';
import { canAffordOption } from '../sim/state.js';

const KIND_COLORS = {
  offer: '#7b4ce2',
  request: '#1e8e68',
  ethics: '#d6543d',
  policy: '#cf851d',
};

export class CardView {
  constructor({ onChoose, onDismiss }) {
    this.host = document.getElementById('cardHost');
    this.leaderSvg = document.getElementById('pinLeader');
    if (this.leaderSvg) {
      this.leaderSvg.setAttribute('preserveAspectRatio', 'none');
    }
    this.leaderGlow = this.leaderSvg?.querySelector('.leader-glow');
    this.leaderLine = this.leaderSvg?.querySelector('.leader-line');
    this.leaderDot = this.leaderSvg?.querySelector('.leader-dot');
    this.onChoose = onChoose;
    this.onDismiss = onDismiss || (() => {});
    this.activePin = null;

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.activePin) {
        this.onDismiss();
      }
    });
  }

  open(card, state, pin = null) {
    if (!card) return;
    this.activePin = pin;
    const portrait = renderPortraitSVG(card.speaker.portrait);
    const treasury = state && typeof state.treasury === 'number' ? state.treasury : 12;
    const placeName = pin?.placeName || 'Cedar Valley';
    const kind = pin?.kind || 'request';
    const monthsLeft = pin && state ? Math.max(1, pin.expiresMonth - state.month) : null;

    const optionsHtml = card.options
      .map((opt, i) => {
        const delta = opt.effects && typeof opt.effects.treasury === 'number' ? opt.effects.treasury : 0;
        const affordable = canAffordOption(state, opt);
        let costBadge = '';
        if (delta !== 0) {
          const sign = delta > 0 ? '+' : '-';
          const cls = !affordable ? 'unaffordable' : delta > 0 ? 'gain' : treasury + delta < 0 ? 'debt' : 'cost';
          costBadge = `<span class="choice-cost ${cls}">${sign}$${Math.abs(delta)}M</span>`;
        }
        const cantAffordTag = affordable ? '' : '<span class="choice-cant-afford">can’t afford</span>';
        const badgeGroup = costBadge || cantAffordTag
          ? `<span class="choice-badges">${cantAffordTag}${costBadge}</span>`
          : '';
        return `
        <button class="choice-btn${affordable ? '' : ' unaffordable'}" type="button" data-option="${escapeHtml(opt.id)}"${affordable ? '' : ' disabled aria-disabled="true"'}>
          <span class="choice-id" aria-hidden="true">${String.fromCharCode(65 + i)}</span>
          <span class="choice-top">
            <span class="choice-label">${escapeHtml(opt.label)}</span>
            ${badgeGroup}
          </span>
          ${opt.hint ? `<span class="choice-hint">${escapeHtml(opt.hint)}</span>` : ''}
        </button>`;
      })
      .join('');

    this.host.dataset.kind = kind;
    this.host.innerHTML = `
      <article class="decision-card pin-kind-${escapeHtml(kind)}" data-card-id="${escapeHtml(card.id)}" data-pin-id="${escapeHtml(pin?.id || '')}" role="dialog" aria-label="${escapeHtml(card.title)}">
        <div class="card-head">
          ${portrait}
          <div class="speaker-meta">
            <div class="speaker-row">
              <span class="speaker-name">${escapeHtml(card.speaker.name)}</span>
              <span class="card-badges">
                <span class="place-chip" data-kind="${escapeHtml(kind)}" title="${monthsLeft ? `${monthsLeft} mo left` : placeName}"><i aria-hidden="true"></i>${escapeHtml(placeName)}</span>
                <span class="card-tag">${escapeHtml(card.tag)}</span>
              </span>
            </div>
            <div class="speaker-role">${escapeHtml(card.speaker.role)}</div>
          </div>
          <button class="card-close" type="button" title="Close" aria-label="Close">&times;</button>
        </div>
        <h2 class="card-title">${escapeHtml(card.title)}</h2>
        <p class="card-body">${escapeHtml(card.text)}</p>
        <div class="card-choices">${optionsHtml}</div>
      </article>
    `;

    this.host.classList.remove('hidden');

    this.host.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.onChoose(btn.dataset.option);
      });
    });

    const closeBtn = this.host.querySelector('.card-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.onDismiss());
    }
  }

  positionNear(pinX, pinY) {
    if (this.host.classList.contains('hidden')) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // On phones / narrow screens, use the compact CSS bottom sheet
    if (vw < 840) {
      this.host.style.left = '';
      this.host.style.top = '';
      this.host.style.bottom = '';
      this.host.dataset.side = 'bottom';
      return;
    }

    const cardRect = this.host.getBoundingClientRect();
    const cardW = cardRect.width || 400;
    const cardH = cardRect.height || 380;
    const margin = 16;
    const topSafe = 114;
    const gap = 42;

    // Anchor beside the pin: prefer right side, flip left if closer to right edge
    let left;
    let side;
    if (pinX + gap + cardW + margin <= vw) {
      left = pinX + gap;
      side = 'right';
    } else if (pinX - gap - cardW >= margin) {
      left = pinX - gap - cardW;
      side = 'left';
    } else {
      left = Math.max(margin, Math.min(vw - cardW - margin, vw - cardW - 24));
      side = 'right';
    }

    const top = Math.max(topSafe, Math.min(vh - cardH - margin, pinY - cardH * 0.42));
    this.host.style.left = `${Math.round(left)}px`;
    this.host.style.top = `${Math.round(top)}px`;
    this.host.style.bottom = 'auto';
    this.host.dataset.side = side;
  }

  hideLeader() {
    this.leaderSvg?.classList.add('hidden');
  }

  updateLeader(pinX, pinY, kind = 'request') {
    if (!this.leaderSvg || this.host.classList.contains('hidden') || pinX == null || pinY == null) {
      this.leaderSvg?.classList.add('hidden');
      return;
    }

    const card = this.host.querySelector('.decision-card');
    if (!card) {
      this.leaderSvg.classList.add('hidden');
      return;
    }

    const vw = this.leaderSvg.clientWidth || window.innerWidth;
    const vh = this.leaderSvg.clientHeight || window.innerHeight;
    if (
      vw <= 0 ||
      vh <= 0 ||
      !Number.isFinite(pinX) ||
      !Number.isFinite(pinY) ||
      pinX < 0 ||
      pinX > vw ||
      pinY < 0 ||
      pinY > vh
    ) {
      this.leaderSvg.classList.add('hidden');
      return;
    }

    const svgRect = this.leaderSvg.getBoundingClientRect();
    const rawRect = card.getBoundingClientRect();
    const rect = {
      left: rawRect.left - svgRect.left,
      right: rawRect.right - svgRect.left,
      top: rawRect.top - svgRect.top,
      bottom: rawRect.bottom - svgRect.top,
    };
    this.leaderSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

    let sx;
    let sy;
    let d;
    const tx = pinX;
    const ty = pinY + 4;

    if (vw < 840) {
      // Compact bottom sheet -> leader line rises cleanly from top edge of sheet to highlighted spot
      sx = Math.max(rect.left + 36, Math.min(rect.right - 36, tx));
      sy = rect.top + 1;
      if (ty >= sy - 10) {
        this.leaderSvg.classList.add('hidden');
        return;
      }
      const midY = (sy + ty) / 2;
      d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${sx.toFixed(1)} ${midY.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    } else {
      if (rect.left >= tx + 6) {
        sx = rect.left + 1;
        sy = Math.max(rect.top + 32, Math.min(rect.bottom - 32, ty));
        const cx = (sx + tx) / 2;
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx.toFixed(1)} ${sy.toFixed(1)}, ${cx.toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      } else if (rect.right <= tx - 6) {
        sx = rect.right - 1;
        sy = Math.max(rect.top + 32, Math.min(rect.bottom - 32, ty));
        const cx = (sx + tx) / 2;
        d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx.toFixed(1)} ${sy.toFixed(1)}, ${cx.toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
      } else {
        this.leaderSvg.classList.add('hidden');
        return;
      }
    }

    const color = KIND_COLORS[kind] || KIND_COLORS.request;
    this.leaderGlow.setAttribute('d', d);
    this.leaderLine.setAttribute('d', d);
    this.leaderLine.style.stroke = color;
    this.leaderDot.setAttribute('cx', tx.toFixed(1));
    this.leaderDot.setAttribute('cy', ty.toFixed(1));
    this.leaderDot.style.fill = color;
    this.leaderSvg.classList.remove('hidden');
  }

  close() {
    this.activePin = null;
    this.host.classList.add('hidden');
    this.host.innerHTML = '';
    this.host.style.left = '';
    this.host.style.top = '';
    this.host.style.bottom = '';
    this.leaderSvg?.classList.add('hidden');
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
