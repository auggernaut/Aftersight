// Town Hall manages municipal projects independently of the decision deck.
// Cash and pricing use the same $M units as the rest of the campaign.
import { activeEvent } from './outlook.js';
import { hash2 } from './rng.js';
import {
  applyForceDeltas, BORROWING_LIMIT, formatMonth, recordImpactEntry, TREASURY_MAX,
} from './state.js';

const round = n => +n.toFixed(2);
const LEASE = 0.19;
const NOTE = 0.60;
const NOTE_MONTHS = 24;
const RESERVE = 3;
const MATURITY = 3.18;
const money = n => (n < 0 ? '−' : '') + '$' + (Math.abs(n) >= 1 ? Math.abs(round(n)) + 'M' : n ? Math.round(Math.abs(n) * 1000) + 'k' : '0');
const monthly = n => (n > 0 ? '+' : '') + money(n) + '/mo';
const shocks = {
  compute: [0.35, 0.15, 0.04],
  recession: [0.75, 0.55, 0.30],
  breakthrough: [1.4, 1.75, 2.25],
  migration: [1.03, 1.08, 1.12],
};

function initialCivic() {
  return {
    compute: null, contract: null, utility: false, hiring: false, relief: false,
    defaulted: false, history: [], lock: {}, loanEnd: null, reserveEnd: null,
    gridEnd: null, oversightEnd: null,
  };
}

export function ensureCivic(s) {
  return s.civic ??= initialCivic();
}

// A valley sees the same wholesale rate on either side of a timeline fork.
// Multi-year adoption cycles sit under smaller annual changes. Both
// interpolate continuously, so weak markets can last beyond a single event.
function marketIndex(s, event = activeEvent(s)) {
  function cycle(months, stream) {
    const period = Math.floor(s.month / months);
    const start = hash2(s.seed, period, stream);
    return start + (hash2(s.seed, period + 1, stream) - start) * (s.month % months) / months;
  }
  const ordinary = 36 + 92 * cycle(60, 2923) + 36 * cycle(12, 2901);
  const multiplier = shocks[event?.kind]?.[event?.severity - 1] ?? 1;
  return Math.round(ordinary * multiplier);
}

// The new exchange serves wholesale buyers. The co-op card's library and
// member services retain their separate receipts, even after a lease or sale.
function exchange(s, c, index) {
  if (c.compute === 'lease') return LEASE;
  const equipment = s.month <= c.loanEnd ? NOTE : 0.25; // reserve for replacements after payoff
  const operating = 0.78 - (c.utility ? 0.12 : 0) - (s.flags.coopComputeMature ? 0.06 : 0);
  return round(1.75 * index / 100 - operating - equipment);
}

// Renegotiation replaces the ridge's operating receipts in the base budget.
// Outlook retires the old equity exposure as soon as the contract changes.
function campusBase(s) {
  const f = s.flags;
  const ordinary = f.bigEquity ? (f.equityRevenueActive ? 0.50 : -0.28)
    : 0.20 + (f.equityRevenueActive ? 0.18 : 0);
  const expansion = f.keystoneExpanded ? (f.equityDeal ? 0.22 : 0.12) : 0;
  return round(ordinary + expansion);
}

function campus(s, contract, index) {
  const scale = 1 + (s.flags.keystoneExpanded ? 0.28 : 0) + (s.flags.bigEquity ? 0.16 : 0);
  return round(scale * (contract === 'fixed' ? 0.32 : 0.0045 * index));
}

// One source of truth for the budget, portfolio and action previews.
function accounts(s, c, index) {
  const rows = {};
  if (c.compute) rows.compute = exchange(s, c, index);
  if (c.contract) rows.contract = round(campus(s, c.contract, index) - campusBase(s));
  if (c.hiring) rows.hiring = -0.16;
  if (c.relief) rows.relief = c.utility ? -0.18 : -0.27;
  if (c.oversightEnd && s.month <= c.oversightEnd) rows.oversight = -0.18;
  return rows;
}

