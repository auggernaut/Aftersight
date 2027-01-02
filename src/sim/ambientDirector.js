/**
 * AfterSight v2 — Ambient Director
 *
 * Pure state -> target ambient mix planner. Replaces generic random traffic with
 * legible, choice-driven activity that makes two things readable at a glance:
 *   1. Automation rising over time and as traditional jobs drop.
 *   2. Who owns the machines:
 *        - Corporate livery ('corp'): dark graphite body + Keystone violet (#8b4be0)
 *        - Co-op / town livery ('coop'): warm white body + emerald (#25a87e) + orange accent (#eb8634)
 *
 * === DOCUMENTED CHOICE SIGNATURES (11) ===
 *  1. Keystone Data Center (dcApproved / keystoneOnRidge / meridianOnRidge + power/cooling):
 *       Corporate service vans drive up Ridge Road to the plateau gate.
 *       - dcRiverCooling: heavy steam plumes + pipe-side water intake/outflow pulse.
 *       - dcClosedLoop: spinning dry-cooler fan shimmer rings on the roof units.
 *       - dcGasTurbines: dual-stack exhaust smoke + corp fuel tankers driving up Ridge Road.
 *       - dcSolarPowered: solar maintenance bot gliding across the ridge array.
 *  2. Robot Work Crews (robotCrewsCorp vs robotCrewsCoop):
 *       - Corp: faster, larger clusters of graphite/violet crew bots at construction & depot sites.
 *       - Co-op: fewer, calmer warm-white/emerald/orange crew bots working beside humans (visible trade-off).
 *  3. Transit (corpRobotaxis vs shuttleCoop):
 *       - Corp: low violet Glider robotaxis with a panoramic roof.
 *       - Co-op: sea-green Arc vans with wraparound glass and fewer private cars.
 *  4. Solar Microgrid vs Emergency Diesel (solarCoop vs dieselEmergency):
 *       - solarCoop: 2 human technicians in emerald/orange vests + utility cart tending the solar field.
 *       - dieselEmergency: fuel tankers visiting the diesel yard (while it exists) + dark exhaust.
 *  5. Farms (agriCoop vs agriCorp):
 *       - agriCoop: green co-op farm bots working right among human farmers on east-bank farms.
 *       - agriCorp: graphite/violet harvester drone convoys sweeping monocrop fields (no farmers).
 *  6. Factory vs Makers (lightsOutFactory vs microfactoryCoop / makersGuild):
 *       - lightsOutFactory: sealed dark factory with ONLY corp robots outside, no commuters.
 *       - microfactoryCoop / makersGuild: mixed co-op workers in emerald vests + green bots moving in & out.
 *  7. Logistics & Sharing (corpWarehouses vs coopMarket / botLibrary):
 *       - corpWarehouses: six-wheel delivery robots and driverless freight trucks.
 *       - coopMarket / botLibrary: shared green sidewalk bots and pedestrians carrying companion bots.
 *       Both fleets also send Stride couriers on foot as delivery demand grows.
 *  8. Cedar River Freight (corpRiverFreight vs riverBarges vs kayakRiver):
 *       - Fast dark-graphite/violet autonomous freight barges vs warm-white/emerald co-op solar barges vs kayaks.
 *  9. Labor Conflict (unionStrike):
 *       5-6 strikers pacing with raised picket signs right in front of the 'tense' lot (or depot).
 * 10. Civic Flourishing & Post-Labor (mood >= 65, supperHalls, dividendActive / postLaborCharter):
 *       Warm social gatherings at Town Square, Supper Hall courtyard, and busy market stalls —
 *       contrasted against idle people lingering at the square as jobs collapse.
 * 11. Sky Ownership (surveillanceDrones / insurerDrones vs townFireBots):
 *       Corporate graphite/violet scanner drones over downtown roofs vs co-op emerald fire-scout drones on Cedar Ridge.
 */

import { computeVitality, clamp } from './state.js';
import { activeEvent } from './outlook.js';

export const MAX_AMBIENT_PHONE = 68;   // strictly <= 70 on phone (width < 840)
export const MAX_AMBIENT_DESKTOP = 108; // strictly <= 110 on desktop

export const LIVERIES = {
  corp: {
    body: '#272d3a',
    bodyLight: '#3a4254',
    bodyDark: '#1b202b',
    stripe: '#8b4be0',
    glow: '#c28bff',
    accent: '#59637a',
  },
  coop: {
    body: '#f4f0e4',
    bodyLight: '#fffdf7',
    bodyDark: '#d6ceba',
    stripe: '#25a87e',
    glow: '#46e2ad',
    accent: '#eb8634',
  },
};

export function computeAutomationLevel(state) {
  if (!state) return 0;
  const flags = state.flags || {};
  const month = typeof state.month === 'number' ? state.month : 0;
  const jobs = typeof state.forces?.jobs === 'number' ? state.forces.jobs : 62;

  // Gentle time drift only after first couple months so month 0 stays human-scale
  const timePart = Math.min(0.22, (Math.max(0, month - 2) / 54) * 0.22);
  // Lower jobs force => higher automation replacing traditional shifts
  const jobsPart = Math.max(0, (60 - jobs) / 55) * 0.42;

  let flagPart = 0;
  if (flags.robotCrewsCorp) flagPart += 0.20;
  if (flags.robotCrewsCoop) flagPart += 0.16;
  if (flags.lightsOutFactory) flagPart += 0.16;
  if (flags.corpWarehouses) flagPart += 0.14;
  if (flags.corpRobotaxis) flagPart += 0.12;
  if (flags.dcApproved) flagPart += 0.10;
  if (flags.agriCorp) flagPart += 0.10;
  if (flags.shuttleCoop) flagPart += 0.08;
  if (flags.aiOnlyClinic) flagPart += 0.08;
  if (flags.agriCoop) flagPart += 0.08;
  if (flags.botLibrary) flagPart += 0.08;
  if (flags.microfactoryCoop) flagPart += 0.07;
  if (flags.keystoneExpanded) flagPart += 0.06;
  if (flags.makersGuild) flagPart += 0.05;
  if (flags.corpRiverFreight) flagPart += 0.05;
  if (flags.medicDroneCoop || flags.corpAirMedic) flagPart += 0.04;

  return clamp(timePart + jobsPart + flagPart, 0, 1);
}

