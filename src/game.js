/* micropolisJS. Adapted by Graeme McCutcheon from Micropolis.
 *
 * This code is released under the GNU GPL v3, with some additional terms.
 * Please see the files LICENSE and COPYING for details. Alternatively,
 * consult http://micropolisjs.graememcc.co.uk/LICENSE and
 * http://micropolisjs.graememcc.co.uk/COPYING
 *
 * The name/term "MICROPOLIS" is a registered trademark of Micropolis (https://www.micropolis.com) GmbH
 * (Micropolis Corporation, the "licensor") and is licensed here to the authors/publishers of the "Micropolis"
 * city simulation game and its source code (the project or "licensee(s)") as a courtesy of the owner.
 *
 */

import $ from "jquery";

import { BaseTool } from './baseTool.js';
import { BudgetWindow } from './budgetWindow.js';
import { Config } from './config.js';
import { CongratsWindow } from './congratsWindow.js';
import { DebugWindow } from './debugWindow.js';
import { DisasterWindow } from './disasterWindow.js';
import { EvaluationWindow } from './evaluationWindow.js';
import { IsoCanvas } from './afterlight/iso/isoCanvas.js';
import { AfterlightUI } from './afterlight/ui.js';
import { GameMap } from './gameMap.js';
import { InfoBar } from './infoBar.js';
import { InputStatus } from './inputStatus.js';
import * as Messages from './messages.ts';
import { NagWindow } from './nagWindow.js';
import { Notification } from './notification.js';
import { QueryWindow } from './queryWindow.js';
import { Random } from './random.ts';
import { RCI } from './rci.js';
import { SaveWindow } from './saveWindow.js';
import { ScreenshotLinkWindow } from './screenshotLinkWindow.js';
import { ScreenshotWindow } from './screenshotWindow.js';
import { SettingsWindow } from './settingsWindow.js';
import { Simulation } from './simulation.js';
import { Storage } from './storage.js';
import { Text } from './text.js';
import { TouchWarnWindow } from './touchWarnWindow.js';
import { AL_NEWS } from './afterlight/layer.js';
import { AfterlightPanel } from './afterlight/panel.js';
import { CardWindow } from './afterlight/cards.js';
import { track } from './afterlight/track.js';
import { AlertWindow } from './afterlight/alertModal.js';
import * as ALB from './afterlight/buildings.js';
import { buildStarterTown, prewarm } from './afterlight/starterTown.js';
import { festusTerrain, buildFestus, fieldAt, farmedFieldAt } from './afterlight/festus.js';
import { setFields } from './afterlight/iso/ground.js';

var disasterTimeout = 20 * 1000;


