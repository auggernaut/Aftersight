import { FORCES } from '../data/outsideForces.js';
import { hash2 } from './rng.js';
import { BORROWING_LIMIT, applyForceDeltas, clamp, recordImpactEntry, TREASURY_MIN, TREASURY_MAX } from './state.js';

const kinds = Object.keys(FORCES);
const round = n => +n.toFixed(2);

export function activeEvent(state) {
  const event = state?.outlook?.event;
  return event && state.month >= event.start && state.month < event.end ? event : null;
}

// Draw without replacement. The outside world never reads the card RNG or the
// mayor's choices, so replaying a seed gives comparable conditions.
function issueWarning(s) {
  const o = s.outlook;
  const n = ++o.sequence;
  const roll = stream => hash2(s.seed, n, stream);
  if (!o.remaining.length) o.remaining = [...kinds];
  const pool = o.remaining.filter(kind => kind !== o.history[0]?.kind);
  const kind = pool[Math.floor(roll(701) * pool.length)];
  o.remaining.splice(o.remaining.indexOf(kind), 1);
  const start = s.month + 3;
  const cycle = Math.floor((n - 1) / kinds.length);
  o.event = {
    ...(kind === 'policy' && cycle % 2 ? { standard: true } : {}),
    id: 'world-' + n, kind, start, end: start + 5 + Math.floor(roll(707) * 4),
    severity: 1 + Math.floor(roll(709) * 3), response: null, cost: 0, totals: {},
  };
}

export function eventProfile(event) {
  const profile = FORCES[event?.kind];
  return event?.standard ? profile.standard : profile || null;
}

// Re-evaluate exposure every month. A wetland restored mid-drought still helps.
function monthly(base, severity, option) {
  const effects = { ...base };
  for (const [key, delta] of Object.entries(option?.change || {})) {
    effects[key] = (effects[key] || 0) + delta;
  }
  const scale = [0, 0.6, 1, 1.35][severity];
  for (const key in effects) {
    effects[key] = (key === 'population' ? Math.round : round)(effects[key] * scale);
  }
  return effects;
}

// Town Hall prices a replacement campus agreement separately. Retire the
// original equity exposure in previews, monthly settlement and past reports.
function localExposure(s, event, profile) {
  const contract = event.kind === 'compute' && s.civic?.contract;
  const local = profile.local(contract ? { ...s.flags, equityRevenueActive: false } : s.flags);
  if (event.kind === 'compute' && local.effects.treasury > 0 && (contract === 'share' || s.civic?.compute === 'coop')) {
    local.why = 'Small businesses save on software, but wholesale buyers pay less for server time.';
  }
  return local;
}

export function eventEffects(s, withResponse = true) {
  const event = activeEvent(s);
  if (!event) return {};
  const profile = eventProfile(event);
  return monthly(localExposure(s, event, profile).effects, event.severity,
    withResponse && profile.options.find(opt => opt.id === event.response));
}

export function describeEvent(s) {
  const event = s.outlook?.event;
  if (!event) return null;
  const profile = eventProfile(event);
  const { effects, why } = localExposure(s, event, profile);
  const options = profile.options.map(option => ({
    ...option, effects: monthly(effects, event.severity, option),
  }));
  const choice = options.find(opt => opt.id === event.response);
  return {
    ...profile, ...event, why, options, choice, effects: choice?.effects || monthly(effects, event.severity),
    remaining: event.end - Math.max(s.month + 1, event.start),
  };
}

export function respond(s, id, optionId) {
  const report = describeEvent(s);
  if (!report || report.id !== id || report.response || report.remaining <= 0) return false;
  const option = report.options.find(opt => opt.id === optionId);
  if (!option || !canPay(s, option)) return false;
  if (option.cost) {
    const deltas = applyForceDeltas(s, { treasury: -option.cost });
    recordImpactEntry(s, { m: s.month, source: 'external', label: option.label, deltas });
  }
  Object.assign(s.outlook.event, {
    response: option.id, responseMonth: s.month, cost: option.cost,
    baseline: { ...s.outlook.event.totals },
  });
  return true;
}

export function canPay(s, option) {
  return !option.cost || round(s.treasury - option.cost) >= BORROWING_LIMIT;
}

function accumulate(totals, applied) {
  for (const [key, value] of Object.entries(applied)) {
    totals[key] = round((totals[key] || 0) + value);
  }
}

// Price direct effects against the town at the start of each month. This
// lets the report isolate the response without inventing an alternate history.
function applyMonthly(s, { treasury, ...effects }) {
  if (effects.population) effects.population = clamp(s.population + effects.population, 4800, 38000) - s.population;
  return applyForceDeltas(s, effects);
}

export function advanceOutlook(s) {
  const o = s.outlook;
  if (o.event && s.month >= o.event.end) {
    const event = o.event;
    recordImpactEntry(s, { m: s.month, source: 'external', label: eventProfile(event).title, deltas: event.totals });
    o.history.unshift(event);
    if (o.history.length > 8) o.history.pop();
    o.event = null;
    o.nextWarning = s.month + 3 + Math.floor(hash2(s.seed, o.sequence, 719) * 4);
  }
  if (!o.event && s.month >= o.nextWarning) issueWarning(s);
  const event = activeEvent(s);
  if (!event) return;
  // Cash is settled once by the municipal budget, alongside debt service.
  if (event.baseline) {
    const snapshot = { forces: { ...s.forces }, population: s.population };
    accumulate(event.baseline, applyMonthly(snapshot, eventEffects(s, false)));
  }
  accumulate(event.totals, applyMonthly(s, eventEffects(s)));
}

// Keep reported direct cash effects honest even at either reserve limit.
export function recordEventCash(s, before, external) {
  const event = activeEvent(s);
  if (!event) return;
  const net = before + s.monthlyNet - external;
  const without = clamp(round(net), TREASURY_MIN, TREASURY_MAX);
  accumulate(event.totals, { treasury: s.treasury - without });
  if (event.baseline) {
    const baseline = clamp(round(net + eventEffects(s, false).treasury), TREASURY_MIN, TREASURY_MAX);
    accumulate(event.baseline, { treasury: baseline - without });
  }
}
