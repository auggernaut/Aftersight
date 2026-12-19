/* Named resident simulation for AfterSight v2 (DOM-free for headless balance sim).
 * Handles tile resolution, card option hooks, meter-drift consequences with hysteresis,
 * vacancy/departure tracking, newcomer move-ins, and save migration.
 */

import { RESIDENT_DEFS, RESIDENT_DEF_BY_ID } from '../data/residents.js';
import { hash2 } from './rng.js';
import { computeVitality } from './state.js';

const MAX_RESIDENT_HISTORY = 8;
const GLOBAL_DRIFT_COOLDOWN = 6;
const RESIDENT_DRIFT_COOLDOWN = 11;

export function createInitialStreaks() {
  return {
    jobsRed: 0,
    wealthRed: 0,
    moodRed: 0,
    waterRed: 0,
    debtDeep: 0,
    recoveryGreen: 0,
  };
}

export function createInitialResidentStats() {
  return {
    totalEvents: 0,
    totalLeft: 0,
    lastDriftMonth: -GLOBAL_DRIFT_COOLDOWN,
  };
}

function resolveResidentTile(def, town, usedKeys = new Set()) {
  const [tu, tv] = def.tile;
  const direct = town?.get(tu, tv);
  if (direct && direct.lot && !direct.lot.startsEmpty && direct.lot.level > 0 && !usedKeys.has(`${tu},${tv}`)) {
    return {
      u: tu,
      v: tv,
      placeName: direct.lot.label || def.placeFallback,
    };
  }
  if (town?.tiles) {
    const candidates = town.tiles.filter(
      (t) =>
        t.lot &&
        t.lot.role === def.fallbackRole &&
        !t.lot.startsEmpty &&
        t.lot.level > 0 &&
        !usedKeys.has(`${t.u},${t.v}`),
    );
    if (candidates.length > 0) {
      candidates.sort((a, b) => Math.hypot(a.u - tu, a.v - tv) - Math.hypot(b.u - tu, b.v - tv));
      const best = candidates[0];
      return {
        u: best.u,
        v: best.v,
        placeName: best.lot.label || def.placeFallback,
      };
    }
  }
  return { u: tu, v: tv, placeName: def.placeFallback };
}

export function initResidents(town) {
  const used = new Set();
  return RESIDENT_DEFS.map((def) => {
    const { u, v, placeName } = resolveResidentTile(def, town, used);
    used.add(`${u},${v}`);
    return {
      id: def.id,
      name: def.name,
      originalName: def.name,
      job: def.job,
      situation: def.situation,
      status: def.status,
      u,
      v,
      placeName,
      tileRole: def.tileRole,
      driftRole: def.driftRole,
      protected: false,
      lastEventMonth: -12,
      leftMonth: null,
      replacedCount: 0,
      history: [],
    };
  });
}