export function computeOwnershipSplit(state) {
  const flags = state?.flags || {};
  const local = typeof state?.forces?.localOwnership === 'number' ? state.forces.localOwnership : 16;
  const corp = typeof state?.forces?.corporatePresence === 'number' ? state.forces.corporatePresence : 12;

  let corpWeight = Math.max(0, corp * 0.9);
  let coopWeight = Math.max(0, local * 0.9);

  if (flags.robotCrewsCorp) corpWeight += 32;
  if (flags.corpWarehouses) corpWeight += 22;
  if (flags.lightsOutFactory) corpWeight += 22;
  if (flags.corpRobotaxis) corpWeight += 16;
  if (flags.agriCorp) corpWeight += 16;
  if (flags.dcApproved && !flags.equityDeal) corpWeight += 14;
  if (flags.keystoneExpanded && !flags.equityDeal) corpWeight += 8;
  if (flags.corpStreets) corpWeight += 10;
  if (flags.corpRiverFreight) corpWeight += 10;
  if (flags.franchiseChains) corpWeight += 8;
  if (flags.aiOnlyClinic) corpWeight += 8;
  if (flags.surveillanceDrones) corpWeight += 8;
  if (flags.insurerDrones) corpWeight += 6;
  if (flags.corpAirMedic) corpWeight += 8;
  if (flags.hubEvapAnnex) corpWeight += 10;
  if (flags.fintechKiosk) corpWeight += 8;
  if (flags.evapMaterialsAnnex) corpWeight += 10;
  if (flags.droneStagingPad) corpWeight += 10;
  if (flags.vendorBotTradeIn) corpWeight += 10;
  if (flags.nightFreightTolls) corpWeight += 8;
  if (flags.corpPollinatorDrones) corpWeight += 8;
  if (flags.memberCreativeClub) corpWeight += 8;
  if (flags.evapResearchAnnex) corpWeight += 10;
  if (flags.waterCreditMarket) corpWeight += 8;
  if (flags.gigCareApp) corpWeight += 8;
  if (flags.evapAgriNode) corpWeight += 10;
  if (flags.tollBridgeLane) corpWeight += 8;

  if (flags.robotCrewsCoop) coopWeight += 32;
  if (flags.solarCoop) coopWeight += 20;
  if (flags.shuttleCoop) coopWeight += 18;
  if (flags.botLibrary) coopWeight += 18;
  if (flags.agriCoop) coopWeight += 18;
  if (flags.coopMarket) coopWeight += 16;
  if (flags.makersGuild) coopWeight += 16;
  if (flags.microfactoryCoop) coopWeight += 16;
  if (flags.coopCompute) coopWeight += 16;
  if (flags.equityDeal) coopWeight += 14;
  if (flags.commonsCharter) coopWeight += 12;
  if (flags.postLaborCharter) coopWeight += 10;
  if (flags.riverBarges) coopWeight += 10;
  if (flags.townFireBots) coopWeight += 8;
  if (flags.medicDroneCoop) coopWeight += 8;
  if (flags.hubSolarAnnex) coopWeight += 10;
  if (flags.creditUnionCoop) coopWeight += 10;
  if (flags.districtHeatHub) coopWeight += 10;
  if (flags.riverAmphitheater) coopWeight += 8;
  if (flags.robotRefurbCoop) coopWeight += 10;
  if (flags.railTransferCoop) coopWeight += 8;
  if (flags.craftRowCoop) coopWeight += 8;
  if (flags.wildflowerCorridors) coopWeight += 6;
  if (flags.commonsTimeStudio) coopWeight += 8;
  if (flags.solarHydroCommons) coopWeight += 10;
  if (flags.timebankCoop) coopWeight += 6;
  if (flags.watershedRights) coopWeight += 6;
  if (flags.agriComputeBarn) coopWeight += 10;
  if (flags.riverWaterbus) coopWeight += 6;
  if (flags.biosensorLab) coopWeight += 6;

  const sum = corpWeight + coopWeight;
  const corpShare = sum > 0.001 ? clamp(corpWeight / sum, 0, 1) : 0.5;
  return { corpShare, coopShare: 1 - corpShare };
}

function splitByShare(total, corpShare) {
  if (total <= 0) return { corp: 0, coop: 0 };
  const corp = Math.round(total * corpShare);
  return { corp, coop: total - corp };
}

function findMatchingLots(town, pred) {
  const out = [];
  if (!town?.tiles) return out;
  for (let i = 0; i < town.tiles.length; i++) {
    const t = town.tiles[i];
    if (t.lot && pred(t.lot, t)) out.push(t);
  }
  return out;
}

