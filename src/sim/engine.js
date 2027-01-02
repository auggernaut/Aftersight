import { CARDS, CARD_BY_ID } from '../data/cards.js';
import { activeEvent, advanceOutlook, describeEvent, eventProfile, recordEventCash, respond } from './outlook.js';
import { ensureCivic, availableActions, enactAction, advanceCivic, settleCivic } from './civic.js';
import { ensurePerception, recordDecision, advancePerception, availablePromises, makePromise } from './perception.js';
import {
  createTimelines, captureDecision, rememberDecision, describeTimelines,
  forkTimeline, switchTimeline, renameTimeline, deleteTimeline,
} from './timelines.js';
import { hash2 } from './rng.js';
import {
  MAX_IMPACT_LOG,
  MAX_METER_HISTORY,
  MILESTONES,
  TREASURY_MAX,
  TREASURY_MIN,
  applyForceDeltas,
  canAffordOption,
  clamp,
  softLoss,
  computeVitality,
  createInitialState,
  createOutlook,
  formatMonth,
  makeMeterPoint,
  recordImpactEntry,
  recordMeterSnapshot,
} from './state.js';
import { computeCashflowBreakdown } from './metrics.js';
import { createTown, evolveTown, tickConstruction } from './town.js';
import { createAgentWorld, stepAgents, syncAgentCounts } from './agents.js';
import {
  applyResidentHooks,
  ensureResidents,
  initResidents,
  stepResidents,
} from './residents.js';
import {
  getDefaultOutcome,
  inferAnchorKey,
  inferPinIcon,
  inferPinKind,
  resolveCardAnchor,
} from './anchors.js';

const SAVE_KEY = 'aftersight_v2_save';
const BASE_MONTH_SECONDS = 4.2;
export const MAX_ACTIVE_PINS = 3;
export const PIN_LIFETIME_MONTHS = 4;
export const RESIDENT_NEWS_TTL_MONTHS = 4;

export class GameEngine {
  constructor({
    onStateChange,
    onPinsChange,
    onPinOpen,
    onPinClose,
    onPinExpired,
    onResidentNewsChange,
    onMilestone,
    onSpotsChanged,
    onImpact,
    onChoice,
  } = {}) {
    this.onStateChange = onStateChange || (() => {});
    this.onPinsChange = onPinsChange || (() => {});
    this.onPinOpen = onPinOpen || (() => {});
    this.onPinClose = onPinClose || (() => {});
    this.onPinExpired = onPinExpired || (() => {});
    this.onResidentNewsChange = onResidentNewsChange || (() => {});
    this.onMilestone = onMilestone || (() => {});
    this.onSpotsChanged = onSpotsChanged || (() => {});
    this.onImpact = onImpact || (() => {});
    this.onChoice = onChoice || (() => {});
    this.inChoice = false;

    this.speed = 1; // 0 = paused, 1 = normal, 2 = fast
    this.running = false;
    this.monthAccumulator = 0;
    this.openPinId = null;
    this.meterPanelOpen = false;
    this.residentCardOpen = false;
    this.streetViewOpen = false;
    this.outlookOpen = false;
    this.hallOpen = false;
    this.residentNews = new Map(); // residentId -> month news arrived

    this.state = createInitialState();
    this.town = createTown(this.state.seed);
    this.state.residents = initResidents(this.town);
    this._startTerm();
    this.agents = createAgentWorld(this.town);
    evolveTown(this.town, this.state, { isInit: true });
    syncAgentCounts(this.agents, this.state, this.town);
    this.state.monthlyNet = this.computeMonthlyCashflow(this.state);
  }

  _startTerm(savedPaths) {
    ensureCivic(this.state);
    ensurePerception(this.state);
    recordMeterSnapshot(this.state);
    this.timelines = createTimelines(this.state, savedPaths);
    this.saveProblem = false;
  }

  _notifyResidentNewsChange() {
    this.onResidentNewsChange([...this.residentNews.keys()], this.state?.residents || []);
  }

  _expireStaleResidentNews() {
    if (this.residentNews.size === 0) return;
    const month = this.state?.month ?? 0;
    let changed = false;
    for (const [id, bornMonth] of this.residentNews.entries()) {
      if (month - bornMonth >= RESIDENT_NEWS_TTL_MONTHS) {
        this.residentNews.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this._notifyResidentNewsChange();
    }
  }

  _handleResidentEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    const month = this.state?.month ?? 0;
    let changed = false;
    for (const ev of events) {
      if (!ev?.residentId) continue;
      if (ev.status === 'left') {
        if (this.residentNews.delete(ev.residentId)) changed = true;
      } else {
        this.residentNews.delete(ev.residentId);
        this.residentNews.set(ev.residentId, month);
        changed = true;
      }
    }
    if (changed) {
      this._notifyResidentNewsChange();
    }
  }

  hasSavedGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(
        parsed &&
          [2, 3, 4, 5, 6, 7].includes(parsed.version) &&
          typeof parsed.month === 'number',
      );
    } catch {
      return false;
    }
  }

  save() {
    try {
      // One atomic write. A branch never embeds the other branches inside it.
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...this.state, timelines: this.timelines }));
      this.saveProblem = false;
      return true;
    } catch {
      this.saveProblem = true;
      return false;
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
    this.openPinId = null;
    this.meterPanelOpen = false;
    this.residentCardOpen = false;
    this.streetViewOpen = false;
    this.outlookOpen = false;
    this.hallOpen = false;
    this.residentNews.clear();
    this.state = createInitialState(seed);
    this.town = createTown(this.state.seed);
    this.state.residents = initResidents(this.town);
    this._startTerm();
    this.agents = createAgentWorld(this.town);
    this.monthAccumulator = 0;
    this.speed = 1;
    this.running = true;
    evolveTown(this.town, this.state, { isInit: true });
    syncAgentCounts(this.agents, this.state, this.town);
    this.state.monthlyNet = this.computeMonthlyCashflow(this.state);
    this.save();
    this.onPinClose('reset');
    this.onPinsChange(this.state.pins, this.openPinId, this.state);
    this._notifyResidentNewsChange();
    this.onStateChange(this.state, this.town);
  }

  loadSavedGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || ![2, 3, 4, 5, 6, 7].includes(parsed.version)) return false;

      if (!parsed.outlook) parsed.outlook = createOutlook(parsed.month);

      // Migrate v2 -> v3 fields
      if (parsed.version === 2) {
        parsed.roadStage = parsed.roadStage || 0;
        parsed.tileMeta = parsed.tileMeta || {};
      }
      if (typeof parsed.treasury !== 'number') parsed.treasury = 12;
      parsed.treasury = clamp(+(parsed.treasury).toFixed(2), TREASURY_MIN, TREASURY_MAX);
      if (typeof parsed.monthlyNet !== 'number') parsed.monthlyNet = 0;
      if (parsed.flags && parsed.flags.dcApproved && !parsed.flags.keystoneOnRidge && !parsed.flags.meridianOnRidge) {
        parsed.flags.keystoneOnRidge = true;
      }

      // Migrate v2/v3 -> v4 map pins
      const legacyActiveCardId = parsed.version < 4 ? parsed.activeCardId : null;
      if (parsed.version < 4) {
        parsed.pins = [];
        parsed.pinSeq = 1;
        parsed.expiredPins = 0;
        parsed.nextPinMonth = typeof parsed.nextCardMonth === 'number' ? parsed.nextCardMonth : (parsed.month || 0) + 1;
        delete parsed.activeCardId;
        delete parsed.nextCardMonth;
      } else {
        parsed.pins = Array.isArray(parsed.pins)
          ? parsed.pins.filter((p) => p && p.cardId && CARD_BY_ID[p.cardId])
          : [];
        parsed.pinSeq = typeof parsed.pinSeq === 'number' ? parsed.pinSeq : parsed.pins.length + 1;
        parsed.expiredPins = typeof parsed.expiredPins === 'number' ? parsed.expiredPins : 0;
        if (typeof parsed.nextPinMonth !== 'number') parsed.nextPinMonth = (parsed.month || 0) + 1;
      }

      // Migrate v4 -> v5 follow-ups & tight-treasury fields
      if (parsed.version < 5) {
        parsed.followupsScheduled = typeof parsed.followupsScheduled === 'number' ? parsed.followupsScheduled : 0;
      }
      if (typeof parsed.followupsScheduled !== 'number') parsed.followupsScheduled = 0;

      // Migrate v5 -> v6 named residents (old saves without residents get a fresh cast)
      // Migrate v6 -> v7 meter history & impact log
      if (!Array.isArray(parsed.meterHistory) || parsed.meterHistory.length === 0) {
        parsed.meterHistory = [makeMeterPoint(parsed)];
      } else if (parsed.meterHistory.length > MAX_METER_HISTORY) {
        parsed.meterHistory = parsed.meterHistory.slice(-MAX_METER_HISTORY);
      }
      if (!Array.isArray(parsed.impactLog)) {
        parsed.impactLog = [];
      } else if (parsed.impactLog.length > MAX_IMPACT_LOG) {
        parsed.impactLog = parsed.impactLog.slice(-MAX_IMPACT_LOG);
      }
      parsed.version = 7;

      this.openPinId = null;
      this.meterPanelOpen = false;
      this.residentCardOpen = false;
      this.streetViewOpen = false;
      this.outlookOpen = false;
      this.hallOpen = false;
      this.residentNews.clear();
      const savedPaths = parsed.timelines;
      delete parsed.timelines;
      this.state = parsed;
      this.town = createTown(this.state.seed ?? 202603);
      ensureResidents(this.state, this.town);
      this._startTerm(savedPaths);
      this.agents = createAgentWorld(this.town);
      this.monthAccumulator = 0;
      this.speed = 1;
      this.running = true;
      evolveTown(this.town, this.state, { isInit: Object.keys(this.state.tileMeta || {}).length === 0 });
      syncAgentCounts(this.agents, this.state, this.town);

      if (legacyActiveCardId && CARD_BY_ID[legacyActiveCardId]) {
        const pin = this.createPinForCard(CARD_BY_ID[legacyActiveCardId]);
        this.state.pins.push(pin);
      }

      this.state.monthlyNet = this.computeMonthlyCashflow(this.state);
      this.save();
      this.onPinClose('reset');
      this.onPinsChange(this.state.pins, this.openPinId, this.state);
      this._notifyResidentNewsChange();
      this.onStateChange(this.state, this.town);
      return true;
    } catch {
      return false;
    }
  }

  // Keep the player in the meeting while they review a policy or switch paths.
  _resumePath(result) {
    if (!result) return null;
    this.state = result.state;
    this.openPinId = null;
    this.monthAccumulator = 0;
    this.residentNews.clear();
    this.town = createTown(this.state.seed);
    evolveTown(this.town, this.state);
    this.agents = createAgentWorld(this.town);
    syncAgentCounts(this.agents, this.state, this.town);
    this.state.monthlyNet = this.computeMonthlyCashflow(this.state);
    this.save();
    this.onPinClose('reset');
    this.onPinsChange(this.state.pins, null, this.state);
    this._notifyResidentNewsChange();
    this.onStateChange(this.state, this.town);
    return result;
  }

  timelineReport() {
    return describeTimelines(this.timelines, this.state);
  }

  forkTimeline(decisionId = null) {
    return this._resumePath(forkTimeline(this.timelines, this.state, decisionId));
  }

  switchTimeline(branchId) {
    return this._resumePath(switchTimeline(this.timelines, this.state, branchId));
  }

  manageTimeline(branchId, name) {
    const changed = name === null
      ? deleteTimeline(this.timelines, branchId)
      : renameTimeline(this.timelines, branchId, name);
    if (!changed) return false;
    this.save();
    this.onStateChange(this.state, this.town);
    return true;
  }

  takeAction(id) {
    return this._decideAtHall('civic', id);
  }

  makePromise(id) {
    return this._decideAtHall('promise', id);
  }

  _decideAtHall(kind, id) {
    const s = this.state;
    const civic = kind === 'civic';
    const option = (civic ? availableActions(s) : availablePromises(s)).find(o => o.id === id);
    if (!option || option.disabled || this.openPinId) return false;
    const point = captureDecision(s, {
      kind, target: id, title: civic ? option.group : 'Public promise', label: option.label,
    });
    const done = civic ? enactAction(s, id) : makePromise(s, id);
    if (!done) return false;
    rememberDecision(this.timelines, point);
    if (civic) {
      recordDecision(s, { id, label: option.label, source: 'civic', deltas: done.applied });
      this.checkMilestones();
      const { changedSpots } = evolveTown(this.town, s);
      syncAgentCounts(this.agents, s, this.town);
      if (changedSpots.length) this.onSpotsChanged(changedSpots);
    }
    s.monthlyNet = this.computeMonthlyCashflow(s);
    recordMeterSnapshot(s);
    this.save();
    this.onStateChange(s, this.town);
    return true;
  }

  setSpeed(speed) {
    this.speed = speed;
    this.onStateChange(this.state, this.town);
  }

  setMeterPanelOpen(open) {
    this.meterPanelOpen = Boolean(open);
    if (this.meterPanelOpen) {
      this.monthAccumulator = 0;
    }
  }

  setResidentCardOpen(open) {
    this.residentCardOpen = Boolean(open);
    if (this.residentCardOpen) {
      this.monthAccumulator = 0;
    }
  }

  setStreetViewOpen(open) {
    this.streetViewOpen = Boolean(open);
    if (this.streetViewOpen) {
      this.monthAccumulator = 0;
    }
  }

  markResidentNews(residentId) {
    if (!residentId) return;
    this.residentNews.delete(residentId);
    this.residentNews.set(residentId, this.state?.month ?? 0);
    this._notifyResidentNewsChange();
  }

  markResidentNewsRead(residentId) {
    if (!residentId) return;
    if (this.residentNews.delete(residentId)) {
      this._notifyResidentNewsChange();
    }
  }

  clearResidentNews(residentId) {
    this.markResidentNewsRead(residentId);
  }

  hasResidentNews(residentId) {
    return Boolean(residentId && this.residentNews.has(residentId));
  }

  getResidentNewsIds() {
    return [...this.residentNews.keys()];
  }

  triggerResidentEvent(residentId = 'dale', { text, situation, status, job } = {}) {
    const res = (this.state.residents || []).find((r) => r.id === residentId);
    if (!res || res.status === 'left') return null;
    const headline =
      text || `${res.name} picked up an extra morning run along Main Street after valley traffic picked up.`;
    const line = situation || headline;
    const events = applyResidentHooks(
      this.state,
      [
        {
          who: residentId,
          headline,
          line,
          status: status || res.status,
          job: job || res.job,
        },
      ],
      { month: this.state.month, source: 'event' },
    );
    this._handleResidentEvents(events);
    this.onStateChange(this.state, this.town);
    return events[0] || null;
  }

  isClockPaused() {
    return (
      !this.running ||
      this.speed === 0 ||
      Boolean(this.openPinId) ||
      this.meterPanelOpen ||
      this.residentCardOpen ||
      this.outlookOpen ||
      this.hallOpen ||
      this.streetViewOpen
    );
  }

  tickVisual(dt) {
    // Street View holds calendar time, but only the person being interviewed
    // stops walking. Explicit pause and the other modal overlays still freeze traffic.
    const paused = this.running && (this.speed === 0 || Boolean(this.openPinId)
      || this.outlookOpen || this.hallOpen || this.meterPanelOpen || this.residentCardOpen);
    const speedMult = !this.streetViewOpen && this.speed === 2 ? 1.45 : 1;
    // Count slow frames toward the calendar, but never catch up a
    // suspended tab. Use small steps so no one skips a curb or a turn.
    const elapsed = Math.max(0, Math.min(0.6, dt));
    const steps = paused ? 1 : Math.max(1, Math.ceil(elapsed / 0.08));
    for (let i = 0; i < steps; i++) {
      stepAgents(this.agents, this.town, this.state, elapsed / steps, { paused, speedMult });
    }

    if (this.isClockPaused()) return;

    const mult = this.speed === 2 ? 2.4 : 1;
    this.monthAccumulator += elapsed * mult;

    while (this.monthAccumulator >= BASE_MONTH_SECONDS) {
      this.monthAccumulator -= BASE_MONTH_SECONDS;
      this.advanceOneMonth();
      if (this.openPinId || this.outlookOpen || this.hallOpen || this.meterPanelOpen || this.residentCardOpen || this.streetViewOpen) {
        this.monthAccumulator = 0;
        break;
      }
    }
  }

  canAfford(option) {
    return canAffordOption(this.state, option);
  }

  computeMonthlyCashflow(state) {
    return computeCashflowBreakdown(state).net;
  }

  createPinForCard(card, overrideAnchor = null) {
    const s = this.state;
    const occupied = new Set((s.pins || []).map((p) => `${p.u},${p.v}`));
    const anchorKey = inferAnchorKey(card);
    const { u, v, placeName } = overrideAnchor
      ? {
          u: overrideAnchor.u,
          v: overrideAnchor.v,
          placeName: overrideAnchor.placeName || resolveCardAnchor(card, this.town, occupied).placeName,
        }
      : resolveCardAnchor(card, this.town, occupied);
    const kind = inferPinKind(card);
    const icon = inferPinIcon(card, anchorKey);
    const seq = s.pinSeq || 1;
    s.pinSeq = seq + 1;
    return {
      id: `pin_${seq}_${card.id}`,
      cardId: card.id,
      u,
      v,
      placeName,
      kind,
      icon,
      isFollowUp: Boolean(overrideAnchor),
      spawnMonth: s.month,
      expiresMonth: s.month + PIN_LIFETIME_MONTHS,
    };
  }

  spawnCardPin(cardId, overrideAnchor = null) {
    const card = CARD_BY_ID[cardId];
    if (!card) return null;
    const existing = this.state.pins.find((p) => p.cardId === cardId);
    if (existing) return existing;
    const pin = this.createPinForCard(card, overrideAnchor);
    this.state.pins.push(pin);
    this.onPinsChange(this.state.pins, this.openPinId, this.state);
    this.save();
    return pin;
  }

  expirePin(pin) {
    const s = this.state;
    const card = CARD_BY_ID[pin.cardId];
    if (!card) return;

    const outcome = getDefaultOutcome(card);
    const opt = outcome.option;

    s.seenCards[card.id] = s.month;
    if (card.repeatable) {
      s.cooldowns[card.id] = s.month + (card.cooldownMonths || 18);
    }

    const effects = opt ? opt.effects : outcome.effects;
    const setFlags = opt ? opt.setFlags : outcome.setFlags;
    const clearFlags = opt ? opt.clearFlags : outcome.clearFlags;
    const delayed = opt ? opt.delayed : null;
    const toast = (opt && opt.toast) || outcome.toast || `${card.title}: no action taken.`;

    const applied = applyForceDeltas(s, effects);
    if (Object.keys(applied).length > 0) {
      recordImpactEntry(s, {
        m: s.month,
        label: opt ? opt.label : `${card.title}: no action`,
        source: 'expire',
        deltas: applied,
      });
      this.onImpact(applied, 'expire');
    }
    if (setFlags) {
      for (const fl of setFlags) s.flags[fl] = true;
    }
    if (clearFlags) {
      for (const fl of clearFlags) delete s.flags[fl];
    }
    if (delayed && delayed.length) {
      for (const d of delayed) {
        const entry = {
          triggerMonth: s.month + (d.months || 6),
          effects: d.effects || {},
          setFlags: d.setFlags || null,
          clearFlags: d.clearFlags || null,
          queueCard: d.queueCard || null,
          followUp: d.followUp || null,
          origin: { u: pin.u, v: pin.v, placeName: pin.placeName },
          label: d.label || (opt ? opt.label : card.title),
          toast: d.toast || null,
          residents: d.residents || null,
        };
        s.delayed.push(entry);
        if (d.followUp) {
          s.followupsScheduled = (s.followupsScheduled || 0) + 1;
        }
      }
    }

    const resEvents = applyResidentHooks(s, opt?.residents, { month: s.month, source: 'expire' });

    s.expiredPins = (s.expiredPins || 0) + 1;
    s.history.push({
      month: s.month,
      date: formatMonth(s.month),
      cardId: card.id,
      optionId: opt ? opt.id : '_default',
      label: opt ? opt.label : 'No action taken',
      expired: true,
    });
    if (s.history.length > 40) s.history.shift();

    this.onPinExpired(pin, card, { option: opt, toast });
    this._handleResidentEvents(resEvents);
  }

  _reportLocalImpact() {
    const s = this.state;
    const report = describeEvent(s);
    const headline = report.choice?.headline || report.headline;
    const events = applyResidentHooks(s, [{ who: report.who, headline }], { month: s.month, source: 'external' });
    if (events.length) s.outlook.event.storyNote = events[0].text;
    this._handleResidentEvents(events);
  }

  respondToEvent(eventId, optionId) {
    const s = this.state;
    const report = describeEvent(s);
    const choice = report?.options.find(opt => opt.id === optionId);
    if (!choice || eventId !== report.id || report.response) return false;
    const point = captureDecision(s, { kind: 'outlook', target: eventId, title: report.title, label: choice.label });
    if (!respond(s, eventId, optionId)) return false;
    rememberDecision(this.timelines, point);
    recordDecision(s, { id: optionId, label: choice.label, source: 'outlook' });
    if (activeEvent(s)) this._reportLocalImpact();
    s.monthlyNet = this.computeMonthlyCashflow(s);
    recordMeterSnapshot(s);
    this.save();
    this.onStateChange(s, this.town);
    return true;
  }

  advanceOneMonth() {
    const s = this.state;
    // Capture expiring proposals while the old month is still complete.
    for (const pin of s.pins) {
      if (pin.id !== this.openPinId && pin.expiresMonth === s.month + 1) {
        rememberDecision(this.timelines, captureDecision(s, {
          kind: 'pin', target: pin.id, title: CARD_BY_ID[pin.cardId].title, label: 'Let the proposal expire',
        }));
      }
    }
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
      const applied = applyForceDeltas(s, item.effects);
      if (Object.keys(applied).length > 0) {
        recordImpactEntry(s, {
          m: s.month,
          label: item.label || item.toast || item.origin?.placeName || 'Delayed consequence',
          source: 'delayed',
          deltas: applied,
        });
        this.onImpact(applied, 'delayed');
      }
      if (item.setFlags) {
        for (const fl of item.setFlags) s.flags[fl] = true;
      }
      if (item.clearFlags) {
        for (const fl of item.clearFlags) delete s.flags[fl];
      }
      const resEvents = applyResidentHooks(s, item.residents, { month: s.month, source: 'delayed' });
      let fuPin = null;
      if (
        item.followUp &&
        CARD_BY_ID[item.followUp] &&
        !s.seenCards[item.followUp] &&
        !s.pins.some((p) => p.cardId === item.followUp)
      ) {
        const fuCard = CARD_BY_ID[item.followUp];
        fuPin = this.createPinForCard(fuCard, item.origin || null);
        s.pins.push(fuPin);
      } else if (
        item.queueCard &&
        !s.seenCards[item.queueCard] &&
        !s.cardQueue.includes(item.queueCard) &&
        !s.pins.some((p) => p.cardId === item.queueCard)
      ) {
        s.cardQueue.unshift(item.queueCard);
        s.nextPinMonth = Math.min(s.nextPinMonth, s.month);
      }
      this._handleResidentEvents(resEvents);
    }

    // 1b. Expire any ignored pins whose window has passed
    const stillActive = [];
    const expiredNow = [];
    for (const pin of s.pins) {
      if (s.month >= pin.expiresMonth && pin.id !== this.openPinId) {
        expiredNow.push(pin);
      } else {
        stillActive.push(pin);
      }
    }
    if (expiredNow.length > 0) {
      s.pins = stillActive;
      for (const pin of expiredNow) {
        this.expirePin(pin);
      }
    }

    advanceOutlook(s);
    advanceCivic(s);
    if (s.outlook.event?.start === s.month) this._reportLocalImpact();

    // 2. Underlying systemic drift (singularity wave + ownership vs. enclosure + treasury)
    const f = s.forces;
    const years = s.month / 12;

    const automationDrag = years > 0.75 ? -0.34 - Math.min(0.36, years * 0.045) : -0.15;
    const corpBotDrag = s.flags.robotCrewsCorp && !s.flags.robotCrewsCoop ? -0.45 : 0;
    const localWorkLift =
      (s.flags.makersGuild ? 0.24 : 0) +
      (s.flags.robotCrewsCoop ? 0.22 : 0) +
      (s.flags.youthGuilds ? 0.12 : 0) +
      (s.flags.microfactoryCoop ? 0.10 : 0);
    f.jobs = clamp(f.jobs + softLoss(f.jobs, automationDrag + corpBotDrag + localWorkLift));

    const ownershipDividend = (f.localOwnership - 38) * 0.013;
    const corporateDrain = Math.max(0, f.corporatePresence - f.localOwnership * 0.95) * 0.020;
    const autoInequality = f.jobs < 54 ? -(54 - f.jobs) * 0.006 : 0;
    const dividendBonus = s.flags.dividendActive ? 0.22 : 0;
    const kidsTrustBonus = s.flags.kidsTrust ? 0.12 : 0;

    f.wealthSpread = clamp(f.wealthSpread + softLoss(f.wealthSpread, ownershipDividend - corporateDrain + autoInequality + dividendBonus));

    // Aging grid, warming summers & growth erode energyWater unless actively tended
    let envDrift = -0.18 - Math.min(0.20, years * 0.024) - Math.max(0, s.population - 11800) / 10000 * 0.10;
    if (s.flags.dcApproved) envDrift -= 0.05;
    if (s.flags.dcRiverCooling && !s.flags.farmWaterProtected) envDrift -= 0.42;
    if (s.flags.dcGasTurbines && !s.flags.dcSolarPowered) envDrift -= 0.38;
    if (s.flags.dieselEmergency) envDrift -= 0.32;
    if (s.flags.solarCoop) envDrift += 0.22;
    if (s.flags.agriCoop) envDrift += 0.10;
    if (s.flags.wetlandsRestored) envDrift += 0.10;
    if (s.flags.agrivoltaics) envDrift += 0.10;
    if (s.flags.streetCanopy) envDrift += 0.06;
    if (s.flags.microHydroCompute) envDrift += 0.08;
    if (s.flags.geothermalVault) envDrift += 0.06;
    if (s.flags.seasonalBatteryDome) envDrift += 0.08;
    if (s.flags.hubSolarAnnex) envDrift += 0.06;
    if (s.flags.districtHeatHub) envDrift += 0.07;
    if (s.flags.wildflowerCorridors) envDrift += 0.06;
    if (s.flags.solarHydroCommons) envDrift += 0.06;
    if (s.flags.watershedRights) envDrift += 0.08;
    if (s.flags.agriComputeBarn) envDrift += 0.06;
    if (s.flags.riverWaterbus) envDrift += 0.04;
    if (s.flags.biosensorLab) envDrift += 0.05;
    if (s.flags.geothermalGasVault) envDrift -= 0.20;
    if (s.flags.hubEvapAnnex) envDrift -= 0.22;
    if (s.flags.evapMaterialsAnnex) envDrift -= 0.24;
    if (s.flags.evapResearchAnnex) envDrift -= 0.22;
    if (s.flags.waterCreditMarket) envDrift -= 0.14;
    if (s.flags.evapAgriNode) envDrift -= 0.20;
    f.energyWater = clamp(f.energyWater + softLoss(f.energyWater, envDrift));

    // Monthly municipal cashflow & debt tension
    const budget = computeCashflowBreakdown(s);
    s.monthlyNet = budget.net;
    const prevTreasury = typeof s.treasury === 'number' ? s.treasury : 12;
    s.treasury = clamp(+(prevTreasury + s.monthlyNet).toFixed(2), TREASURY_MIN, TREASURY_MAX);

    recordEventCash(s, prevTreasury, budget.external);
    settleCivic(s);

    if (s.treasury <= -2 && !s.flags._inDeficit) {
      s.flags._inDeficit = true;
    } else if (s.treasury >= 2 && s.flags._inDeficit) {
      delete s.flags._inDeficit;
    }

    const debtDepth = s.treasury < 0 ? Math.abs(s.treasury) : 0;
    const fiscalMoodDrag =
      (debtDepth > 0 ? -(0.14 + debtDepth * 0.028) : 0) +
      (s.flags.austerityActive ? -0.25 : 0);
    const fiscalTrustDrag = debtDepth > 0 ? -(0.12 + debtDepth * 0.025) : 0;

    const incomeFloor = Math.min(100, f.jobs * 0.48 + f.wealthSpread * 0.44 + f.localOwnership * 0.30);
    const moodTarget =
      incomeFloor * 0.52 +
      f.trust * 0.24 +
      f.energyWater * 0.24 +
      (s.flags.civicHall ? 4 : 0) +
      (s.flags.hybridClinic ? 3 : 0) +
      (s.flags.bathhouseCommons ? 2 : 0) +
      (s.flags.ridgeObservatory ? 2 : 0) +
      (s.flags.riverAmphitheater ? 2 : 0);
    f.mood = clamp(f.mood + softLoss(f.mood, (moodTarget - f.mood) * 0.08 - 0.07 + kidsTrustBonus * 0.4 + fiscalMoodDrag));

    const corpTrustDrag = Math.max(0, f.corporatePresence - 34) * 0.010;
    const trustTarget =
      f.mood * 0.46 +
      f.wealthSpread * 0.32 +
      f.localOwnership * 0.22 -
      (s.flags.unionStrike ? 12 : 0);
    f.trust = clamp(f.trust + softLoss(f.trust, (trustTarget - f.trust) * 0.06 - 0.05 - corpTrustDrag + fiscalTrustDrag));

    const vitality = computeVitality(s);
    let popDelta = (vitality - 50) * 6.0;
    if (s.flags.kidsTrust) popDelta += 26;
    if (s.flags.landTrust) popDelta += 18;
    if (s.flags.keystoneLeft && f.localOwnership < 28) popDelta -= 35;
    s.population = Math.max(4800, Math.min(38000, Math.round(s.population + popDelta)));
    // Refresh projected monthly cashflow after population & treasury settle so HUD and breakdown match exactly
    s.monthlyNet = this.computeMonthlyCashflow(s);

    // 3. Check permanent town-to-city milestones
    this.checkMilestones();

    // 3b. Step named residents (meter thresholds, departures, newcomer move-ins)
    const driftResidentEvents = stepResidents(s, this.town);
    this._handleResidentEvents(driftResidentEvents);
    this._handleResidentEvents(advancePerception(s));
    this._expireStaleResidentNews();

    // 4. Recompute living town lots, expansion roads & agent network
    const { changedSpots } = evolveTown(this.town, s);
    syncAgentCounts(this.agents, s, this.town);
    if (changedSpots.length > 0 && changedSpots[0].priority >= 6) {
      this.onSpotsChanged(changedSpots);
    }

    // 5. Spawn new decision pins onto the map (1-3 active at a time)
    if (s.pins.length < MAX_ACTIVE_PINS && s.month >= s.nextPinMonth) {
      const nextCard = this.pickNextCard();
      if (nextCard) {
        const pin = this.createPinForCard(nextCard);
        s.pins.push(pin);
        const gap = s.cardQueue.length > 0 && s.pins.length < MAX_ACTIVE_PINS ? 1 : s.month < 10 ? 2 : 3;
        s.nextPinMonth = s.month + gap;
      } else {
        s.nextPinMonth = s.month + 2;
      }
    }

    // 5b. Record monthly meter history point
    recordMeterSnapshot(s);

    this.save();
    this.onPinsChange(s.pins, this.openPinId, s);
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
      }
    }
  }

  isCardEligible(card) {
    const s = this.state;
    if (card.followUpOnly) return false;
    if (s.pins && s.pins.some((p) => p.cardId === card.id)) return false;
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
      const r = hash2(s.seed || 202603, (s.decisionsMade + (s.pins?.length || 0)) * 37 + s.month, 311);
      return band[Math.floor(r * band.length) % band.length];
    }

    // 2. General deck: weighted seeded sampling across all eligible civic cards
    const storyPool = eligible.filter((c) => !c.repeatable);
    const pulsePool = eligible.filter((c) => c.repeatable);
    const recentIds = new Set(s.history.slice(-4).map((h) => h.cardId));
    const recentHadPulse = [...recentIds].some((id) => CARD_BY_ID[id]?.repeatable);
    const allowPulse = s.decisionsMade >= 5 && !recentHadPulse && pulsePool.length > 0;

    const pool = storyPool.length > 0 ? (allowPulse ? [...storyPool, ...pulsePool] : storyPool) : pulsePool;
    const lastCardId = s.history.length > 0 ? s.history[s.history.length - 1].cardId : null;
    const lastTag = lastCardId && CARD_BY_ID[lastCardId] ? CARD_BY_ID[lastCardId].tag : null;
    const activeTags = new Set((s.pins || []).map((p) => CARD_BY_ID[p.cardId]?.tag).filter(Boolean));

    const related = eventProfile(s.outlook.event)?.related;
    const weights = pool.map((card) => {
      let w = card.repeatable ? 10 : Math.max(4, (card.priority || 60) - 52);
      const minM = card.conditions?.minMonth ?? 0;
      if (!card.repeatable && s.month - minM <= 9) w *= 1.25;
      if (lastTag && card.tag === lastTag) w *= 0.25;
      if (related?.includes(card.id)) w *= 2.5;
      if (activeTags.has(card.tag)) w *= 0.35;
      return w;
    });

    const total = weights.reduce((sum, w) => sum + w, 0);
    let roll = hash2(s.seed || 202603, (s.decisionsMade + (s.pins?.length || 0)) * 41 + s.month * 7, 917) * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  getPins() {
    return this.state.pins || [];
  }

  getOpenPin() {
    if (!this.openPinId) return null;
    return (this.state.pins || []).find((p) => p.id === this.openPinId) || null;
  }

  getActiveCard() {
    const pin = this.getOpenPin();
    return pin ? CARD_BY_ID[pin.cardId] || null : null;
  }

  openPin(pinId) {
    const pin = (this.state.pins || []).find((p) => p.id === pinId);
    if (!pin) return null;
    const card = CARD_BY_ID[pin.cardId];
    if (!card) return null;
    this.openPinId = pin.id;
    this.monthAccumulator = 0;
    this.onPinOpen(pin, card, this.state);
    this.onPinsChange(this.state.pins, this.openPinId, this.state);
    return pin;
  }

  closePin(reason = 'dismiss') {
    if (!this.openPinId && reason === 'dismiss') return;
    this.openPinId = null;
    this.onPinClose(reason);
    this.onPinsChange(this.state.pins, this.openPinId, this.state);
  }

  chooseOption(optionId, pinId = this.openPinId) {
    const s = this.state;
    const pin = (s.pins || []).find((p) => p.id === pinId);
    if (!pin) return null;
    const card = CARD_BY_ID[pin.cardId];
    if (!card) return null;

    const option = card.options.find((o) => o.id === optionId);
    if (!option) return null;
    if (!this.canAfford(option)) return null;

    const point = captureDecision(s, { kind: 'pin', target: pin.id, title: card.title, label: option.label });
    this.inChoice = true;
    try {
    s.seenCards[card.id] = s.month;
    if (card.repeatable) {
      s.cooldowns[card.id] = s.month + (card.cooldownMonths || 18);
    }

    const prevFlags = { ...s.flags };
    const applied = applyForceDeltas(s, option.effects);
    if (Object.keys(applied).length > 0) {
      recordImpactEntry(s, {
        m: s.month,
        label: option.label,
        source: 'choice',
        deltas: applied,
      });
      this.onImpact(applied, 'choice');
    }
    if (option.setFlags) {
      for (const fl of option.setFlags) s.flags[fl] = true;
    }
    if (option.clearFlags) {
      for (const fl of option.clearFlags) delete s.flags[fl];
    }

    if (option.delayed && option.delayed.length) {
      for (const d of option.delayed) {
        const entry = {
          triggerMonth: s.month + (d.months || 6),
          effects: d.effects || {},
          setFlags: d.setFlags || null,
          clearFlags: d.clearFlags || null,
          queueCard: d.queueCard || null,
          followUp: d.followUp || null,
          origin: { u: pin.u, v: pin.v, placeName: pin.placeName },
          label: d.label || option.label,
          toast: d.toast || null,
          residents: d.residents || null,
        };
        s.delayed.push(entry);
        if (d.followUp) {
          s.followupsScheduled = (s.followupsScheduled || 0) + 1;
        }
      }
    }

    const resEvents = applyResidentHooks(s, option.residents, { month: s.month, source: 'choice' });

    rememberDecision(this.timelines, point);
    recordDecision(s, { id: option.id, label: option.label, source: 'choice', deltas: applied });
    s.decisionsMade += 1;
    s.history.push({
      month: s.month,
      date: formatMonth(s.month),
      cardId: card.id,
      optionId: option.id,
      label: option.label,
    });
    if (s.history.length > 40) s.history.shift();

    // Remove the resolved pin
    s.pins = s.pins.filter((p) => p.id !== pin.id);
    if (this.openPinId === pin.id) {
      this.openPinId = null;
    }
    if (s.pins.length === 0) {
      const gap = s.cardQueue.length > 0 ? 1 : s.month < 10 ? 2 : 3;
      s.nextPinMonth = Math.max(s.month + 1, Math.min(s.nextPinMonth, s.month + gap));
    }

    this.checkMilestones();
    const { changedSpots } = evolveTown(this.town, s);
    syncAgentCounts(this.agents, s, this.town);
    s.monthlyNet = this.computeMonthlyCashflow(s);
    recordMeterSnapshot(s);

    // Emit targeted visual pulses for street, sky & civic choices that don't swap a lot's signature
    const worldPulses = [
      ['shuttleCoop', 8, 8, 'coop', 'Co-op Electric Shuttles'],
      ['corpRobotaxis', 8, 8, 'corp', 'Corporate Robotaxis'],
      ['streetCanopy', 8, 8, 'coop', 'Shaded Oak Streets'],
      ['carFreeMainSt', 8, 8, 'coop', 'Main St. Promenade'],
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
      ['corpRiverFreight', 14, 9, 'corp', 'Autonomous Freight Barges'],
      ['kayakRiver', 14, 9, 'coop', 'Cedar River Kayak Way'],
      ['botLibrary', 7, 6, 'coop', 'Bot Lending Shed'],
      ['darkSky', 8, 8, 'coop', 'Dark-Sky Amber Lamps'],
      ['pharmacyCoop', 10, 10, 'coop', 'Open Pharmacy Co-op'],
      ['supperHalls', 11, 9, 'coop', 'Neighborhood Supper Hall'],
      ['climateCluster', 14, 13, 'coop', 'Climate-AI Research Lab'],
      ['geothermalVault', 2, 2, 'coop', 'Geothermal Science Vault'],
      ['geothermalGasVault', 2, 2, 'corp', 'Gas-Turbine Vault'],
      ['elderCareCoop', 11, 11, 'coop', 'Maple Ave. Elder Commons'],
      ['corpElderCare', 11, 11, 'corp', 'Gated Assisted Annex'],
      ['sabbaticalCommons', 10, 6, 'coop', 'Civic Sabbatical Studio'],
      ['centuryTrust', 10, 7, 'coop', 'Century Trust Arch'],
      ['gridExportProfit', 2, 11, 'corp', 'Grid Export Substation'],
      ['regionalSolidarity', 2, 11, 'coop', 'Mutual-Aid Grid Link'],
      ['farmWaterProtected', 16, 10, 'coop', 'Protected Farm Irrigation'],
      ['orchardCannery', 16, 11, 'coop', 'Co-op Orchard Cannery'],
      ['corpPackingPlant', 16, 11, 'corp', 'Bulk Packing Depot'],
      ['postalCommons', 6, 9, 'coop', 'Co-op Post & Print'],
      ['parcelLockers', 6, 9, 'corp', '24h Parcel Lockers'],
      ['seasonalBatteryDome', 3, 11, 'coop', 'Iron-Air Battery Dome'],
      ['corpBatteryYard', 3, 11, 'corp', 'Utility Battery Yard'],
      ['hubSolarAnnex', 1, 2, 'coop', 'Solar Inference Hub'],
      ['hubEvapAnnex', 1, 2, 'corp', 'Evaporative Inference Annex'],
      ['medicDroneCoop', 9, 10, 'coop', 'Clinic Medical Drone Bay'],
      ['corpAirMedic', 9, 10, 'corp', 'Air-Medic Franchise Pad'],
      ['creditUnionCoop', 7, 9, 'coop', 'Valley Commons Credit Union'],
      ['fintechKiosk', 7, 9, 'corp', 'Fintech Lending Branch'],
      ['districtHeatHub', 3, 1, 'coop', 'District-Heat AI Hall'],
      ['evapMaterialsAnnex', 3, 1, 'corp', 'Evaporative Materials Annex'],
      ['riverAmphitheater', 14, 15, 'coop', 'River Amphitheater'],
      ['droneStagingPad', 14, 15, 'corp', 'Drone Staging Pad'],
      ['robotRefurbCoop', 4, 9, 'coop', 'Co-op Robot Refurb Bay'],
      ['vendorBotTradeIn', 4, 9, 'corp', 'Bot Trade-In Showroom'],
      ['railTransferCoop', 13, 9, 'coop', 'Co-op Rail Transfer Yard'],
      ['nightFreightTolls', 13, 9, 'corp', 'Overnight Freight Tolls'],
      ['craftRowCoop', 3, 9, 'coop', 'Main St. Hand-Craft Row'],
      ['hybridCncCraft', 3, 9, 'coop', 'Co-op CNC Craft Studio'],
      ['wildflowerCorridors', 16, 10, 'coop', 'Orchard Wildflower Strips'],
      ['corpPollinatorDrones', 16, 10, 'corp', 'Pollinator Drone Hives'],
      ['commonsTimeStudio', 11, 6, 'coop', 'Time & Craft Commons'],
      ['memberCreativeClub', 11, 6, 'corp', 'Keycard Creative Club'],
      ['solarHydroCommons', 1, 11, 'coop', 'South Ridge Research Hub'],
      ['evapResearchAnnex', 1, 11, 'corp', 'Evaporative Research Annex'],
      ['watershedRights', 14, 12, 'coop', 'Cedar River Charter'],
      ['waterCreditMarket', 14, 12, 'corp', 'Water-Credit Station'],
      ['timebankCoop', 9, 7, 'coop', 'Valley Timebank'],
      ['gigCareApp', 9, 7, 'corp', 'Gig Care Kiosk'],
      ['agriComputeBarn', 2, 15, 'coop', 'Agri-Compute Barn'],
      ['evapAgriNode', 2, 15, 'corp', 'Evaporative Agri Node'],
      ['riverWaterbus', 14, 9, 'coop', 'Co-op River Waterbus'],
      ['tollBridgeLane', 14, 8, 'corp', 'Bridge Toll Express Lane'],
      ['biosensorLab', 9, 10, 'coop', 'Open Water & Bio Lab'],
    ];
    for (const [flag, u, v, tone, label] of worldPulses) {
      if (s.flags[flag] && !prevFlags[flag]) {
        changedSpots.unshift({ u, v, priority: 9, tone, label });
      }
    }

    // Ensure the pin's anchor spot itself ALWAYS shows a visible highlight/pulse when decided
    const anchorIdx = changedSpots.findIndex((sp) => sp.u === pin.u && sp.v === pin.v);
    if (anchorIdx > 0) {
      const [match] = changedSpots.splice(anchorIdx, 1);
      changedSpots.unshift(match);
    } else if (anchorIdx === -1) {
      const eff = option.effects || {};
      const tone =
        (eff.corporatePresence || 0) >= 8
          ? 'corp'
          : (eff.localOwnership || 0) > 0 || (eff.energyWater || 0) > 0
            ? 'coop'
            : (eff.mood || 0) < 0 || (eff.trust || 0) < 0
              ? 'warn'
              : 'growth';
      changedSpots.unshift({
        u: pin.u,
        v: pin.v,
        priority: 10,
        tone,
        label: pin.placeName,
      });
    }

    this.save();

    this.onPinClose('choice');
    this.onPinsChange(s.pins, this.openPinId, s);
    if (changedSpots.length > 0) {
      this.onSpotsChanged(changedSpots);
    }
    this._handleResidentEvents(resEvents);
    this.onStateChange(s, this.town);
    this.onChoice(option, card, pin);
    return option;
    } finally {
      this.inChoice = false;
    }
  }

  fastForward(months) {
    for (let i = 0; i < months; i++) {
      if (this.openPinId || this.outlookOpen || this.hallOpen || this.meterPanelOpen || this.residentCardOpen) break;
      this.advanceOneMonth();
    }
    return this.state;
  }
}
