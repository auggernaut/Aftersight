import { activeEvent, eventEffects, eventProfile } from './outlook.js';
import { civicCashflow, civicCashflowItems } from './civic.js';
import { MILESTONES, computeVitality, formatPop } from './state.js';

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

export function getMilestoneStatus(state) {
  const idx = Math.max(0, Math.min(MILESTONES.length - 1, state?.highestMilestone || 0));
  const current = MILESTONES[idx];
  const next = MILESTONES[idx + 1] || null;
  const f = state?.forces || {};
  const pop = typeof state?.population === 'number' ? state.population : 11800;
  const mood = typeof f.mood === 'number' ? f.mood : 60;
  const wealth = typeof f.wealthSpread === 'number' ? f.wealthSpread : 54;
  const env = typeof f.energyWater === 'number' ? f.energyWater : 74;
  const own = typeof f.localOwnership === 'number' ? f.localOwnership : 16;

  // Milestones are permanent, so flag when an earned town begins slipping back below healthy thresholds.
  const slipping =
    idx > 0 &&
    (mood < 40 ||
      wealth < 40 ||
      env < 40 ||
      pop < current.minPop - 400 ||
      mood < current.minMood - 8 ||
      wealth < current.minWealth - 8);

  const checks = next
    ? [
        { key: 'pop', label: `${formatPop(next.minPop)} pop`, met: pop >= next.minPop },
        { key: 'mood', label: 'Mood', met: mood >= next.minMood },
        { key: 'wealth', label: 'Wealth', met: wealth >= next.minWealth },
        { key: 'own', label: 'Local ownership', met: own >= next.minOwn },
      ]
    : [];

  return { current, next, slipping, checks };
}