export function ensureResidents(state, town) {
  if (!state.residentStreaks || typeof state.residentStreaks !== 'object') {
    state.residentStreaks = createInitialStreaks();
  } else {
    state.residentStreaks = { ...createInitialStreaks(), ...state.residentStreaks };
  }
  if (!state.residentStats || typeof state.residentStats !== 'object') {
    state.residentStats = createInitialResidentStats();
  } else {
    state.residentStats = { ...createInitialResidentStats(), ...state.residentStats };
  }

  if (!Array.isArray(state.residents) || state.residents.length === 0) {
    state.residents = initResidents(town);
    return state.residents;
  }

  // Normalize saved residents and backfill any missing fields cleanly
  const byId = new Map(state.residents.filter((r) => r && r.id).map((r) => [r.id, r]));
  const normalized = [];
  for (const def of RESIDENT_DEFS) {
    const saved = byId.get(def.id);
    if (!saved) {
      const fresh = initResidents(town).find((r) => r.id === def.id);
      if (fresh) normalized.push(fresh);
      continue;
    }
    const loc =
      typeof saved.u === 'number' && typeof saved.v === 'number'
        ? { u: saved.u, v: saved.v, placeName: saved.placeName || def.placeFallback }
        : resolveResidentTile(def, town);
    normalized.push({
      id: def.id,
      name: typeof saved.name === 'string' && saved.name ? saved.name : def.name,
      originalName: typeof saved.originalName === 'string' ? saved.originalName : def.name,
      job: typeof saved.job === 'string' ? saved.job : def.job,
      situation: typeof saved.situation === 'string' ? saved.situation : def.situation,
      status: ['staying', 'struggling', 'thriving', 'left'].includes(saved.status) ? saved.status : 'staying',
      u: loc.u,
      v: loc.v,
      placeName: loc.placeName,
      tileRole: saved.tileRole || def.tileRole,
      driftRole: saved.driftRole || def.driftRole,
      protected: Boolean(saved.protected),
      lastEventMonth: typeof saved.lastEventMonth === 'number' ? saved.lastEventMonth : -12,
      leftMonth: typeof saved.leftMonth === 'number' ? saved.leftMonth : null,
      replacedCount: typeof saved.replacedCount === 'number' ? saved.replacedCount : 0,
      history: Array.isArray(saved.history) ? saved.history.slice(-MAX_RESIDENT_HISTORY) : [],
    });
  }
  state.residents = normalized;
  return state.residents;
}

export function getResidentById(state, id) {
  return (state?.residents || []).find((r) => r.id === id) || null;
}

export function getResidentAtTile(state, u, v) {
  return (state?.residents || []).find((r) => r.u === u && r.v === v) || null;
}

function adaptName(text, resident) {
  if (!text || !resident || resident.name === resident.originalName) return text;
  const re = new RegExp(`\\b${resident.originalName}\\b`, 'g');
  return text.replace(re, resident.name);
}

function recordResidentUpdate(state, res, { job, status, situation, headline, protectedFlag, month, source }) {
  const prevStatus = res.status;
  if (typeof job === 'string' && job) res.job = job;
  if (typeof status === 'string' && ['staying', 'struggling', 'thriving', 'left'].includes(status)) {
    res.status = status;
  }
  if (typeof situation === 'string' && situation) res.situation = situation;
  if (typeof protectedFlag === 'boolean') res.protected = protectedFlag;

  res.lastEventMonth = month;
  if (res.status === 'left' && prevStatus !== 'left') {
    res.leftMonth = month;
    if (!state.residentStats) state.residentStats = createInitialResidentStats();
    state.residentStats.totalLeft = (state.residentStats.totalLeft || 0) + 1;
  } else if (res.status !== 'left') {
    res.leftMonth = null;
  }

  const cleanHeadline = String(headline || `${res.name}: ${res.situation}`).replace(/!+$/, '.');
  if (!Array.isArray(res.history)) res.history = [];
  res.history.push({
    month,
    text: cleanHeadline,
    status: res.status,
    source: source || 'event',
  });
  if (res.history.length > MAX_RESIDENT_HISTORY) {
    res.history.shift();
  }

  if (!state.residentStats) state.residentStats = createInitialResidentStats();
  state.residentStats.totalEvents = (state.residentStats.totalEvents || 0) + 1;

  return {
    text: cleanHeadline,
    u: res.u,
    v: res.v,
    placeName: res.placeName,
    residentId: res.id,
    residentName: res.name,
    status: res.status,
    kind: 'resident',
    priority: 3,
  };
}

export function applyResidentHooks(state, hooks, { month, source = 'choice' } = {}) {
  if (!Array.isArray(hooks) || hooks.length === 0) return [];
  if (!Array.isArray(state.residents)) return [];
  const emitted = [];

  for (const h of hooks) {
    if (!h || !h.who) continue;
    const res = getResidentById(state, h.who);
    if (!res) continue;
    // Do not modify a resident who already moved away unless a newcomer has moved in
    if (res.status === 'left') continue;
    if (h.requireFlag && !state.flags?.[h.requireFlag]) continue;
    if (h.excludeFlag && state.flags?.[h.excludeFlag]) continue;

    const line = adaptName(h.line || h.situation, res);
    const headline = adaptName(h.headline || `${res.name}: ${line || res.situation}`, res);
    const evt = recordResidentUpdate(state, res, {
      job: h.job,
      status: h.status,
      situation: line,
      headline,
      protectedFlag: typeof h.protected === 'boolean' ? h.protected : undefined,
      month: typeof month === 'number' ? month : state.month,
      source,
    });
    emitted.push(evt);
  }
  return emitted;
}

