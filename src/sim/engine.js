import { CARDS, CARD_BY_ID } from '../data/cards.js';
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
        this.onCardOpen(CARD_BY_ID[this.state.activeCardId]);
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

    // 2. Underlying systemic drift (singularity wave + ownership vs. enclosure dynamics)
    const f = s.forces;
    const years = s.month / 12;

    const automationDrag = years > 1 ? -0.35 - Math.min(0.45, years * 0.06) : -0.15;
    const corpBotDrag = s.flags.robotCrewsCorp && !s.flags.robotCrewsCoop ? -0.45 : 0;
    const localWorkLift = (s.flags.makersGuild ? 0.35 : 0) + (s.flags.robotCrewsCoop ? 0.3 : 0);
    f.jobs = clamp(f.jobs + automationDrag + corpBotDrag + localWorkLift);

    const ownershipDividend = (f.localOwnership - 28) * 0.022;
    const corporateDrain = Math.max(0, f.corporatePresence - f.localOwnership * 1.1) * 0.018;
    const dividendBonus = s.flags.dividendActive ? 0.45 : 0;
    const kidsTrustBonus = s.flags.kidsTrust ? 0.28 : 0;

    f.wealthSpread = clamp(f.wealthSpread + ownershipDividend - corporateDrain + dividendBonus);

    let envDrift = 0.05;
    if (s.flags.dcRiverCooling && !s.flags.farmWaterProtected) envDrift -= 0.42;
    if (s.flags.dcGasTurbines) envDrift -= 0.38;
    if (s.flags.dieselEmergency) envDrift -= 0.32;
    if (s.flags.solarCoop) envDrift += 0.35;
    if (s.flags.agriCoop) envDrift += 0.18;
    f.energyWater = clamp(f.energyWater + envDrift);

    const incomeFloor = Math.min(100, f.jobs * 0.5 + f.wealthSpread * 0.45 + f.localOwnership * 0.35);
    const moodTarget = incomeFloor * 0.55 + f.trust * 0.25 + f.energyWater * 0.20 + (s.flags.civicHall ? 6 : 0) + (s.flags.hybridClinic ? 5 : 0);
    f.mood = clamp(f.mood + (moodTarget - f.mood) * 0.09 + kidsTrustBonus * 0.5);

    const trustTarget = f.mood * 0.48 + f.wealthSpread * 0.32 + f.localOwnership * 0.20 - (s.flags.unionStrike ? 12 : 0);
    f.trust = clamp(f.trust + (trustTarget - f.trust) * 0.06);

    const vitality = computeVitality(s);
    let popDelta = (vitality - 50) * 6.5;
    if (s.flags.kidsTrust) popDelta += 32;
    if (s.flags.landTrust) popDelta += 22;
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
        this.onCardOpen(nextCard);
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

    eligible.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    const topPrio = eligible[0].priority || 0;
    const band = eligible.filter((c) => (c.priority || 0) >= topPrio - 6);
    const pickIndex = (s.month + s.decisionsMade) % band.length;
    return band[pickIndex];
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