export function planAmbientMix(state, town, opts = {}) {
  const isPhone = Boolean(opts.isPhone);
  const cap = typeof opts.maxAgents === 'number' ? opts.maxAgents : isPhone ? MAX_AMBIENT_PHONE : MAX_AMBIENT_DESKTOP;

  const flags = state?.flags || {};
  const forces = state?.forces || {};
  const jobs = typeof forces.jobs === 'number' ? forces.jobs : 62;
  const mood = typeof forces.mood === 'number' ? forces.mood : 60;
  const energyWater = typeof forces.energyWater === 'number' ? forces.energyWater : 74;
  const population = typeof state?.population === 'number' ? state.population : 11800;
  const vitality = state ? computeVitality(state) : 60;
  const stageBonus = state?.roadStage || 0;
  const event = activeEvent(state);
  const arrivals = event?.kind === 'migration' ? event.severity : 0;

  const automation = computeAutomationLevel(state);
  const { corpShare } = computeOwnershipSplit(state);

  const popFactor = clamp((population - 6000) / 16000, 0.2, 1.45);
  const jobsFactor = clamp((jobs - 8) / 62, 0.1, 1.25);

  // --- 1. ROAD VEHICLES ---
  // Commuter cars scale with jobs + population, shrink when jobs drop or shuttles/robotaxis replace them
  let targetCars = Math.round(
    (4.5 + popFactor * (isPhone ? 5.5 : 8.0)) * (0.24 + jobsFactor * 0.76) +
      stageBonus * 0.45 -
      (flags.shuttleCoop ? 2.5 : 0) -
      (flags.corpRobotaxis ? 1.5 : 0) -
      (flags.lightsOutFactory ? 1 : 0) -
      (flags.austerityActive ? 1 : 0),
  );
  targetCars = clamp(targetCars + arrivals, 1, isPhone ? 9 : 14);

  // Human freight trucks present early, shrink as autonomous trucks take over
  const baseHumanTrucks = isPhone ? 2.6 : 3.6;
  let targetHumanTrucks = Math.max(0, Math.round(baseHumanTrucks * (1 - automation * 1.12)));

  // Autonomous driverless trucks scale with automation + logistics flags
  const hasAutoFreightFlag = Boolean(
    flags.corpWarehouses || flags.lightsOutFactory || flags.robotCrewsCorp || flags.robotCrewsCoop || flags.microfactoryCoop,
  );
  let autoTruckCorp = 0;
  let autoTruckCoop = 0;
  if (automation >= 0.09 || hasAutoFreightFlag) {
    const rawAuto = Math.round(automation * (isPhone ? 4.5 : 6.5));
    const split = splitByShare(rawAuto, corpShare);
    autoTruckCorp = split.corp + (flags.corpWarehouses ? 2 : 0) + (flags.lightsOutFactory ? 1 : 0);
    autoTruckCoop = split.coop + (flags.microfactoryCoop ? 1 : 0);
    // Nuance: co-op freight fleet is calmer & smaller than corp logistics surges
    if (!flags.corpWarehouses && !flags.robotCrewsCorp && autoTruckCoop > (isPhone ? 3 : 4)) {
      autoTruckCoop = isPhone ? 3 : 4;
    }
    const maxAuto = isPhone ? 6 : 9;
    while (autoTruckCorp + autoTruckCoop > maxAuto) {
      if (autoTruckCorp >= autoTruckCoop && autoTruckCorp > 0) autoTruckCorp--;
      else if (autoTruckCoop > 0) autoTruckCoop--;
    }
  }

  // A recession cuts shipments across existing fleets. Keep at least
  // one trip per active operator so their ownership stays visible.
  if (event?.kind === 'recession') {
    const demand = 1 - 0.22 * event.severity;
    const trips = n => n && Math.max(1, Math.round(n * demand));
    targetHumanTrucks = trips(targetHumanTrucks);
    autoTruckCorp = trips(autoTruckCorp);
    autoTruckCoop = trips(autoTruckCoop);
  }

  // Choice-locked transit
  const targetRobotaxis = flags.corpRobotaxis ? (isPhone ? 3 : 4) : 0;
  const targetShuttles = flags.shuttleCoop ? (isPhone ? 2 : 3) : 0;

  // Place-specific DC service vans & fuel tankers
  const activeDcLots = findMatchingLots(town, (l) => l.role === 'tech_plateau' && l.level > 0);
  const hasDc = Boolean(activeDcLots.length > 0 || flags.dcApproved || flags.keystoneOnRidge || flags.meridianOnRidge);
  const dcUsesGas = Boolean(
    hasDc && (flags.dcGasTurbines || activeDcLots.some((t) => t.lot.power === 'gas')),
  );
  const dcUsesSolar = Boolean(
    hasDc && (flags.dcSolarPowered || activeDcLots.some((t) => t.lot.power === 'solar')),
  );
  const dcUsesRiver = Boolean(
    hasDc && (flags.dcRiverCooling || (!flags.dcClosedLoop && activeDcLots.some((t) => t.lot.cooling === 'river'))),
  );
  const dcUsesClosed = Boolean(
    hasDc && (flags.dcClosedLoop || activeDcLots.some((t) => t.lot.cooling === 'closed')),
  );

  const dieselLots = findMatchingLots(town, (l) => l.role === 'energy_site' && l.archetype === 'diesel_yard');
  const hasDieselYard = dieselLots.length > 0;

  let serviceVanCorp = 0;
  let serviceVanCoop = 0;
  if (hasDc) {
    serviceVanCorp = flags.keystoneExpanded && !isPhone ? 2 : 1;
    if (flags.equityDeal) serviceVanCoop += 1;
  }
  if (flags.coopCompute && serviceVanCoop === 0) {
    serviceVanCoop = 1;
  }

  const fuelTankerSpecs = [];
  if (dcUsesGas) {
    fuelTankerSpecs.push({ id: 'tanker_dc_0', dest: 'ridge', style: 'gas' });
    if (!isPhone && flags.keystoneExpanded) {
      fuelTankerSpecs.push({ id: 'tanker_dc_1', dest: 'ridge', style: 'gas' });
    }
  }
  if (hasDieselYard) {
    fuelTankerSpecs.push({ id: 'tanker_diesel_0', dest: 'diesel', style: 'diesel' });
  }

  // --- 2. SIDEWALK DELIVERY BOTS ---
  let deliveryCorp = 0;
  let deliveryCoop = 0;
  const hasDeliveryFlag = Boolean(
    flags.corpWarehouses || flags.robotCrewsCorp || flags.robotCrewsCoop || flags.coopMarket || flags.botLibrary || flags.lightsOutFactory,
  );
  if (automation >= 0.08 || hasDeliveryFlag) {
    const baseDelivery = Math.round(automation * (isPhone ? 5.5 : 8.5));
    const split = splitByShare(baseDelivery, corpShare);
    deliveryCorp = split.corp + (flags.corpWarehouses ? (isPhone ? 3 : 4) : 0) + (flags.robotCrewsCorp ? 2 : 0);
    deliveryCoop =
      split.coop +
      (flags.botLibrary ? 2 : 0) +
      (flags.coopMarket ? 1 : 0) +
      (flags.robotCrewsCoop ? 1 : 0);
    // Nuance: co-op sidewalk bots stay calmer and fewer than corp warehouse swarms
    if (!flags.corpWarehouses && !flags.robotCrewsCorp) {
      deliveryCoop = Math.min(deliveryCoop, isPhone ? 4 : 6);
    }
    const maxDel = isPhone ? 8 : 13;
    while (deliveryCorp + deliveryCoop > maxDel) {
      if (deliveryCorp >= deliveryCoop && deliveryCorp > 0) deliveryCorp--;
      else if (deliveryCoop > 0) deliveryCoop--;
    }
  }

  // --- 3. SIDEWALK WALKERS ---
  let targetWalkers = Math.round(
    (3.5 + popFactor * (isPhone ? 6.5 : 10.5)) * (0.55 + (vitality / 100) * 0.6) +
      stageBonus * 0.6 +
      (flags.coopMarket ? 2 : 0) +
      (flags.shuttleCoop ? 2 : 0) +
      (flags.dividendActive || flags.postLaborCharter ? 2 : 0) -
      (flags.austerityActive ? 2 : 0) -
      (flags.lightsOutFactory && !flags.microfactoryCoop && !flags.makersGuild ? 1 : 0),
  );
  targetWalkers = clamp(targetWalkers + arrivals * 2, 3, isPhone ? 11 : 18);
  const botLibraryCarriers = flags.botLibrary ? Math.min(3, targetWalkers) : 0;

  // --- 4. SITE-SPECIFIC AMBIENT AGENTS ---
  const siteSpecs = [];
  const dcSolarLots = activeDcLots.filter((t) => t.lot.phase !== 'constructing');

  // 4a. Keystone DC solar maintenance bot on the ridge array
  if (dcUsesSolar && dcSolarLots.length > 0) {
    const lotTile = dcSolarLots[0];
    const dcOwner = flags.equityDeal ? 'coop' : 'corp';
    siteSpecs.push({
      id: 'dc_solar_bot_0',
      kind: 'crewBot',
      subRole: 'dcSolarBot',
      owner: dcOwner,
      u: lotTile.u + 0.5,
      v: lotTile.v + 0.34,
      tileU: lotTile.u,
      tileV: lotTile.v,
      zOff: (lotTile.lot.level >= 3 ? 2.48 : 1.88),
      patrolSpan: 0.26,
      phase: 0.4,
      speed: dcOwner === 'corp' ? 0.95 : 0.72,
    });
  }

  // 4b. Solar Co-op maintenance crew (2 people in emerald vests + small cart)
  const solarLots = findMatchingLots(town, (l) => l.role === 'energy_site' && l.archetype === 'solar_field');
  if (flags.solarCoop) {
    const anchor = solarLots[0] || { u: 1, v: 11 };
    const anchor2 = solarLots[1] || anchor;
    siteSpecs.push({
      id: 'solar_crew_0',
      kind: 'solarCrew',
      owner: 'coop',
      hasCart: true,
      u: anchor.u + 0.56,
      v: anchor.v + 0.93,
      tileU: anchor.u,
      tileV: anchor.v,
      zOff: 0.02,
      patrolSpan: 0.16,
      phase: 0.2,
      speed: 0.55,
    });
    siteSpecs.push({
      id: 'solar_crew_1',
      kind: 'solarCrew',
      owner: 'coop',
      hasCart: false,
      u: anchor2.u + 0.52,
      v: anchor2.v + 0.93,
      tileU: anchor2.u,
      tileV: anchor2.v,
      zOff: 0.02,
      patrolSpan: 0.18,
      phase: 2.3,
      speed: 0.5,
    });
  }

  // 4c. Robot work crews at construction sites, depots, and farms
  let crewSeq = 0;
  const addCrewCluster = (tile, owner, count, subRole = 'workCrew') => {
    const offsets = [
      [0.24, 0.86],
      [0.54, 0.89],
      [0.78, 0.82],
    ];
    for (let i = 0; i < count; i++) {
      const [ou, ov] = offsets[i % offsets.length];
      siteSpecs.push({
        id: `crew_${subRole}_${owner}_${tile.u}_${tile.v}_${i}_${crewSeq++}`,
        kind: 'crewBot',
        subRole,
        owner,
        u: tile.u + ou,
        v: tile.v + ov,
        tileU: tile.u,
        tileV: tile.v,
        zOff: 0.04,
        patrolSpan: 0.06,
        phase: (i * 1.9 + tile.u * 0.7) % 6.28,
        speed: owner === 'corp' ? 1.45 : 0.95, // nuance: corp crews hustle faster than co-op
      });
    }
  };

  // Depot activity: lights-out factory, corp robot yard, warehouses, co-op robot workshop, makers guild
  const depotLots = findMatchingLots(town, (l) => l.role === 'depot' && l.level > 0);
  let placedCorpCrew = false;
  let placedCoopCrew = false;
  for (const t of depotLots) {
    const arch = t.lot.archetype;
    if (arch === 'lights_out_factory') {
      // ONLY corp bots outside sealed gate — zero human workers
      addCrewCluster(t, 'corp', isPhone ? 2 : 3, 'factoryBot');
      placedCorpCrew = true;
    } else if (arch === 'robot_corp' || arch === 'corp_warehouse') {
      addCrewCluster(t, 'corp', isPhone ? 2 : 3, 'depotBot');
      placedCorpCrew = true;
    } else if (arch === 'robot_coop') {
      // Co-op crews are slightly fewer/calmer + paired with a human operator
      addCrewCluster(t, 'coop', 2, 'depotBot');
      siteSpecs.push({
        id: `maker_human_${t.u}_${t.v}_0`,
        kind: 'worker',
        owner: 'coop',
        u: t.u + 0.81,
        v: t.v + 0.92,
        tileU: t.u,
        tileV: t.v,
        zOff: 0.04,
        patrolSpan: 0.105,
        phase: 0.9,
        speed: 0.65,
      });
      placedCoopCrew = true;
    } else if (arch === 'makers_guild') {
      // Microfactory / Makers Guild: people + green bots working together
      addCrewCluster(t, 'coop', 2, 'makerBot');
      siteSpecs.push(
        {
          id: `maker_human_${t.u}_${t.v}_0`,
          kind: 'worker',
          owner: 'coop',
          u: t.u + 0.10,
          v: t.v + 0.94,
          tileU: t.u,
          tileV: t.v,
          zOff: 0.04,
          patrolSpan: 0.04,
          phase: 0.4,
          speed: 0.7,
        },
        {
          id: `maker_human_${t.u}_${t.v}_1`,
          kind: 'worker',
          owner: 'coop',
          u: t.u + 0.81,
          v: t.v + 0.92,
          tileU: t.u,
          tileV: t.v,
          zOff: 0.04,
          patrolSpan: 0.105,
          phase: 2.6,
          speed: 0.62,
        },
      );
      placedCoopCrew = true;
    }
  }

  // Fallback depot crew if flags were toggled without depot archetype updating yet
  if (flags.robotCrewsCorp && !placedCorpCrew) {
    addCrewCluster({ u: 6, v: 13 }, 'corp', isPhone ? 2 : 3, 'depotBot');
    placedCorpCrew = true;
  }
  if (flags.robotCrewsCoop && !placedCoopCrew) {
    addCrewCluster({ u: 6, v: 13 }, 'coop', 2, 'depotBot');
    placedCoopCrew = true;
  }

  // Active construction site robot crews when automation is active
  if (automation >= 0.16 || flags.robotCrewsCorp || flags.robotCrewsCoop) {
    const buildLots = findMatchingLots(town, (l) => l.phase === 'constructing' && l.level > 0).slice(0, isPhone ? 1 : 2);
    for (const bt of buildLots) {
      const bOwner =
        bt.lot.owner === 'keystone'
          ? 'corp'
          : bt.lot.owner === 'coop'
            ? 'coop'
            : corpShare >= 0.5
              ? 'corp'
              : 'coop';
      addCrewCluster(bt, bOwner, bOwner === 'corp' ? (isPhone ? 2 : 3) : 2, 'buildBot');
    }
  }

  // 4d. Farm choice signatures: agriCoop (green bots + human farmers) vs agriCorp (corp rover + drone convoy)
  const farmBarns = findMatchingLots(town, (l) => l.role === 'farm_barn');
  const farmFields = findMatchingLots(town, (l) => l.role === 'farm_field' && l.level > 0);
  if (flags.agriCoop) {
    const f1 = farmBarns[0] || { u: 16, v: 4 };
    const f2 = farmFields[1] || farmBarns[1] || { u: 16, v: 10 };
    addCrewCluster(f1, 'coop', 2, 'farmBot');
    siteSpecs.push(
      {
        id: 'agri_coop_farmer_0',
        kind: 'worker',
        owner: 'coop',
        u: f1.u + 0.81,
        v: f1.v + 0.90,
        tileU: f1.u,
        tileV: f1.v,
        zOff: 0.04,
        patrolSpan: 0.105,
        phase: 1.1,
        speed: 0.58,
      },
      {
        id: 'agri_coop_farmer_1',
        kind: 'worker',
        owner: 'coop',
        u: f2.u + 0.44,
        v: f2.v + 0.93,
        tileU: f2.u,
        tileV: f2.v,
        zOff: 0.04,
        patrolSpan: 0.2,
        phase: 3.1,
        speed: 0.55,
      },
    );
  } else if (flags.agriCorp) {
    const f1 = farmBarns[0] || { u: 16, v: 4 };
    addCrewCluster(f1, 'corp', 2, 'farmBot');
  }

  // 4e. Union Strike picket line (5-6 strikers with signs in front of the 'tense' lot)
  if (flags.unionStrike) {
    const tenseLots = findMatchingLots(town, (l) => l.condition === 'tense');
    const picketLot = tenseLots[0] || depotLots[0] || { u: 6, v: 13 };
    const picketCount = isPhone ? 5 : 6;
    for (let i = 0; i < picketCount; i++) {
      const frac = picketCount > 1 ? i / (picketCount - 1) : 0.5;
      siteSpecs.push({
        id: `picket_${i}`,
        kind: 'picket',
        owner: 'human',
        u: picketLot.u + 0.12 + frac * 0.76,
        v: picketLot.v + 0.94,
        tileU: picketLot.u,
        tileV: picketLot.v,
        zOff: 0.04,
        patrolSpan: 0.06,
        phase: i * 0.25,
        speed: 1.15,
        signColor: i % 2 === 0 ? '#e35542' : '#f0b63a',
      });
    }
  }

  // 4f. Idle people at Town Square / Plaza (grow as jobs collapse; nuance: small residue even in good automated towns)
  const plazaTiles = findMatchingLots(
    town,
    (l) => l.role === 'civic_square' && l.slotIndex > 0 && l.archetype !== 'storage_units',
  );
  const plazaAnchors = plazaTiles.length > 0 ? plazaTiles : [{ u: 9, v: 7 }, { u: 10, v: 7 }];

  const jobLossIdle = Math.max(0, Math.round((56 - jobs) / 6.5));
  let targetIdle = jobLossIdle + (flags.austerityActive ? 2 : 0);
  // Nuance: even a thriving automated co-op town still has a couple of idle folks at the square
  if (automation >= 0.32 && targetIdle < 2) targetIdle = 2;
  targetIdle = clamp(targetIdle, 0, isPhone ? 5 : 8);

  const isRelaxedPostLabor = Boolean((flags.dividendActive || flags.postLaborCharter) && mood >= 58);
  // Keep the center clear for the fountain, market tents and shade trees.
  // Benches occupy the strips just south of the fountain.
  const idleOffsets = [
    [0.14, 0.33], [0.86, 0.34], [0.14, 0.50], [0.86, 0.50],
    [0.14, 0.66], [0.88, 0.66], [0.34, 0.94], [0.63, 0.94],
  ];
  for (let i = 0; i < targetIdle; i++) {
    const pt = plazaAnchors[i % plazaAnchors.length];
    const [ou, ov] = idleOffsets[i % idleOffsets.length];
    siteSpecs.push({
      id: `idle_${i}`,
      kind: 'idle',
      owner: 'human',
      relaxed: isRelaxedPostLabor,
      u: pt.u + ou,
      v: pt.v + ov,
      tileU: pt.u,
      tileV: pt.v,
      zOff: 0.04,
      patrolSpan: 0.02,
      phase: i * 1.4,
      speed: 0.35,
    });
  }

  // 4g. High mood gatherings (mood >= 65) at Town Square, Supper Hall, Co-op Market
  if (mood >= 65) {
    const gatherSqCount = mood >= 78 ? (isPhone ? 4 : 6) : (isPhone ? 3 : 4);
    // Pairs meet on the north side, facing their conversation partner.
    const gatherPts = [
      [0.30, 0.18], [0.49, 0.18], [0.65, 0.18],
      [0.84, 0.18], [0.42, 0.05], [0.61, 0.05],
    ];
    for (let i = 0; i < gatherSqCount; i++) {
      const pt = plazaAnchors[Math.floor(i / 2) % plazaAnchors.length];
      const [ou, ov] = gatherPts[i % gatherPts.length];
      siteSpecs.push({
        id: `gather_sq_${i}`,
        kind: 'gather',
        subRole: 'plaza',
        du: i % 2 ? -1 : 1,
        dv: 0,
        owner: 'human',
        u: pt.u + ou,
        v: pt.v + ov,
        tileU: pt.u,
        tileV: pt.v,
        zOff: 0.04,
        patrolSpan: 0.04,
        phase: i * 1.3 + 0.5,
        speed: 0.9,
      });
    }

    if (flags.supperHalls) {
      const supperLot = findMatchingLots(town, (l) => l.archetype === 'supper_hall')[0] || { u: 11, v: 9 };
      const tableSpots = [
        [0.24, 0.93], [0.40, 0.93], [0.60, 0.93], [0.76, 0.93],
      ];
      const supperCount = isPhone ? 3 : 4;
      for (let i = 0; i < supperCount; i++) {
        const [ou, ov] = tableSpots[i];
        siteSpecs.push({
          id: `gather_supper_${i}`,
          kind: 'gather',
          subRole: 'supper',
          du: 0, dv: -1,
          owner: 'human',
          u: supperLot.u + ou,
          v: supperLot.v + ov,
          tileU: supperLot.u,
          tileV: supperLot.v,
          zOff: 0.06,
          patrolSpan: 0.02,
          phase: i * 1.7,
          speed: 0.8,
        });
      }
    }

    if (flags.coopMarket && (flags.dividendActive || flags.postLaborCharter || mood >= 70)) {
      const marketLot = findMatchingLots(town, (l) => l.archetype === 'coop_market')[0];
      if (marketLot) {
        const mSpots = [
          [0.25, 0.98], [0.52, 0.98], [0.76, 0.98],
        ];
        const mCount = isPhone ? 2 : 3;
        for (let i = 0; i < mCount; i++) {
          siteSpecs.push({
            id: `gather_market_${i}`,
            kind: 'gather',
            subRole: 'market',
            du: 0, dv: -1,
            owner: 'human',
            u: marketLot.u + mSpots[i][0],
            v: marketLot.v + mSpots[i][1],
            tileU: marketLot.u,
            tileV: marketLot.v,
            zOff: 0.04,
            patrolSpan: 0.06,
            phase: i * 1.5,
            speed: 0.85,
          });
        }
      }
    }
  }

  // --- 5. DRONES (preserve existing kinds: fire_scout, patrol, insurer + new harvester) ---
  const drones = [];
  if (flags.townFireBots) {
    drones.push(
      { id: 'fire_0', kind: 'fire_scout', owner: 'coop', cx: 2.6, cy: 2.4, rx: 1.9, ry: 1.7, speed: 0.48, phase: 0.4, z: 3.1 },
      { id: 'fire_1', kind: 'fire_scout', owner: 'coop', cx: 3.2, cy: 3.4, rx: 2.2, ry: 1.5, speed: -0.42, phase: 3.3, z: 3.4 },
    );
  }
  if (flags.surveillanceDrones) {
    drones.push(
      { id: 'patrol_0', kind: 'patrol', owner: 'corp', cx: 8.5, cy: 8.0, rx: 3.2, ry: 2.4, speed: 0.56, phase: 0.0, z: 3.3 },
      { id: 'patrol_1', kind: 'patrol', owner: 'corp', cx: 7.2, cy: 10.2, rx: 2.6, ry: 2.0, speed: -0.5, phase: 2.1, z: 3.0 },
      { id: 'patrol_2', kind: 'patrol', owner: 'corp', cx: 10.6, cy: 6.4, rx: 2.4, ry: 2.2, speed: 0.45, phase: 4.2, z: 3.5 },
    );
  }
  if (flags.insurerDrones) {
    drones.push(
      { id: 'insurer_0', kind: 'insurer', owner: 'corp', cx: 6.5, cy: 7.5, rx: 2.8, ry: 2.6, speed: 0.52, phase: 1.2, z: 2.9 },
      { id: 'insurer_1', kind: 'insurer', owner: 'corp', cx: 10.4, cy: 11.0, rx: 2.5, ry: 2.3, speed: -0.48, phase: 4.5, z: 3.1 },
    );
  }
  if (flags.agriCorp) {
    // Corporate harvester drone convoy sweeping monocrop rows on east bank
    drones.push(
      { id: 'harvester_0', kind: 'harvester', owner: 'corp', cx: 16.5, cy: 5.5, rx: 0.6, ry: 2.4, speed: 0.55, phase: 0.0, z: 1.85 },
      { id: 'harvester_1', kind: 'harvester', owner: 'corp', cx: 16.5, cy: 11.5, rx: 0.6, ry: 2.4, speed: 0.55, phase: 1.6, z: 1.85 },
    );
  }
  if (flags.medicDroneCoop) {
    // Clinic-owned co-op medical supply drones running between Valley Clinic and outer farms/hollows
    drones.push(
      { id: 'medic_coop_0', kind: 'medic_coop', owner: 'coop', cx: 12.6, cy: 10.2, rx: 3.1, ry: 1.6, speed: 0.62, phase: 0.3, z: 2.85 },
      { id: 'medic_coop_1', kind: 'medic_coop', owner: 'coop', cx: 6.4, cy: 12.2, rx: 3.0, ry: 2.0, speed: -0.58, phase: 2.8, z: 3.05 },
    );
  } else if (flags.corpAirMedic) {
    // Subscription air-medic franchise drones patrolling between the clinic and upper ridge estates
    drones.push(
      { id: 'medic_corp_0', kind: 'medic_corp', owner: 'corp', cx: 12.4, cy: 10.0, rx: 3.0, ry: 1.8, speed: 0.72, phase: 0.8, z: 2.9 },
      { id: 'medic_corp_1', kind: 'medic_corp', owner: 'corp', cx: 6.0, cy: 6.6, rx: 3.2, ry: 2.4, speed: -0.66, phase: 3.5, z: 3.1 },
    );
  }

  // --- 6. CEDAR RIVER WATERCRAFT ---
  const boats = [];
  if (flags.riverBarges || flags.riverWaterbus) {
    boats.push(
      { id: 'coop_barge_0', kind: 'coop_barge', owner: 'coop', v0: 4.2, dir: 1, speed: 0.42, lane: -0.14, color: LIVERIES.coop.body },
      { id: 'coop_barge_1', kind: 'coop_barge', owner: 'coop', v0: 13.6, dir: -1, speed: 0.40, lane: 0.14, color: LIVERIES.coop.body },
      { id: 'kayak_lane_0', kind: 'kayak', owner: 'human', v0: 9.8, dir: 1, speed: 0.34, lane: 0.24, color: '#e57c3a' },
    );
  } else if (flags.corpRiverFreight) {
    boats.push(
      { id: 'corp_barge_0', kind: 'corp_barge', owner: 'corp', v0: 2.5, dir: 1, speed: 0.68, lane: -0.14, color: LIVERIES.corp.body },
      { id: 'corp_barge_1', kind: 'corp_barge', owner: 'corp', v0: 10.2, dir: 1, speed: 0.64, lane: 0.14, color: LIVERIES.corp.body },
      { id: 'corp_barge_2', kind: 'corp_barge', owner: 'corp', v0: 15.0, dir: -1, speed: 0.66, lane: -0.12, color: LIVERIES.corp.body },
    );
  } else if (flags.kayakRiver) {
    boats.push(
      { id: 'kayak_0', kind: 'kayak', owner: 'human', v0: 3.4, dir: 1, speed: 0.34, lane: -0.16, color: '#e05d44' },
      { id: 'kayak_1', kind: 'kayak', owner: 'human', v0: 10.6, dir: -1, speed: 0.32, lane: 0.18, color: '#e8aa35' },
      { id: 'kayak_2', kind: 'kayak', owner: 'human', v0: 14.2, dir: -1, speed: 0.36, lane: -0.12, color: '#2aa887' },
    );
  } else if (energyWater >= 62 && vitality >= 54) {
    boats.push(
      { id: 'kayak_calm_0', kind: 'kayak', owner: 'human', v0: 5.5, dir: 1, speed: 0.30, lane: -0.14, color: '#e06748' },
      { id: 'kayak_calm_1', kind: 'kayak', owner: 'human', v0: 13.4, dir: -1, speed: 0.28, lane: 0.16, color: '#e5a838' },
    );
  }

  // --- 7. SITE EFFECTS (cooling shimmers & river cooling pipe pulses — not counted as agents) ---
  const siteEffects = [];
  for (const t of activeDcLots) {
    if (t.lot.phase === 'constructing') continue;
    const h = t.lot.level >= 3 ? 2.45 : 1.85;
    if (dcUsesRiver && t.lot.cooling === 'river') {
      siteEffects.push({ kind: 'river_pulse', u: t.u, v: t.v, elev: t.elev, h });
    } else if (dcUsesClosed && t.lot.cooling === 'closed') {
      siteEffects.push({ kind: 'fan_shimmer', u: t.u, v: t.v, elev: t.elev, h });
    }
  }

  // --- 8. HARD CAP ENFORCEMENT (preserve choice signatures first, trim generic fillers) ---
  const plan = {
    automation,
    corpShare,
    cap,
    vehicles: {
      car: targetCars,
      humanTruck: targetHumanTrucks,
      autoTruck: { corp: autoTruckCorp, coop: autoTruckCoop },
      robotaxi: targetRobotaxis,
      shuttle: targetShuttles,
      serviceVan: { corp: serviceVanCorp, coop: serviceVanCoop },
      fuelTankers: fuelTankerSpecs,
    },
    deliveryBots: { corp: deliveryCorp, coop: deliveryCoop },
    walkers: targetWalkers,
    botLibraryCarriers,
    siteSpecs,
    drones,
    boats,
    siteEffects,
  };

  const countTotal = () =>
    plan.vehicles.car +
    plan.vehicles.humanTruck +
    plan.vehicles.autoTruck.corp +
    plan.vehicles.autoTruck.coop +
    plan.vehicles.robotaxi +
    plan.vehicles.shuttle +
    plan.vehicles.serviceVan.corp +
    plan.vehicles.serviceVan.coop +
    plan.vehicles.fuelTankers.length +
    plan.deliveryBots.corp +
    plan.deliveryBots.coop +
    plan.walkers +
    plan.siteSpecs.length +
    plan.drones.length +
    plan.boats.length;

  let guard = 0;
  while (countTotal() > cap && guard++ < 200) {
    if (plan.walkers > 3) {
      plan.walkers--;
    } else if (plan.vehicles.car > 1) {
      plan.vehicles.car--;
    } else if (plan.deliveryBots.corp + plan.deliveryBots.coop > 4) {
      if (plan.deliveryBots.corp >= plan.deliveryBots.coop && plan.deliveryBots.corp > 1) plan.deliveryBots.corp--;
      else if (plan.deliveryBots.coop > 1) plan.deliveryBots.coop--;
      else break;
    } else {
      // Trim excess idle or gather entries while keeping signatures present
      const idleIdx = findLastIndex(plan.siteSpecs, (s) => s.kind === 'idle');
      const idleCount = plan.siteSpecs.filter((s) => s.kind === 'idle').length;
      if (idleCount > 2 && idleIdx >= 0) {
        plan.siteSpecs.splice(idleIdx, 1);
        continue;
      }
      const gatherIdx = findLastIndex(plan.siteSpecs, (s) => s.kind === 'gather');
      const gatherCount = plan.siteSpecs.filter((s) => s.kind === 'gather').length;
      if (gatherCount > 2 && gatherIdx >= 0) {
        plan.siteSpecs.splice(gatherIdx, 1);
        continue;
      }
      if (plan.vehicles.autoTruck.corp + plan.vehicles.autoTruck.coop > 2) {
        if (plan.vehicles.autoTruck.corp >= plan.vehicles.autoTruck.coop && plan.vehicles.autoTruck.corp > 1) {
          plan.vehicles.autoTruck.corp--;
        } else if (plan.vehicles.autoTruck.coop > 1) {
          plan.vehicles.autoTruck.coop--;
        } else {
          break;
        }
        continue;
      }
      if (plan.vehicles.humanTruck > 0) {
        plan.vehicles.humanTruck--;
        continue;
      }
      if (plan.walkers > 1) {
        plan.walkers--;
        continue;
      }
      break;
    }
  }

  plan.botLibraryCarriers = Math.min(plan.botLibraryCarriers, plan.walkers);
  return plan;
}

function findLastIndex(arr, pred) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (pred(arr[i])) return i;
  }
  return -1;
}