function Game(gameMap, tileSet, snowTileSet, spriteSheet, difficulty, name) {
  difficulty = difficulty || 0;
  var savedGame;

  // Aftersight: which town to start in (Festus, a random present-day town, or an empty valley)
  var scenario = $('input[name=alScenario]:checked').val() || 'starter';
  if (!gameMap.isSavedGame) {
    this.gameMap = scenario === 'festus' ? festusTerrain() : gameMap;
    savedGame = null;
  } else {
    this.gameMap = new GameMap(120, 100);
    savedGame = gameMap;
  }

  this.tileSet = tileSet;
  this.snowTileSet = snowTileSet;
  this.defaultSpeed = Simulation.SPEED_MED;
  this.simulation = new Simulation(this.gameMap, difficulty, this.defaultSpeed, savedGame);

  // Afterlight: unless the player asked for an empty valley, start from an ordinary present-day town
  if (!savedGame && scenario === 'festus') {
    this.starterTown = buildFestus(this.simulation, this.gameMap);
    prewarm(this.simulation, 3);
    this.simulation.afterlight.setScenario('festus');
  } else if (!savedGame && scenario === 'starter') {
    this.starterTown = buildStarterTown(this.simulation, this.gameMap);
    prewarm(this.simulation, 3);
    this.simulation.afterlight.setScenario('starter');
  } else if (!savedGame) {
    this.simulation.afterlight.setScenario('empty');
  }
  var alLayer = this.simulation.afterlight;
  // a site the developer walked away from is drawn as hay fields until it comes back
  setFields(alLayer.s.scenario === 'festus' ? function(x, y) { return farmedFieldAt(alLayer.farmedRects(), x, y) || fieldAt(x, y); } : null,
            function() { return JSON.stringify(alLayer.farmedRects()); });

  this.name = name || 'MyTown';
  this.simulation.afterlight.townName = this.name;
  this.everClicked = false;

  if (savedGame)
    this.load(savedGame);

  // Aftersight: the game saves itself to this browser once a game month (at most every 10 s) and whenever the page is
  // hidden or closed, so a player can close the tab and Continue from the start screen
  var self = this;
  this._alAutosave = function(force) {
    if (!Storage.canStore || !self.simulation) return false;
    var d = self.simulation.getDate(), key = d.year * 12 + d.month;
    if (!force && (key === self._alSavedMonth || Date.now() - (self._alSavedAt || 0) < 10000)) return false;
    try { self.save(); } catch (err) { return false; }   // storage full or blocked: keep playing
    self._alSavedMonth = key; self._alSavedAt = Date.now();
    return true;
  };
  this._alSavedMonth = savedGame ? (function() { var d = self.simulation.getDate(); return d.year * 12 + d.month; })() : null;
  setInterval(function() { self._alAutosave(false); }, 4000);
  track(savedGame ? 'game_continue' : 'game_start', {scenario: this.simulation.afterlight.s.scenario});
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') self._alAutosave(true); });
  window.addEventListener('pagehide', function() { self._alAutosave(true); });

  this.rci = new RCI('RCIContainer', this.simulation);

  // Note: must init canvas before inputStatus
  // Afterlight: the isometric view replaces the top-down GameCanvas (same interface)
  this.gameCanvas = new IsoCanvas('canvasContainer');
  this.gameCanvas.init(this.gameMap, this.tileSet, spriteSheet);
  this.inputStatus = new InputStatus(this.gameMap, tileSet.tileWidth);
  this.inputStatus.tileAt = this.gameCanvas.screenToTile.bind(this.gameCanvas);
  this.gameCanvas.toolActive = function() { return this.inputStatus.currentTool !== null; }.bind(this);

  this.dialogOpen = false;
  this._openWindow = null;
  this.mouse = null;
  this.lastCoord = null;
  this.simNeededBudget = false;
  this.isPaused = false;
  this.lastBadMessageTime = null;

  var self = this;
  if (!this.everClicked) {
    this.nagger = window.setTimeout(function() {
      self.dialogOpen = true;
      self._openWindow = 'nagWindow';
      self.nagWindow.open();
    }, 30 * 60 * 1000);

    $('.nag').each(function() {
      $(this).click(function(e) {
        if (self.nagger !== null) {
          window.clearTimeout(self.nagger);
        self.nagger = null;
        self.everClicked = true;
      }

      return true;
      });
    });
  }

  // Afterlight: no picture-in-picture monster TV in the iso UI; clicking the news ticker jumps the camera instead
  this.monsterTV = {show: function() {}, track: function() {}};

  var opacityLayerID = 'opaque';

  this.genericDialogClosure = genericDialogClosure.bind(this);

  // Hook up listeners to open/close evaluation window
  this.handleEvalRequest = makeWindowOpenHandler('eval', function() {
    return [this.simulation.evaluation];
  }.bind(this));

  this.evalWindow = new EvaluationWindow(opacityLayerID, 'evalWindow');
  this.evalWindow.addEventListener(Messages.EVAL_WINDOW_CLOSED, this.genericDialogClosure);
  this.inputStatus.addEventListener(Messages.EVAL_REQUESTED, this.handleEvalRequest.bind(this));

  // ... and similarly for the budget window
  this.handleBudgetRequest = makeWindowOpenHandler('budget', function() {
    var budgetData = {
      roadMaintenanceBudget: this.simulation.budget.roadMaintenanceBudget,
      roadRate: Math.floor(this.simulation.budget.roadPercent * 100),
      fireMaintenanceBudget: this.simulation.budget.fireMaintenanceBudget,
      fireRate: Math.floor(this.simulation.budget.firePercent * 100),
      policeMaintenanceBudget: this.simulation.budget.policeMaintenanceBudget,
      policeRate: Math.floor(this.simulation.budget.policePercent * 100),
      taxRate: this.simulation.budget.cityTax,
      totalFunds: this.simulation.budget.totalFunds,
      taxesCollected: this.simulation.budget.taxFund
    };

    return [budgetData];
  }.bind(this));

  this.budgetWindow = new BudgetWindow(opacityLayerID, 'budget');
  this.budgetWindow.addEventListener(Messages.BUDGET_WINDOW_CLOSED, this.handleBudgetWindowClosure.bind(this));
  this.inputStatus.addEventListener(Messages.BUDGET_REQUESTED, this.handleBudgetRequest.bind(this));

  // ... and also the disaster window
  this.disasterWindow = new DisasterWindow(opacityLayerID, 'disasterWindow');
  this.disasterWindow.addEventListener(Messages.DISASTER_WINDOW_CLOSED, this.handleDisasterWindowClosure.bind(this));
  this.inputStatus.addEventListener(Messages.DISASTER_REQUESTED, this.handleDisasterRequest.bind(this));

  // ... the debug window
  this.debugWindow = new DebugWindow(opacityLayerID, 'debugWindow');
  this.debugWindow.addEventListener(Messages.DEBUG_WINDOW_CLOSED, this.handleDebugWindowClosure.bind(this));
  this.inputStatus.addEventListener(Messages.DEBUG_WINDOW_REQUESTED, this.handleDebugRequest.bind(this));

  // ... the settings window
  this.handleSettingsRequest = makeWindowOpenHandler('settings', function() {
    return [{autoBudget: this.simulation.budget.autoBudget, autoBulldoze: BaseTool.getAutoBulldoze(),
             speed: this.defaultSpeed, disasters: this.simulation.disasterManager.disastersEnabled}];
  }.bind(this));
  this.settingsWindow = new SettingsWindow(opacityLayerID, 'settingsWindow');
  this.settingsWindow.addEventListener(Messages.SETTINGS_WINDOW_CLOSED, this.handleSettingsWindowClosure.bind(this));
  this.inputStatus.addEventListener(Messages.SETTINGS_WINDOW_REQUESTED, this.handleSettingsRequest.bind(this));

  // ... the screenshot window
  this.screenshotWindow = new ScreenshotWindow(opacityLayerID, 'screenshotWindow');
  this.screenshotWindow.addEventListener(Messages.SCREENSHOT_WINDOW_CLOSED, this.handleScreenshotWindowClosure.bind(this));
  this.inputStatus.addEventListener(Messages.SCREENSHOT_WINDOW_REQUESTED, this.handleScreenshotRequest.bind(this));

  // ... the screenshot link window
  this.screenshotLinkWindow = new ScreenshotLinkWindow(opacityLayerID, 'screenshotLinkWindow');
  this.screenshotLinkWindow.addEventListener(Messages.SCREENSHOT_LINK_CLOSED, this.genericDialogClosure);

  // ... the save confirmation window
  this.saveWindow = new SaveWindow(opacityLayerID, 'saveWindow');
  this.saveWindow.addEventListener(Messages.SAVE_WINDOW_CLOSED, this.genericDialogClosure);

  // ... the nag confirmation window
  this.nagWindow = new NagWindow(opacityLayerID, 'nagWindow');
  this.nagWindow.addEventListener(Messages.NAG_WINDOW_CLOSED, this.genericDialogClosure);

  // ... the touch warn window
  this.touchWindow = new TouchWarnWindow(opacityLayerID, 'touchWarnWindow');
  this.touchWindow.addEventListener(Messages.TOUCH_WINDOW_CLOSED, this.genericDialogClosure);

  // ... and finally the query window
  this.queryWindow = new QueryWindow(opacityLayerID, 'queryWindow');
  this.queryWindow.addEventListener(Messages.QUERY_WINDOW_CLOSED, this.genericDialogClosure);
  this.inputStatus.addEventListener(Messages.QUERY_WINDOW_NEEDED, this.handleQueryRequest.bind(this));

  // Listen for clicks on the save button
  this.inputStatus.addEventListener(Messages.SAVE_REQUESTED, this.handleSave.bind(this));

  // Listen for front end messages
  this.simulation.addEventListener(Messages.FRONT_END_MESSAGE, this.processFrontEndMessage.bind(this));

  // Listen for budget messages
  this.simulation.addEventListener(Messages.BUDGET_NEEDED, this.handleMandatoryBudget.bind(this));

  // Listen for tool clicks
  this.inputStatus.addEventListener(Messages.TOOL_CLICKED, this.handleTool.bind(this));

  // And pauses
  this.inputStatus.addEventListener(Messages.SPEED_CHANGE, this.handlePause.bind(this));

  // And date changes
  // XXX Not yet activated
  //this.simulation.addEventListener(Messages.DATE_UPDATED, this.onDateChange.bind(this));

  this.infoBar = InfoBar('cclass', 'population', 'score', 'funds', 'date', 'name');
  var initialValues = {
    classification: this.simulation.evaluation.cityClass,
    population: this.simulation.evaluation.cityPop,
    score: this.simulation.evaluation.cityScore,
    funds: this.simulation.budget.totalFunds,
    date: this.simulation.getDate(),
    name: this.name
  };
  this.infoBar(this.simulation, initialValues);
  // the badge shows the layer's status (TOWN until the city milestone), not the engine's raw class
  var self = this, badge = function() { $('#cclass').text(self.simulation.afterlight.s.cityStatus === 'city' ? 'CITY' : 'TOWN'); };
  this.simulation.addEventListener(Messages.CLASSIFICATION_UPDATED, badge);
  this._alBadge = badge;
  badge();

  this._notificationBar = new Notification('#notifications', this.gameCanvas, Text.messageText[Messages.WELCOME]);

  // Track when various milestones are first reached
  this._reachedTown = this._reachedCity = this._reachedCapital = this._reachedMetropolis = this._reacedMegalopolis = false;
  this.congratsWindow = new CongratsWindow(opacityLayerID, 'congratsWindow');
  this.congratsWindow.addEventListener(Messages.CONGRATS_WINDOW_CLOSED, this.genericDialogClosure);

  // Listen for touches, so we can warn tablet users
  // Aftersight: the iso view has real touch controls, so the upstream "touch isn't supported" warning stays off
  this.touchListener = touchListener.bind(this);

  // Unhide controls
  this.revealControls();

  // Afterlight indicators, policies and newspaper
  this.alPanel = new AfterlightPanel(this);
  this.alPaperWindow = this.alPanel.paperWindow;
  this.alCards = new CardWindow(this);
  this.alAlert = new AlertWindow(this);
  this._notificationBar.onOpen = this.alAlert.open.bind(this.alAlert);
  this.alUI = new AfterlightUI(this);
  if (this.starterTown)
    this.gameCanvas.centreOn(this.starterTown.x + 13, this.starterTown.y + 11);

  // Test/debug hooks
  var game = this;
  window.__AL = {
    game: this,
    layer: this.simulation.afterlight,
    // Run the simulation flat out for a number of game months, without waiting for wall-clock ticks
    fastForward: function(months) {
      var sim = game.simulation;
      for (var i = 0; i < months * 4 * 16; i++)
        sim._simulate(sim._constructSimData());
      sim._updateTime();
      game.alPanel.refresh(true);
    },
    discover: function(id) { game.simulation.afterlight.discover(id, game.simulation._constructSimData()); game.alPanel.refresh(true); },
    protest: function() { var r = game.simulation.afterlight.startProtest(); game.alPanel.refresh(true); return r; },
    riot: function() { var sim = game.simulation; var p = sim.afterlight.s.protest; var r = p ? sim.afterlight.riot(sim._constructSimData(), p.x, p.y) : sim.afterlight.riot(sim._constructSimData()); game.alPanel.refresh(true); return r; },
    strike: function() { game.simulation.afterlight.strike(); game.alPanel.refresh(true); },
    state: function() { return JSON.parse(JSON.stringify(game.simulation.afterlight.s)); },
    census: function() { var c = game.simulation._census; return {resPop: c.resPop, comPop: c.comPop, indPop: c.indPop, totalPop: c.totalPop, powered: c.poweredZoneCount, unpowered: c.unpoweredZoneCount, dc: c.alDCCount, labs: c.alLabOn}; },
    sites: function() { return game.simulation.afterlight.sites.slice(); },
    centreOn: function(x, y) { game.gameCanvas.centreOn(x, y); },
    // Build with a player tool at a map position (centre tile), paying from city funds like a click would
    build: function(toolName, x, y) {
      var tool = game.inputStatus.gameTools[toolName];
      if (!game.simulation.afterlight.isUnlocked(toolName)) return 'locked';
      if (toolName === 'solar' && game.simulation.afterlight.toolCostMultiplier('solar') < 1) tool = game.inputStatus.gameTools.solarCheap;
      tool.doTool(x, y, game.simulation.blockMaps);
      return tool.modifyIfEnoughFunding(game.simulation.budget) ? 'ok' : 'failed:' + tool.result;
    },
    findSite: function() { return game.simulation.afterlight.findSite(); },
    setPolicy: function(name, v) { game.simulation.afterlight.setPolicy(name, v); game.alPanel.refresh(true); },
    funds: function() { return game.simulation.budget.totalFunds; },
    // Aftersight mayor layer
    card: function() { var c = game.simulation.afterlight.s.card; return c ? JSON.parse(JSON.stringify(c)) : null; },
    decide: function(option, asks) {
      if (game._openWindow === 'alCard') game.alCards.close();
      var r = game.simulation.afterlight.decide(option, asks); game.alPanel.refresh(true); return r;
    },
    mayor: function() { var L = game.simulation.afterlight; var s = L.s; return {approval: s.mayor.approval, factions: JSON.parse(JSON.stringify(s.mayor.factions)),
      won: s.mayor.won, gameOver: s.mayor.gameOver, electionsWon: s.mayor.electionsWon, deal: s.deal, dev: JSON.parse(JSON.stringify(s.dev)),
      research: JSON.parse(JSON.stringify(s.research)), townCompute: L.townCompute(), townShare: L.townShare(), mi: L.mi(), halls: s.hallsBuilt,
      construction: s.construction, fund: s.fund, fundDividend: s.fundDividend, dependence: s.dependence, water: s.water, bills: s.bills}; },
    // force the next outcome of a counter (true/false), the court ruling, or an election's vote share
    force: function(what, v) { game.simulation.afterlight['_force' + what] = v; },
    election: function(i, vote) { var L = game.simulation.afterlight; if (vote !== undefined) L._forceVote = vote; L.election(i); L._forceVote = undefined; game.alPanel.refresh(true); },
    bump: function(d) { game.simulation.afterlight.bump(d); game.alPanel.refresh(true); },
    // Aftersight: the town hall ask waiting in the ticker, the household income mix and the town's path
    quickAsk: function() { var q = game.simulation.afterlight.s.quickAsk; return q ? JSON.parse(JSON.stringify(q)) : null; },
    decideQuick: function(option) { var r = game.simulation.afterlight.decideQuick(option); game.alPanel.refresh(true); return r; },
    income: function() { return game.simulation.afterlight.incomeMix(); },
    path: function() { return game.simulation.afterlight.s.path; },
    date: function() { return game.simulation.getDate(); },
    query: function(x, y) { return game.simulation.afterlight.queryInfo(x, y); }
  };

  // Run the sim
  this.tick = tick.bind(this);
  this.tick();

  // Paint the map
  var debug = Config.debug || Config.gameDebug;
  if (debug) {
    $('#debug').toggle();
    this.frameCount = 0;
    this.animStart = new Date();
    this.lastElapsed = -1;
  }

  this.commonAnimate = commonAnimate.bind(this);
  this.animate = (debug ? debugAnimate : this.commonAnimate).bind(this);
  this.animate();
}


