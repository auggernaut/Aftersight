import { activeEvent, eventEffects, eventProfile } from './outlook.js';
import { civicCashflow } from './civic.js';
import { computeVitality } from './state.js';

export const METER_KEYS = ['mood', 'wealthSpread', 'energyWater', 'population', 'treasury'];

export const METER_META = {
  mood: {
    key: 'mood',
    name: 'Mood',
    definition: 'Community spirit and sense of purpose.',
    isTreasury: false,
  },
  wealthSpread: {
    key: 'wealthSpread',
    name: 'Wealth',
    definition: 'Whether households can make a living as jobs grow scarce, through wages, a share of the machines, or dividends.',
    isTreasury: false,
  },
  energyWater: {
    key: 'energyWater',
    name: 'Environment',
    definition: 'River water, clean air and the power grid.',
    isTreasury: false,
  },
  population: {
    key: 'population',
    name: 'Population',
    definition: "How many people live in Cedar Valley, and whether it's growing or shrinking.",
    isTreasury: false,
    isPopulation: true,
  },
  treasury: {
    key: 'treasury',
    name: 'Funds',
    definition: 'The town treasury and its monthly net.',
    isTreasury: true,
  },
};

export function getPopulationTrend(state) {
  const nowPop = typeof state?.population === 'number' ? state.population : 0;
  const hist = Array.isArray(state?.meterHistory)
    ? state.meterHistory.filter((pt) => typeof pt?.population === 'number')
    : [];
  if (hist.length === 0) return 'flat';
  const targetM = (state?.month || 0) - 3;
  let ref = hist[0];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].m <= targetM) {
      ref = hist[i];
      break;
    }
  }
  if (nowPop > ref.population) return 'up';
  if (nowPop < ref.population) return 'down';
  return 'flat';
}

