import { heading, esc, money, trend, rail } from './hallViews.js';
import { icon } from './hallArt.js';
import { formatMonth } from '../sim/state.js';

const metrics = {
  treasury: 'Funds', population: 'Population', support: 'Support', jobs: 'Jobs', energyWater: 'Environment',
  wealthSpread: 'Wealth', mood: 'Mood', localOwnership: 'Ownership', trust: 'Trust',
};
const value = (key, n) => key === 'treasury' ? money(n) :
  n.toLocaleString('en-US', { maximumFractionDigits: 1 }) + (key === 'support' ? '%' : '');
const decisionTypes = { pin: 'Proposal', civic: 'Town Hall', promise: 'Pledge', outlook: 'Outlook' };

function rewind(paths, ui) {
  const decisions = paths.decisions;
  const limit = !paths.canFork;
  const choose = (id, title, detail, type) => {
    const selected = ui.pending === id;
    return `<section class="hall-option ${selected?'selected':''}">
      <button type="button" data-review="${id}" aria-expanded="${selected}" ${limit ? 'disabled' : ''}>
        <small>${esc(type)}</small>
        <span class="hall-between"><b>${esc(title)}</b>${icon('timelines',18)}</span><span>${esc(detail)}</span>
      </button>
      ${selected ? `<div class="hall-confirm">
        <p>${id === 'today' ? 'Keep this town and start a second path from today.' : 'Reopen this decision on a new path. The current town will wait here.'}</p>
        <button type="button" class="hall-main" data-fork="${id}">Start alternate timeline</button></div>` : ''}
    </section>`;
  };
  return heading('Try a different future', 'Replay a decision under the same outside conditions. You can return to this town at any time.') +
    (limit ? '<p class="hall-note">All four slots are in use. Select an inactive timeline to remove it before creating another.</p>' : '') +
    choose('today','Copy today’s valley','Keep both paths and decide what to do next.', 'New path') +
    (decisions.length ? '<h4>Revisit a decision</h4>' + decisions.map(d =>
      choose(d.id, d.kind === 'civic' || d.kind === 'promise' ? d.label : d.title,
        d.kind === 'civic' || d.kind === 'promise' ? 'Reconsider this commitment' : d.label,
        decisionTypes[d.kind] + ' · ' + formatMonth(d.month))).join('')
      : '<p class="hall-note">Decisions you make here, on the map or in Valley Outlook will appear here.</p>') +
    '<p class="hall-caption">Each path keeps key decisions and up to six recent ones, as space allows. Only the active town advances.</p>';
}

function compare(s, current, other, key) {
  const pair = other.comparison;
  if (!pair) return '<p class="hall-note">These towns have no overlapping monthly records yet.</p>';
  const keys = Object.keys(metrics).filter(k => Number.isFinite(pair.current[k]) && Number.isFinite(pair.other[k]));
  if (!keys.includes(key)) key = 'treasury';
  return `<h4>Compared in ${formatMonth(pair.month)}</h4>
    <div class="hall-match">
      <div class="hall-between"><span>${esc(current.name)}</span><span>${esc(other.name)}</span></div>
      <div class="hall-between"><b>${value(key,pair.current[key])}</b><strong>${metrics[key]}</strong><b>${value(key,pair.other[key])}</b></div>
      ${trend(s,key,pair,metrics[key])}
    </div>
    <div class="hall-measures">${keys.map(k => `<button type="button" data-measure="${k}" aria-pressed="${k===key}">
      <span>${metrics[k]}</span><b>${value(k,pair.current[k])}</b><b>${value(k,pair.other[k])}</b>
    </button>`).join('')}</div>
    <p class="hall-caption">Latest shared month. Select a measure to compare up to five years of history.</p>`;
}

export function pathView(s,ui,paths) {
  const current = paths.branches.find(b => b.active);
  const chosen = paths.branches.find(b => b.id === ui.section);
  if (!chosen) ui.section = 'new';
  const rows = rail('new',ui.section,'New timeline',paths.branches.length + ' of ' + paths.limit + ' slots used',icon('timelines')) +
    paths.branches.map(b=>rail(b.id,ui.section,b.name,(b.active?'Playing · ':'')+formatMonth(b.month),icon(b.active?'check':'compare'))).join('');
  const notice = paths.warning ? `<p class="hall-note">${esc(paths.warning)}</p>` : '';
  if (!chosen) return { rows,body:notice + rewind(paths,ui) };
  const id = chosen.id;
  const name = esc(chosen.name);
  const body = notice + heading(chosen.name,chosen.origin) + (ui.edit ? `<form class="hall-rename">
    <input type="text" name="name" value="${name}" maxlength="32" required aria-label="Timeline name" autocomplete="off"/>
    <button class="hall-main" type="submit">Save name</button></form>` :
    `<div class="hall-controls">
      <button class="hall-main" type="button" ${chosen.active ? 'data-section="new"' : `data-switch="${id}"`}>${chosen.active?'Revisit a decision':'Play this timeline'}</button>
      <button class="hall-link" type="button" data-rename>Rename</button>
      ${!chosen.active ? `<button type="button" class="hall-link down" data-remove="${id}">Delete</button>` : ''}
    </div>`) + (chosen.active ?
      `<p class="hall-note">You’re playing this path. ${paths.branches.length>1 ? 'Choose another timeline to see how the two towns compare.' : 'Start another timeline to compare the results side by side.'}</p>
        ${trend(s,'treasury')}` : compare(s,current,chosen,ui.metric));
  return {rows,body};
}
