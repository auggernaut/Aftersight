import { renderPortraitSVG } from '../render/portraits.js';

export class CardView {
  constructor({ onChoose }) {
    this.host = document.getElementById('cardHost');
    this.onChoose = onChoose;
  }

  open(card) {
    if (!card) return;
    const portrait = renderPortraitSVG(card.speaker.portrait);

    const optionsHtml = card.options
      .map(
        (opt) => `
        <button class="choice-btn" type="button" data-option="${escapeHtml(opt.id)}">
          <span class="choice-label">${escapeHtml(opt.label)}</span>
          ${opt.hint ? `<span class="choice-hint">${escapeHtml(opt.hint)}</span>` : ''}
        </button>`
      )
      .join('');

    this.host.innerHTML = `
      <article class="decision-card" data-card-id="${escapeHtml(card.id)}" role="dialog" aria-label="${escapeHtml(card.title)}">
        <div class="card-head">
          ${portrait}
          <div class="speaker-meta">
            <div class="speaker-row">
              <span class="speaker-name">${escapeHtml(card.speaker.name)}</span>
              <span class="card-tag">${escapeHtml(card.tag)}</span>
            </div>
            <div class="speaker-role">${escapeHtml(card.speaker.role)}</div>
          </div>
        </div>
        <h2 class="card-title">${escapeHtml(card.title)}</h2>
        <p class="card-body">${escapeHtml(card.text)}</p>
        <div class="card-choices">${optionsHtml}</div>
      </article>
    `;

    this.host.classList.remove('hidden');

    this.host.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onChoose(btn.dataset.option);
      });
    });
  }

  close() {
    this.host.classList.add('hidden');
    this.host.innerHTML = '';
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
