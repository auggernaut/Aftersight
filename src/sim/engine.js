import { CARDS, CARD_BY_ID } from '../data/cards.js';
import { hash2 } from './rng.js';
import {
  MILESTONES,
  applyForceDeltas,
  clamp,
  computeVitality,
  createInitialState,
  formatMonth,
} from './state.js';
import { createTown, evolveTown, tickConstruction } from './town.js';
import { createAgentWorld, stepAgents, syncAgentCounts } from './agents.js';

const SAVE_KEY = 'aftersight_v2_save';
const BASE_MONTH_SECONDS = 4.2;

export class GameEngine {
  constructor({ onStateChange, onCardOpen, onCardClose, onToast, onMilestone, onSpotsChanged } = {}) {
    this.onStateChange = onStateChange || (() => {});
    this.onCardOpen = onCardOpen || (() => {});
    this.onCardClose = onCardClose || (() => {});
    this.onToast = onToast || (() => {});
    this.onMilestone = onMilestone || (() => {});
    this.onSpotsChanged = onSpotsChanged || (() => {});

    this.speed = 1; // 0 = paused, 1 = normal, 2 = fast
    this.running = false;
    this.monthAccumulator = 0;

    this.state = createInitialState();
    this.town = createTown(this.state.seed);
    this.agents = createAgentWorld(this.town);
    evolveTown(this.town, this.state, { isInit: true });
    syncAgentCounts(this.agents, this.state, this.town);
  }

  hasSavedGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed && (parsed.version === 3 || parsed.version === 2) && typeof parsed.month === 'number');
    } catch {
      return false;
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota or private mode issues
    }
  }

  clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Ignore
    }
  }

  newGame(seed = 202603) {
    this.state = createInitialState(seed);
    this.town = createTown(this.state.seed);
    this.agents = createAgentWorld(this.town);
    this.monthAccumulator = 0;
    this.speed = 1;
    this.running = true;
    evolveTown(this.town, this.state, { isInit: true });
    syncAgentCounts(this.agents, this.state, this.town);
    this.save();
    this.onStateChange(this.state, this.town);
  }

  loadSavedGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || (parsed.version !== 3 && parsed.version !== 2)) return false;
      if (parsed.version === 2) {
        parsed.version = 3;
        parsed.roadStage = parsed.roadStage || 0;
        parsed.tileMeta = parsed.tileMeta || {};
      }
      if (typeof parsed.treasury !== 'number') parsed.treasury = 12;
      if (typeof parsed.monthlyNet !== 'number') parsed.monthlyNet = 0;
      if (parsed.flags && parsed.flags.dcApproved && !parsed.flags.keystoneOnRidge && !parsed.flags.meridianOnRidge) {
        parsed.flags.keystoneOnRidge = true;
      }
      this.state = parsed;
      this.town = createTown(this.state.seed || 202603);
      this.agents = createAgentWorld(this.town);
      this.monthAccumulator = 0;
      this.speed = 1;
      this.running = true;
      evolveTown(this.town, this.state, { isInit: Object.keys(this.state.tileMeta || {}).length === 0 });
      syncAgentCounts(this.agents, this.state, this.town);
      this.onStateChange(this.state, this.town);
      if (this.state.activeCardId && CARD_BY_ID[this.state.activeCardId]) {
        this.onCardOpen(CARD_BY_ID[this.state.activeCardId], this.state);
      }
      return true;
    } catch {
      return false;
    }
  }

  setSpeed(speed) {
    this.speed = speed;
    this.onStateChange(this.state, this.town);
  }

  tickVisual(dt) {
    stepAgents(this.agents, this.town, this.state, dt);

    if (!this.running || this.speed === 0 || this.state.activeCardId) {
      return;
    }

    const mult = this.speed === 2 ? 2.4 : 1;
    this.monthAccumulator += dt * mult;

    while (this.monthAccumulator >= BASE_MONTH_SECONDS) {
      this.monthAccumulator -= BASE_MONTH_SECONDS;
      this.advanceOneMonth();
      if (this.state.activeCardId) {
        this.monthAccumulator = 0;
        break;
      }
    }
  }

  computeMonthlyCashflow(state) {
    const f = state.forces;
    const fl = state.flags;

    // Modest local tax base tied to population & household economic health
    const popBase = ((state.population - 10500) / 10000) * 0.22;
    const econBase = (f.jobs * 0.45 + f.wealthSpread * 0.55 - 55) * 0.0055;
    let net = popBase + econBase;

    // Data-center revenue depends on deal structure and vesting
    if (fl.dcApproved) {
      if (fl.bigEquity) {
        net += fl.equityRevenueActive ? 0.85 : -0.26;
      } else {
        net += 0.24 + (fl.equityRevenueActive ? 0.30 : 0);
      }
    }
    if (fl.keystoneExpanded) {
      net += fl.equityDeal ? 0.32 : 0.16;
    }

    // Productive locally owned assets earn ongoing revenue once built/mature
    if (fl.coopComputeMature) net += 0.28;
    else if (fl.coopComputeSmall) net += 0.10;
    if (fl.solarCoopMature) net += 0.24;
    if (fl.robotCrewsCoop) net += 0.15;
    if (fl.agriCoop) net += 0.12;
    if (fl.openLicenseRevenue) net += 0.38;
    if (fl.coopProManagers) net += 0.18;
    if (fl.curbFeeActive) net += 0.14;
    if (fl.muniFiber) net += 0.16;
    if (fl.gridExportProfit) net += 0.22;
    if (fl.openScienceLab) net += 0.18;
    if (fl.microfactoryCoop) net += 0.16;
    if (fl.districtHeatLoop) net += 0.10;
    if (fl.dataCoop) net += 0.12;
    if (fl.regionalHosting) net += 0.18;
    if (fl.agrivoltaics) net += 0.14;
    if (fl.riverBarges) net += 0.10;
    if (fl.hardwareRefurb) net += 0.10;

    // Ongoing public services & dividends carry real monthly upkeep
    if (fl.dividendActive) net -= fl.kidsTrust ? 0.45 : 0.62;
    if (fl.hybridClinic) net -= 0.18;
    if (fl.makersGuild) net -= 0.14;
    if (fl.civicHall) net -= 0.12;
    if (fl.landTrust) net -= 0.12;
    if (fl.coopMarket) net -= 0.08;
    if (fl.schoolLocalAi) net -= 0.09;
    if (fl.shuttleCoop) net -= 0.10;
    if (fl.elderCareCoop) net -= 0.12;
    if (fl.valleyAssistant) net -= 0.10;
    if (fl.localNewsroom) net -= 0.05;
    if (fl.civicArtsCommons) net -= 0.10;
    if (fl.preventiveCareFree) net -= 0.14;
    if (fl.supperHalls) net -= 0.08;
    if (fl.civicFellows) net -= 0.10;
    if (fl.botLibrary) net -= 0.06;
    if (fl.austerityActive) net += 0.34;

    // Environmental & remediation strain from polluting designs
    if (fl.dcRiverCooling && !fl.farmWaterProtected) net -= 0.14;
    if (fl.dieselEmergency) net -= 0.15;

    // Municipal bond interest when borrowing in deficit
    const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
    if (treasury < 0) {
      net -= Math.min(0.65, Math.abs(treasury) * 0.038);
    }

    return +net.toFixed(2);
  }

  advanceOneMonth() {
    const s = this.state;
    s.month += 1;

    // 0. Advance active construction & teardown timers
    tickConstruction(s);

    // 1. Resolve any delayed consequences due this month
    const due = [];
    const remaining = [];
    for (const item of s.delayed) {
      if (item.triggerMonth <= s.month) due.push(item);
      else remaining.push(item);
    }
    s.delayed = remaining;

    for (const item of due) {
      applyForceDeltas(s, item.effects);
      if (item.setFlags) {
        for (const fl of item.setFlags) s.flags[fl] = true;
      }
      if (item.clearFlags) {
        for (const fl of item.clearFlags) delete s.flags[fl];
      }
      if (item.queueCard && !s.seenCards[item.queueCard] && !s.cardQueue.includes(item.queueCard)) {
        s.cardQueue.unshift(item.queueCard);
        s.nextCardMonth = Math.min(s.nextCardMonth, s.month);
      }
      if (item.toast) {
        this.onToast(item.toast, 'delayed');
      }
    }

    // 2. Underlying systemic drift (singularity wave + ownership vs. enclosure + treasury)
    const f = s.forces;
    const years = s.month / 12;

    const automationDrag = years > 1 ? -0.35 - Math.min(0.45, years * 0.06) : -0.15;
    const corpBotDrag = s.flags.robotCrewsCorp && !s.flags.robotCrewsCoop ? -0.45 : 0;
    const localWorkLift = (s.flags.makersGuild ? 0.30 : 0) + (s.flags.robotCrewsCoop ? 0.25 : 0);
    f.jobs = clamp(f.jobs + automationDrag + corpBotDrag + localWorkLift);

    const ownershipDividend = (f.localOwnership - 36) * 0.011;
    const corporateDrain = Math.max(0, f.corporatePresence - f.localOwnership * 1.1) * 0.018;
    const dividendBonus = s.flags.dividendActive ? 0.22 : 0;
    const kidsTrustBonus = s.flags.kidsTrust ? 0.14 : 0;

    f.wealthSpread = clamp(f.wealthSpread + ownershipDividend - corporateDrain + dividendBonus);

    let envDrift = 0.04;
    if (s.flags.dcRiverCooling && !s.flags.farmWaterProtected) envDrift -= 0.42;
    if (s.flags.dcGasTurbines) envDrift -= 0.38;
    if (s.flags.dieselEmergency) envDrift -= 0.32;
    if (s.flags.solarCoop) envDrift += 0.28;
    if (s.flags.agriCoop) envDrift += 0.14;
    f.energyWater = clamp(f.energyWater + envDrift);

    // Monthly municipal cashflow & debt tension
    s.monthlyNet = this.computeMonthlyCashflow(s);
    const prevTreasury = typeof s.treasury === 'number' ? s.treasury : 12;
    s.treasury = clamp(+(prevTreasury + s.monthlyNet).toFixed(2), -40, 80);

    if (s.treasury <= -2 && !s.flags._inDeficit) {
      s.flags._inDeficit = true;
      this.onToast('Town treasury dipped into deficit—municipal borrowing costs rising.', 'delayed');
    } else if (s.treasury >= 2 && s.flags._inDeficit) {
      delete s.flags._inDeficit;
      this.onToast('Cedar Valley’s treasury is back in the black.', 'delayed');
    }

    const fiscalMoodDrag = s.treasury < -5 ? -0.35 : s.flags.austerityActive ? -0.25 : 0;
    const fiscalTrustDrag = s.treasury < -5 ? -0.25 : 0;

    const incomeFloor = Math.min(100, f.jobs * 0.5 + f.wealthSpread * 0.45 + f.localOwnership * 0.32);
    const moodTarget = incomeFloor * 0.55 + f.trust * 0.25 + f.energyWater * 0.20 + (s.flags.civicHall ? 5 : 0) + (s.flags.hybridClinic ? 4 : 0);
    f.mood = clamp(f.mood + (moodTarget - f.mood) * 0.08 + kidsTrustBonus * 0.45 + fiscalMoodDrag);

    const trustTarget = f.mood * 0.48 + f.wealthSpread * 0.32 + f.localOwnership * 0.20 - (s.flags.unionStrike ? 12 : 0);
    f.trust = clamp(f.trust + (trustTarget - f.trust) * 0.055 + fiscalTrustDrag);

    const vitality = computeVitality(s);
    let popDelta = (vitality - 50) * 6.0;
    if (s.flags.kidsTrust) popDelta += 26;
    if (s.flags.landTrust) popDelta += 18;
    if (s.flags.keystoneLeft && f.localOwnership < 28) popDelta -= 35;
    s.population = Math.max(4800, Math.min(38000, Math.round(s.population + popDelta)));

    // 3. Check permanent town-to-city milestones
    this.checkMilestones();

    // 4. Recompute living town lots, expansion roads & agent network
    const { changedSpots } = evolveTown(this.town, s);
    syncAgentCounts(this.agents, s, this.town);
    if (changedSpots.length > 0 && changedSpots[0].priority >= 6) {
      this.onSpotsChanged(changedSpots);
    }

    // 5. Check if a decision card should arrive
    if (!s.activeCardId && s.month >= s.nextCardMonth) {
      const nextCard = this.pickNextCard();
      if (nextCard) {
        s.activeCardId = nextCard.id;
        this.onCardOpen(nextCard, s);
      } else {
        s.nextCardMonth = s.month + 3;
      }
    }

    this.save();
    this.onStateChange(s, this.town);
  }

  checkMilestones() {
    const s = this.state;
    const f = s.forces;
    for (const m of MILESTONES) {
      if (
        m.id > s.highestMilestone &&
        s.population >= m.minPop &&
        f.mood >= m.minMood &&
        f.wealthSpread >= m.minWealth &&
        f.localOwnership >= m.minOwn
      ) {
        s.highestMilestone = m.id;
        this.onMilestone(m);
        this.onToast(`Milestone reached: Cedar Valley is now a ${m.name}!`, 'milestone');
      }
    }
  }

  isCardEligible(card) {
    const s = this.state;
    if (!card.repeatable && s.seenCards[card.id]) return false;
    if (card.repeatable && s.cooldowns[card.id] && s.month < s.cooldowns[card.id]) return false;

    const c = card.conditions || {};
    if (typeof c.minMonth === 'number' && s.month < c.minMonth) return false;
    if (typeof c.maxMonth === 'number' && s.month > c.maxMonth) return false;
    if (c.requireFlags) {
      for (const fl of c.requireFlags) {
        if (!s.flags[fl]) return false;
      }
    }
    if (c.excludeFlags) {
      for (const fl of c.excludeFlags) {
        if (s.flags[fl]) return false;
      }
    }
    if (c.minForces) {
      for (const [k, minVal] of Object.entries(c.minForces)) {
        if ((s.forces[k] ?? 0) < minVal) return false;
      }
    }
    if (c.maxForces) {
      for (const [k, maxVal] of Object.entries(c.maxForces)) {
        if ((s.forces[k] ?? 100) > maxVal) return false;
      }
    }
    const treasury = typeof s.treasury === 'number' ? s.treasury : 12;
    if (typeof c.minTreasury === 'number' && treasury < c.minTreasury) return false;
    if (typeof c.maxTreasury === 'number' && treasury > c.maxTreasury) return false;
    return true;
  }

  pickNextCard() {
    const s = this.state;
    while (s.cardQueue.length > 0) {
      const id = s.cardQueue.shift();
      const card = CARD_BY_ID[id];
      if (card && this.isCardEligible(card)) return card;
    }

    const eligible = CARDS.filter((c) => this.isCardEligible(c));
    if (!eligible.length) return null;

    // 1. Urgent, crisis, reactive-arc and era-milestone cards (>= 88) always trigger promptly
    const urgent = eligible.filter((c) => (c.priority || 0) >= 88);
    if (urgent.length > 0) {
      urgent.sort((a, b) => (b.priority || 0) - (a.priority || 0));
      const topUrgent = urgent[0].priority || 0;
      const band = urgent.filter((c) => (c.priority || 0) >= topUrgent - 2);
      const r = hash2(s.seed || 202603, s.decisionsMade * 37 + s.month, 311);
      return band[Math.floor(r * band.length) % band.length];
    }

    // 2. General deck: weighted seeded sampling across all eligible civic cards
    //    so mid-priority post-labor & abundance cards aren't starved out behind high-priority ones.
    const storyPool = eligible.filter((c) => !c.repeatable);
    const pulsePool = eligible.filter((c) => c.repeatable);
    const recentIds = new Set(s.history.slice(-4).map((h) => h.cardId));
    const recentHadPulse = [...recentIds].some((id) => CARD_BY_ID[id]?.repeatable);
    const allowPulse = s.decisionsMade >= 5 && !recentHadPulse && pulsePool.length > 0;

    const pool = storyPool.length > 0 ? (allowPulse ? [...storyPool, ...pulsePool] : storyPool) : pulsePool;
    const lastCardId = s.history.length > 0 ? s.history[s.history.length - 1].cardId : null;
    const lastTag = lastCardId && CARD_BY_ID[lastCardId] ? CARD_BY_ID[lastCardId].tag : null;

    const weights = pool.map((card) => {
      let w = card.repeatable ? 10 : Math.max(4, (card.priority || 60) - 52);
      // Slight freshness boost for cards unlocked recently vs. long-available staples
      const minM = card.conditions?.minMonth ?? 0;
      if (!card.repeatable && s.month - minM <= 9) w *= 1.25;
      // Avoid back-to-back cards on the exact same topic when other topics exist
      if (lastTag && card.tag === lastTag) w *= 0.25;
      return w;
    });

    const total = weights.reduce((sum, w) => sum + w, 0);
    let roll = hash2(s.seed || 202603, s.decisionsMade * 41 + s.month * 7, 917) * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  getActiveCard() {
    return this.state.activeCardId ? CARD_BY_ID[this.state.activeCardId] || null : null;
  }

  chooseOption(optionId) {
    const s = this.state;
    const card = this.getActiveCard();
    if (!card) return null;

    const option = card.options.find((o) => o.id === optionId);
    if (!option) return null;

    s.seenCards[card.id] = s.month;
    if (card.repeatable) {
      s.cooldowns[card.id] = s.month + (card.cooldownMonths || 18);
    }

    const prevFlags = { ...s.flags };
    applyForceDeltas(s, option.effects);
    if (option.setFlags) {
      for (const fl of option.setFlags) s.flags[fl] = true;
    }
    if (option.clearFlags) {
      for (const fl of option.clearFlags) delete s.flags[fl];
    }

    if (option.delayed && option.delayed.length) {
      for (const d of option.delayed) {
        s.delayed.push({
          triggerMonth: s.month + (d.months || 6),
          effects: d.effects || {},
          setFlags: d.setFlags || null,
          clearFlags: d.clearFlags || null,
          queueCard: d.queueCard || null,
          toast: d.toast || null,
        });
      }
    }

    s.decisionsMade += 1;
    s.history.push({
      month: s.month,
      date: formatMonth(s.month),
      cardId: card.id,
      optionId: option.id,
      label: option.label,
    });
    if (s.history.length > 40) s.history.shift();

    s.activeCardId = null;
    s.nextCardMonth = s.month + (s.month < 10 ? 2 : 3);

    this.checkMilestones();
    const { changedSpots } = evolveTown(this.town, s);
    syncAgentCounts(this.agents, s, this.town);

    // Emit targeted visual pulses for street, sky & civic choices that don't swap a lot's signature
    const worldPulses = [
      ['shuttleCoop', 8, 8, 'coop', 'Co-op Electric Shuttles'],
      ['corpRobotaxis', 8, 8, 'corp', 'Corporate Robotaxis'],
      ['streetCanopy', 8, 8, 'coop', 'Shaded Oak Streets'],
      ['corpStreets', 8, 8, 'corp', 'Corporate Sensor Poles'],
      ['muniFiber', 8, 8, 'coop', 'Open Municipal Fiber'],
      ['surveillanceDrones', 8, 8, 'warn', 'Patrol Drones Deployed'],
      ['insurerDrones', 7, 7, 'warn', 'Insurer Roof Drones'],
      ['townFireBots', 2, 2, 'coop', 'Ridge Fire-Scout Drones'],
      ['noiseCapped', 2, 2, 'coop', '55 dB Acoustic Berm'],
      ['localNewsroom', 7, 9, 'coop', 'Cedar Valley Gazette'],
      ['commonsCharter', 9, 6, 'coop', 'Commons Charter'],
      ['postLaborCharter', 9, 6, 'coop', '24-Hour Civic Workweek'],
      ['agrivoltaics', 16, 4, 'coop', 'Agrivoltaic Solar Farms'],
      ['riverBarges', 14, 9, 'coop', 'Co-op Electric Barges'],
      ['botLibrary', 7, 6, 'coop', 'Bot Lending Shed'],
      ['darkSky', 8, 8, 'coop', 'Dark-Sky Amber Lamps'],
      ['pharmacyCoop', 10, 10, 'coop', 'Open Pharmacy Co-op'],
      ['supperHalls', 7, 7, 'coop', 'Neighborhood Supper Halls'],
      ['climateCluster', 14, 13, 'coop', 'Climate-AI Research Lab'],
    ];
    for (const [flag, u, v, tone, label] of worldPulses) {
      if (s.flags[flag] && !prevFlags[flag]) {
        changedSpots.unshift({ u, v, priority: 9, tone, label });
      }
    }

    this.save();

    this.onCardClose();
    if (changedSpots.length > 0) {
      this.onSpotsChanged(changedSpots);
    }
    if (option.toast) {
      this.onToast(option.toast, 'choice');
    }
    this.onStateChange(s, this.town);
    return option;
  }

  fastForward(months) {
    for (let i = 0; i < months; i++) {
      if (this.state.activeCardId) break;
      this.advanceOneMonth();
    }
    return this.state;
  }
}
