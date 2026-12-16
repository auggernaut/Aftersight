import './style.css';
import { GameEngine } from './sim/engine.js';
import { TownRenderer } from './render/renderer.js';
import { HudView } from './ui/hud.js';
import { CardView } from './ui/cardView.js';
import { MeterPanel } from './ui/meterPanel.js';
import { ResidentCard } from './ui/residentCard.js';
import { PinLayer } from './ui/pinLayer.js';
import { HeadlineLayer } from './ui/headlineLayer.js';
import { computeVitality, formatMonth } from './sim/state.js';
import { computeCashflowBreakdown, getMeterFactors } from './sim/metrics.js';
import { auditRoads } from './sim/town.js';
import { getAmbientSummary, syncAgentCounts, syncResidentWalkers } from './sim/agents.js';
import { getResidentAtTile, getResidentById } from './sim/residents.js';

const canvas = document.getElementById('townCanvas');
const mapStage = document.getElementById('mapStage');
const titleScreen = document.getElementById('titleScreen');
const btnStart = document.getElementById('btnStart');
const btnContinue = document.getElementById('btnContinue');

let renderer;
let hud;
let cardView;
let meterPanel;
let residentCard;
let pinLayer;
let headlineLayer;
let engine;
let lastImpact = null;

headlineLayer = new HeadlineLayer({
  onHeadlineEnd: (item) => {
    if (
      item?.residentId &&
      (!residentCard?.isOpen() || residentCard.activeResidentId !== item.residentId)
    ) {
      engine?.markResidentNews(item.residentId);
    }
  },
});

meterPanel = new MeterPanel({
  onClose: () => {
    hud?.setActiveMetric(null);
    engine?.setMeterPanelOpen(false);
  },
});

residentCard = new ResidentCard({
  onClose: () => {
    engine?.setResidentCardOpen(false);
  },
});

function openResidentCard(residentOrId, anchorPos = null) {
  const resident =
    typeof residentOrId === 'string'
      ? getResidentById(engine.state, residentOrId)
      : residentOrId;
  if (!resident) return;

  if (meterPanel.isOpen()) {
    meterPanel.close();
  }
  if (engine.openPinId) {
    engine.closePin('dismiss');
  }
  hud.showLotTip(null);
  headlineLayer.clearInspect();
  hud.menuPopover.classList.add('hidden');
  engine.clearResidentNews(resident.id);
  engine.setResidentCardOpen(true);

  const pos = anchorPos || renderer.getResidentScreenPos(resident.id);
  residentCard.open(resident, engine.state, pos);
}

function toggleMeterPanel(metricKey, anchorEl = null) {
  if (meterPanel.isOpen() && meterPanel.activeMetric === metricKey) {
    meterPanel.close();
    return;
  }
  if (residentCard.isOpen()) {
    residentCard.close();
  }
  if (engine.openPinId) {
    engine.closePin('dismiss');
  }
  hud.showLotTip(null);
  headlineLayer.clearInspect();
  hud.menuPopover.classList.add('hidden');
  engine.setMeterPanelOpen(true);
  hud.setActiveMetric(metricKey);
  meterPanel.open(metricKey, engine.state, anchorEl || hud.getMetricItem(metricKey));
}

hud = new HudView({
  onSpeedChange: (speed) => engine.setSpeed(speed),
  onZoom: (factor) => renderer.zoomBy(factor),
  onResetCamera: () => renderer.resetCamera(),
  onToggleDayCycle: () => renderer.toggleDayCycle(),
  onSelectMetric: (key, el) => toggleMeterPanel(key, el),
  onNewGame: () => {
    meterPanel.close();
    residentCard.close();
    engine.clearSave();
    headlineLayer.clear();
    engine.newGame(Math.floor(Date.now() % 1000000));
    renderer.resetCamera();
    headlineLayer.push({
      text: 'A fresh term begins in Cedar Valley.',
      u: 9,
      v: 6,
      placeName: 'Town Hall',
      kind: 'choice',
      source: 'choice',
      priority: 1,
    });
  },
});

cardView = new CardView({
  onChoose: (optionId) => {
    engine.chooseOption(optionId);
  },
  onDismiss: () => {
    engine.closePin('dismiss');
  },
});

pinLayer = new PinLayer({
  onActivatePin: (pinId) => {
    residentCard.close();
    hud.showLotTip(null);
    headlineLayer.clearInspect();
    engine.openPin(pinId);
  },
});