export function civicCashflow(s) {
  if (!s.civic) return 0;
  return round(Object.values(accounts(s, s.civic, marketIndex(s))).reduce((a, b) => a + b, 0));
}

export function civicCashflowItems(s) {
  if (!s?.civic) return [];
  const c = s.civic;
  const index = marketIndex(s);
  const rows = accounts(s, c, index);
  const items = [];
  if (rows.compute) {
    items.push({
      id: 'civic_compute',
      label: c.compute === 'coop' ? 'AI co-op exchange' : 'Cedar Cloud lease',
      amount: rows.compute,
      category: 'civic',
      hallSection: 'Compute',
    });
  }
  if (c.contract) {
    const actual = campus(s, c.contract, index);
    if (actual) {
      items.push({
        id: 'civic_contract',
        label: c.contract === 'fixed' ? 'Campus fixed rent' : 'Campus sales share',
        amount: actual,
        category: 'civic',
        hallSection: 'Contracts',
      });
    }
  }
  if (rows.hiring) {
    items.push({
      id: 'civic_hiring',
      label: 'Local hiring',
      amount: rows.hiring,
      category: 'civic',
      hallSection: 'Policy',
    });
  }
  if (rows.relief) {
    items.push({
      id: 'civic_relief',
      label: 'Household rebates',
      amount: rows.relief,
      category: 'civic',
      hallSection: 'Policy',
    });
  }
  if (rows.oversight) {
    items.push({
      id: 'civic_oversight',
      label: 'County oversight',
      amount: rows.oversight,
      category: 'civic',
      hallSection: 'Ledger',
    });
  }
  return items;
}