function updateStreak(cur, isActive, isCleared) {
  if (isActive) return cur + 1;
  if (isCleared) return 0;
  return cur;
}

function pickDriftLeaveLine(res, cause = 'general') {
  switch (res.id) {
    case 'dale':
      return {
        situation: `Put Elmwood Duplex up for sale and headed down the interstate for work.`,
        headline: `${res.name} put Elmwood Duplex up for sale and moved out of the county for work.`,
      };
    case 'rosa':
      return {
        situation: `Left Valley Clinic for a regional hospital thirty miles away.`,
        headline: `${res.name} left Valley Clinic for a regional hospital with steadier hours.`,
      };
    case 'tessa':
      return cause === 'water'
        ? {
            situation: `Sold off the orchard equipment after the bottomland wells went dry.`,
            headline: `${res.name} sold the orchard gear and left Cedar Valley after the wells ran dry.`,
          }
        : {
            situation: `Leased out the bottomland barn after two tight seasons.`,
            headline: `${res.name} leased out the bottomland barn and moved south after two rough seasons.`,
          };
    case 'jaylen':
      return {
        situation: `Packed a duffel after graduation and headed toward the metro.`,
        headline: `${res.name} packed up on Birch Lane and left Cedar Valley for the metro.`,
      };
    case 'mei':
      return {
        situation: `Taped brown paper over the Main Street window and locked the door.`,
        headline: `${res.name} taped brown paper over the Main Street shop window and closed up.`,
      };
    case 'priya':
      return {
        situation: `Gave notice on Maple Ave. and relocated closer to the interstate.`,
        headline: `${res.name} gave notice on Maple Ave. and moved out of Cedar Valley.`,
      };
    default:
      return {
        situation: `Packed up and left Cedar Valley.`,
        headline: `${res.name} packed up and left Cedar Valley.`,
      };
  }
}

function pickJobsStruggleLine(res) {
  switch (res.id) {
    case 'dale':
      return {
        job: 'part-time driver',
        situation: `Down to two short-haul runs a week as automated freight spreads.`,
        headline: `${res.name} lost two weekly freight runs as automated vans took over the route.`,
      };
    case 'mei':
      return {
        situation: `Trimmed weekday counter hours after slow paychecks hit foot traffic.`,
        headline: `${res.name} cut weekday hours on Main Street after slow paychecks thinned the lunch crowd.`,
      };
    case 'priya':
      return {
        situation: `Picking up late-night contract shifts after local tech hiring froze.`,
        headline: `${res.name} took on overnight contract work after local tech hiring stalled.`,
      };
    default:
      return {
        situation: `Scrambling for hours as local payrolls shrink.`,
        headline: `${res.name} had hours cut back as town payrolls shrank.`,
      };
  }
}

function pickStressStruggleLine(res) {
  switch (res.id) {
    case 'jaylen':
      return {
        situation: `Working late shifts at the highway stop to help with rent at home.`,
        headline: `${res.name} picked up late shifts at the highway stop to help cover family bills.`,
      };
    case 'mei':
      return {
        situation: `Behind a month on Main Street rent as regular customers tighten up.`,
        headline: `${res.name} fell a month behind on Main Street rent after a quiet quarter.`,
      };
    case 'dale':
      return {
        situation: `Putting off truck repairs while household bills climb.`,
        headline: `${res.name} parked the truck for a week to cover rising household bills.`,
      };
    case 'priya':
      return {
        situation: `Looking at apartment listings downriver after another rough season.`,
        headline: `${res.name} started pricing rentals downriver after months of valley strain.`,
      };
    case 'rosa':
      return {
        situation: `Covering unpaid overtime at the clinic while local services thin out.`,
        headline: `${res.name} is pulling extra unpaid clinic hours as valley services stretch thin.`,
      };
    default:
      return {
        situation: `Cutting back on repairs while valley household budgets squeeze.`,
        headline: `${res.name} put off farm repairs as household costs climbed.`,
      };
  }
}