export function computeCashflowBreakdown(state) {
  const f = state.forces;
  const fl = state.flags;
  const items = [];
  const addItem = (id, label, amount, category) => {
    if (!amount) return;
    items.push({ id, label, amount: +amount.toFixed(2), category });
  };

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
  if (Math.abs(taxBase) >= 0.03) {
    addItem('tax_base', taxBase >= 0 ? 'Local taxes' : 'Weak tax base', taxBase, 'base');
  }
  if (baseUpkeep >= 0.03) {
    addItem('base_upkeep', 'Town services', -baseUpkeep, 'base');
  }

  const addAsset = (id, label, amount) => {
    income += amount;
    addItem(id, label, amount, 'asset');
  };
  const addProgram = (id, label, cost) => {
    upkeep += cost;
    addItem(id, label, -cost, 'program');
  };
  const addStrain = (id, label, cost) => {
    upkeep += cost;
    addItem(id, label, -cost, 'strain');
  };

  // Data-center revenue depends on deal structure and vesting
  const hasCampusOverride = Boolean(state.civic?.contract);
  if (fl.dcApproved) {
    if (fl.bigEquity) {
      if (fl.equityRevenueActive) {
        income += 0.50;
        if (!hasCampusOverride) addItem('campus_equity', 'Campus 8% equity', 0.50, 'asset');
      } else {
        upkeep += 0.28;
        if (!hasCampusOverride) addItem('campus_waiver', 'Campus tax waiver', -0.28, 'program');
      }
    } else {
      const dcAmt = 0.20 + (fl.equityRevenueActive ? 0.18 : 0);
      income += dcAmt;
      if (!hasCampusOverride) {
        addItem(
          'campus_equity',
          fl.equityRevenueActive ? 'Campus 4% equity' : 'Campus rent',
          dcAmt,
          'asset',
        );
      }
    }
  }
  if (fl.keystoneExpanded) {
    const expAmt = fl.equityDeal ? 0.22 : 0.12;
    income += expAmt;
    if (!hasCampusOverride) addItem('campus_expansion', 'Campus expansion', expAmt, 'asset');
  }

  // Productive locally owned assets: carry upkeep early, earn modest revenue only once mature
  if (fl.coopComputeMature) addAsset('coop_compute', 'Co-op compute', 0.18);
  else if (fl.coopCompute) addProgram('coop_compute_build', 'Co-op compute build', 0.08);
  else if (fl.coopComputeSmall) addAsset('library_compute', 'Library compute', 0.04);

  if (fl.solarCoopMature) addAsset('solar_coop', 'Solar co-op', 0.15);
  else if (fl.solarCoop) addProgram('solar_coop_build', 'Solar co-op build', 0.06);

  if (fl.robotCrewsCoop) addAsset('robot_crews', 'Robot crew co-op', 0.06);
  if (fl.openLicenseRevenue) addAsset('open_license', 'Open AI license', 0.20);
  if (fl.coopProManagers) addAsset('coop_managers', 'Co-op management', 0.10);
  if (fl.curbFeeActive) addAsset('curb_fee', 'Robot curb fee', 0.10);
  if (fl.gridExportProfit) addAsset('grid_export', 'Grid power export', 0.14);
  if (fl.regionalHosting) addAsset('regional_hosting', 'Regional hosting', 0.12);
  if (fl.dataCoop) addAsset('data_coop', 'Data co-op', 0.05);
  if (fl.agriCoop) addAsset('agri_coop', 'Farm co-op', 0.04);
  if (fl.microHydroCompute) addAsset('micro_hydro', 'Weir micro-hydro', 0.07);
  if (fl.geothermalVault) addAsset('geothermal_vault', 'Geothermal vault', 0.08);
  if (fl.orchardCannery) addAsset('orchard_cannery', 'Orchard cannery', 0.05);
  if (fl.seasonalBatteryDome) addAsset('battery_dome', 'Battery dome', 0.06);
  if (fl.hubSolarAnnex) addAsset('solar_hub', 'Solar inference hub', 0.07);
  if (fl.creditUnionCoop) addAsset('credit_union', 'Credit union', 0.05);

  // Ongoing public services, infrastructure & civic programs carry real monthly upkeep
  if (fl.dividendActive) {
    addProgram(
      'dividend',
      fl.kidsTrust ? "Kids' trust dividend" : 'Resident dividend',
      fl.kidsTrust ? 0.30 : 0.44,
    );
  }
  if (fl.hybridClinic) addProgram('hybrid_clinic', 'Hybrid clinic', 0.13);
  if (fl.makersGuild) addProgram('makers_guild', 'Makers guild', 0.10);
  if (fl.civicHall) addProgram('civic_hall', 'Civic hall', 0.09);
  if (fl.landTrust) addProgram('land_trust', 'Land trust', 0.09);
  if (fl.coopMarket) addProgram('coop_market', 'Co-op market', 0.07);
  if (fl.schoolLocalAi) addProgram('school_ai', 'School AI lab', 0.08);
  if (fl.shuttleCoop) addProgram('shuttle_coop', 'Co-op shuttles', 0.09);
  if (fl.elderCareCoop) addProgram('elder_care', 'Elder commons', 0.10);
  if (fl.valleyAssistant) addProgram('library_ai', 'Library AI desks', 0.09);
  if (fl.localNewsroom) addProgram('local_news', 'Local gazette', 0.05);
  if (fl.civicArtsCommons) addProgram('arts_commons', 'Arts commons', 0.10);
  if (fl.preventiveCareFree) addProgram('free_screening', 'Free screening', 0.14);
  if (fl.supperHalls) addProgram('supper_halls', 'Supper halls', 0.07);
  if (fl.civicFellows) addProgram('civic_fellows', 'Civic fellows', 0.08);
  if (fl.botLibrary) addProgram('bot_library', 'Bot library', 0.06);
  if (fl.muniFiber) addProgram('muni_fiber', 'Town fiber', 0.04);
  if (fl.openScienceLab) addProgram('science_lab', 'Open science lab', 0.07);
  if (fl.microfactoryCoop) addProgram('microfactory', 'Microfactory', 0.04);
  if (fl.districtHeatLoop) addProgram('district_heat', 'District heat', 0.04);
  if (fl.agrivoltaics) addProgram('agrivoltaics', 'Agrivoltaics', 0.03);
  if (fl.riverBarges) addProgram('river_barges', 'River barges', 0.04);
  if (fl.hardwareRefurb) addProgram('server_repair', 'Server repair', 0.03);
  if (fl.youthGuilds) addProgram('youth_guilds', 'Youth guilds', 0.06);
  if (fl.townFireBots) addProgram('fire_bots', 'Fire drones', 0.05);
  if (fl.wetlandsRestored) addProgram('wetlands', 'Wetlands', 0.04);
  if (fl.streetCanopy) addProgram('street_trees', 'Street trees', 0.03);
  if (fl.pharmacyCoop) addProgram('pharmacy_coop', 'Pharmacy co-op', 0.07);
  if (fl.humanTheater) addProgram('square_theater', 'Square theater', 0.06);
  if (fl.careCoopWing) addProgram('care_wing', 'Care wing', 0.05);
  if (fl.climateCluster) addProgram('climate_lab', 'Climate lab', 0.04);
  if (fl.postLaborCharter) addProgram('civic_workweek', 'Civic workweek', 0.12);
  if (fl.commonsCharter) addProgram('commons_charter', 'Commons charter', 0.10);
  if (fl.parksAndSports) addProgram('parks_sports', 'Parks & sports', 0.04);
  if (fl.bathhouseCommons) addProgram('bathhouse', 'River bathhouse', 0.05);
  if (fl.childcareCommons) addProgram('childcare', 'Childcare commons', 0.08);
  if (fl.ridgeObservatory) addProgram('observatory', 'Ridge observatory', 0.03);
  if (fl.sabbaticalCommons) addProgram('sabbaticals', 'Sabbaticals', 0.09);
  if (fl.centuryTrust) addProgram('century_trust', 'Century trust', 0.04);
  if (fl.postalCommons) addProgram('postal_coop', 'Co-op post', 0.04);
  if (fl.medicDroneCoop) addProgram('medic_drones', 'Medical drones', 0.04);

  // Environmental & remediation strain from polluting designs
  if (fl.dcRiverCooling && !fl.farmWaterProtected) addStrain('river_cooling', 'River cooling repair', 0.16);
  if (fl.dcGasTurbines && !fl.dcSolarPowered) addStrain('gas_turbines', 'Gas turbine health', 0.09);
  if (fl.dieselEmergency) addStrain('diesel_emergency', 'Diesel emergency', 0.16);
  if (fl.geothermalGasVault) addStrain('ridge_gas_vault', 'Ridge gas vault', 0.08);
  if (fl.hubEvapAnnex) addStrain('hub_evap', 'Evap hub water', 0.06);

  // Temporary spending freeze cuts municipal upkeep
  if (fl.austerityActive) {
    if (upkeep >= 0.28) {
      upkeep -= 0.28;
    } else {
      income += 0.28 - upkeep;
      upkeep = 0;
    }
    addItem('austerity', 'Spending freeze', 0.28, 'strain');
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
  for (const cItem of civicCashflowItems(state)) {
    items.push(cItem);
  }

  const external = eventEffects(state).treasury || 0;
  if (external > 0) income += external;
  else upkeep -= external;
  if (external) {
    const ev = activeEvent(state);
    addItem('external_event', eventProfile(ev)?.short || 'Outside event', external, 'external');
  }

  const net = +(income - upkeep - interest).toFixed(2);
  return {
    civic,
    external,
    income: +income.toFixed(2),
    upkeep: +upkeep.toFixed(2),
    interest: +interest.toFixed(2),
    net,
    items,
  };
}

/**
 * Returns up to `limit` top monthly cashflow drivers balanced across earners (+) and costs (-),
 * prioritizing named decisions, locally owned assets, civic programs and Town Hall agreements.
 */
export function getCashflowDrivers(state, limit = 4) {
  const cf = computeCashflowBreakdown(state);
  const significant = cf.items.filter((it) => Math.abs(it.amount) >= 0.03);
  const policy = significant.filter((it) => it.category !== 'base' && it.category !== 'external');
  const base = significant.filter((it) => it.category === 'base');

  const pos = policy.filter((it) => it.amount > 0).sort((a, b) => b.amount - a.amount);
  const neg = policy.filter((it) => it.amount < 0).sort((a, b) => a.amount - b.amount);

  const half = Math.ceil(limit / 2);
  const picked = [];
  const seen = new Set();
  const take = (item) => {
    if (!item || seen.has(item.id) || picked.length >= limit) return;
    seen.add(item.id);
    picked.push(item);
  };

  for (let i = 0; i < half && i < pos.length; i++) take(pos[i]);
  for (let i = 0; i < Math.floor(limit / 2) && i < neg.length; i++) take(neg[i]);

  // Fill any remaining slots with the largest remaining policy drivers
  const remaining = policy
    .filter((it) => !seen.has(it.id))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  for (const item of remaining) {
    if (picked.length >= limit) break;
    take(item);
  }

  // Early game (fewer than 2 decision drivers): show base local taxes / town services so Funds is never blank
  if (picked.length < 2) {
    for (const item of base.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))) {
      if (picked.length >= Math.min(limit, 2)) break;
      take(item);
    }
  }

  // Show earners first (largest -> smallest), then costs (largest -> smallest)
  picked.sort((a, b) => {
    if (a.amount > 0 && b.amount < 0) return -1;
    if (a.amount < 0 && b.amount > 0) return 1;
    return Math.abs(b.amount) - Math.abs(a.amount);
  });

  return picked.slice(0, limit);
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
    if (state.civic?.compute) {
      factors.push({
        label: state.civic.compute === 'coop' ? 'AI co-op exchange' : 'Cedar Cloud exchange',
        dir: '-',
        weight: state.civic.utility ? 0.03 : 0.10,
      });
    }
  } else if (key === 'wealthSpread') {
    const ownershipDividend = (f.localOwnership - 38) * 0.013;
    if (ownershipDividend > 0.005) {
      factors.push({ label: 'Local ownership', dir: '+', weight: ownershipDividend });
    } else if (ownershipDividend < -0.005) {
      factors.push({ label: 'Local ownership (low)', dir: '-', weight: Math.abs(ownershipDividend) });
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

    if (state.civic?.relief) {
      const slowdown = activeEvent(state)?.kind === 'recession';
      factors.push({ label: 'Household rebates', dir: '+', weight: slowdown ? 0.56 : 0.32 });
    }
    if (state.civic?.utility) {
      factors.push({ label: 'Public power', dir: '+', weight: 0.06 });
    }
  } else if (key === 'population') {
    const effectiveSecurity = Math.min(100, f.jobs * 0.55 + f.wealthSpread * 0.35 + f.localOwnership * 0.35);
    const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
    const debtDrag = treasury < 0 ? Math.min(18, Math.abs(treasury) * 0.65) : 0;
    const vitalityParts = [
      { pos: 'Strong mood', neg: 'Low mood', delta: (f.mood - 50) * 0.34 * 6.0, min: 6 },
      { pos: 'Jobs & shared wealth', neg: 'Weak jobs & wealth', delta: (effectiveSecurity - 50) * 0.30 * 6.0, min: 6 },
      { pos: 'Public trust', neg: 'Low trust', delta: (f.trust - 50) * 0.20 * 6.0, min: 8 },
      { pos: 'Clean river & grid', neg: 'Strained environment', delta: (f.energyWater - 50) * 0.16 * 6.0, min: 6 },
    ];
    let addedVitality = false;
    for (const part of vitalityParts) {
      if (Math.abs(part.delta) >= part.min) {
        factors.push({
          label: part.delta > 0 ? part.pos : part.neg,
          dir: part.delta > 0 ? '+' : '-',
          weight: Math.abs(part.delta),
        });
        addedVitality = true;
      }
    }
    if (debtDrag >= 1.5) {
      factors.push({ label: 'Municipal debt', dir: '-', weight: debtDrag * 6.0 });
      addedVitality = true;
    }
    if (!addedVitality) {
      const vitalityDelta = (computeVitality(state) - 50) * 6.0;
      if (Math.abs(vitalityDelta) >= 0.5) {
        factors.push({
          label: 'Town vitality',
          dir: vitalityDelta > 0 ? '+' : '-',
          weight: Math.abs(vitalityDelta),
        });
      }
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
    if (state.civic?.relief) {
      factors.push({ label: 'Household rebates', dir: '+', weight: 0.09 });
    }
    if (state.civic?.defaulted) {
      factors.push({ label: 'Debt default', dir: '-', weight: 0.25 });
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
