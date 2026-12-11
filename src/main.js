import './style.css';
import { GameEngine } from './sim/engine.js';
import { TownRenderer } from './render/renderer.js';
import { HudView } from './ui/hud.js';
import { CardView } from './ui/cardView.js';
import { computeVitality, formatMonth } from './sim/state.js';

const canvas = document.getElementById('townCanvas');
const titleScreen = document.getElementById('titleScreen');
const btnStart = document.getElementById('btnStart');
const btnContinue = document.getElementById('btnContinue');

let renderer;
let hud;
let cardView;
let engine;

hud = new HudView({
  onSpeedChange: (speed) => engine.setSpeed(speed),
  onZoom: (factor) => renderer.zoomBy(factor),
  onResetCamera: () => renderer.resetCamera(),
  onToggleDayCycle: () => renderer.toggleDayCycle(),
  onNewGame: () => {
    cardView.close();
    renderer.setCardOpen(false);
    engine.clearSave();
    engine.newGame(Math.floor(Date.now() % 1000000));
    hud.showToast('A fresh term begins in Cedar Valley.', 'choice');
  },
});

cardView = new CardView({
  onChoose: (optionId) => {
    engine.chooseOption(optionId);
  },
});

renderer = new TownRenderer(canvas, {
  cardHost: cardView.host,
  onTapTile: (u, v, cx, cy) => {
    if (u < 0 || v < 0) {
      hud.showLotTip(null);
      return;
    }
    const tile = engine.town.get(u, v);
    hud.showLotTip(tile, cx, cy);
  },
});

engine = new GameEngine({
  onStateChange: (state) => {
    hud.update(state, engine.speed);
  },
  onCardOpen: (card, state) => {
    cardView.open(card, state);
    renderer.setCardOpen(true);
  },
  onCardClose: () => {
    cardView.close();
    renderer.setCardOpen(false);
  },
  onToast: (msg, kind) => {
    hud.showToast(msg, kind);
  },
  onSpotsChanged: (spots) => {
    renderer.focusAndPulse(spots);
  },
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
  startNew: (seed = 202603) => {
    titleScreen.classList.add('hidden');
    renderer.title = false;
    hud.setVisible(true);
    cardView.close();
    renderer.setCardOpen(false);
    engine.newGame(seed);
    hud.update(engine.state, engine.speed);
    renderer.resize();
  },
  fastForward: (months) => engine.fastForward(months),
  activeCard: () => engine.getActiveCard(),
  choose: (optionId) => engine.chooseOption(optionId),
  setDaylight: (sunnyOnly = true) => {
    renderer.autoDayCycle = !sunnyOnly;
  },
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
    activeCardId: engine.state.activeCardId,
    activePulses: renderer.pulses.length,
  }),
};