Game.prototype.save = function() {
  var saveData = {name: this.name, everClicked: this.everClicked};
  // Aftersight: what the start screen's Continue shows
  var L = this.simulation.afterlight;
  saveData.alMeta = {town: this.name, date: L.dateString(), scenario: L.s.scenario};
  BaseTool.save(saveData);
  this.simulation.save(saveData);

  Storage.saveGame(saveData);
};


Game.prototype.load = function(saveData) {
  this.name = saveData.name;
  this.everClicked = saveData.everClicked;
  BaseTool.load(saveData);
  this.simulation.load(saveData);
};


var nextFrame =
  window.requestAnimationFrame ||
  window.mozRequestAnimationFrame ||
  window.webkitRequestAnimationFrame;


Game.prototype.revealControls = function() {
 $('.initialHidden').each(function(e) {
   $(this).removeClass('initialHidden');
 });

 this._notificationBar.news({subject: Messages.WELCOME});
 this.rci.update({residential: 750, commercial: 750, industrial: 750});
};


var genericDialogClosure = function() {
  this.dialogOpen = false;
  this._openWindow = null;
};


Game.prototype.onDateChange = function(date) {
  if (date.month === 10 && Random.getChance(10))
    this.gameCanvas.changeTileSet(this.snowTileSet);
  else if (date.month === 1)
    this.gameCanvas.changeTileSet(this.tileSet);
};