export function computeCashflowBreakdown(state) {
  const f = state.forces;
  const fl = state.flags;

  // Local tax revenue vs base municipal upkeep (roads, water, schools, fire) that scales with population
  const popUnits = state.population / 10000;
  const popTax = popUnits * 0.54;
  const baseUpkeep = popUnits * 0.26 + Math.max(0, state.population - 11800) / 10000 * 0.14;

  // Automation erodes payroll & local sales tax base as jobs fall below 62
  const jobGap = f.jobs - 62;
  const jobTax = jobGap < 0 ? jobGap * 0.011 : jobGap * 0.005;
  const wealthTax = (f.wealthSpread - 54) * 0.005;
  const taxBase = popTax + jobTax + wealthTax;

  let income = taxBase >= 0 ? taxBase : 0;
  let upkeep = baseUpkeep + (taxBase < 0 ? -taxBase : 0);

  // Data-center revenue depends on deal structure and vesting
  if (fl.dcApproved) {
    if (fl.bigEquity) {
      if (fl.equityRevenueActive) income += 0.50;
      else upkeep += 0.28;
    } else {
      income += 0.20 + (fl.equityRevenueActive ? 0.18 : 0);
    }
  }
  if (fl.keystoneExpanded) {
    income += fl.equityDeal ? 0.22 : 0.12;
  }

  // Productive locally owned assets: carry upkeep early, earn modest revenue only once mature
  if (fl.coopComputeMature) income += 0.18;
  else if (fl.coopCompute) upkeep += 0.08;
  else if (fl.coopComputeSmall) income += 0.04;

  if (fl.solarCoopMature) income += 0.15;
  else if (fl.solarCoop) upkeep += 0.06;

  if (fl.robotCrewsCoop) income += 0.06;
  if (fl.openLicenseRevenue) income += 0.20;
  if (fl.coopProManagers) income += 0.10;
  if (fl.curbFeeActive) income += 0.10;
  if (fl.gridExportProfit) income += 0.14;
  if (fl.regionalHosting) income += 0.12;
  if (fl.dataCoop) income += 0.05;
  if (fl.agriCoop) income += 0.04;
  if (fl.microHydroCompute) income += 0.07;
  if (fl.geothermalVault) income += 0.08;
  if (fl.orchardCannery) income += 0.05;
  if (fl.seasonalBatteryDome) income += 0.06;
  if (fl.hubSolarAnnex) income += 0.07;
  if (fl.creditUnionCoop) income += 0.05;

  // Ongoing public services, infrastructure & civic programs carry real monthly upkeep
  if (fl.dividendActive) upkeep += fl.kidsTrust ? 0.30 : 0.44;
  if (fl.hybridClinic) upkeep += 0.13;
  if (fl.makersGuild) upkeep += 0.10;
  if (fl.civicHall) upkeep += 0.09;
  if (fl.landTrust) upkeep += 0.09;
  if (fl.coopMarket) upkeep += 0.07;
  if (fl.schoolLocalAi) upkeep += 0.08;
  if (fl.shuttleCoop) upkeep += 0.09;
  if (fl.elderCareCoop) upkeep += 0.10;
  if (fl.valleyAssistant) upkeep += 0.09;
  if (fl.localNewsroom) upkeep += 0.05;
  if (fl.civicArtsCommons) upkeep += 0.10;
  if (fl.preventiveCareFree) upkeep += 0.14;
  if (fl.supperHalls) upkeep += 0.07;
  if (fl.civicFellows) upkeep += 0.08;
  if (fl.botLibrary) upkeep += 0.06;
  if (fl.muniFiber) upkeep += 0.04;
  if (fl.openScienceLab) upkeep += 0.07;
  if (fl.microfactoryCoop) upkeep += 0.04;
  if (fl.districtHeatLoop) upkeep += 0.04;
  if (fl.agrivoltaics) upkeep += 0.03;
  if (fl.riverBarges) upkeep += 0.04;
  if (fl.hardwareRefurb) upkeep += 0.03;
  if (fl.youthGuilds) upkeep += 0.06;
  if (fl.townFireBots) upkeep += 0.05;
  if (fl.wetlandsRestored) upkeep += 0.04;
  if (fl.streetCanopy) upkeep += 0.03;
  if (fl.pharmacyCoop) upkeep += 0.07;
  if (fl.humanTheater) upkeep += 0.06;
  if (fl.careCoopWing) upkeep += 0.05;
  if (fl.climateCluster) upkeep += 0.04;
  if (fl.postLaborCharter) upkeep += 0.12;
  if (fl.commonsCharter) upkeep += 0.10;
  if (fl.parksAndSports) upkeep += 0.04;
  if (fl.bathhouseCommons) upkeep += 0.05;
  if (fl.childcareCommons) upkeep += 0.08;
  if (fl.ridgeObservatory) upkeep += 0.03;
  if (fl.sabbaticalCommons) upkeep += 0.09;
  if (fl.centuryTrust) upkeep += 0.04;
  if (fl.postalCommons) upkeep += 0.04;
  if (fl.medicDroneCoop) upkeep += 0.04;

  // Environmental & remediation strain from polluting designs
  if (fl.dcRiverCooling && !fl.farmWaterProtected) upkeep += 0.16;
  if (fl.dcGasTurbines && !fl.dcSolarPowered) upkeep += 0.09;
  if (fl.dieselEmergency) upkeep += 0.16;
  if (fl.geothermalGasVault) upkeep += 0.08;
  if (fl.hubEvapAnnex) upkeep += 0.06;

  // Temporary spending freeze cuts municipal upkeep
  if (fl.austerityActive) {
    if (upkeep >= 0.28) {
      upkeep -= 0.28;
    } else {
      income += 0.28 - upkeep;
      upkeep = 0;
    }
  }

  // Municipal bond interest grows with debt depth
  const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
  let interest = 0;
  if (treasury < 0) {
    const debt = Math.abs(treasury);
    interest = Math.min(0.68, debt * 0.026 + Math.max(0, debt - 16) * 0.015);
  }

  const civic = civicCashflow(state);
  if (civic > 0) income += civic;
  else upkeep -= civic;

  const external = eventEffects(state).treasury || 0;
  if (external > 0) income += external;
  else upkeep -= external;

  const net = +(income - upkeep - interest).toFixed(2);
  return {
    civic,
    external,
    income: +income.toFixed(2),
    upkeep: +upkeep.toFixed(2),
    interest: +interest.toFixed(2),
    net,
  };
}

/**
 * Mirrors the active monthly drift terms in engine.advanceOneMonth() and returns
 * up to 4 top factors sorted by magnitude: [{ label, dir: '+'|'-', weight }].
 */
