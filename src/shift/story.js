import { createRng } from '../sim/rng.js';

// A career is seven working days, years apart. Roll outside events once, so a
// different line on the severance form still puts you through the same decade.
const years = [2026, 2027, 2028, 2030, 2032, 2034, 2036];
const roles = {
  indie: 'Owner-driver',
  equity: 'Fleet partner',
  coop: 'Co-op member',
  community: 'Clinic courier',
};
const has = (s, id) => s.decisions.includes(id);
const hits = s => s.results.filter(r => r.hit).length;
const clamp = (n, max) => Math.max(0, Math.min(max, n));
const count = n => Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;

export function newCareer(seed = 202603) {
  const roll = createRng(seed);
  return {
    seed, index: 0, cash: 650, trust: 40, path: null, role: 'Delivery driver',
    decisions: [], results: [],
    world: { crash: roll() < .5, recession: roll() < .5, open: roll() < .5 },
  };
}

function vans(s) {
  const i = s.index;
  if (!i) return 0;
  // The company sends its fleet back to the depot when the grid goes down.
  // Only independently powered vehicles and the clinic's reserve can run.
  if (i === 3) {
    return (has(s, 'battery') ? 2 : has(s, 'relay') ? 1 : 0) + (s.path === 'community' ? 1 : 0);
  }
  const base = {
    indie: i >= 4 ? 1 : 0,
    equity: i >= 4 ? 3 : 2,
    coop: hits(s) >= 2 ? 2 : 1,
    community: s.trust >= 65 ? 2 : 1,
  };
  let n = base[s.path] + Number(has(s, 'retrofit'));
  if (i === 5 && !s.world.open && !has(s, 'workshop')) n--;
  if (i === 6 && (has(s, 'workshop') || has(s, 'sponsor'))) n++;
  return clamp(n, 3);
}

function dispatch(s) {
  const { crash, recession, open } = s.world;
  switch (s.index) {
    case 0:
      return [
        'Last call at the depot', 'Driverless vans take over at midnight',
        'Dale', 'We’ve got one shift left on payroll. I’m keeping the coffee hot until your van comes home.',
      ];
    case 1:
      return {
        indie: ['Your name on the door', 'Your first solo route opens on Main Street',
          'Mei', 'I crossed out the depot number on my order pad. You’re the first call now. Please pick up.'],
        equity: ['Riding shotgun', 'Two driverless vans report to you',
          'Priya', 'The route computer still thinks the stairs behind the diner are a road. Take the tricky jobs yourself.'],
        coop: ['The keys go round', 'Drivers take over the old freight shed',
          'Dale', 'Every member signed for that first van. Two shifts on target and the bank will finance another one.'],
        community: ['House calls', 'The clinic starts a neighborhood service',
          'Rosa', 'Some people on this list live alone. You might be the only person they see all day.'],
      }[s.path];
    case 2:
      return [
        'The price of a mile',
        crash ? 'Cheap AI cuts delivery rates in half' : 'The ridge runs out of compute. Freight rates jump',
        'Priya',
        crash
          ? 'A machine can quote a run for pennies. The clinic has a fixed contract. The rest of us take a cut.'
          : 'Everyone wants a van before the next price hike. Even the bakery has a bidding war on its hands.',
      ];
    case 3:
      return [
        'When the lights go out', 'Substation down. The clinic is on reserve power',
        'Rosa', has(s, 'battery') ? 'Your two battery vans just came online. We need every pack you can move.'
          : has(s, 'relay') ? 'That spare van you lent us is charged. Let’s get the clinic through the night.'
            : 'The fleet went quiet all at once. I can hear the clocks ticking in the waiting room.',
      ];
    case 4:
      return [
        'A place to stay', recession ? 'Rail layoffs spread to Main Street' : 'New families fill every rental on Birch Lane',
        s.jaylenHome ? 'Jaylen' : 'Mei',
        !s.jaylenHome ? 'Jaylen left for Millhaven. We took his bike off the hook this morning. The shop feels enormous.'
          : has(s, 'cottage') ? 'I moved into the cottage. The front room is so bright I can fix bikes without a work lamp.'
            : recession ? 'My dad got the pink slip. We’re pooling what we’ve got until the shops start hiring again.'
              : 'There’s a moving truck at every other house. Half the kids need a bike for school by Monday.',
      ];
    case 5:
      return [
        'Machines on the loose',
        open ? 'Open robot designs turn garages into factories' : 'A shortage of axles grounds vans across the valley',
        has(s, 'workshop') ? (s.jaylenHome ? 'Jaylen' : 'Dale') : 'Tessa',
        has(s, 'workshop')
          ? open ? 'We printed a steering rack, a peach sorter and a trumpet before lunch. We’re taking orders.'
            : 'We cut our own gears in the shed. All our wheels are still turning.'
          : open ? 'My picking robot built a smaller one. I keep finding perfect little baskets of peaches on the porch.'
            : 'Nobody’s got a spare axle this side of Fairview. We’ll have to make do with a smaller crew.',
      ];
    case 6:
      return [
        'Star Night', 'The valley’s first night under the new telescope',
        s.jaylenHome ? 'Jaylen' : 'Dale',
        s.jaylenHome ? 'Remember my old bike? Its chain turns the dome now. Get us set up and I’ll show you Saturn.'
          : 'Jaylen sent the plans from Millhaven. We’ve got one clear night to pull this off.',
      ];
  }
}