Game.prototype.handleDisasterWindowClosure = function(request) {
  this.dialogOpen = false;

  if (request === DisasterWindow.DISASTER_NONE)
    return;

  switch (request) {
    case DisasterWindow.DISASTER_MONSTER:
      this.simulation.spriteManager.makeMonster();
      break;

    case DisasterWindow.DISASTER_FIRE:
      this.simulation.disasterManager.makeFire();
      break;

    case DisasterWindow.DISASTER_FLOOD:
      this.simulation.disasterManager.makeFlood();
      break;

    case DisasterWindow.DISASTER_CRASH:
      this.simulation.disasterManager.makeCrash();
      break;

    case DisasterWindow.DISASTER_MELTDOWN:
      this.simulation.disasterManager.makeMeltdown();
      break;

    case DisasterWindow.DISASTER_TORNADO:
      this.simulation.spriteManager.makeTornado();
  }
};


Game.prototype.handleSettingsWindowClosure = function(actions) {
  this.dialogOpen = false;

  for (var i = 0, l = actions.length; i < l; i++) {
    var a = actions[i];

    switch (a.action) {
      case SettingsWindow.AUTOBUDGET:
        this.simulation.budget.setAutoBudget(a.data);
        break;

      case SettingsWindow.AUTOBULLDOZE:
        BaseTool.setAutoBulldoze(a.data);
        break;

      case SettingsWindow.SPEED:
        this.defaultSpeed = a.data;
        this.simulation.setSpeed(this.defaultSpeed);
        break;

      case SettingsWindow.DISASTERS_CHANGED:
        this.simulation.disasterManager.disastersEnabled = a.data;
        break;

      default:
        console.warn('Unexpected action', a);
    }
  }
};