function pickRecoveryLine(res) {
  switch (res.id) {
    case 'dale':
      return {
        situation: `Back on full local hours and fixing up the porch on Elmwood Street.`,
        headline: `${res.name} caught up on bills and booked steady local work through autumn.`,
      };
    case 'rosa':
      return {
        situation: `Working regular shifts at the clinic with time left for evening walks.`,
        headline: `${res.name} is back on steady clinic hours after a calmer season in town.`,
      };
    case 'tessa':
      return {
        situation: `Sold out her Saturday peach crate at the square before noon.`,
        headline: `${res.name} sold out her bottomland harvest early at the valley market.`,
      };
    case 'jaylen':
      return {
        situation: `Saving up from weekend repair work and planning to stay in town.`,
        headline: `${res.name} lined up an apprenticeship in town instead of moving away.`,
      };
    case 'mei':
      return {
        situation: `Reopened Friday evening hours as Main Street foot traffic returned.`,
        headline: `${res.name} added Friday evening hours as Main Street foot traffic picked up.`,
      };
    case 'priya':
      return {
        situation: `Set up a backyard garden on Maple Ave. and plans to stay put.`,
        headline: `${res.name} renewed her plans to stay on Maple Ave. after a steadier year.`,
      };
    default:
      return {
        situation: `Settled into a steadier rhythm in Cedar Valley.`,
        headline: `${res.name} caught a break after a steadier stretch in Cedar Valley.`,
      };
  }
}