export function getMeterFactors(state, key, limit = 4) {
  const f = state.forces;
  const fl = state.flags || {};
  const factors = [];

  if (key === 'energyWater') {
    const years = (state.month || 0) / 12;
    const agingGrid = 0.18 + Math.min(0.20, years * 0.024);
    factors.push({ label: 'Aging grid & hot summers', dir: '-', weight: agingGrid });

    const growthDrag = Math.max(0, state.population - 11800) / 10000 * 0.10;
    if (growthDrag > 0.005) {
      factors.push({ label: 'Town growth', dir: '-', weight: growthDrag });
    }
    if (fl.dcApproved) {
      factors.push({ label: 'Data center', dir: '-', weight: 0.05 });
    }
    if (fl.dcRiverCooling && !fl.farmWaterProtected) {
      factors.push({ label: 'River cooling', dir: '-', weight: 0.42 });
    }
    if (fl.dcGasTurbines && !fl.dcSolarPowered) {
      factors.push({ label: 'Gas turbines', dir: '-', weight: 0.38 });
    }
    if (fl.dieselEmergency) {
      factors.push({ label: 'Diesel generators', dir: '-', weight: 0.32 });
    }
    if (fl.solarCoop) {
      factors.push({ label: 'Solar co-op', dir: '+', weight: 0.22 });
    }
    if (fl.agriCoop) {
      factors.push({ label: 'Farm co-op', dir: '+', weight: 0.10 });
    }
    if (fl.wetlandsRestored) {
      factors.push({ label: 'Wetlands', dir: '+', weight: 0.10 });
    }
    if (fl.agrivoltaics) {
      factors.push({ label: 'Agrivoltaics', dir: '+', weight: 0.10 });
    }
    if (fl.streetCanopy) {
      factors.push({ label: 'Street trees', dir: '+', weight: 0.06 });
    }
    if (fl.microHydroCompute) {
      factors.push({ label: 'Mill weir micro-hydro', dir: '+', weight: 0.08 });
    }
    if (fl.geothermalVault) {
      factors.push({ label: 'Geothermal archive', dir: '+', weight: 0.06 });
    }
    if (fl.seasonalBatteryDome) {
      factors.push({ label: 'Seasonal battery dome', dir: '+', weight: 0.08 });
    }
    if (fl.hubSolarAnnex) {
      factors.push({ label: 'Solar inference hub', dir: '+', weight: 0.06 });
    }
    if (fl.geothermalGasVault) {
      factors.push({ label: 'Ridge gas-evap vault', dir: '-', weight: 0.20 });
    }
    if (fl.hubEvapAnnex) {
      factors.push({ label: 'Evaporative inference hub', dir: '-', weight: 0.22 });
    }
  } else if (key === 'wealthSpread') {
    const ownershipDividend = (f.localOwnership - 38) * 0.013;
    if (ownershipDividend > 0.005) {
      factors.push({ label: 'Local ownership', dir: '+', weight: ownershipDividend });
    } else if (ownershipDividend < -0.005) {
      factors.push({ label: 'Local ownership', dir: '-', weight: Math.abs(ownershipDividend) });
    }

    const corporateDrain = Math.max(0, f.corporatePresence - f.localOwnership * 0.95) * 0.020;
    if (corporateDrain > 0.005) {
      factors.push({ label: 'Corporate drain', dir: '-', weight: corporateDrain });
    }

    const autoInequality = f.jobs < 54 ? (54 - f.jobs) * 0.006 : 0;
    if (autoInequality > 0.005) {
      factors.push({ label: 'Automation job loss', dir: '-', weight: autoInequality });
    }

    if (fl.dividendActive) {
      factors.push({ label: 'Resident dividend', dir: '+', weight: 0.22 });
    }
  } else if (key === 'population') {
    const vitalityDelta = (computeVitality(state) - 50) * 6.0;
    if (Math.abs(vitalityDelta) >= 0.5) {
      factors.push({
        label: 'Town vitality',
        dir: vitalityDelta > 0 ? '+' : '-',
        weight: Math.abs(vitalityDelta),
      });
    }
    if (fl.kidsTrust) {
      factors.push({ label: "Kids' trust", dir: '+', weight: 26 });
    }
    if (fl.landTrust) {
      factors.push({ label: 'Land trust', dir: '+', weight: 18 });
    }
    if (fl.keystoneLeft && (f.localOwnership ?? 0) < 28) {
      factors.push({ label: 'Keystone left, low local ownership', dir: '-', weight: 35 });
    }
  } else if (key === 'mood') {
    const incomeFloor = Math.min(100, f.jobs * 0.48 + f.wealthSpread * 0.44 + f.localOwnership * 0.30);
    const incomeTerm = (incomeFloor - f.mood) * 0.52 * 0.08;
    const trustTerm = (f.trust - f.mood) * 0.24 * 0.08;
    const envTerm = (f.energyWater - f.mood) * 0.24 * 0.08;

    if (Math.abs(incomeTerm) >= 0.02) {
      factors.push({
        label: 'Jobs, wealth & ownership',
        dir: incomeTerm > 0 ? '+' : '-',
        weight: Math.abs(incomeTerm),
      });
    }
    if (Math.abs(trustTerm) >= 0.02) {
      factors.push({
        label: 'Trust',
        dir: trustTerm > 0 ? '+' : '-',
        weight: Math.abs(trustTerm),
      });
    }
    if (Math.abs(envTerm) >= 0.02) {
      factors.push({
        label: 'Environment',
        dir: envTerm > 0 ? '+' : '-',
        weight: Math.abs(envTerm),
      });
    }

    const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
    if (treasury < 0) {
      const debtDepth = Math.abs(treasury);
      factors.push({ label: 'Debt', dir: '-', weight: 0.14 + debtDepth * 0.028 });
    }
    if (fl.austerityActive) {
      factors.push({ label: 'Austerity budget', dir: '-', weight: 0.25 });
    }
    if (fl.kidsTrust) {
      factors.push({ label: "Kids' trust", dir: '+', weight: 0.12 * 0.4 });
    }
    if (fl.civicHall) {
      factors.push({ label: 'Civic hall', dir: '+', weight: 4 * 0.08 });
    }
    if (fl.hybridClinic) {
      factors.push({ label: 'Clinic', dir: '+', weight: 3 * 0.08 });
    }
    if (fl.bathhouseCommons) {
      factors.push({ label: 'River bathhouse', dir: '+', weight: 2 * 0.08 });
    }
    if (fl.ridgeObservatory) {
      factors.push({ label: 'Ridge observatory', dir: '+', weight: 2 * 0.08 });
    }
  }

  const direct = eventEffects(state)[key];
  if (direct) {
    factors.push({ label: eventProfile(activeEvent(state)).title, dir: direct > 0 ? '+' : '-', weight: Math.abs(direct) });
  }
  factors.sort((a, b) => b.weight - a.weight);
  return factors.slice(0, limit);
}