Game.prototype.handleDebugWindowClosure = function(actions) {
  this.dialogOpen = false;

  for (var i = 0, l = actions.length; i < l; i++) {
    var a = actions[i];

    switch (a.action) {
      case DebugWindow.ADD_FUNDS:
        this.simulation.budget.spend(-20000);
        break;

      default:
        console.warn('Unexpected action', a);
    }
  }
};


Game.prototype.handleScreenshotWindowClosure = function(action) {
  this.dialogOpen = false;

  if (action === null)
    return;

  var dataURI;
  if (action === ScreenshotWindow.SCREENSHOT_VISIBLE)
    dataURI = this.gameCanvas.screenshotVisible();
  else if (action === ScreenshotWindow.SCREENSHOT_ALL)
    dataURI = this.gameCanvas.screenshotMap();

  this.dialogOpen = true;
  this._openWindow = 'screenshotLinkWindow';
  this.screenshotLinkWindow.open(dataURI);
};


Game.prototype.handleBudgetWindowClosure = function(data) {
  this.dialogOpen = false;

  if (!data.cancelled) {
    this.simulation.budget.roadPercent = data.roadPercent / 100;
    this.simulation.budget.firePercent = data.firePercent / 100;
    this.simulation.budget.policePercent = data.policePercent / 100;
    this.simulation.budget.setTax(data.taxPercent - 0);
    if (this.simNeededBudget) {
      this.simulation.budget.doBudgetWindow();
      this.simNeededBudget = false;
    } else {
      this.simulation.budget.updateFundEffects();
    }
  }
};


