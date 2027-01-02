import { icon, portrait } from './hallArt.js';
import { formatMonth } from '../sim/state.js';
import { availableActions, enactAction, describeCivic } from '../sim/civic.js';
import { computeCashflowBreakdown } from '../sim/metrics.js';
import { availablePromises } from '../sim/perception.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = n => (n < 0 ? '−' : '') + '$' + (Math.abs(n) >= 1
  ? Number(Math.abs(n).toFixed(2)) + 'M' : n ? Math.round(Math.abs(n) * 1000) + 'k' : '0');
const signed = (n, cash = false) => (n > 0 ? '+' : '') + (cash ? money(n) : String(n).replace('-', '−'));
const tone = v => v < 0 ? 'down' : v > 0 ? 'up' : '';
const tags = { jobs: 'Jobs', trust: 'Trust', energyWater: 'Environment', wealthSpread: 'Wealth',
  corporatePresence: 'Corporate presence', localOwnership: 'Local ownership', mood: 'Mood',
  population: 'Population', support: 'Support', treasury: 'Funds' };
const names = { Compute: 'AI exchange', Contracts: 'Contracts', Utilities: 'Public power', Reserves: 'Reserves',
  Policy: 'Local policy', Ledger: 'Town ledger', Recovery: 'Debt relief' };
const hint = { Compute: 'Choose an operator', Contracts: 'Campus & water rights', Utilities: 'Supply electricity',
  Reserves: 'Invest or withdraw', Policy: 'Hiring & bill credits', Ledger: 'Holdings & activity', Recovery: 'Credit exhausted' };

export function rail(key, selected, title, detail, art, extra = '') {
  return `<button type="button" data-section="${esc(key)}" aria-pressed="${key === selected}">
    ${art}<span><b>${esc(title)}</b><small>${esc(detail)}</small></span>${extra}</button>`;
}

export const heading = (title, copy = '') =>
  `<h3>${esc(title)}</h3>${copy ? `<p>${esc(copy)}</p>` : ''}`;

export function trend(s, key, other, label = tags[key]) {
  const rows = other ? other.series.filter(p => Number.isFinite(p.current[key]) && Number.isFinite(p.other[key]))
    : s.meterHistory.slice(-36).filter(p => Number.isFinite(p[key])).map(p => ({ month: p.m, current: p }));
  if (rows.length < 2) return '';
  const values = rows.flatMap(p => other ? [p.current[key], p.other[key]] : [p.current[key]]);
  const max = Math.max(...values), min = Math.min(...values);
  const x = i => 4 + i * 412 / (rows.length - 1);
  const y = v => min === max ? 40 : 71 - (v - min) * 64 / (max - min);
  const series = (which, color) => `<polyline fill="none" stroke="${color}" stroke-width="2.7" stroke-linejoin="round"
    ${which === 'other' ? 'stroke-dasharray="6 4"' : ''} points="${rows.map((p,i)=>x(i)+','+y(p[which][key])).join(' ')}"/>
    <circle cx="416" cy="${y(rows.at(-1)[which][key])}" r="3.8" fill="${color}"/>`;
  return `<div class="hall-trend" aria-label="${esc(label)} over time">
    <svg viewBox="0 0 420 78" aria-hidden="true" preserveAspectRatio="none">
      <path stroke="#123f4326" d="M0 7H420M0 39H420M0 71H420"/>
      ${series('current','#15725b')}${other ? series('other','#bc5727') : ''}
    </svg><div class="hall-between"><small>${formatMonth(rows[0].month)}</small>
      <small>${esc(label)}</small><small>${formatMonth(rows.at(-1).month)}</small></div>
  </div>`;
}

function ledger(c) {
  return heading('Town ledger', 'Monthly amounts show what each agreement adds to the budget.') +
    (c.holdings.length ? c.holdings.map(h => `<div class="hall-entry">
      <div class="hall-between"><b>${esc(h.label)}</b>${h.net != null ? `<strong class="${tone(h.net)}">${signed(h.net,true)}/mo</strong>` : ''}</div>
      <p>${esc(h.detail)}</p></div>`).join('') : '<p class="hall-note">New projects, investments and contracts will appear here.</p>') +
    (c.history.length ? `<h4>Recent activity</h4>${c.history.map(row => `<div class="hall-activity">
      <small>${formatMonth(row.month)}</small><b>${esc(row.label)}</b><span>${row.cost ? signed(-row.cost,true) : ''}</span></div>`).join('')}` : '');
}