function actions(s) {
  const c = s.civic || initialCivic();
  const index = marketIndex(s);
  const list = [];
  const current = civicCashflow(s);
  const pending = id => s.pins?.some(pin => pin.cardId === id);
  const managed = c.oversightEnd && s.month <= c.oversightEnd;
  function offer(item) {
    const { group, cost, changes } = item;
    const next = { ...s, civic: { ...c, ...changes } };
    const net = round(civicCashflow(next) - current + (item.baseChange || 0));
    const nextReview = c.lock[item.lockKey || group];
    const disabled = item.reason ||
      (c.defaulted && !item.emergency && 'Resolve the default first.') ||
      (managed && item.capital && `County oversight runs through ${formatMonth(c.oversightEnd)}.`) ||
      (nextReview > s.month && !item.emergency && `Review in ${formatMonth(nextReview)}.`) ||
      (cost > 0 && round(s.treasury - cost) < BORROWING_LIMIT && 'This exceeds the borrowing limit.') ||
      (cost < 0 && round(s.treasury - cost) > TREASURY_MAX && 'Make room in reserves first.') ||
      null;
    list.push({ ...item, net, disabled });
  }

  if (c.defaulted) {
    const sale = c.compute === 'coop';
    offer({
      id: 'restructure', group: 'Recovery', label: 'Restructure town debt',
      description: `Reset debt to $12M. ${sale ? 'Hand the exchange to a private operator. ' : ''}Lay off staff and accept two years of county oversight.`,
      cost: Math.min(0, round(s.treasury + 12)), quote: 'County fee of $180k/mo. No new capital projects for 24 months.',
      changes: { defaulted: false, oversightEnd: s.month + 24, ...(sale ? { compute: 'lease', loanEnd: null } : {}) },
      effects: { jobs: -5, trust: -10, mood: -6, ...(sale ? { localOwnership: -9, corporatePresence: 7 } : {}) },
      flags: sale ? { civicLease: true } : {}, emergency: true,
      reason: s.treasury > BORROWING_LIMIT && 'Funds restored. Credit reopens at the monthly review.',
    });
  }

  if (c.compute !== 'coop') {
    const buyout = c.compute === 'lease';
    const memberRacks = s.flags.coopCompute || s.flags.coopComputeSmall;
    const changes = { compute: 'coop', loanEnd: s.month + NOTE_MONTHS };
    const projected = { ...c, ...changes };
    offer({
      id: buyout ? 'buyOut' : 'buyCoop', group: 'Compute',
      label: buyout ? 'Buy out Cedar Cloud' : 'Buy an AI co-op exchange',
      description: 'Residents own the racks. The town covers losses and 24 payments of $600k. A slump can force default. Sell after six months.',
      cost: (buyout ? 10 : 8) - (memberRacks ? 2 : 0),
      quote: `At today’s prices ${monthly(exchange(s, projected, index))}. At 10% of normal ${monthly(exchange(s, projected, 10))}.${memberRacks ? ' Member racks save $2M up front.' : ''}`,
      changes, effects: { localOwnership: 9, jobs: 4, energyWater: buyout ? -1 : -4, ...(buyout ? { corporatePresence: -7 } : {}) },
      flags: { civicExchange: true, civicLease: false }, lock: 6, capital: true,
    });
  }
  if (c.compute !== 'lease') {
    const selling = c.compute === 'coop';
    const proceeds = selling ? round(1 + Math.min(3.5, 0.02 * index) + (s.month >= c.loanEnd ? 1 : 0)) : 1.5;
    offer({
      id: selling ? 'sellCoop' : 'leaseCompute', group: 'Compute',
      label: selling ? 'Sell the exchange' : 'Lease to Cedar Cloud',
      description: selling ? 'A private operator takes the equipment loan and future profits. The town keeps the building and rent.'
        : 'Cedar Cloud buys the equipment and absorbs losses. Residents give up the upside and control of the racks.',
      cost: -proceeds, quote: `Guaranteed ${monthly(LEASE)} in any market. Buyback opens in 12 months.`,
      changes: { compute: 'lease', loanEnd: null }, lock: 12, emergency: selling && c.defaulted,
      effects: selling ? { localOwnership: -9, jobs: -4, corporatePresence: 7, trust: -3 }
        : { corporatePresence: 7, energyWater: -3 },
      flags: { civicExchange: true, civicLease: true }, capital: !selling,
    });
  }

  if (s.flags.dcApproved) {
    for (const contract of ['fixed', 'share']) {
      if (contract === c.contract) continue;
      const fixed = contract === 'fixed';
      offer({
        id: fixed ? 'fixedRent' : 'revenueShare', group: 'Contracts', lockKey: 'campus', lock: 12,
        label: fixed ? 'Lock in campus rent' : 'Take a share of campus sales',
        description: fixed ? 'Replace ridge operating receipts with guaranteed rent. The operator keeps any surge in sales.'
          : 'Replace ridge operating receipts with a percentage of sales. A glut can wipe out almost all of this income.',
        cost: fixed ? 1.2 : 1.8,
        quote: `New campus receipts ${monthly(campus(s, contract, index))}. Terms last at least a year.`,
        changes: { contract }, effects: {}, capital: true,
        reason: s.flags.equityDeal && !s.flags.equityRevenueActive &&
          s.delayed?.some(d => d.setFlags?.includes('equityRevenueActive')) && 'Wait for the first equity payment.',
      });
    }
  }

  if (!s.flags.farmWaterProtected) {
    offer({
      id: 'waterRights', group: 'Contracts', label: 'Secure farm water rights',
      description: 'Guarantee irrigation before industrial cooling. Farms weather drought better, but factories hire fewer workers.',
      cost: s.flags.farmsCutOff ? 4.5 : 3, quote: s.flags.dcRiverCooling ? 'Saves $160k/mo on river repairs.' : 'The irrigation guarantee is permanent.',
      changes: {}, effects: { energyWater: 6, jobs: -2, trust: 2 }, baseChange: s.flags.dcRiverCooling ? 0.16 : 0,
      flags: { farmWaterProtected: true, farmsCutOff: false }, replaces: 'farmers_river_water',
      reason: pending('farmers_river_water') && 'Resolve the water proposal on the map first.',
    });
  }

  if (!c.utility) {
    const built = s.flags.solarCoop;
    const earlyExit = s.flags.gasUtilityLock;
    offer({
      id: 'publicPower', group: 'Utilities', capital: true,
      label: 'Create a public power utility',
      description: built ? 'Connect the existing solar co-op to a town-run distribution network. Lower bills for families and the exchange.'
        : 'Build a municipal solar field and batteries. Families save on power and the town qualifies for federal credits.',
      cost: (built ? 4 : 11) + (earlyExit ? 3 : 0),
      quote: (built ? 'Lower exchange costs by $120k/mo and rebate costs by $90k/mo.' : '$60k/mo to start. Earn $150k/mo after eight months.') +
        (earlyExit ? ' Includes $3M to exit the gas deal.' : ''),
      changes: { utility: true, gridEnd: built && (s.flags.solarCoopMature ||
        s.delayed?.some(d => d.setFlags?.includes('solarCoopMature'))) ? null : s.month + 8 },
      effects: { localOwnership: built ? 3 : 8, energyWater: built ? 3 : 8, wealthSpread: 3 },
      baseChange: built ? 0 : -0.06, flags: { solarCoop: true, gasUtilityLock: false }, replaces: 'solar_microgrid',
      reason: pending('solar_microgrid') && 'Resolve the grid proposal on the map first.',
    });
  }

  if (c.reserveEnd) {
    offer({
      id: 'redeem', group: 'Reserves', label: 'Cash out early', cost: -2.85, emergency: true, lock: 1,
      description: 'Free up reserves before maturity. Forfeit the interest and pay a $150k early withdrawal fee.',
      quote: `Hold until ${formatMonth(c.reserveEnd)} to receive $3.18M.`, changes: { reserveEnd: null }, effects: {},
    });
  } else {
    offer({
      id: 'invest', group: 'Reserves', label: 'Invest $3M of reserves', cost: RESERVE, capital: true,
      description: 'Buy a one-year municipal note. The money stays locked until maturity unless you pay to exit early.',
      quote: `$3.18M returns in ${formatMonth(s.month + 12)}.`, changes: { reserveEnd: s.month + 12 }, effects: {},
      reason: s.treasury < RESERVE && 'Requires $3M in cash. Loans cannot fund this purchase.',
    });
  }

  offer({
    id: c.hiring ? 'openHiring' : 'localHiring', group: 'Policy', cost: 0,
    label: c.hiring ? 'End the local hiring preference' : 'Give locals first call on jobs',
    description: c.hiring ? 'End the wage subsidy and open contracts to outside bids. Local hiring slows.'
      : 'Pay contractors to hire residents first. Gives laid-off workers an extra lift during recessions.',
    quote: c.hiring ? 'Save $160k/mo.' : 'Costs $160k/mo.', changes: { hiring: !c.hiring },
    effects: {}, lockKey: 'hiring', lock: 3, emergency: c.hiring && c.defaulted,
  });
  offer({
    id: c.relief ? 'endRelief' : 'relief', group: 'Policy', cost: 0,
    label: c.relief ? 'End household rebates' : 'Issue household rebates',
    description: c.relief ? 'Stop monthly bill credits. Families have less to spend at local shops.'
      : 'Reduce monthly bills to help households keep spending. A public utility makes rebates cheaper.',
    quote: `${c.relief ? 'Save' : 'Costs'} ${money(c.utility ? 0.18 : 0.27)}/mo.`,
    changes: { relief: !c.relief }, effects: {}, lockKey: 'relief', lock: 3, emergency: c.relief && c.defaulted,
  });
  return list;
}