renderer = new TownRenderer(canvas, {
  stageEl: mapStage,
  cardHost: cardView.host,
  hasResidentNews: (id) => (engine ? engine.hasResidentNews(id) : false),
  onTapPin: (pinId) => {
    meterPanel.close();
    residentCard.close();
    hud.showLotTip(null);
    headlineLayer.clearInspect();
    engine.openPin(pinId);
  },
  onTapHeadline: () => {
    headlineLayer.dismissActive();
  },
  onTapWalker: (residentId, cx, cy) => {
    openResidentCard(residentId, renderer.getResidentScreenPos(residentId) || { x: cx, y: cy });
  },
  onTapTile: (u, v, cx, cy) => {
    if (residentCard.isOpen()) {
      residentCard.close();
      return;
    }
    if (meterPanel.isOpen()) {
      meterPanel.close();
      return;
    }
    if (engine.openPinId) {
      engine.closePin('dismiss');
      return;
    }
    if (u < 0 || v < 0) {
      hud.showLotTip(null);
      headlineLayer.clearInspect();
      return;
    }
    const resident = getResidentAtTile(engine.state, u, v);
    if (resident) {
      openResidentCard(resident, { x: cx, y: cy });
      return;
    }
    headlineLayer.clearInspect();
    const tile = engine.town.get(u, v);
    hud.showLotTip(tile, cx, cy);
  },
  onFrameProject: (P, town) => {
    pinLayer.updatePositions(P, town);
    headlineLayer.updatePositions(
      P,
      town,
      cardView.host,
      meterPanel.host,
      residentCard.host,
      (id) => renderer.getResidentScreenPos(id),
    );
    const openPin = engine.getOpenPin();
    if (openPin) {
      const pos = pinLayer.getScreenPosition(openPin.id);
      if (pos) {
        cardView.updateLeader(pos.x, pos.y, openPin.kind);
      }
    }
  },
});

engine = new GameEngine({
  onStateChange: (state) => {
    hud.update(state, engine.speed);
    if (meterPanel.isOpen()) {
      meterPanel.refresh(state);
    }
    if (residentCard.isOpen()) {
      residentCard.refresh(state);
    }
  },
  onPinsChange: (pins, openPinId, state) => {
    pinLayer.sync(pins, openPinId, state);
  },
  onPinOpen: (pin, card, state) => {
    meterPanel.close();
    residentCard.close();
    hud.showLotTip(null);
    cardView.open(card, state, pin);
    const target = renderer.focusPin(pin, engine.town);
    if (target) {
      cardView.positionNear(target.x, target.y);
    }
  },
  onPinClose: (reason) => {
    cardView.close();
    renderer.clearPinFocus(reason);
  },
  onPinExpired: (pin) => {
    renderer.spawnExpiryPuff(pin.u, pin.v, engine.agents, engine.town);
  },
  onToast: (msg, kind) => {
    headlineLayer.push({
      text: msg,
      u: 9,
      v: 6,
      placeName: 'Town Hall',
      kind: kind || 'choice',
      source: kind || 'choice',
      priority: 1,
    });
  },
  onHeadline: (headline) => {
    headlineLayer.push(headline);
  },
  onSpotsChanged: (spots) => {
    renderer.focusAndPulse(spots);
  },
  onImpact: (deltas, source) => {
    lastImpact = { deltas: { ...deltas }, source };
    hud.showImpact(deltas, source);
  },
});

window.addEventListener('resize', () => {
  if (engine && engine.agents && engine.town) {
    syncAgentCounts(engine.agents, engine.state, engine.town);
  }
  const openPin = engine.getOpenPin();
  if (openPin) {
    const target = renderer.focusPin(openPin, engine.town);
    if (target) cardView.positionNear(target.x, target.y);
  }
  if (meterPanel.isOpen()) {
    meterPanel.position();
  }
  if (residentCard.isOpen()) {
    residentCard.position();
  }
});

if (engine.hasSavedGame()) {
  btnContinue.classList.remove('hidden');
  btnStart.textContent = 'New valley';
}

function enterGame(continueSave) {
  meterPanel.close();
  residentCard.close();
  titleScreen.classList.add('hidden');
  renderer.title = false;
  renderer.clock = 0;
  hud.setVisible(true);
  pinLayer.setVisible(true);
  headlineLayer.setVisible(true);
  headlineLayer.clear();
  if (continueSave && engine.loadSavedGame()) {
    hud.update(engine.state, engine.speed);
  } else {
    engine.newGame(202603);
    hud.update(engine.state, engine.speed);
  }
  renderer.fitCamera(true);
}