var makeWindowOpenHandler = function(winName, customFn) {
  customFn = customFn || null;

  return function() {
    if (this.dialogOpen) {
      console.warn('Request made to open ' + winName + ' window. There is a dialog open!');
      return;
    }

    this.dialogOpen = true;
    this._openWindow = winName + 'Window';
    var win = winName + 'Window';
    var data = [];

    if (customFn)
      data = customFn();

    this[win].open.apply(this[win], data);
  };
};


Game.prototype.handleDebugRequest = makeWindowOpenHandler('debug');
Game.prototype.handleDisasterRequest = makeWindowOpenHandler('disaster');
// Aftersight: enrich the query window with ownership, compute, revenue and project details
Game.prototype.handleQueryRequest = function(coords) {
  if (this.dialogOpen) {
    console.warn('Request made to open query window. There is a dialog open!');
    return;
  }
  if (this.alUI && coords) this.alUI.renderQuery(coords.x, coords.y);
  this.dialogOpen = true;
  this._openWindow = 'queryWindow';
  this.queryWindow.open();
};
Game.prototype.handleScreenshotRequest = makeWindowOpenHandler('screenshot');


Game.prototype.handleMandatoryBudget = function() {
  this.simNeededBudget = true;
  this.handleBudgetRequest();
};


Game.prototype.handleTool = function(data) {
  var x = data.x;
  var y = data.y;

  // Were was the tool clicked?
  var tileCoords = this.gameCanvas.canvasCoordinateToTileCoordinate(x, y);

  if (tileCoords === null)
    return;

  var tool = this.inputStatus.currentTool;
  var toolName = this.inputStatus.toolName;
  var layer = this.simulation.afterlight;

  // Afterlight: later-tier buildings wait for their discovery; cheap solar halves the solar farm's price
  var showErr = function(msg) {
    if (this.alUI && this.alUI.flashToolError) this.alUI.flashToolError(msg);
    else $('#toolOutput').text(msg);
  }.bind(this);
  if (!layer.isUnlocked(toolName)) {
    showErr(toolName === 'fusion' ? 'Fusion has not been invented yet' :
            toolName === 'dcCoop' ? 'A town-owned data center needs a co-op bond first' : 'Needs the Cure discovery first');
    return;
  }
  if (toolName === 'solar' && layer.toolCostMultiplier('solar') < 1)
    tool = this.inputStatus.gameTools.solarCheap;
  if (toolName === 'dcHelix' || toolName === 'depotHelix') {
    if (!layer.s.policies.helixExpansion) {
      showErr(layer.festus() ? (toolName === 'dcHelix' ? 'Keystone builds through negotiated deals, not the toolbar' : 'City Hall does not build Keystone robot depots')
                             : 'City Hall has blocked new ' + layer.dev().short + ' construction');
      return;
    }
  }

  var budget = this.simulation.budget;
  var evaluation = this.simulation.evaluation;

  // do it!
  tool.doTool(tileCoords.x, tileCoords.y, this.simulation.blockMaps);

  tool.modifyIfEnoughFunding(budget);
  switch (tool.result) {
    case tool.TOOLRESULT_NEEDS_BULLDOZE:
      showErr(Text.toolMessages.needsDoze);
      break;

    case tool.TOOLRESULT_NO_MONEY:
      showErr(Text.toolMessages.noMoney);
      break;

    default:
      if (this.alUI && this.alUI.updateToolInfo) this.alUI.updateToolInfo();
      else $('#toolOutput').html('Tools');
  }
};