function terms(s, action) {
  // Quote from the same ledger that will run on confirmation, debt costs included.
  const after = structuredClone(s);
  const result = enactAction(after, action.id);
  if (!result) return '';
  const net = computeCashflowBreakdown(after).net;
  const changes = Object.entries(result.applied).filter(([k]) => k !== 'treasury');
  return `<div class="hall-confirm">
    <p>${esc(action.quote)}</p>
    <div class="hall-stats">
      <div><small>Funds after signing</small><b class="${tone(after.treasury)}">${money(after.treasury)}</b></div>
      <div><small>New monthly net</small><b class="${tone(net)}">${signed(net,true)}</b></div>
    </div>
    ${changes.length ? `<div class="hall-effects">${changes.map(([k,v])=>`<span>${tags[k]} <b>${signed(v)}</b></span>`).join('')}</div>` : ''}
    ${after.treasury < 0 && action.cost > 0 ? '<p class="down">This uses borrowed funds. Interest is included in the monthly net.</p>' : ''}
    <button type="button" class="hall-main" data-enact="${action.id}">${action.cost > 0 ? 'Approve for ' + money(action.cost) : 'Confirm decision'}</button>
  </div>`;
}

function actionRow(s, a, pending) {
  const selected = a.id === pending;
  const cost = a.cost < 0 ? '+' + money(-a.cost) : a.cost > 0 ? money(a.cost) : 'No fee';
  return `<section class="hall-option ${selected ? 'selected' : ''}">
    <button type="button" data-review="${a.id}" aria-expanded="${selected}" ${a.disabled ? 'disabled' : ''}>
      <span class="hall-between"><b>${esc(a.label)}</b><strong class="${a.cost < 0 ? 'up' : ''}">${cost}</strong></span>
      <span>${esc(a.description)}</span>
      <span class="hall-foot">${a.disabled ? esc(a.disabled) :
        (selected ? 'Hide terms' : 'Review terms') + icon('arrow',15)}</span>
    </button>
    ${selected ? terms(s,a) : ''}
  </section>`;
}

export function actionView(s, ui) {
  const c = describeCivic(s);
  const actions = availableActions(s);
  const groups = [...new Set([...actions.map(a => a.group), 'Compute', 'Contracts', 'Utilities','Ledger'])];
  if (!groups.includes(ui.section)) ui.section = c.defaulted ? 'Recovery' : 'Compute';
  const group = ui.section;
  const rows = groups.map(id => rail(id, group, names[id] || id, hint[id], icon(id))).join('');
  const offers = actions.filter(a => a.group === group);
  const intro = {
    Compute: 'Buy a stake in local computing or collect guaranteed rent.',
    Contracts: s.flags.dcApproved ? 'Renegotiate how the campus pays the town or reserve water for farms.'
      : 'You can negotiate campus payments once a developer signs a deal.',
    Utilities: s.civic.utility ? 'Cedar Valley now runs its own power utility. See the ledger for grid costs and sales.'
      : 'Decide who supplies the valley’s electricity.',
    Reserves: 'Put spare cash to work or keep it on hand for emergencies.',
    Policy: 'Set rules for local jobs and household bills. Each policy stays in effect until you change it.',
    Recovery: 'The town has hit its borrowing limit. You can restructure or raise enough money to restore credit.',
  };
  let body = group === 'Ledger' ? ledger(c) : heading(names[group], intro[group]);
  if (['Compute','Contracts'].includes(group)) {
    body += `<div class="hall-note market"><b>${esc(c.market)}</b>
      <span class="hall-index"><i style="width:${Math.min(100,c.index/2)}%"></i></span>
      <p>${esc(c.summary)}</p></div>`;
  }
  if (group !== 'Ledger') {
    if (group === 'Compute' && s.civic.compute) {
      const h = c.holdings[0];
      body += `<div class="hall-between hall-held"><b>${esc(h.label)}</b><strong class="${tone(h.net)}">${signed(h.net,true)}/mo</strong></div>`;
    }
    body += offers.map(a => actionRow(s,a,ui.pending)).join('');
    if (!offers.length || s.civic.compute || group === 'Reserves') body += '<button type="button" class="hall-link" data-section="Ledger">View town ledger →</button>';
  }
  return { rows, body };
}