export function availableActions(s) {
  return actions(s).map(({ id, group, label, description, cost, net, quote, disabled }) =>
    ({ id, group, label, description, cost, net, quote, disabled }));
}

function record(s, id, label, deltas, cost = 0) {
  const applied = applyForceDeltas(s, deltas);
  recordImpactEntry(s, { m: s.month, source: 'civic', label, deltas: applied });
  s.civic.history.unshift({ id, label, month: s.month, cost });
  if (s.civic.history.length > 16) s.civic.history.pop();
  return applied;
}

// Recompute availability from the authoritative state on each submission.
// Only an ID crosses the UI boundary, never the cost or the requested effects.
export function enactAction(s, id) {
  const action = actions(s).find(a => a.id === id);
  if (!action || action.disabled) return false;
  const c = ensureCivic(s);
  const { changes, flags, replaces, lock, group, label, effects, cost } = action;
  Object.assign(c, changes);
  if (lock) c.lock[action.lockKey || group] = s.month + lock;
  if (replaces) s.seenCards[replaces] = s.month || -1; // Month zero still counts as seen.
  for (const [name, value] of Object.entries(flags || {})) {
    if (value) s.flags[name] = true;
    else delete s.flags[name];
  }
  const applied = record(s, id, label, { ...effects, treasury: -cost }, cost);
  if (c.defaulted && s.treasury > BORROWING_LIMIT) settleCivic(s);
  return { ...action, applied };
}