Game.prototype.handleSave = function() {
  this.save();
  this.dialogOpen = true;
  this._openWindow = 'saveWindow';
  this.saveWindow.open();
};


Game.prototype.handlePause = function() {
  // XXX Currently only offer pause and run to the user
  // No real difference among the speeds until we optimise
  // the sim
  this.isPaused = !this.isPaused;

  if (this.isPaused)
    this.simulation.setSpeed(Simulation.SPEED_PAUSED);
  else
    this.simulation.setSpeed(this.defaultSpeed);
};


Game.prototype.handleInput = function() {
  if (!this.dialogOpen) {
    // Handle keyboard movement

    if (this.inputStatus.left)
      this.gameCanvas.moveWest();
    else if (this.inputStatus.up)
      this.gameCanvas.moveNorth();
    else if (this.inputStatus.right)
      this.gameCanvas.moveEast();
    else if (this.inputStatus.down)
      this.gameCanvas.moveSouth();
  }

  if (this.inputStatus.escape) {
    // We need to handle escape, as InputStatus won't know what dialogs are showing
    if (this.dialogOpen) {
      this.dialogOpen = false;
      this[this._openWindow].close();
      this._openWindow = null;
    } else
      this.inputStatus.clearTool();
  }
};


// Will be bound on construction
var touchListener = function(e) {
  window.removeEventListener('touchstart', this.touchListener, false);
  this._openWindow = 'touchWindow';
  this.dialogOpen = true;
  this.touchWindow.open();
};


