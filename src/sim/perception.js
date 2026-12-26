// These are the opinions of the people the mayor actually knows. A vacancy
// has no vote, and whoever moves in next brings their own expectations.
import { applyForceDeltas, clamp, formatMonth, recordImpactEntry } from './state.js';
import { applyResidentHooks } from './residents.js';
import { activeEvent, eventProfile } from './outlook.js';

const ISSUES = {
  jobs: { name: 'Jobs', watchers: ['dale', 'jaylen'] },
  energyWater: { name: 'Environment', watchers: ['tessa', 'rosa'] },
  wealthSpread: { name: 'Wealth', watchers: ['mei', 'jaylen'] },
  localOwnership: { name: 'Local ownership', watchers: ['priya', 'dale'] },
  treasury: { name: 'Funds', watchers: ['rosa', 'mei'] },
};

// Each person weighs two different parts of the same town. The first is
// the one they follow most closely. The second can change their mind.
const VOICES = {
  dale: {
    priority: 'Steady work', interests: ['jobs', 'wealthSpread'],
    good: 'With this much work around, I can plan past Friday.',
    wary: 'I can cover this week. I want to know who’s hiring next month.',
    bad: 'I see the same people applying for fewer and fewer shifts.',
    struggling: 'That jobs number looks different when you’re the one waiting for a shift.',
  },
  rosa: {
    priority: 'Clinic funding', interests: ['treasury', 'energyWater'],
    good: 'With money set aside, the clinic can plan for full shifts.',
    wary: 'One bad month could still cost us a shift at the clinic.',
    bad: 'When town hall borrows to pay the bills, I worry about my patients.',
    struggling: 'I’ll feel better about the budget once the clinic has enough hands.',
  },
  tessa: {
    priority: 'River water', interests: ['energyWater', 'wealthSpread'],
    good: 'If the river holds like this, I can plant another row.',
    wary: 'I check the waterline before I order seed.',
    bad: 'A bigger paycheck won’t keep a dry field alive.',
    struggling: 'One good month can’t bring back a lost harvest.',
  },
  jaylen: {
    priority: 'A future here', interests: ['wealthSpread', 'jobs'],
    good: 'I can see a way to afford a place of my own here.',
    wary: 'I’d stay if I knew my first paycheck would cover rent.',
    bad: 'When even two incomes feel tight, how do you start out here?',
    struggling: 'I’m doing the math on rent before I decide whether to stay.',
  },
  mei: {
    priority: 'Main Street trade', interests: ['wealthSpread', 'treasury'],
    good: 'People have a little extra to spend at the counter again.',
    wary: 'I watch what families have left after the bills come in.',
    bad: 'Every rise in the cost of living empties another table.',
    struggling: 'I still have to cover the rent on this place, even on slow days.',
  },
  priya: {
    priority: 'A local stake', interests: ['localOwnership', 'jobs'],
    good: 'We have a real say in where the money from these machines goes.',
    wary: 'I want to see who gets a share of the next contract.',
    bad: 'We can run the equipment. Why does somebody else own so much of it?',
    struggling: 'I need a job I can count on before I buy into another big idea.',
  },
};