export function chapter(s) {
  // A settlement can affect next year's fleet. Preserve the original target
  // and briefing if the player reloads while considering the offers.
  if (s.results[s.index]) return s.results[s.index].mission;
  const i = s.index;
  const fleet = vans(s);
  const [title, headline, speaker, line] = dispatch(s);
  // Contract volume follows local demand. Adding vans never moves the
  // finish line away from a player who invested in the fleet.
  const { crash, recession, open } = s.world;
  const goal = [3, 5, crash ? 7 : 6, 7, recession ? 8 : 10, open ? 10 : 8, 10][i];
  const bonus = [300, 350, 450, 600, 500, 600, 800][i] + (has(s, 'studio') ? 250 : 0);
  return {
    year: years[i], title, headline, speaker, line, fleet, bonus,
    mode: ['delivery', 'rush', 'delivery', 'blackout', 'rush', 'delivery', 'festival'][i],
    weather: ['clear', 'dusk', 'rain', 'night', 'clear', 'dusk', 'night'][i],
    speed: (100 + (has(s, 'motor') ? 12 : 0) + (s.path === 'indie' ? 3 : 0)) / 100,
    seconds: [100, 105, 105, 115, 110, 115, 120][i] + (has(s, 'apprentice') && s.jaylenHome !== false ? 10 : 0),
    goal, stretch: Math.max(goal + 3, (i === 0 ? 7 : 8) + fleet * 3), stretchBonus: 450,
    manualRequired: i === 3 || i === 6,
  };
}

// Net receipts outside the route itself. The economics are per featured shift,
// not a salary accumulated across the time jump. A bad year can put you in debt.
function accounts(s, stats) {
  const { index: i, path, world: w } = s;
  const rows = [];
  const add = (label, amount) => { if (amount) rows.push({ label, amount }); };
  if (i) add('Van and living costs', -400);
  if (path === 'indie') add('Direct bookings', stats.manual * 55);
  if (path === 'equity') add('Share dividend', stats.auto * 65);
  if (path === 'coop') add('Member dividend', stats.delivered * 30);
  if (path === 'community') add('Clinic retainer', 210);
  if (i === 2 && path !== 'community') {
    const swing = { indie: 450, equity: 820, coop: 280 }[path];
    add(w.crash ? 'Rate collapse' : 'Peak rates', w.crash ? -swing : swing);
  }
  if (i === 4) {
    if (w.recession) add('Recession', path === 'equity' ? -680 : path === 'community' ? 0 : -300);
    else add('Moving contracts', path === 'indie' ? 600 : 250);
  }
  if (i === 5) {
    if (has(s, 'workshop')) add('Repair orders', w.open ? 340 : 1050);
    if (has(s, 'stock')) add(w.open ? 'Robot shares rise' : 'Robot shares slide', w.open ? 1700 : -500);
  }
  if (i === 6 && has(s, 'tickets')) add('Ticket sales', stats.delivered * 120);
  add('Repairs', -Math.min(250, stats.crashes * 25));
  return rows;
}

function response(s, hit) {
  switch (s.index) {
    case 0:
      return [hit ? 'One last punch of the clock' : 'The gate closes anyway', 'Dale',
        'They want our badges back. There’s a form on your windshield. What are you going to do tomorrow?'];
    case 1:
      return [hit ? 'Booked solid' : 'A queue down the block', 'Jaylen',
        hit ? 'I timed your route on my bike. I know a shortcut. Ever take an apprentice?'
          : 'I watched the queue build up. I could sort the loads after school if you’ve got a spot.'];
    case 2:
      return [hit ? 'The shelves are clear' : 'Orders still on the shelf', 'Rosa',
        'The lights dim every time the servers spin up. I’m buying flashlights for the clinic. What’s your plan?'];
    case 3:
      return [hit ? 'The clinic stays open' : 'Patients go downriver', 'Rosa',
        hit ? 'The fridge is humming again. Jaylen’s family just lost their lease, though. Can we keep them here?'
          : 'We moved the night shift to Fairview. Now Jaylen’s family has to move too. Can you help?'];
    case 4:
      return [hit ? 'A second wind' : 'Main Street slows down', s.jaylenHome ? 'Jaylen' : 'Dale',
        'The old freight shed is up for sale. There’s room for a machine shop and a stage if we shift the benches.'];
    case 5:
      return [hit ? 'A night off at last' : 'A late start', 'Mei',
        'We’re opening the observatory. I’ve got pies for half the valley. How are we paying for Star Night?'];
    case 6:
      return [hit ? 'First light' : 'A smaller crowd', 'Mei',
        hit ? 'They’ve had to bring out more tables. Come sit with us. We can take it from here.'
          : 'We saved you a slice. There’s still time to see the sky from the roof.'];
  }
}

