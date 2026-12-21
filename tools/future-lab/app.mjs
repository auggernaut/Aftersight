import { battery, grid, months, open, outlook, run } from './model.mjs';
import { RESIDENT_DEFS } from '../../src/data/residents.js';
import { renderPortraitSVG } from '../../src/render/portraits.js';

const start = __VALLEY__;
const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const money = n => '$' + (n / 1000).toFixed(3).replace(/(\.\d\d)0$/, '$1') + 'M';
const dollars = n => '$' + (n * 1000).toLocaleString('en-US');
const sessions = [];
let draft = { cut: 20, reserve: false };
const icons = {
  rosa: renderPortraitSVG('rosa'),
  dale: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="14" fill="#2d596b"/>
    <circle cx="32" cy="30" r="24" fill="#fff" opacity=".07"/>
    <path d="M7 64Q9 45 32 45T57 64" fill="#3c79b2"/>
    <path d="M22 46l10 17 10-17" fill="#f7ebd4"/>
    <path d="M18 23v10q0 14 14 16 14-2 14-16V21Z" fill="#f0c4a2"/>
    <path d="M18 29v7q1 13 14 14 12-1 14-14v-7l-4 9q-10 5-20 0Z" fill="#6c4934"/>
    <path d="M18 25Q16 8 31 8q15 0 15 16Z" fill="#d55a37"/>
    <path d="M25 21L29 9h6l5 12Z" fill="#f5e4c5"/>
    <path d="M17 22q16-4 32-1l4 4-35 1Z" fill="#193a55"/>
    <g fill="#3e3128"><circle cx="26" cy="31" r="1.7"/><circle cx="38" cy="31" r="1.7"/></g>
    <path d="M28 38q4 2 8 0" fill="none" stroke="#885334" stroke-linecap="round" stroke-width="1.5"/>
  </svg>`,
};

function voices(a, b, final) {
  const saved = a.delayed - b.delayed;
  const lost = a.freight - b.freight;
  const rosa = b.delayed
    ? final ? 'I still had to call patients back after the summer outages.'
      : saved ? `I still have to find ${b.delayed === 1 ? 'one more slot' : b.delayed + ' more slots'} next week. Some patients have waited months.`
        : 'When the lights cut out, I have to send patients home.'
    : saved ? 'We kept every appointment. I could finish my rounds on time.'
      : 'The cooling held. Nobody had to come back another day.';
  const dale = lost
    ? lost === 1 ? 'One less trip up the ridge. The truck still needs tires.'
      : `I lost ${lost} runs up the ridge. That’s a smaller paycheck.`
    : b.freight < (final ? 18 : 6)
      ? 'The order book is thin. At least I kept every run on the board.'
      : 'Full route sheet this time. I can put something away for repairs.';
  $('people').innerHTML = [['rosa', rosa], ['dale', dale]].map(([id, line]) => {
    const res = RESIDENT_DEFS.find(r => r.id === id);
    return `<div class="voice">${icons[id]}<div><b>${res.name}</b> <span>· ${res.job}</span><p>“${line}”</p></div></div>`;
  }).join('');
}

function compare(a, b, final, i) {
  text('timing', final ? 'October 2026 · Summer totals' : months[i] + ' · Month-end preview');
  text('status', final ? 'Final poll' : 'Live');
  text('outcome', final ? 'What the valley remembers' : 'Two paths for one town');
  for (const key of ['delayed', 'freight', 'funds', 'support']) {
    const [base, yours] = $(key).querySelectorAll('td');
    const format = key === 'funds' ? money : key === 'support' ? n => n + '/100' : String;
    base.textContent = format(a[key]);
    yours.textContent = format(b[key]);
    const diff = (b[key] - a[key]) * (key === 'delayed' ? -1 : 1);
    yours.className = diff > 0 ? 'gain' : diff < 0 ? 'loss' : '';
  }
  const previous = months[i - 1];
  const effect = b.support === a.support ? 'The two towns are tied.'
    : `Your plan is ${Math.abs(b.support - a.support)} ${Math.abs(b.support - a.support) === 1 ? 'point' : 'points'} ${b.support > a.support ? 'ahead.' : 'behind.'}`;
  const vote = b.support >= battery.minSupport
    ? 'The co-op now pays $100,000 of the rental.'
    : 'At 55 support the co-op pays $100,000 toward a battery.';
  text('lag', i === 0
    ? 'July’s poll still reflects June. ' + vote
    : `${final ? 'October' : months[i]}’s poll reflects ${previous}. ${i === 1 ? vote : effect}`);
  voices(a, b, final);
}

function play(forecast, row, i) {
  const now = forecast[i];
  const next = forecast[i + 1];
  const initial = now.town + now.campus;
  text('headline', initial > row.capacity ? 'A squeeze on the grid' : 'Power to spare');
  text('brief', `At full power, the town and Keystone need ${initial} MW. ${row.capacity > grid ? 'Your rented battery adds 12 MW this month.' : 'The grid can supply ' + grid + ' MW.'}`);
  text('preview', `${row.delayed} delayed visits · ${row.freight} freight runs · ${money(row.funds)} left`);
  text('peak', row.peak + ' / ' + row.capacity + ' MW');
  $('meter').style.setProperty('--limit', row.capacity / 125 * 100 + '%');
  for (const [id, mw] of Object.entries({ town: row.town, campus: row.served - row.delayed, excess: row.delayed })) {
    $(id).style.width = mw / 125 * 100 + '%';
  }
  text('local', 'Town ' + row.town);
  text('servers', 'Campus ' + row.served);
  text('shortfall', row.delayed ? row.delayed + ' MW over' : (row.capacity - row.peak) + ' MW spare');
  $('shortfall').className = row.delayed ? 'loss' : 'gain';
  text('percent', draft.cut ? '−' + draft.cut + '%' : '0%');
  $('cut').value = draft.cut;
  $('cut').setAttribute('aria-valuetext', draft.cut + '% reduction');
  $('cut').style.setProperty('--cut', draft.cut * 2 + '%');
  $('lease').hidden = !next;
  $('last').hidden = !!next;
  if (next) {
    $('reserve').checked = draft.reserve;
    text('batteryLabel', `Rent a battery for ${next.month} · ${dollars(row.rentalCost)}`);
    text('warning', `Forecast ${next.town + next.campus} MW at full power. Adds ${battery.capacity} MW for one month.`);
  }
}

function ending(a, b) {
  const saved = a.end.delayed - b.end.delayed;
  const lost = a.end.freight - b.end.freight;
  const delta = b.end.funds - a.end.funds;
  const spent = delta === 0 ? 'Reserves are unchanged.' : `The town has ${dollars(Math.abs(delta))} ${delta > 0 ? 'more' : 'less'} in reserve.`;
  $('finish').innerHTML = `
    <h2>${saved ? saved + (saved === 1 ? ' delay' : ' delays') + ' avoided' : 'No change at the clinic'}</h2>
    <p>${lost ? 'Dale lost ' + lost + (lost === 1 ? ' freight run.' : ' freight runs.') : 'Dale kept all his runs.'} ${spent}</p>
    <div class="review">${b.timeline.map((m, i) => `
      <div><b>${m.month}</b><span>${sessions[i].cut}% cut${m.capacity > grid ? ' + battery' : ''}</span>
      <strong class="${m.delayed ? 'loss' : 'gain'}">${m.peak} / ${m.capacity} MW</strong></div>
    `).join('')}</div>
    <p>Change the weather or AI orders above. Would you still make the same calls?</p>
  `;
}

function render() {
  const forecast = outlook($('weather').value, $('market').value);
  const i = sessions.length;
  const final = i === months.length;
  const plan = final ? sessions : [...sessions, draft];
  const a = run(start, forecast, plan.map(() => open));
  const b = run(start, forecast, plan);

  text('stage', final ? 'October 2026 · After the heat' : months[i] + ' 2026 · Decision ' + (i + 1) + ' of 3');
  $('steps').innerHTML = months.map((m, j) => `<li aria-label="${m}" class="${j <= i ? 'lit' : ''}"></li>`).join('');
  $('play').hidden = final;
  $('finish').hidden = !final;
  $('back').hidden = i === 0;
  text('commit', final ? 'Play again ↻' : 'Set ' + months[i] + ' policy →');
  if (final) ending(a, b);
  else play(forecast, b.timeline[i], i);
  compare(final ? a.end : a.timeline[i], final ? b.end : b.timeline[i], final, i);
  text('announce', [$('stage').textContent, final ? $('finish').innerText : $('peak').textContent,
    $('delayed').lastElementChild.textContent + ' visits delayed',
    $('freight').lastElementChild.textContent + ' freight runs'].join('. '));
}

function restart() {
  sessions.length = 0;
  draft = { cut: 20, reserve: false };
  render();
}

$('cut').oninput = e => { draft.cut = Number(e.target.value); render(); };
$('reserve').onchange = e => { draft.reserve = e.target.checked; render(); };
$('weather').onchange = $('market').onchange = render;
$('reset').onclick = restart;
$('back').onclick = () => { if (sessions.length) draft = sessions.pop(); render(); };
$('commit').onclick = () => {
  if (sessions.length === months.length) restart();
  else {
    sessions.push(draft);
    draft = { ...open };
    render();
  }
};
text('seed', `We ran the game through the first Keystone deal as offered. In July 2026 each town starts with ${start.population.toLocaleString('en-US')} residents, ${money(start.funds)} in reserve and trust at ${start.support}/100.`);
const dialog = document.querySelector('dialog');
$('explain').onclick = () => dialog.showModal();
$('close').onclick = () => dialog.close();
const panes = ['audit', 'rules'];
for (const name of panes) {
  $(name + 'Tab').onclick = () => {
    for (const pane of panes) {
      $(pane).hidden = name !== pane;
      $(pane + 'Tab').setAttribute('aria-pressed', String(name === pane));
    }
    dialog.scrollTop = 0;
  };
}
render();