// Short-lived, personal reactions. The durable effects come from the
// resident's own situation, the changing town and the mayor's record.
const REACTIONS = {
  accept_as_is: {
    dale: [14, 'Somebody has to haul all that steel up the ridge.'],
    priya: [11, 'The new campus needs people who know their way around servers.'],
    tessa: [-18, 'Keystone gets river water. How much is left for my fields?'],
  },
  demand_terms: {
    tessa: [10, 'I’m glad somebody asked about the pumps before signing.'],
    dale: [-8, 'I can’t pay a mechanic with a job that’s still in talks.'],
  },
  reject: {
    dale: [-13, 'I was counting on the work up on the ridge.'],
    tessa: [12, 'At least we won’t be competing with that campus for water.'],
  },
  buyCoop: {
    priya: [16, 'Now we get to decide who gets time on the servers.'],
    rosa: [-11, 'If those racks sit empty, does the clinic take the cut?'],
  },
  leaseCompute: {
    priya: [-12, 'The operator gets the upside if orders take off.'],
    rosa: [12, 'A check we can count on is worth something at the clinic.'],
  },
  sellCoop: {
    priya: [-15, 'We had a seat at that table. Now we’ve sold it.'],
    rosa: [9, 'At least the clinic won’t have to cover losses on the servers.'],
  },
  fixedRent: {
    mei: [9, 'A steady payment helps keep the street lights on.'],
    priya: [-8, 'Even a record year won’t bring the town another dollar.'],
  },
  revenueShare: {
    priya: [11, 'If orders double, some of that growth comes home.'],
    rosa: [-10, 'I can’t schedule clinic hours on the hope of a good quarter.'],
  },
  waterRights: {
    tessa: [17, 'I can count on irrigation water when the servers get hot.'],
  },
  publicPower: {
    tessa: [14, 'The people paying to run the pumps finally have a say in power bills.'],
    rosa: [-6, 'I’ll feel better once the new utility pays its own bills.'],
  },
  invest: {
    rosa: [-9, 'What happens if we need that cash before the investment pays out?'],
    priya: [8, 'I’d rather earn a return on money we can spare.'],
  },
  redeem: { rosa: [7, 'At least we can get at the money in an emergency again.'] },
  localHiring: {
    dale: [14, 'For once the first call for a job goes to somebody in the valley.'],
    jaylen: [11, 'Maybe my first job can be close to home.'],
  },
  openHiring: {
    dale: [-12, 'Now I’m bidding against crews from three counties away.'],
    priya: [8, 'Some specialist jobs take months to fill from the valley alone.'],
  },
  relief: {
    mei: [13, 'A rebate can mean a family comes in for lunch again.'],
    jaylen: [11, 'A smaller bill leaves room for rent.'],
    rosa: [-6, 'I hope we’ve budgeted for next month’s rebates too.'],
  },
  endRelief: {
    mei: [-11, 'I’ll feel the end of those rebates at the counter.'],
    jaylen: [-9, 'I’d already counted that rebate toward rent.'],
  },
  restructure: {
    rosa: [-14, 'I’ll be checking every line of the new clinic budget.'],
    mei: [-10, 'Which town contracts will still pay on time?'],
  },
};

const TERM = 6;
// Score the same readings a resident sees. A displayed 64.0 should clear
// a target of 64 even when the force is internally stored as 63.998.
const value = (s, id) => id === 'treasury' ? +s.treasury.toFixed(2) : +s.forces[id].toFixed(1);
const display = (id, n) => id === 'treasury'
  ? (n < 0 ? '−' : '') + '$' + Number(Math.abs(n).toFixed(2)) + 'M'
  : String(+n.toFixed(1));
const metric = (s, id) => ISSUES[id].name + ' ' + display(id, value(s, id));
const present = s => (s.residents || []).filter(r => r.status !== 'left' && VOICES[r.id]);
const identity = r => [r.id, r.replacedCount || 0, r.name].join('/');
const mean = (s, votes) => votes.length ? Math.round(votes.reduce((t, v) => t + v.support, 0) / votes.length)
  : Math.round(s.forces.trust);

// A job score of 50, a small cash buffer and 25% local ownership each
// sit near the middle of the corresponding resident's expectations.
function sentiment(s, id) {
  const n = value(s, id);
  if (id === 'treasury') return clamp((n - 4) * 2.5, -45, 30);
  return clamp(n - (id === 'localOwnership' ? 25 : id === 'energyWater' ? 60 : 50), -45, 45);
}

function surroundings(s, r) {
  const profile = VOICES[r.id];
  const [primary, second] = profile.interests;
  const feeling = sentiment(s, primary);
  const condition = r.status === 'struggling' ? -20 : r.status === 'thriving' ? 13 : 0;
  const score = 52 + feeling * 0.65 + sentiment(s, second) * 0.28 + condition;
  const reason = condition < 0 ? profile.struggling : profile[feeling < -8 ? 'bad' : feeling > 12 ? 'good' : 'wary'];
  return { score, reason, evidence: metric(s, primary) };
}