export function settle(s, run = {}) {
  if (s.results[s.index]) return s.results[s.index];
  const mission = chapter(s);
  const stats = {};
  for (const k of ['manual', 'auto', 'missed', 'combo', 'crashes', 'pay']) stats[k] = count(run[k]);
  stats.delivered = count(run.delivered ?? stats.manual + stats.auto);
  stats.favor = ['done', 'missed'].includes(run.favor) ? run.favor : null;
  stats.favorLine = stats.favor ? run.favorLine || '' : '';
  stats.favorTrust = stats.favor === 'done' ? 8 : stats.favor === 'missed' ? -3 : 0;
  const hit = stats.delivered >= mission.goal && (!mission.manualRequired || stats.manual > 0);
  const mastered = hit && stats.delivered >= mission.stretch;
  const bonus = hit ? mission.bonus + (mastered ? mission.stretchBonus : 0) : 0;
  const breakdown = accounts(s, stats);
  const overhead = breakdown.reduce((sum, row) => sum + row.amount, 0);
  const delta = stats.pay + bonus + overhead;
  const before = s.trust;
  const goodwill = hit ? 3 + Math.min(stats.combo, 3) : -5;
  const late = Math.min(5, stats.missed);
  const bumps = Math.min(4, Math.floor(stats.crashes / 2));
  const clinic = s.index === 3 ? (hit ? 6 : -6) : 0;
  s.trust = clamp(before + goodwill + stats.favorTrust + clinic - late - bumps, 100);
  s.cash += delta;
  const [title, speaker, line] = response(s, hit);
  const result = {
    ...stats, mission, title, speaker, line, year: mission.year, latePenalty: late, bumpPenalty: bumps,
    goal: mission.goal, hit, mastered, bonus, overhead, breakdown, delta, trustDelta: s.trust - before,
  };
  s.results.push(result);
  return result;
}

// Offer IDs double as the career's persistent memory. A negative price is
// money received now. Every decision has a way forward even in debt.
export function choices(s) {
  if (!s.results[s.index] || s.index === 6) return [];
  const menu = [];
  function offer(id, title, detail, price, tag, trust = 0) {
    menu.push({ id, title, detail, price, tag, trust,
      disabled: price > 0 && s.cash < price ? 'Short by $' + (price - s.cash).toLocaleString('en-US') : null });
  }
  switch (s.index) {
    case 0:
      offer('indie', 'Take severance', 'Start your own firm. Drive 3% faster and earn $55 extra per hand delivery. First free van in 2032.', -1800, 'Owner-driver');
      offer('equity', 'Take company shares', 'Dispatch two vans. Earn $65 per automated drop. A price crash hits your shares hardest.', 0, 'Fleet partner');
      offer('coop', 'Join Dale’s co-op', 'Share one van and earn $30 per drop. Two shifts on target unlock a second van.', 0, 'Worker-owned');
      offer('community', 'Drive for Rosa', 'Earn a steady $210 per shift. One van, two at 65 trust. Keep a spare for outages.', 0, 'Clinic contract', 8);
      break;
    case 1:
      offer('apprentice', 'Give Jaylen the keys', 'He sorts loads for 10 extra seconds every shift while he lives here. His wages help with rent.', 650, '+10 seconds', 6);
      offer('retrofit', 'Convert an old van', 'Run one more autonomous route whenever the grid is on. Three vans maximum.', 1400, '+1 van');
      offer('motor', 'Trade in the spare seats', 'Dale fits a stronger motor for free. You give up the apprentice seat.', 0, '+12% speed');
      break;
    case 2:
      offer('battery', 'Buy backup batteries', 'Keep two dispatch vans on the road during a blackout.', 1800, '2 reserve vans');
      offer('relay', 'Lend a van to the clinic', 'Rosa can send one charged van if the power goes out.', 400, '1 reserve van', 4);
      offer('lease', 'Rent out the chargers', 'Take a guaranteed payment. Only clinic couriers keep a van in a blackout.', -450, 'Cash now');
      break;
    case 3:
      offer('cottage', 'Back a housing trust', 'Secure Jaylen’s family a permanent home near the clinic.', 1950, '+12 trust', 12);
      offer('pool', 'Ask neighbors to pitch in', 'The family can stay with 55 trust or an apprentice wage. Otherwise they leave.', 0,
        s.trust >= 55 || has(s, 'apprentice') ? 'They can stay' : 'They move');
      offer('sale', 'Sell your spare lot', 'Take an outside bid. Jaylen’s family moves to Millhaven and you lose any loading help.', -1300, '−10 trust', -10);
      break;
    case 4:
      offer('workshop', 'Reopen the freight shed', 'Insulate your fleet against shortages. Sell parts in 2034 and build a van for Star Night.', 1900, 'Local repairs', 6);
      offer('stock', 'Buy robot shares', 'Gain $1,700 if open designs catch on. A parts shortage costs another $500.', 650, 'Market risk');
      offer('studio', 'Host a makers’ club', 'Neighbors turn the empty shed into a music hall. Sponsors add $250 to each remaining target bonus.', 0, '+$250 bonuses', 3);
      break;
    case 5:
      offer('free', 'Open the gates', 'Cover the cost of free admission. Everyone gets a turn at the telescope.', 2600, '+15 trust', 15);
      offer('tickets', 'Sell night passes', 'Earn $120 per final drop. Some families will have to watch from home.', 0, '−5 trust', -5);
      offer('sponsor', 'Hand the keys to a sponsor', 'Get a cash advance and a van, up to three. The company keeps the dome.', -1250, '−12 trust', -12);
      break;
  }
  return menu;
}