export function advanceCivic(s) {
  const c = ensureCivic(s);
  if (c.reserveEnd && s.month >= c.reserveEnd) {
    c.reserveEnd = null;
    const proceeds = Math.min(MATURITY, round(TREASURY_MAX - s.treasury));
    record(s, 'maturity', proceeds === MATURITY ? 'Reserve note matured' : 'Reserve note hit the funds cap',
      { treasury: proceeds }, -proceeds);
  }
  if (c.gridEnd && s.month >= c.gridEnd) {
    c.gridEnd = null;
    s.flags.solarCoopMature = true;
    record(s, 'grid', 'Public utility begins selling power', { energyWater: 3, wealthSpread: 2 });
  }
  if (c.loanEnd && s.month === c.loanEnd + 1) {
    record(s, 'payoff', 'Exchange loan paid off', { trust: 2 });
  }
  if (c.oversightEnd && s.month > c.oversightEnd) {
    c.oversightEnd = null;
    record(s, 'release', 'County oversight ended', { trust: 2 });
  }
  const slowdown = activeEvent(s)?.kind === 'recession';
  const owner = c.compute === 'coop';
  const pressure = owner && exchange(s, c, marketIndex(s)) < -0.4;
  // Policy effects accrue with elapsed time. Switching produces no instant boost.
  applyForceDeltas(s, {
    jobs: (c.hiring ? (slowdown ? 0.65 : 0.30) : 0) + (owner ? (pressure ? -0.20 : 0.10) : 0),
    wealthSpread: (c.relief ? (slowdown ? 0.56 : 0.32) : 0) + (c.utility ? 0.06 : 0),
    mood: (c.relief ? 0.09 : 0) - (c.defaulted ? 0.25 : 0),
    energyWater: c.compute ? (c.utility ? -0.03 : -0.10) : 0,
  });
}

// Called after the ordinary budget has run, so crossing the municipal credit
// limit becomes visible that same month. Existing untouched campaigns retain
// their bond crisis and expiry rules until the town signs a new commitment.
export function settleCivic(s) {
  const c = s.civic;
  if (!c?.history.length) return;
  if (!c.defaulted && s.treasury <= BORROWING_LIMIT && !c.oversightEnd) {
    c.defaulted = true;
    record(s, 'default', 'Town defaults on its debt', { trust: -9, mood: -6, jobs: -3 });
  } else if (c.defaulted && s.treasury > BORROWING_LIMIT) {
    c.defaulted = false;
    record(s, 'cured', 'Town caught up on debt payments', {});
  }
}