export function ensurePerception(s) {
  const p = s.perception ??= { voices: {}, promises: [], month: s.month, change: 0, trustEffect: 0 };
  const residents = present(s);
  for (const r of residents) {
    if (p.voices[r.id]?.person === identity(r)) continue;
    p.voices[r.id] = {
      person: identity(r), support: Math.round(clamp(surroundings(s, r).score)),
      change: 0, memories: [],
    };
  }
  for (const id of Object.keys(p.voices)) {
    if (!residents.some(r => r.id === id)) delete p.voices[id];
  }
  p.support = mean(s, Object.values(p.voices));
  return p;
}

function reaction(r, { id, deltas, source }) {
  const known = REACTIONS[id === 'buyOut' ? 'buyCoop' : id]?.[r.id];
  if (known) return known;
  if (!deltas || source === 'outlook') return null;
  // Any decision in the deck can matter, even without a scripted line.
  const profile = VOICES[r.id];
  const [key] = profile.interests;
  const impact = deltas[key];
  if (!impact || Math.abs(impact) < 2) return null;
  return [clamp(impact * 1.5, -12, 12), profile[impact > 0 ? 'good' : 'bad']];
}

export function recordDecision(s, decision) {
  const p = ensurePerception(s);
  for (const r of present(s)) {
    const response = reaction(r, decision);
    if (!response) continue;
    const memories = p.voices[r.id].memories;
    const [points, reason] = response;
    memories.unshift({ month: s.month, points, reason, evidence: decision.label + ' · ' + formatMonth(s.month) });
    memories.length = Math.min(memories.length, 3);
  }
}

// Outside events become personal once they actually reach town. A warning
// alone should never make a resident report a drought or a job loss.
function experience(s, r) {
  const event = activeEvent(s);
  if (!event) return null;
  const response = event.response;
  const buffered = s.flags.landTrust || s.flags.childcareCommons;
  let view;
  switch (event.kind) {
    case 'breakthrough':
      if (r.id === 'dale') view = response === 'learn'
        ? [12, 'I can afford the evening class if the town covers lost hours.']
        : [-11, 'Every job listing wants experience with the new tools. Who trains me?'];
      if (r.id === 'jaylen') view = response === 'learn'
        ? [12, 'The evening workshop gives me a real shot at a first job in town.']
        : [-11, 'The software I learned last semester is already old. Who shows us what’s next?'];
      if (r.id === 'mei') view = [7, 'I can get the orders sorted before I open up.'];
      break;
    case 'compute':
      if (r.id === 'priya') view = s.civic?.compute === 'coop' || s.flags.coopCompute
        ? [-14, 'Our co-op gets less for every hour it sells. The cooling bill hasn’t gone away.']
        : [7, 'It costs a fraction of what it did to run a project.'];
      if (r.id === 'mei') view = response === 'broker'
        ? [-8, 'All the best deals went to the big buyers.']
        : [9, 'I can finally afford the same tools the chains use.'];
      break;
    case 'recession':
      if (r.id === 'mei') view = [-14, 'The lunch crowd gets smaller each time the factory cuts shifts.'];
      if (r.id === 'dale') view = response === 'work'
        ? [9, 'The repair crew is still hiring while the factories cut shifts.']
        : [-12, 'There’s less freight coming through every week.'];
      break;
    case 'migration':
      if (r.id === 'jaylen') view = buffered || response === 'convert'
        ? [9, 'There’s room for new families without pushing us out.']
        : [-12, 'A family put down a deposit before I even saw the place.'];
      if (r.id === 'mei') view = [10, 'I’m getting to know a whole new set of regulars.'];
      if (r.id === 'rosa') view = [-9, 'I’ve run out of new patient forms twice this week.'];
      break;
    case 'drought':
      if (r.id === 'tessa') view = s.flags.farmWaterProtected || response === 'reuse'
        ? [12, 'There’s still water for the fields even with the river this low.']
        : [-15, 'I’m choosing which rows get water today.'];
      break;
    case 'policy':
      if (r.id === 'dale') view = response === 'contract' || response === 'stagger'
        ? [-9, 'I’m still waiting for a decent daytime shift out of this deal.']
        : [7, 'Somebody’s going to have to do that electrical work.'];
      break;
  }
  if (!view) return null;
  return { points: view[0] * (0.6 + event.severity * 0.2), reason: view[1], evidence: eventProfile(event).short };
}