function pledgeHistory(p) {
  return `<div class="hall-entry">
    <div class="hall-between"><b>${esc(p.label)}</b><strong class="${p.status === 'kept' ? 'up' : p.status === 'missed' ? 'down' : ''}">${p.status === 'open' ? 'Due ' + formatMonth(p.due) : esc(p.status)}</strong></div>
    <p>${esc(p.detail)}</p><small>${esc(p.watchers)} · ${formatMonth(p.month)}</small></div>`;
}

function pledgeView(s, ui, publicView) {
  const active = publicView.promises.find(p => p.status === 'open');
  let body = heading('Public promises', 'Keep a six-month pledge to earn 3 trust. Missing it costs 5. Residents judge the final two months.');
  if (!active) {
    body += availablePromises(s).map(p => {
      const selected = ui.pending === p.id;
      return `<section class="hall-option ${selected ? 'selected' : ''}">
        <button type="button" data-review="${p.id}" aria-expanded="${selected}" ${p.disabled ? 'disabled' : ''}>
          <span class="hall-between"><b>${esc(p.label)}</b>${icon('arrow',17)}</span>
          <span>${esc(p.disabled || p.detail)}</span>
        </button>
        ${selected ? `<div class="hall-confirm">
          <p>Giving your word to ${esc(p.watchers)}. You can make one promise at a time.</p>
          <button type="button" class="hall-main" data-pledge="${p.id}">Make this promise</button></div>` : ''}
      </section>`;
    }).join('');
  } else {
    body += `<h4>Under review</h4>${pledgeHistory(active)}
      <button type="button" data-tab="actions" class="hall-main">Review town actions</button>`;
  }
  const past = publicView.promises.filter(p => p.status !== 'open');
  if (past.length) body += '<h4>Past promises</h4>' + past.map(pledgeHistory).join('');
  return body;
}

export function publicView(s, ui, views) {
  const { residents, promises, support, change, trustEffect } = views;
  const active = promises.find(p => p.status === 'open');
  if (!residents.length) ui.section = 'pledges';
  else if (ui.section !== 'pledges' && !residents.some(r => r.id === ui.section)) ui.section = 'voices';
  const rows = (residents.length ? rail('voices', ui.section, 'Around town', support + '% support', icon('residents')) : '') +
    rail('pledges', ui.section, 'Promises', active ? 'Due ' + formatMonth(active.due) : 'Make a pledge', icon('pledge')) +
    residents.map(r => rail(r.id,ui.section,r.name,r.priority,portrait(r),`<strong>${r.support}%</strong>`)).join('');
  if (ui.section === 'pledges') return { rows, body: pledgeView(s,ui,views) };
  if (ui.section === 'voices') {
    const body = heading('Around town', 'Support reflects what each resident has lived through. Opinions shift each month and influence trust.') +
      '<button type="button" data-section="pledges" class="hall-link">' +
        (active ? 'Check your promise · Due ' + formatMonth(active.due) : 'Make a public promise') + ' →</button>' +
      '<div class="hall-voices">' + residents.map(r =>
        `<button type="button" data-section="${esc(r.id)}">
          <span class="hall-between">${portrait(r)}<span>${esc(r.name)}<small>${esc(r.priority)}</small></span><b>${r.support}%</b></span>
          <span class="hall-voice">“${esc(r.reason)}”</span>
        </button>`).join('') + '</div>';
    return { rows, body };
  }
  const r = residents.find(r => r.id === ui.section);
  const body = `<div class="hall-person">${portrait(r)}
    <div>${heading(r.name,r.job)}<small>${esc(r.priority)}</small></div>
    <strong>${r.support}%<small>${r.change ? signed(r.change)+' pts' : 'Steady'}</small></strong></div>
    <blockquote>“${esc(r.reason)}”<small>${esc(r.evidence)}</small></blockquote>
    ${r.memory ? `<p class="hall-note">${esc(r.memory)}</p>` : ''}
    <button type="button" class="hall-link" data-visit="${esc(r.id)}">Meet ${esc(r.name)} in Street View →</button>
    <h4>Public support</h4>
    <p>${support}% across ${residents.length} residents (${signed(change)} points this month). Opinions shift over time. This month’s change in trust from residents and promises was ${signed(trustEffect)}.</p>
    ${trend(s,'support')}`;
  return { rows, body };
}
