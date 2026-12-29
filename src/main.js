import './style.css';
import { HallView } from './ui/hall.js';
import { OutlookView } from './ui/outlook.js';
import { loadArt } from './render/art.js';
import { loadModels, modelNames, peopleNames } from './render/models.js';
import { findWalker, neighborProfile } from './data/neighbors.js';
import { GameEngine } from './sim/engine.js';
import { TownRenderer } from './render/renderer.js';
import { HudView } from './ui/hud.js';
import { CardView } from './ui/cardView.js';
import { MeterPanel } from './ui/meterPanel.js';
import { ResidentCard } from './ui/residentCard.js';
import { StreetViewController } from './ui/streetView.js';
import { PinLayer } from './ui/pinLayer.js';
import { ResidentPinLayer } from './ui/residentPinLayer.js';
import { computeVitality, formatMonth } from './sim/state.js';
import { computeCashflowBreakdown, getCashflowDrivers, getMeterFactors, getMilestoneStatus } from './sim/metrics.js';
import { auditRoads, evolveTown, isRoadTile } from './sim/town.js';
import { getAmbientSummary, syncAgentCounts, syncResidentWalkers } from './sim/agents.js';
import { getResidentAtTile, getResidentById } from './sim/residents.js';
import { soundManager } from './audio/soundManager.js';

await Promise.all([loadArt(), loadModels(modelNames.filter(name => !peopleNames.includes(name)))]);
void loadModels(peopleNames);

const backdropCanvas = document.getElementById('backdropCanvas');
const canvas = document.getElementById('townCanvas');
const mapStage = document.getElementById('mapStage');
const titleScreen = document.getElementById('titleScreen');
const btnStart = document.getElementById('btnStart');
const btnContinue = document.getElementById('btnContinue');

// Bulletproof iOS Safari page-zoom prevention (pinch, twist, double-tap) while preserving
// single-finger vertical scrolling inside scrollable cards/panels and PointerEvents on the map.
(function installViewportZoomGuard() {
  const SCROLLABLE_SEL = '.decision-card, .meter-card, .resident-card, .street-info-resident, .menu-popover, .outlook-scroll, .hall-scroll, .hall-rail';
  const INTERACTIVE_SEL = 'button, a, input, select, textarea, [role="button"], .map-pin, .resident-pin';

  const preventGesture = (e) => {
    if (e.cancelable !== false) e.preventDefault();
  };
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });

  const preventMultiTouch = (e) => {
    if (e.touches && e.touches.length >= 2) {
      if (e.cancelable !== false) e.preventDefault();
    }
  };
  document.addEventListener('touchstart', preventMultiTouch, { passive: false });
  document.addEventListener('touchmove', preventMultiTouch, { passive: false });

  let lastStaticTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const target = e.target;
      if (target && typeof target.closest === 'function') {
        if (target.closest(INTERACTIVE_SEL) || target.closest(SCROLLABLE_SEL)) {
          lastStaticTouchEnd = 0;
          return;
        }
      }
      if (e.touches && e.touches.length > 0) return;
      const now = performance.now();
      if (now - lastStaticTouchEnd > 0 && now - lastStaticTouchEnd < 320) {
        if (e.cancelable !== false) e.preventDefault();
        lastStaticTouchEnd = 0;
      } else {
        lastStaticTouchEnd = now;
      }
    },
    { passive: false },
  );
})();

let renderer;
let hud;
let cardView;
let meterPanel;
let residentCard;
let streetView;
let pinLayer;
let residentPinLayer;
let engine;
let outlook;
let hall;
const freshSeed = () => Date.now() >>> 0;
let lastImpact = null;
let knownPinIds = new Set();
let pinsBaselineSynced = false;
let knownResidentNewsIds = new Set();
let residentNewsBaselineSynced = false;
let lastTownBuildSig = null;
let lastKnownMilestone = 0;
let buildSfxTimer = null;
let milestoneSfxTimer = null;
let audioResetPending = false;
let lastAudioMixAt = 0;