btnStart.addEventListener('click', () => enterGame(false));
btnContinue.addEventListener('click', () => enterGame(true));

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  engine.tickVisual(dt);
  renderer.render(engine.town, engine.agents, engine.state, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Clean test & inspection hooks for automated playtests
window.__AS = {
  engine,
  renderer,
  hud,
  pinLayer,
  headlineLayer,
  cardView,
  meterPanel,
  residentCard,
  startNew: (seed = 202603) => {
    meterPanel.close();
    residentCard.close();
    titleScreen.classList.add('hidden');
    renderer.title = false;
    hud.setVisible(true);
    pinLayer.setVisible(true);
    headlineLayer.setVisible(true);
    headlineLayer.clear();
    lastImpact = null;
    engine.newGame(seed);
    hud.update(engine.state, engine.speed);
    renderer.resize();
  },
  fastForward: (months) => engine.fastForward(months),
  pins: () => engine.getPins(),
  residents: () => (engine.state.residents || []).map((r) => ({ ...r, history: [...(r.history || [])] })),
  residentWalkers: () => {
    if (engine.agents && engine.town) {
      syncResidentWalkers(engine.agents, engine.state, engine.town);
    }
    return renderer.getResidentWalkers(engine.agents, engine.town);
  },
  ambient: () => getAmbientSummary(engine.agents),
  syncAmbient: () => {
    if (engine.agents && engine.town) {
      syncAgentCounts(engine.agents, engine.state, engine.town);
    }
    return getAmbientSummary(engine.agents);
  },
  openResident: (id) => openResidentCard(id),
  closeResident: () => residentCard.close(),
  hasResidentNews: (id) => engine.hasResidentNews(id),
  projectTile: (u, v) => renderer.projectTile(u, v, engine.town),
  lastImpact: () => (lastImpact ? { deltas: { ...lastImpact.deltas }, source: lastImpact.source } : null),
  openPin: (pinId) => engine.openPin(pinId),
  closePin: () => engine.closePin('dismiss'),
  openMeter: (key) => toggleMeterPanel(key),
  closeMeter: () => meterPanel.close(),
  cashflow: () => computeCashflowBreakdown(engine.state),
  meterFactors: (key) => getMeterFactors(engine.state, key),
  spawnPin: (cardId) => engine.spawnCardPin(cardId),
  activeCard: () => engine.getActiveCard(),
  choose: (optionId, pinId) => engine.chooseOption(optionId, pinId),
  setDaylight: (sunnyOnly = true) => {
    renderer.autoDayCycle = !sunnyOnly;
  },
  roadAudit: (stage = null) => auditRoads(engine.town, stage),
  snapshot: () => ({
    month: engine.state.month,
    date: formatMonth(engine.state.month),
    population: engine.state.population,
    treasury: engine.state.treasury,
    monthlyNet: engine.state.monthlyNet,
    milestone: engine.state.highestMilestone,
    roadStage: engine.state.roadStage,
    vitality: Math.round(computeVitality(engine.state)),
    forces: { ...engine.state.forces },
    flags: Object.keys(engine.state.flags),
    summary: { ...engine.town.summary },
    decisionsMade: engine.state.decisionsMade,
    expiredPins: engine.state.expiredPins || 0,
    followupsScheduled: engine.state.followupsScheduled || 0,
    openPinId: engine.openPinId,
    meterPanelOpen: engine.meterPanelOpen,
    residentCardOpen: engine.residentCardOpen,
    residentWalkerCount: (engine.agents.residentWalkers || []).length,
    meterHistoryCount: (engine.state.meterHistory || []).length,
    impactLogCount: (engine.state.impactLog || []).length,
    activeCardId: engine.getOpenPin()?.cardId || null,
    pins: (engine.state.pins || []).map((p) => ({
      id: p.id,
      cardId: p.cardId,
      u: p.u,
      v: p.v,
      placeName: p.placeName,
      kind: p.kind,
      expiresMonth: p.expiresMonth,
    })),
    activePulses: renderer.pulses.length,
    pulses: renderer.pulses.map((p) => ({ u: p.u, v: p.v, tone: p.tone })),
    residents: (engine.state.residents || []).map((r) => ({
      id: r.id,
      name: r.name,
      job: r.job,
      status: r.status,
      situation: r.situation,
      u: r.u,
      v: r.v,
      placeName: r.placeName,
      historyCount: (r.history || []).length,
    })),
    residentStats: { ...(engine.state.residentStats || {}) },
    activeHeadline: headlineLayer.getActiveState(),
    boats: (engine.agents.boats || []).map((b) => ({ id: b.id, kind: b.kind, u: +b.u.toFixed(2), v: +b.v.toFixed(2) })),
  }),
};