function pledgeView(s, item) {
  const { id, due, target, checks, status } = item;
  const first = formatMonth(due - 1);
  const last = formatMonth(due);
  const goal = display(id, target);
  const observed = checks.map(n => display(id, n));
  const detail = status !== 'open'
    ? first + ' measured ' + observed[0] + ' and ' + last + ' measured ' + observed[1] + '.'
    : checks.length
      ? first + ' measured ' + observed[0] + '. ' + (checks[0] >= target
        ? 'Stay at ' + goal + ' or above in ' + last + '.'
        : 'The first check fell short. Final reading in ' + last + '.')
      : metric(s, id) + ' now. Reach at least ' + goal + ' in both ' + first + ' and ' + last + '.';
  return { ...item, detail, watchers: item.witnesses.map(w => w.name).join(' and ') };
}

export function availablePromises(s) {
  const p = ensurePerception(s);
  const active = p.promises.find(item => item.status === 'open');
  const residents = present(s);
  return Object.entries(ISSUES).map(([id, issue]) => {
    const witnesses = residents.filter(r => issue.watchers.includes(r.id))
      .map(r => ({ person: identity(r), name: r.name }));
    const now = value(s, id);
    const target = id === 'treasury' ? Math.min(58, Math.round(now + 2)) : Math.min(95, Math.round(now + 4));
    const label = (now >= target ? 'Keep ' : 'Raise ') + issue.name.toLowerCase() +
      (now >= target ? ' at ' : ' to ') + display(id, target) + (now >= target ? ' or more' : '');
    const item = { id, label, witnesses, month: s.month, due: s.month + TERM,
      target, status: 'open', checks: [] };
    const recent = p.promises.find(entry => entry.id === id && s.month < entry.month + 12);
    const disabled = active ? 'Current promise runs through ' + formatMonth(active.due) + '.'
      : !witnesses.length ? 'Nobody in the panel follows this issue.'
      : recent ? 'Can pledge again in ' + formatMonth(recent.month + 12) + '.' : null;
    return { ...pledgeView(s, item), disabled };
  });
}

export function makePromise(s, id) {
  const item = availablePromises(s).find(entry => entry.id === id);
  if (!item || item.disabled) return false;
  const { detail, watchers, disabled, ...pledge } = item;
  s.perception.promises.unshift(pledge);
  s.perception.promises.length = Math.min(8, s.perception.promises.length);
  return true;
}

// Two separate month ends rule out a last-minute spike and leave the player
// time to act. Promises still bind the mayor even if a witness moves away.
function gradePromise(s, p) {
  const item = p.promises[0];
  if (!item || item.status !== 'open' || s.month < item.due - 1) return [];
  item.checks.push(value(s, item.id));
  if (s.month < item.due) return [];
  const kept = item.checks.length === 2 && item.checks.every(n => n >= item.target);
  item.status = kept ? 'kept' : 'missed';
  const deltas = applyForceDeltas(s, { trust: kept ? 3 : -5 });
  recordImpactEntry(s, { m: s.month, label: 'Promise ' + item.status + ' · ' + item.label, source: 'promise', deltas });
  const r = present(s).find(r => item.witnesses.some(w => w.person === identity(r)) && r.lastEventMonth !== s.month);
  if (!r) return [];
  const headline = r.name + (kept ? ' saw the mayor deliver on ' : ' saw the mayor miss ') +
    'the ' + ISSUES[item.id].name.toLowerCase() + ' pledge of ' + display(item.id, item.target) + '.';
  const previous = r.lastEventMonth;
  const events = applyResidentHooks(s, [{ who: r.id, headline }], { month: s.month, source: 'promise' });
  // Hearing an update must not reset the hardship clock for this household.
  r.lastEventMonth = previous;
  return events;
}

