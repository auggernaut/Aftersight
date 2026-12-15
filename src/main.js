import './style.css';
import { GameEngine } from './sim/engine.js';
import { TownRenderer } from './render/renderer.js';
import { HudView } from './ui/hud.js';
import { CardView } from './ui/cardView.js';
import { PinLayer } from './ui/pinLayer.js';
import { computeVitality, formatMonth } from './sim/state.js';
import { auditRoads } from './sim/town.js';

const canvas = document.getElementById('townCanvas');
const mapStage = document.getElementById('mapStage');
const titleScreen = document.getElementById('titleScreen');
const btnStart = document.getElementById('btnStart');
const btnContinue = document.getElementById('btnContinue');

let renderer;
let hud;
let cardView;
let pinLayer;
let engine;

hud = new HudView({
  onSpeedChange: (speed) => engine.setSpeed(speed),
  onZoom: (factor) => renderer.zoomBy(factor),
  onResetCamera: () => renderer.resetCamera(),
  onToggleDayCycle: () => renderer.toggleDayCycle(),
  onNewGame: () => {
    engine.clearSave();
    engine.newGame(Math.floor(Date.now() % 1000000));
    renderer.resetCamera();
    hud.showToast('A fresh term begins in Cedar Valley.', 'choice');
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
    hud.showLotTip(null);
    engine.openPin(pinId);
  },
});

renderer = new TownRenderer(canvas, {
  stageEl: mapStage,
  cardHost: cardView.host,
  onTapPin: (pinId) => {
    hud.showLotTip(null);
    engine.openPin(pinId);
  },
  onTapTile: (u, v, cx, cy) => {
    if (engine.openPinId) {
      engine.closePin('dismiss');
      return;
    }
    if (u < 0 || v < 0) {
      hud.showLotTip(null);
      return;
    }
    const tile = engine.town.get(u, v);
    hud.showLotTip(tile, cx, cy);
  },
  onFrameProject: (P, town) => {
    pinLayer.updatePositions(P, town);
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
  },
  onPinsChange: (pins, openPinId, state) => {
    pinLayer.sync(pins, openPinId, state);
  },
  onPinOpen: (pin, card, state) => {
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
    hud.showToast(msg, kind);
  },
  onSpotsChanged: (spots) => {
    renderer.focusAndPulse(spots);
  },
  onImpact: (deltas, source) => {
    hud.showImpact(deltas, source);
  },
});

window.addEventListener('resize', () => {
  const openPin = engine.getOpenPin();
  if (openPin) {
    const target = renderer.focusPin(openPin, engine.town);
    if (target) cardView.positionNear(target.x, target.y);
  }
});

if (engine.hasSavedGame()) {
  btnContinue.classList.remove('hidden');
  btnStart.textContent = 'New valley';
}

function enterGame(continueSave) {
  titleScreen.classList.add('hidden');
  renderer.title = false;
  renderer.clock = 0;
  hud.setVisible(true);
  pinLayer.setVisible(true);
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
  cardView,
  startNew: (seed = 202603) => {
    titleScreen.classList.add('hidden');
    renderer.title = false;
    hud.setVisible(true);
    pinLayer.setVisible(true);
    engine.newGame(seed);
    hud.update(engine.state, engine.speed);
    renderer.resize();
  },
  fastForward: (months) => engine.fastForward(months),
  pins: () => engine.getPins(),
  openPin: (pinId) => engine.openPin(pinId),
  closePin: () => engine.closePin('dismiss'),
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
  }),
};
