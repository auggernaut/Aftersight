import './outlook.css';
import { describeCivic } from '../sim/civic.js';
import { outlookArt, outlookIcon } from './outlookArt.js';
import { describeEvent, eventProfile, canPay } from '../sim/outlook.js';
import { formatMonth } from '../sim/state.js';

const labels = { jobs: 'Jobs', energyWater: 'Environment', wealthSpread: 'Wealth', population: 'Residents',
  trust: 'Trust', mood: 'Mood', treasury: 'Funds' };
const scale = ['', 'Mild', 'Moderate', 'Strong'];
const money = value => (value < 0 ? '−' : '') + '$' +
  (Math.abs(value) >= 1 || !value ? +Math.abs(value).toFixed(2) + 'M' : Math.round(Math.abs(value) * 1000) + 'k');
const price = option => option.cost ? money(option.cost) : 'No fee';
const period = e => formatMonth(e.start) + ' – ' + formatMonth(e.end - 1);
const delta = (key, n) => (n > 0 ? '+' : '') + (key === 'treasury' ? money(n) : n.toLocaleString('en-US').replace('-', '−'));

function numbers(effects, base) {
  return `<div class="outlook-numbers">${Object.keys(labels).filter(key => key in effects || (base && key in base)).map(key => {
    const n = Number(effects[key] || 0);
    const previous = Number(base?.[key] || 0);
    return `<div><span>${labels[key]}</span>
      <strong class="${n > 0 ? 'gain' : n < 0 ? 'loss' : ''}">${delta(key, n)}</strong>
      ${base
        ? `<small>${n !== previous ? 'vs ' + delta(key, previous) : 'unchanged'}</small>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function fieldNote(e) {
  if (!e.storyNote) return '';
  const p = document.createElement('p');
  p.className = 'outlook-local';
  p.textContent = e.storyNote;
  return p.outerHTML;
}

function summary(e) {
  const profile = eventProfile(e);
  const choice = profile.options.find(o => o.id === e.response);
  const values = { ...e.totals };
  if (e.cost) values.treasury = +((values.treasury || 0) - e.cost).toFixed(2);
  return `<article class="outlook-result">
    <div class="outlook-kicker">${period(e)}</div>
    <h4>${profile.title}</h4>
    <p>${choice ? choice.label + ' · ' + price(choice) : 'No town intervention'}</p>
    ${fieldNote(e)}
    ${numbers(values, e.baseline)}
    ${e.baseline ? '<p class="outlook-hint">Compared with no response at the start of each month.</p>' : ''}
  </article>`;
}

function archive(history) {
  if (!history.length) return '';
  return `<details class="outlook-archive"><summary>Past reports (${history.length})</summary>
    <p>Direct changes over each event, including response costs. Other town changes are separate.</p>
    ${history.map(summary).join('')}</details>`;
}

function quiet(s) {
  const { history, nextWarning } = s.outlook;
  if (history.length) {
    return `<div class="outlook-kicker">Next forecast · ${formatMonth(nextWarning)}</div>
      <h3>What changed in town</h3>
      <p>These totals include the event’s direct effects and any response fee. Other changes in the valley are separate.</p>
      ${summary(history[0])}${archive(history.slice(1))}`;
  }
  return `<div class="outlook-kicker">Next dispatch · ${formatMonth(nextWarning)}</div>
    <h3>Beyond the valley</h3>
    <p>Changes in technology, the economy, migration, weather and national policy reach Cedar Valley even when you take no action.</p>
    <p class="outlook-local">Each forecast gives you three months to prepare. You can also act later to change the remaining months.</p>
    <p>Use <b>Replay this valley</b> in the menu to try different decisions under the same outside conditions.</p>`;
}

function responses(s, report, selected) {
  if (report.choice) {
    return `<div class="outlook-commit" role="status"><b>✓ ${report.choice.label}</b>
      <p>${report.choice.detail} ${report.cost ? money(report.cost) + ' paid' : 'No fee'} in ${formatMonth(report.responseMonth)}.</p></div>`;
  }
  if (!report.remaining) return '<p class="outlook-local">The last month has settled. The full report arrives next month.</p>';
  return `<div class="outlook-label"><b>Town response</b><span>${money(s.treasury)} in funds</span></div>
    <div class="outlook-options">${report.options.map(o => {
      const affordable = canPay(s, o);
      return `<button type="button" data-option="${o.id}" aria-pressed="${o === selected}" ${affordable ? '' : 'disabled'}>
        <b>${o.label}</b><strong>${price(o)}</strong>
        <span>${affordable ? o.detail : 'This would exceed the town’s borrowing limit.'}</span>
      </button>`;
    }).join('')}</div>
    ${selected ? `<div class="outlook-actions">
      <button type="button" data-close>Wait</button>
      <button type="button" data-apply="${selected.id}">${selected.cost ? 'Approve for ' + price(selected) : 'Approve response'}</button>
    </div>` : '<p class="outlook-hint">Select one to preview its effects or close to wait.</p>'}`;
}

function article(s, e, pending) {
  const { outlookNote } = describeCivic(s);
  const live = s.month >= e.start;
  const selected = e.options.find(opt => opt.id === pending);
  const months = e.remaining;
  const label = selected ? 'Response preview' : e.choice ? 'With your response' : 'Without intervention';
  return `<div class="outlook-kicker"><span>${live ? 'In effect' : 'Forecast'} · ${period(e)}</span>
    <span class="outlook-intensity">${scale[e.severity]}<i data-power="${e.severity}"></i></span></div>
    <h3>${e.title}</h3>
    <p>${e.story}</p>
    <p class="outlook-local"><b>In Cedar Valley</b> ${e.why}</p>
    ${outlookNote ? `<p class="outlook-local"><b>Town Hall</b> ${outlookNote}</p>` : ''}
    ${months ? `<div class="outlook-label"><b>${label}</b><span>Est. per month · ${months} ${months === 1 ? 'month' : 'months'} left</span></div>
      <div aria-live="polite">${numbers(selected?.effects || e.effects, selected && e.effects)}</div>` : ''}
    ${responses(s, e, selected)}
    ${live ? `<div class="outlook-label"><b>Direct changes so far</b><span>Before fees</span></div>${numbers(e.totals)}${fieldNote(e)}` : ''}
    ${archive(s.outlook.history)}`;
}

export class OutlookView {
  constructor(engine, renderer, sound) {
    this.engine = engine;
    this.renderer = renderer;
    this.sound = sound;
    this.button = document.getElementById('outlookButton');
    this.dialog = document.getElementById('outlookPanel');
    this.scroll = this.dialog.querySelector('.outlook-scroll');
    this.button.addEventListener('click', () => {
      sound.playSfx('sfx-ui-tap');
      engine.outlookOpen = true;
      renderer.setInputBlocked(true);
      this.pending = null;
      this.draw();
      this.dialog.showModal();
      this.scroll.scrollTop = 0;
    });
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.close();
    });
    this.dialog.addEventListener('keydown', event => event.stopPropagation());
    this.dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (event.target === this.dialog || button?.hasAttribute('data-close')) return this.close();
      if (button?.dataset.option) {
        sound.playSfx('sfx-ui-tap');
        const id = button.dataset.option;
        this.pending = this.pending === id ? null : id;
        this.draw();
        this.scroll.querySelector(`[data-option="${id}"]`).focus({ preventScroll: true });
        this.scroll.querySelector('.outlook-actions')?.scrollIntoView({ block: 'nearest' });
      } else if (button?.dataset.apply && engine.respondToEvent(this.eventId, button.dataset.apply)) {
        sound.playSfx('sfx-choice-confirm');
        this.pending = null;
        this.draw();
        this.dialog.querySelector('[data-close]').focus({ preventScroll: true });
        this.scroll.querySelector('.outlook-commit').scrollIntoView({ block: 'nearest' });
      }
    });
  }

  close() {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.engine.outlookOpen = false;
    this.renderer.setInputBlocked(false);
  }

  draw() {
    const s = this.engine.state;
    const e = describeEvent(s);
    this.eventId = e?.id;
    this.dialog.querySelector('time').textContent = formatMonth(s.month);
    this.scroll.innerHTML = `<div class="outlook-art">${outlookArt(e?.kind)}</div>
      <div class="outlook-copy">${e ? article(s, e, this.pending) : quiet(s)}</div>`;
  }

  update(s) {
    const e = s.outlook.event;
    const ahead = e && e.start - s.month;
    const phase = !e ? 'quiet' : ahead > 0 ? 'forecast' : 'live';
    const caption = !e ? 'Report in ' + (s.outlook.nextWarning - s.month) + ' mo'
      : ahead > 0 ? 'In ' + ahead + ' mo' : e.end === s.month + 1 ? 'Final month' : 'In effect';
    const tag = !e ? caption : (e.response ? '✓ ' : '') + (ahead > 0 ? 'Forecast' : 'Live') + ' · ' + caption;
    this.button.dataset.phase = phase;
    const latest = s.outlook.history[0];
    const justEnded = !e && latest && s.month === latest.end;
    this.button.innerHTML = `<i>${outlookIcon(e?.kind)}</i>
      <span aria-live="polite"><small>${justEnded ? 'Results are in' : tag}</small>
        <b>${eventProfile(justEnded ? latest : e)?.short || 'Valley Outlook'}</b></span>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="m5 2 5 5-5 5" stroke="currentColor" stroke-width="2"/></svg>`;
  }
}