function pledgeOpinion(s, item) {
  const issue = ISSUES[item.id].name.toLowerCase();
  const target = display(item.id, item.target);
  if (item.status === 'open') {
    const onTrack = value(s, item.id) >= item.target && item.checks.every(n => n >= item.target);
    return {
      points: onTrack ? 6 : item.checks.length ? -6 : 2,
      line: 'Watching the ' + issue + ' pledge of ' + target + ' through ' + formatMonth(item.due) + '.',
    };
  }
  const kept = item.status === 'kept';
  return {
    points: (kept ? 14 : -21) * (1 - (s.month - item.due) / 30),
    line: 'The mayor ' + item.status + ' the ' + issue + ' pledge of ' + target + ' in ' + formatMonth(item.due) + '.',
  };
}

function outlook(s, r, voice) {
  const living = surroundings(s, r);
  const event = experience(s, r);
  // A new promise can't erase a broken one. Show the newest commitment
  // and the last result, and let older results fade over 30 months.
  const pledges = s.perception.promises
    .filter(item => s.month < item.due + 30 && item.witnesses.some(w => w.person === voice.person))
    .map(item => pledgeOpinion(s, item));
  const reputation = clamp(pledges.reduce((sum, entry) => sum + entry.points, 0), -30, 24);
  const memory = pledges.slice(0, 2).map(entry => entry.line).join(' ');
  const decisions = voice.memories.map(m => ({ ...m, points: m.points * (1 - (s.month - m.month) / 9) }));
  const votes = decisions.reduce((sum, m) => sum + m.points, 0);
  const target = clamp(living.score + (event?.points || 0) + reputation + clamp(votes, -22, 22));
  // A direct experience this month is more salient than an older decision.
  const recent = decisions.find(m => Math.abs(m.points) >= 5);
  const lead = event || recent || living;
  return { target, reason: lead.reason, evidence: lead.evidence, memory };
}

export function advancePerception(s) {
  const previous = s.perception?.support;
  const p = ensurePerception(s);
  if (p.month >= s.month) return [];
  const before = s.forces.trust;
  const events = gradePromise(s, p);
  p.month = s.month;
  for (const r of present(s)) {
    const voice = p.voices[r.id];
    voice.memories = voice.memories.filter(m => s.month - m.month < 9);
    const { target } = outlook(s, r, voice);
    // Strong impressions register over several months, not at the click.
    const old = voice.support;
    voice.support = +(old + (target - old) * 0.28).toFixed(2);
    voice.change = Math.round(voice.support) - Math.round(old);
  }
  const votes = Object.values(p.voices);
  p.support = mean(s, votes);
  p.change = p.support - (previous ?? p.support);
  // A divided sample has no net pull. Small samples carry less weight.
  const swing = p.support - clamp(p.support, 42, 62);
  s.forces.trust = clamp(s.forces.trust + clamp(swing * 0.006, -0.14, 0.14) * (votes.length / 6));
  p.trustEffect = +(s.forces.trust - before).toFixed(2);
  return events;
}

export function describePerception(s) {
  const p = ensurePerception(s);
  const residents = present(s).map(r => {
    const voice = p.voices[r.id];
    const { reason, evidence, memory } = outlook(s, r, voice);
    return {
      id: r.id, name: r.name, job: r.job, priority: VOICES[r.id].priority,
      support: Math.round(voice.support), change: voice.change, reason, evidence, memory,
    };
  });
  return {
    residents, support: p.support, change: p.change, trustEffect: p.trustEffect,
    promises: p.promises.map(item => pledgeView(s, item)),
  };
}