export function stepResidents(state, town) {
  const residents = ensureResidents(state, town);
  const f = state.forces;
  const st = state.residentStreaks;
  const stats = state.residentStats;
  const month = state.month;
  const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
  const vitality = computeVitality(state);

  // Update stress/recovery streaks with hysteresis so flicker around thresholds doesn't spam
  st.jobsRed = updateStreak(st.jobsRed, f.jobs < 40, f.jobs >= 44);
  st.wealthRed = updateStreak(st.wealthRed, f.wealthSpread < 40, f.wealthSpread >= 44);
  st.moodRed = updateStreak(st.moodRed, f.mood < 40, f.mood >= 44);
  st.waterRed = updateStreak(st.waterRed, f.energyWater < 40, f.energyWater >= 44);
  st.debtDeep = updateStreak(st.debtDeep, treasury <= -12, treasury >= -6);
  st.recoveryGreen = updateStreak(
    st.recoveryGreen,
    vitality >= 62 && f.mood >= 58 && f.wealthSpread >= 55,
    vitality < 52 || f.mood < 48,
  );

  if (month - (stats.lastDriftMonth ?? -GLOBAL_DRIFT_COOLDOWN) < GLOBAL_DRIFT_COOLDOWN) {
    return [];
  }

  const ready = (r, gap = RESIDENT_DRIFT_COOLDOWN) => month - (r.lastEventMonth ?? -12) >= gap;
  const emitAndMark = (res, payload) => {
    stats.lastDriftMonth = month;
    return [recordResidentUpdate(state, res, { ...payload, month, source: 'drift' })];
  };

  // 1. Newcomer moves into an empty home/shop once the valley recovers
  if (vitality >= 54 && f.mood >= 50) {
    const vacant = residents.find(
      (r) => r.status === 'left' && typeof r.leftMonth === 'number' && month - r.leftMonth >= 12,
    );
    if (vacant) {
      const def = RESIDENT_DEF_BY_ID[vacant.id];
      const pool = def?.newcomers || [];
      if (pool.length > 0 && vacant.replacedCount < pool.length) {
        const prevName = vacant.name;
        const next = pool[vacant.replacedCount];
        vacant.name = next.name;
        vacant.replacedCount += 1;
        vacant.protected = false;
        const headline = `${next.name} moved into ${prevName}’s former spot at ${vacant.placeName}.`;
        return emitAndMark(vacant, {
          job: next.job,
          status: 'staying',
          situation: next.situation,
          headline,
        });
      }
    }
  }

  // 2. Dry river / low energyWater hits Tessa on the bottomland
  const tessa = getResidentById(state, 'tessa');
  if (tessa && tessa.status !== 'left' && ready(tessa)) {
    if (st.waterRed >= 12 && tessa.status === 'struggling') {
      const lines = pickDriftLeaveLine(tessa, 'water');
      return emitAndMark(tessa, { status: 'left', ...lines });
    }
    if (st.waterRed >= 5 && tessa.status !== 'struggling' && !tessa.protected) {
      return emitAndMark(tessa, {
        status: 'struggling',
        situation: 'East-bank irrigation well dropped two feet after dry months.',
        headline: `${tessa.name}’s bottomland well ran low after months of strained water.`,
      });
    }
  }

  // 3. Deep municipal debt cuts Rosa's clinic shifts
  const rosa = getResidentById(state, 'rosa');
  if (rosa && rosa.status !== 'left' && ready(rosa)) {
    if (st.debtDeep >= 14 && f.mood < 44 && rosa.status === 'struggling') {
      const lines = pickDriftLeaveLine(rosa, 'debt');
      return emitAndMark(rosa, { status: 'left', ...lines });
    }
    if (st.debtDeep >= 6 && rosa.status !== 'struggling') {
      return emitAndMark(rosa, {
        job: 'part-time clinic nurse',
        status: 'struggling',
        situation: 'Clinic cut weekday hours under the town’s municipal debt squeeze.',
        headline: `${rosa.name}’s clinic hours were cut back as municipal debt mounted.`,
      });
    }
  }

  // 4. Sustained red wealth or mood drives an already-struggling resident to leave
  if (st.wealthRed >= 11 || st.moodRed >= 11) {
    const candidates = residents.filter((r) => r.status === 'struggling' && ready(r, 11));
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(hash2(state.seed || 202603, month, 73) * candidates.length)];
      const lines = pickDriftLeaveLine(pick, 'stress');
      return emitAndMark(pick, { status: 'left', ...lines });
    }
  }

  // 5. Sustained red jobs hits an unprotected working resident
  if (st.jobsRed >= 5) {
    const order = ['dale', 'mei', 'priya'];
    for (const id of order) {
      const r = getResidentById(state, id);
      if (r && r.status === 'staying' && !r.protected && ready(r)) {
        const lines = pickJobsStruggleLine(r);
        return emitAndMark(r, { status: 'struggling', ...lines });
      }
    }
  }

  // 6. Sustained red wealth or mood turns a staying resident struggling
  if (st.wealthRed >= 6 || st.moodRed >= 6) {
    const candidates = residents.filter(
      (r) => (r.status === 'staying' || r.status === 'thriving') && ready(r),
    );
    if (candidates.length > 0) {
      // Prefer unprotected residents first
      const unprotected = candidates.filter((r) => !r.protected);
      const pool = unprotected.length > 0 ? unprotected : candidates;
      const pick = pool[Math.floor(hash2(state.seed || 202603, month, 137) * pool.length)];
      const lines = pickStressStruggleLine(pick);
      return emitAndMark(pick, { status: 'struggling', ...lines });
    }
  }

  // 7. Sustained healthy town lifts a struggling or staying resident
  if (st.recoveryGreen >= 7 && vitality >= 64 && f.mood >= 60 && f.wealthSpread >= 58) {
    const candidates = residents.filter(
      (r) => (r.status === 'struggling' || r.status === 'staying') && ready(r, 12),
    );
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(hash2(state.seed || 202603, month, 211) * candidates.length)];
      const lines = pickRecoveryLine(pick);
      return emitAndMark(pick, { status: 'thriving', ...lines });
    }
  }

  return [];
}