// The Outlook numbers show direct event effects. Show wholesale exposure
// separately, using the same loan phase and season in both calculations.
function marketNote(s, c, event) {
  if ((!c.compute && !c.contract) || !shocks[event?.kind] || s.month >= event.end) return '';
  const ahead = s.month < event.start;
  const when = ahead ? { ...s, month: event.start } : s;
  const receipts = index => round((c.compute ? exchange(when, c, index) : 0) +
    (c.contract ? campus(when, c.contract, index) : 0));
  const withEvent = receipts(marketIndex(when, event));
  const ordinary = receipts(marketIndex(when, null));
  const project = c.compute && c.contract ? 'the exchange and campus' : c.compute ? 'the exchange' : 'the campus';
  if (c.compute !== 'coop' && c.contract !== 'share') {
    return `Guaranteed rent from ${project} holds at ${monthly(withEvent)}.`;
  }
  const intro = ahead ? `In ${formatMonth(event.start)}, expect` : 'Town Hall nets';
  return `${intro} ${monthly(withEvent)} from ${project}, compared with ${monthly(ordinary)} without this event.`;
}

export function describeCivic(s) {
  const c = s.civic || initialCivic();
  const index = marketIndex(s);
  const rows = accounts(s, c, index);
  const holdings = [];
  function add(key, label, detail) {
    holdings.push({ label, detail, net: rows[key] });
  }
  if (c.compute === 'coop') {
    const financing = s.month <= c.loanEnd
      ? `$600k/mo on equipment through ${formatMonth(c.loanEnd)}.` : 'Loan paid. $250k/mo for replacements.';
    add('compute', 'Valley AI Exchange', `Resident-owned. ${financing} At 10% demand ${monthly(exchange(s, c, 10))}.`);
  } else if (c.compute === 'lease') {
    add('compute', 'Cedar Cloud Exchange', 'Guaranteed rent. The operator carries the debt and keeps the profits.');
  }
  if (c.contract) {
    add('contract', c.contract === 'fixed' ? 'Fixed campus rent' : 'Campus sales share',
      `${monthly(campus(s, c.contract, index))} replaces ${monthly(campusBase(s))} under the original terms.`);
  }
  if (c.utility) add('utility', 'Public power', s.flags.solarCoopMature
    ? 'Solar sales earn $150k/mo in the main budget. Lower operating costs for rebates and local racks.'
    : `Grid work costs $60k/mo in the main budget.${c.gridEnd ? ' Sales begin ' + formatMonth(c.gridEnd) + '.' : ''}`);
  if (s.flags.farmWaterProtected) add('water', 'Farm water rights', 'Growers have priority during a drought.');
  if (c.reserveEnd) add('reserve', 'Reserve note', `$3.18M due ${formatMonth(c.reserveEnd)}. Early return pays $2.85M.`);
  if (c.hiring) add('hiring', 'Local hiring', 'Wage subsidies support local jobs, especially in a downturn.');
  if (c.relief) add('relief', 'Household rebates', 'Monthly utility credits lift household spending.');
  if (c.oversightEnd) add('oversight', 'County oversight', `Capital projects frozen through ${formatMonth(c.oversightEnd)}.`);
  const warning = s.outlook?.event;
  const future = warning && s.month < warning.start && shocks[warning.kind];
  const market = `Compute demand · ${index}%`;
  let summary = '100% is normal. Both local rack revenue and campus sales shares move with demand.';
  if (future) {
    const next = marketIndex({ ...s, month: warning.start }, warning);
    const exposure = c.compute === 'coop' ? ` Exchange estimate ${monthly(exchange({ ...s, month: warning.start }, c, next))}.` : '';
    summary = `Forecast for ${formatMonth(warning.start)} is ${next}% of normal.${exposure}`;
  } else if (c.compute === 'lease') summary = 'The private operator pays fixed rent even when demand collapses.';
  else if (c.compute === 'coop' && rows.compute < 0) summary = 'Sales do not cover costs. The town is paying the difference out of reserves.';
  if (c.defaulted) summary = 'The town has exhausted its credit. Restructure the debt or restore funds above −$25M.';
  return {
    market, summary, holdings, history: c.history, net: civicCashflow(s), defaulted: c.defaulted,
    index, outlookNote: marketNote(s, c, warning),
  };
}