Game.prototype.processFrontEndMessage = function(message) {
  var subject = message.subject;
  var d = new Date();

  // Afterlight news: notification bar, map link, and a newspaper page for big stories
  if (subject === AL_NEWS) {
    var al = message.data;
    this._notificationBar.custom(al.tone, al.text, al.x, al.y, al.ctx);
    if (al.paper && !this.dialogOpen && !this.alNoPaper) {
      this.dialogOpen = true;
      this._openWindow = 'alPaperWindow';
      this.alPaperWindow.open(al);
    }
    if (this.alPanel)
      this.alPanel.refresh(true);
    if (this._alBadge) this._alBadge();
    return;
  }

  // Aftersight: no population milestones from the engine (they flip back and forth as the census swings).
  // The layer announces one, town to city, after sustained growth, and the badge never goes back down.
  if ([Messages.REACHED_TOWN, Messages.REACHED_CITY, Messages.REACHED_CAPITAL, Messages.REACHED_METROPOLIS,
       Messages.REACHED_MEGALOPOLIS].indexOf(subject) !== -1)
    return;

  if (Text.goodMessages[subject] !== undefined) {
    var cMessage = this.name + ' is now a ';

    switch (subject) {
      case Messages.REACHED_CAPITAL:
        if (!this._reachedCapital) {
          this._reachedCapital = true;
          cMessage += 'capital!';
        }
        break;

      case Messages.REACHED_CITY:
        if (!this._reachedCity) {
          this._reachedCity = true;
          cMessage += 'city!';
        }
        break;

      case Messages.REACHED_MEGALOPOLIS:
        if (!this._reachedMegalopolis) {
          this._reachedMegalopolis = true;
          cMessage += 'megalopolis!';
        }
        break;

      case Messages.REACHED_METROPOLIS:
        if (!this._reachedMetropolis) {
          this._reachedMetropolis = true;
          cMessage += 'metropolis!';
        }
        break;

      case Messages.REACHED_TOWN:
        if (!this._reachedTown) {
          this._reachedTown = true;
          cMessage += 'town!';
        }
        break;
    }

    if (this.lastBadMessageTime === null || d - this.lastBadMessageTime > disasterTimeout) {
      this.lastBadMessageTime = null;
      this._notificationBar.goodNews(message);
    }

    if (cMessage !== (this.name + ' is now a ')) {
      this.dialogOpen = true;
      this._openWindow = 'congratsWindow';
      this.congratsWindow.open(cMessage);
    }

    return;
  }

  // Show disaster if applicable
  if (message.data) {
    if (message.data.showable)
    this.monsterTV.show(message.data.x, message.data.y);
    else if (message.data.trackable)
    this.monsterTV.track(message.data.x, message.data.y, message.data.sprite);
  }

  if (Text.badMessages[subject] !== undefined) {
    this._notificationBar.badNews(message);
    if (Messages.DISASTER_MESSAGES.indexOf(message.subject) !== -1)
      this.lastBadMessageTime = d;
    return;
  }

  if (Text.neutralMessages[subject] !== undefined) {
    if (this.lastBadMessageTime === null || d - this.lastBadMessageTime > disasterTimeout) {
      this.lastBadMessageTime = null;
      this._notificationBar.news(message);
    }
    return;
  }

  console.warn('Unexpected message: ', subject);
};


Game.prototype.calculateMouseForPaint = function() {
  // Determine whether we need to draw a tool outline in the
  // canvas
  var mouse = null;

  if (this.inputStatus.mouseX !== -1 && this.inputStatus.toolWidth > 0) {
    var tileCoords = this.gameCanvas.canvasCoordinateToTileOffset(this.inputStatus.mouseX, this.inputStatus.mouseY);
    if (tileCoords !== null) {
      mouse = {};

      mouse.x = tileCoords.x;
      mouse.y = tileCoords.y;

      // The inputStatus fields came from DOM attributes, so will be strings.
      // Coerce back to numbers.
      mouse.width = this.inputStatus.toolWidth - 0;
      mouse.height = this.inputStatus.toolWidth - 0;
      mouse.colour = this.inputStatus.toolColour || 'yellow';
    }
  }

  return mouse;
};


Game.prototype.calculateSpritesForPaint = function(canvas) {
  var origin = canvas.getTileOrigin();
  var spriteList = this.simulation.spriteManager.getSpritesInView(origin.x, origin.y, canvas.canvasWidth, canvas.canvasHeight);

  if (spriteList.length === 0)
    return null;

  return spriteList;
};


var tick = function() {
  this.handleInput();

  if (this.dialogOpen) {
    window.setTimeout(this.tick, 0);
    return;
  }

  if (!this.simulation.isPaused() && !$('#tooSmall').is(':visible')) {
    // Run the sim
    this.simulation.simTick();
  }

  // Run this even when paused: you can still build when paused
  this.mouse = this.calculateMouseForPaint();

  window.setTimeout(this.tick, 0);
};


var commonAnimate = function() {
  if (this.dialogShowing) {
    nextFrame(this.animate);
    return;
  }

  if (!this.isPaused)
    this.simulation.spriteManager.moveObjects(this.simulation._constructSimData());

  var sprites = this.calculateSpritesForPaint(this.gameCanvas);
  this.gameCanvas.paint(this.mouse, sprites, this.isPaused);
  if (this.alPanel) {
    this.gameCanvas.paintOverlays(this.alPanel.overlays(), AfterlightPanel.drawOverlay);
    this.alPanel.refresh(false);
  }

  if (this.alUI)
    this.alUI.frame();

  nextFrame(this.animate);
};


var debugAnimate = function() {
  var date = new Date();
  var elapsed = Math.floor((date - this.animStart) / 1000);

  if (elapsed > this.lastElapsed && this.frameCount > 0) {
    $('#fpsValue').text(Math.floor(this.frameCount/elapsed));
    this.lastElapsed = elapsed;
  }

  this.frameCount++;
  this.commonAnimate();
};


export { Game };