export function choose(s, id) {
  const item = choices(s).find(o => o.id === id);
  if (!item || item.disabled) return false;
  if (s.index === 0) {
    s.path = id;
    s.role = roles[id];
  }
  if (s.index === 3) {
    s.jaylenHome = id === 'cottage' || (id === 'pool' && (s.trust >= 55 || has(s, 'apprentice')));
  }
  s.cash -= item.price;
  s.trust = clamp(s.trust + item.trust, 100);
  s.decisions.push(id);
  s.index++;
  return true;
}

export function ending(s) {
  if (!s.results[6]) return null;
  const festival = s.results[6].hit;
  const clinic = s.results[3].hit;
  const together = s.trust >= 65 && s.jaylenHome;
  const secure = s.cash >= 5000;
  const automated = s.results.slice(-3).reduce((net, r) => net + r.auto - r.manual, 0) > 0;
  let title;
  if (s.cash < 0) title = 'The last van for sale';
  else if (hits(s) < 3) title = 'The long way home';
  else if (!s.jaylenHome) title = secure ? 'A fortune and an empty seat' : 'Two towns apart';
  else if (!together) title = 'The long road back';
  else if (!festival) title = 'Next year, same sky';
  else if (!clinic) title = 'A valley rebuilding';
  else if (has(s, 'free')) title = {
    indie: 'From one van to the stars',
    equity: 'A dividend in starlight',
    coop: 'Saturn for everyone',
    community: 'The best night shift',
  }[s.path];
  else if (has(s, 'sponsor')) title = 'A company constellation';
  else title = 'A seat under the stars';
  const speaker = s.jaylenHome ? 'Jaylen' : 'Dale';
  const line = !s.jaylenHome ? 'Jaylen called from Millhaven. He can see the dome from there. Funny how close it looks.'
    : !festival ? 'I brought binoculars. Two milk crates on the roof and we’ve got the best seats in town.'
      : has(s, 'apprentice') ? 'You taught me to drive. Tonight I get to teach you how to steer a telescope.'
        : 'See that dot next to Saturn? That’s Titan. Incredible what we can do with a few spare hours.';
  const personal = s.cash < 0 ? 'You put your van in the classifieds. Dale offers you a spot on his next route.' : {
    indie: automated
      ? 'Your company runs itself most days. You’ve started taking Mondays off to build a boat.'
      : 'You still drive your own route. These days your name is on every door in the yard.',
    equity: automated
      ? 'The vans pay you while you sleep. You spend your old morning shift taking sailing lessons on the lake.'
      : 'The company stopped hiring drivers. You kept your shares and the last route with a human at the wheel.',
    coop: automated
      ? 'Dale calls it the two-day workweek. The vans earn enough to keep everyone on full pay.'
      : 'You and Dale own a slice of every run. On Fridays you vote on what to build next.',
    community: automated
      ? 'The clinic pays you to make house calls. Now you can stay for tea while a van takes the next run.'
      : 'Your lab runs keep the clinic going. Rosa has added your name to the sign on the door.',
  }[s.path];
  const lights = clinic ? 'The clinic still takes night calls.' : 'Night patients still travel to Fairview.';
  const sky = has(s, 'free') ? 'The dome belongs to everyone.' : has(s, 'sponsor')
    ? 'The sponsor reserves the dome for members.' : 'Tickets fund the dome, and some neighbors watch from the hill.';
  return { title, speaker, line, personal, town: lights + ' ' + sky };
}