function computeTownBuildSignature(town) {
  if (!town) return '';
  const sum = town.summary || {};
  const head = `${sum.landmarksBuilt || 0}|${sum.activeBuildings || 0}|${sum.buildingsUpgraded || 0}|${sum.underConstruction || 0}|${sum.roadsCount || 0}`;
  let hash = 2166136261;
  for (const t of town.tiles || []) {
    if (!t.lot) continue;
    const s = `${t.lot.archetype}:${t.lot.level}:${t.lot.condition}:${t.lot.phase || ''}`;
    for (let i = 0; i < s.length; i++) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${head}|${hash >>> 0}`;
}

function markAudioBaselineReset() {
  audioResetPending = true;
  pinsBaselineSynced = false;
  residentNewsBaselineSynced = false;
  lastTownBuildSig = null;
  clearTimeout(buildSfxTimer);
  buildSfxTimer = null;
  clearTimeout(milestoneSfxTimer);
  milestoneSfxTimer = null;
}

meterPanel = new MeterPanel({
  onClose: () => {
    hud?.setActiveMetric(null);
    engine?.setMeterPanelOpen(false);
    positionResidentPins();
  },
  onUserClose: () => {
    soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
  },
  onOpenTownHall: (section) => {
    meterPanel.close();
    hall?.open('actions', section);
  },
});

residentCard = new ResidentCard({
  onClose: () => {
    engine?.setResidentCardOpen(false);
  },
});

function isStreetViewableLot(tile) {
  if (!tile || tile.kind !== 'lot' || !tile.lot) return false;
  const lot = tile.lot;
  // Unbuilt empty residential/commercial meadow parcels keep the map tooltip
  if (
    (lot.role === 'residential' || lot.role === 'commercial') &&
    lot.condition === 'empty' &&
    lot.phase !== 'constructing'
  ) {
    return false;
  }
  return true;
}

function dismissOverlaysForStreet() {
  if (meterPanel.isOpen()) {
    meterPanel.close();
  }
  if (residentCard.isOpen()) {
    residentCard.close();
  }
  if (engine.openPinId) {
    engine.closePin('dismiss');
  }
  hud.showLotTip(null);
  hud.menuPopover.classList.add('hidden');
}

function openStreetResident(residentOrId, { highlightNewest = false, suppressSwoopSfx = false } = {}) {
  const id = typeof residentOrId === 'string' ? residentOrId : residentOrId?.id;
  if (!id || !streetView) return;
  const walker = findWalker(engine.agents, id);
  const resident = getResidentById(engine.state, id);
  if (!resident && !walker) return;
  const person = resident || {
    ...neighborProfile(walker), u: Math.floor(walker.u), v: Math.floor(walker.v),
  };
  const hadNews = Boolean(resident && engine.hasResidentNews(id));
  if (hadNews) engine.markResidentNewsRead(id);
  if (streetView.isOpen() && walker) {
    if (streetView.focusResident(person, engine.state, engine.town, walker, { highlightNewest: highlightNewest || hadNews })) {
      soundManager.playSfx('sfx-ui-tap', { volume: 0.45, cooldownMs: 180 });
    }
    return;
  }
  dismissOverlaysForStreet();
  streetView.openResident(person, engine.state, engine.town, walker, {
    highlightNewest: Boolean(highlightNewest || hadNews),
    suppressSwoopSfx: Boolean(suppressSwoopSfx),
  });
}

function openStreetBuilding(u, v) {
  if (!streetView || !engine?.town) return;
  const tile = engine.town.get(u, v);
  if (!tile || !tile.lot) return;

  dismissOverlaysForStreet();
  streetView.openBuilding(u, v, engine.state, engine.town);
}

function toggleMeterPanel(metricKey, anchorEl = null) {
  if (meterPanel.isOpen() && meterPanel.activeMetric === metricKey) {
    meterPanel.close();
    return;
  }
  if (streetView?.isActive()) {
    streetView.closeImmediate();
  }
  if (residentCard.isOpen()) {
    residentCard.close();
  }
  if (engine.openPinId) {
    engine.closePin('dismiss');
  }
  hud.showLotTip(null);
  hud.menuPopover.classList.add('hidden');
  engine.setMeterPanelOpen(true);
  hud.setActiveMetric(metricKey);
  meterPanel.open(metricKey, engine.state, anchorEl || hud.getMetricItem(metricKey));
  positionResidentPins();
}

hud = new HudView({
  onSpeedChange: (speed) => engine.setSpeed(speed),
  onRotate: () => renderer.rotateBy(Math.PI / 2),
  onZoom: (factor) => renderer.zoomBy(factor),
  onResetCamera: () => renderer.resetCamera(),
  onToggleDayCycle: () => renderer.toggleDayCycle(),
  onSelectMetric: (key, el) => toggleMeterPanel(key, el),
  onToggleAudio: () => soundManager.toggleMute(),
  onUiTap: () => soundManager.playSfx('sfx-ui-tap', { volume: 0.55 }),
  onNewGame: (replay = false) => {
    if (!replay && !confirmNewValley()) return;
    streetView?.closeImmediate();
    meterPanel.close();
    residentCard.close();
    engine.newGame(replay ? engine.state.seed : freshSeed());
    renderer.resetCamera();
  },
});
hud.setMuted(soundManager.muted);
soundManager.onMuteChange((muted) => hud.setMuted(muted));

cardView = new CardView({
  onChoose: (optionId) => {
    engine.chooseOption(optionId);
  },
  onDismiss: () => {
    soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
    engine.closePin('dismiss');
  },
});

pinLayer = new PinLayer({
  onActivatePin: (pinId) => {
    soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
    residentCard.close();
    hud.showLotTip(null);
    engine.openPin(pinId);
  },
});

residentPinLayer = new ResidentPinLayer({
  onActivateResident: (residentId) => {
    soundManager.playSfx('sfx-pin-story');
    openStreetResident(residentId, { suppressSwoopSfx: true });
  },
});

renderer = new TownRenderer(canvas, {
  backdropCanvas,
  stageEl: mapStage,
  cardHost: cardView.host,
  hasResidentNews: (id) => (engine ? engine.hasResidentNews(id) : false),
  getPinObstacles: () => {
    const out = [];
    for (const p of pinLayer.getObstaclePositions()) {
      out.push({ x: p.x, y: p.y, halfW: 26, halfH: 26 });
    }
    for (const r of residentPinLayer.getVisiblePins()) {
      out.push({ x: r.x, y: r.y, halfW: (r.width || 46) * 0.5 + 2, halfH: (r.height || 46) * 0.5 + 2 });
    }
    return out;
  },
  onTapPin: (pinId) => {
    soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
    meterPanel.close();
    residentCard.close();
    hud.showLotTip(null);
    engine.openPin(pinId);
  },
  onTapResidentPin: (residentId) => {
    soundManager.playSfx('sfx-pin-story');
    openStreetResident(residentId, { suppressSwoopSfx: true });
  },
  onTapWalker: (residentId) => {
    openStreetResident(residentId);
  },
  onTapTile: (u, v, cx, cy, vehicle) => {
    if (streetView?.isActive()) {
      return;
    }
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
      return;
    }
    if (vehicle || isRoadTile(u, v, engine.town)) {
      hud.showLotTip(null);
      if (vehicle) {
        dismissOverlaysForStreet();
        streetView.openTrip(vehicle, engine.town);
      }
      return;
    }
    const resident = getResidentAtTile(engine.state, u, v);
    if (resident && resident.status === 'left') {
      openStreetResident(resident);
      return;
    }
    const tile = engine.town.get(u, v);
    if (isStreetViewableLot(tile)) {
      openStreetBuilding(u, v);
      return;
    }
    hud.showLotTip(tile, cx, cy);
  },
  onFrameProject: (P, town) => {
    const inTownView = renderer.cameraMode === 'town' && !renderer.title;
    pinLayer.updatePositions(P, town, inTownView);
    positionResidentPins(inTownView);
    const openPin = engine.getOpenPin();
    if (openPin && inTownView) {
      const pos = pinLayer.getScreenPosition(openPin.id);
      if (pos && !pos.offscreen) {
        cardView.updateLeader(pos.x, pos.y, openPin.kind);
      } else {
        cardView.hideLeader();
      }
    } else {
      cardView.hideLeader();
    }
  },
});

function positionResidentPins(inTownView = renderer.cameraMode === 'town' && !renderer.title) {
  residentPinLayer.updatePositions(
    (id) => renderer.getResidentScreenPos(id),
    inTownView,
    {
      obstacles: inTownView ? pinLayer.getObstaclePositions() : [],
      suppressed: Boolean(engine.openPinId || meterPanel.isOpen() || residentCard.isOpen()),
    },
  );
}

streetView = new StreetViewController({
  mapRenderer: renderer,
  onOpen: () => {
    engine?.setStreetViewOpen(true);
  },
  onClose: () => {
    engine?.setStreetViewOpen(false);
    if (resizeAfterStreet) {
      resizeAfterStreet = false;
      syncAgentCounts(engine.agents, engine.state, engine.town);
    }
  },
  onSwoopIn: () => {
    soundManager.playSfx('sfx-swoop-in');
  },
  onSwoopOut: () => {
    soundManager.playSfx('sfx-swoop-out');
  },
  onSelectBuilding: (u, v) => {
    if (!engine?.town) return;
    const tile = engine.town.get(u, v);
    if (!tile || !tile.lot) return;
    if (streetView.focusBuilding(u, v, engine.state, engine.town)) {
      soundManager.playSfx('sfx-ui-tap', { volume: 0.45, cooldownMs: 180 });
    }
  },
  onSelectResident: (id) => openStreetResident(id),
  onMoveStep: () => {
    soundManager.playSfx('sfx-ui-tap', { volume: 0.3, cooldownMs: 260 });
  },
});

engine = new GameEngine({
  onStateChange: (state, town) => {
    hud.update(state, engine.speed);
    outlook.update(state);
    hall.update(state);
    if (meterPanel.isOpen()) {
      meterPanel.refresh(state);
    }
    if (residentCard.isOpen()) {
      residentCard.refresh(state);
    }
    soundManager.updateMix(state, renderer?.swoopT ?? 0);

    const buildSig = computeTownBuildSignature(town || engine?.town);
    if (audioResetPending || lastTownBuildSig === null) {
      lastTownBuildSig = buildSig;
      lastKnownMilestone = state?.highestMilestone || 0;
      audioResetPending = false;
    } else if (buildSig !== lastTownBuildSig) {
      lastTownBuildSig = buildSig;
      clearTimeout(buildSfxTimer);
      buildSfxTimer = setTimeout(() => {
        buildSfxTimer = null;
        soundManager.playSfx('sfx-build', { volume: 0.75 });
      }, 800);
    }
  },
  onPinsChange: (pins, openPinId, state) => {
    pinLayer.sync(pins, openPinId, state);
    // Place new targets together before their first paint. A busy frame
    // should never leave several tappable pins stacked at the origin.
    if (engine && pins.length) renderer.projectPins(engine.town);
    const nextIds = new Set((pins || []).map((p) => p.id));
    if (!pinsBaselineSynced) {
      knownPinIds = nextIds;
      pinsBaselineSynced = true;
    } else {
      let added = false;
      for (const id of nextIds) {
        if (!knownPinIds.has(id)) {
          added = true;
          break;
        }
      }
      knownPinIds = nextIds;
      if (added) {
        soundManager.playSfx('sfx-pin-decision', { cooldownMs: 1500 });
      }
    }
  },
  onPinOpen: (pin, card, state) => {
    meterPanel.close();
    residentCard.close();
    hud.showLotTip(null);
    cardView.open(card, state, pin);
    const target = renderer.focusPin(pin, engine.town);
    if (target) {
      cardView.positionNear(target.x, target.y);
      const pos = pinLayer.getScreenPosition(pin.id);
      if (pos && !pos.offscreen) cardView.updateLeader(pos.x, pos.y, pin.kind);
    }
  },
  onPinClose: (reason) => {
    if (reason === 'reset') {
      markAudioBaselineReset();
    }
    cardView.close();
    renderer.clearPinFocus(reason);
  },
  onPinExpired: (pin) => {
    renderer.spawnExpiryPuff(pin.u, pin.v, engine.agents, engine.town);
  },
  onResidentNewsChange: (newsIds, residents) => {
    residentPinLayer.sync(newsIds, residents);
    // Attach fresh news to its walker before the browser can paint a new pin.
    if (newsIds.length && engine) positionResidentPins();
    const nextIds = new Set(newsIds || []);
    if (!residentNewsBaselineSynced) {
      knownResidentNewsIds = nextIds;
      residentNewsBaselineSynced = true;
    } else {
      let added = false;
      for (const id of nextIds) {
        if (!knownResidentNewsIds.has(id)) {
          added = true;
          break;
        }
      }
      knownResidentNewsIds = nextIds;
      if (added && !engine?.inChoice) {
        soundManager.playSfx('sfx-pin-story', { volume: 0.6, cooldownMs: 2000 });
      }
    }
  },
  onMilestone: (milestone) => {
    if (milestone && milestone.id > lastKnownMilestone) {
      lastKnownMilestone = milestone.id;
      clearTimeout(milestoneSfxTimer);
      if (engine?.inChoice) {
        milestoneSfxTimer = setTimeout(() => {
          milestoneSfxTimer = null;
          soundManager.playSfx('sfx-milestone');
        }, 350);
      } else {
        soundManager.playSfx('sfx-milestone');
      }
    }
  },
  onChoice: () => {
    soundManager.playSfx('sfx-choice-confirm');
  },
  onSpotsChanged: (spots) => {
    renderer.focusAndPulse(spots);
  },
  onImpact: (deltas, source) => {
    lastImpact = { deltas: { ...deltas }, source };
    hud.showImpact(deltas, source);
  },
});

outlook = new OutlookView(engine, renderer, soundManager);
hall = new HallView(engine, renderer, soundManager, {
  prepare() {
    streetView?.closeImmediate();
    dismissOverlaysForStreet();
    outlook.close();
  },
  visit: openStreetResident,
  outlook: () => document.getElementById('outlookButton').click(),
});
document.getElementById('menuHall').addEventListener('click', () => hall.open());
document.getElementById('menuTimelines').addEventListener('click', () => hall.open('timelines'));
document.getElementById('streetInfo').addEventListener('click', event => {
  if (event.target.closest('[data-town-office]')) hall.open();
});

let resizeAfterStreet = false;
window.addEventListener('resize', () => {
  if (streetView?.isActive()) resizeAfterStreet = true;
  else if (engine?.agents && engine.town) {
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
  streetView?.handleResize();
});

btnStart.disabled = false;
btnStart.textContent = 'Begin term';
if (engine.hasSavedGame()) {
  btnContinue.classList.remove('hidden');
  btnStart.textContent = 'New valley';
}

function confirmNewValley() {
  return (!engine.running && !engine.hasSavedGame()) ||
    window.confirm('Start a new valley? This replaces all timelines for the current town.');
}

function enterGame(continueSave) {
  if (continueSave && !engine.loadSavedGame()) {
    engine.running = false;
    window.alert('Could not open this valley. Your saved timelines have been left in place. Try reloading before starting a new valley.');
    return;
  }
  if (!continueSave && !confirmNewValley()) return;
  streetView?.closeImmediate();
  meterPanel.close();
  residentCard.close();
  titleScreen.classList.add('hidden');
  renderer.title = false;
  renderer.clock = 0;
  hud.setVisible(true);
  pinLayer.setVisible(true);
  residentPinLayer.setVisible(true);
  if (!continueSave) engine.newGame(freshSeed());
  hud.update(engine.state, engine.speed);
  residentPinLayer.sync(engine.getResidentNewsIds(), engine.state.residents);
  renderer.fitCamera(true);
}

btnStart.addEventListener('click', () => {
  soundManager.unlock();
  soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
  enterGame(false);
});
btnContinue.addEventListener('click', () => {
  soundManager.unlock();
  soundManager.playSfx('sfx-ui-tap', { volume: 0.55 });
  enterGame(true);
});

let lastTime = performance.now();
let heldFrame = null;
function frame(now) {
  const dt = (now - lastTime) / 1000;
  lastTime = now;
  // Leave the WebGL scene still under the report. Capture one frame on
  // opening or resizing, then spend the frame budget on the interface.
  const hold = engine.outlookOpen || engine.hallOpen ? `${innerWidth}/${innerHeight}/${engine.state.seed}` : null;
  if (!hold || hold !== heldFrame) {
    engine.tickVisual(dt);
    renderer.render(engine.town, engine.agents, engine.state, dt);
    streetView.update(now, engine.town);
    heldFrame = hold;
  }
  if (now - lastAudioMixAt >= 100) {
    lastAudioMixAt = now;
    soundManager.updateMix(engine.state, renderer.swoopT);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Diagnostics & camera control hooks for E2E and debugging
window.__aftersightCamera = {
  get mode() {
    return renderer.cameraMode;
  },
  get yaw() {
    return renderer.cameraYaw;
  },
  get streetYaw() {
    return renderer.streetRig ? renderer.streetRig.yaw : 0;
  },
  get streetPitch() {
    return renderer.streetRig ? renderer.streetRig.pitch : 0;
  },
  get streetPos() {
    if (renderer.streetRig) {
      const p = renderer.streetRig.pos;
      return { x: p.x, y: p.y, z: p.z };
    }
    const p = renderer.camera ? renderer.camera.position : { x: 0, y: 0, z: 0 };
    return { x: p.x, y: p.y, z: p.z };
  },
  get streetFreeRoam() {
    return Boolean(renderer.streetRig?.freeRoam);
  },
  get moving() {
    return Boolean(renderer.flight || renderer.yawAnim || renderer.streetRig?.glide);
  },
  get target() {
    return { x: renderer.targetX, z: renderer.targetZ };
  },
  rotateBy(rad, opts) {
    renderer.rotateBy(rad, opts);
  },
  setYaw(rad, opts) {
    renderer.setYaw(rad, opts);
  },
  streetLook(dyaw, dpitch, opts) {
    renderer.streetLook(dyaw, dpitch, opts);
  },
  project(u, v, z = 0) {
    const p = renderer._projectWorld(u, v, z);
    return { x: p.x, y: p.y };
  },
};

// Clean test & inspection hooks for automated playtests
window.__AS = {
  engine,
  renderer,
  hud,
  pinLayer,
  residentPinLayer,
  cardView,
  meterPanel,
  residentCard,
  streetView,
  hall,
  startNew: (seed = 202603) => {
    hall.close();
    outlook.close();
    streetView?.closeImmediate();
    meterPanel.close();
    residentCard.close();
    titleScreen.classList.add('hidden');
    renderer.title = false;
    hud.setVisible(true);
    pinLayer.setVisible(true);
    residentPinLayer.setVisible(true);
    lastImpact = null;
    engine.newGame(seed);
    residentPinLayer.sync(engine.getResidentNewsIds(), engine.state.residents);
    hud.update(engine.state, engine.speed);
    renderer.resize();
  },
  fastForward: (months) => engine.fastForward(months),
  pins: () => engine.getPins(),
  residentPins: () => residentPinLayer.getVisiblePins(),
  triggerResidentEvent: (id = 'dale', opts = {}) => engine.triggerResidentEvent(id, opts),
  markResidentNewsRead: (id) => engine.markResidentNewsRead(id),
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
  openResident: (id) => openStreetResident(id),
  closeResident: () => streetView.close(),
  openStreetResident: (id) => openStreetResident(id),
  openStreetBuilding: (u, v) => openStreetBuilding(u, v),
  closeStreet: () => streetView.close(),
  streetState: () => streetView.getState(),
  cameraState: () => renderer.cameraState(),
  renderStats: () => renderer.renderStats(),
  hasResidentNews: (id) => engine.hasResidentNews(id),
  projectTile: (u, v) => renderer.projectTile(u, v, engine.town),
  lastImpact: () => (lastImpact ? { deltas: { ...lastImpact.deltas }, source: lastImpact.source } : null),
  openPin: (pinId) => engine.openPin(pinId),
  closePin: () => engine.closePin('dismiss'),
  openMeter: (key) => toggleMeterPanel(key),
  closeMeter: () => meterPanel.close(),
  cashflow: () => computeCashflowBreakdown(engine.state),
  cashflowDrivers: (limit) => getCashflowDrivers(engine.state, limit),
  meterFactors: (key) => getMeterFactors(engine.state, key),
  milestoneStatus: () => getMilestoneStatus(engine.state),
  spawnPin: (cardId) => engine.spawnCardPin(cardId),
  activeCard: () => engine.getActiveCard(),
  choose: (optionId, pinId) => engine.chooseOption(optionId, pinId),
  setDaylight: (sunnyOnly = true) => {
    renderer.autoDayCycle = !sunnyOnly;
  },
  setFlag: (flag, val = true) => {
    if (val) engine.state.flags[flag] = true;
    else delete engine.state.flags[flag];
    evolveTown(engine.town, engine.state, { isInit: true });
    renderer.landKey = '';
    hud.update(engine.state, engine.speed);
    soundManager.updateMix(engine.state, renderer.swoopT);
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
    streetViewOpen: engine.streetViewOpen,
    streetView: streetView.getState(),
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
    residentNewsIds: engine.getResidentNewsIds(),
    boats: (engine.agents.boats || []).map((b) => ({ id: b.id, kind: b.kind, u: +b.u.toFixed(2), v: +b.v.toFixed(2) })),
  }),
};