/**
 * Returns up to `limit` newest-first impactLog entries that moved `key`.
 */
export function getRecentMeterImpacts(state, key, limit = 4) {
  const log = Array.isArray(state?.impactLog) ? state.impactLog : [];
  const results = [];
  for (let i = log.length - 1; i >= 0 && results.length < limit; i--) {
    const entry = log[i];
    const deltas = entry?.deltas;
    if (!deltas) continue;

    if (key === 'wealthSpread') {
      const rawW = deltas.wealthSpread;
      const rawOwn = deltas.localOwnership;
      const hasW = typeof rawW === 'number' && rawW !== 0;
      const hasOwn = typeof rawOwn === 'number' && rawOwn !== 0;
      if (!hasW && !hasOwn) continue;
      const roundedW = hasW ? Math.round(rawW) : 0;
      if (roundedW === 0 && !hasOwn) continue;
      const val = roundedW !== 0 ? roundedW : (hasW ? Math.round(rawW * 10) / 10 : 0);
      const sign = val !== 0 ? (val > 0 ? 'pos' : 'neg') : (rawOwn > 0 ? 'pos' : 'neg');
      results.push({
        m: entry.m,
        label: entry.label,
        source: entry.source,
        delta: val,
        sign,
      });
      continue;
    }

    const raw = deltas[key];
    if (typeof raw !== 'number' || raw === 0) continue;
    const val = key === 'treasury' ? Math.round(raw * 10) / 10 : Math.round(raw);
    if (val === 0) continue;
    results.push({
      m: entry.m,
      label: entry.label,
      source: entry.source,
      delta: val,
      sign: val > 0 ? 'pos' : 'neg',
    });
  }
  return results;
}
