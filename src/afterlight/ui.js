/* Afterlight interface for micropolisJS. Modified version of micropolisJS; GPL-3.0 (see LICENSE, COPYING).
 * The modern shell around the iso view: toolbar icons and tooltips, speed controls, the RCI demand meter, zoom
 * buttons, the About panel and the newspaper photo. It only drives existing game hooks; the engine is untouched.
 */

import $ from "jquery";

import { TOOL_CLICKED } from '../messages.ts';

import { makeP, box, quad, line, tree, poly, cylinder } from './iso/art.js';
import { money, moneyText, buildText, buildScale, zoneScale } from './money.js';
import * as B from './iso/buildings.js';

// ---- toolbar icons: tiny iso renders of what each tool builds ----
function iconCanvas(draw, n, lift) {
  var S = 88, c = document.createElement('canvas');
  c.width = S; c.height = S;
  var ctx = c.getContext('2d');
  var L = 70 / (64 * n);
  var P = makeP(S / 2, S - 10 - n * 32 * L - (lift || 0), L);
  draw(ctx, P, L);
  return c.toDataURL();
}

function roadIcon(ctx, P) {
  quad(ctx, P, 0, 0, 1, 1, '#86b257');
  quad(ctx, P, 0, 0.12, 1, 0.88, '#cbc6bb');
  quad(ctx, P, 0, 0.24, 1, 0.76, '#55565b');
  quad(ctx, P, 0.1, 0.485, 0.4, 0.515, '#e9d27a'); quad(ctx, P, 0.6, 0.485, 0.9, 0.515, '#e9d27a');
  box(ctx, P, 0.5, 0.56, 0.72, 0.7, 0, 0.6, '#d6402f', {noShadow: true});
}

var ICONS = {
  query: function(ctx) {
    ctx.strokeStyle = '#f4f1ea'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(38, 38, 18, 0, 7); ctx.stroke();
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(52, 52); ctx.lineTo(70, 70); ctx.stroke();
    ctx.fillStyle = '#f4f1ea'; ctx.font = 'bold 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 38, 39);
  },
  bulldozer: [1, function(ctx, P) {
    box(ctx, P, 0.1, 0.25, 0.75, 0.8, 0, 1.4, '#e8b52c', {noShadow: true});
    box(ctx, P, 0.3, 0.35, 0.65, 0.7, 1.4, 2.6, '#f2c94c', {noShadow: true});
    box(ctx, P, 0.78, 0.15, 0.92, 0.9, 0, 1.2, '#8f8a82', {noShadow: true});
    box(ctx, P, 0.05, 0.2, 0.75, 0.32, 0, 0.6, '#3a3a3a', {noShadow: true});
    box(ctx, P, 0.05, 0.72, 0.75, 0.85, 0, 0.6, '#3a3a3a', {noShadow: true});
  }],
  road: [1, roadIcon],
  rail: [1, function(ctx, P) {
    quad(ctx, P, 0, 0, 1, 1, '#86b257'); quad(ctx, P, 0, 0.24, 1, 0.76, '#9c8f7c');
    for (var i = 0; i < 4; i++) quad(ctx, P, 0.1 + i * 0.25, 0.3, 0.16 + i * 0.25, 0.7, '#6b4b33');
    line(ctx, P, [0, 0.39], [1, 0.39], '#e6e4e0', 2); line(ctx, P, [0, 0.61], [1, 0.61], '#e6e4e0', 2);
  }],
  wire: [1, function(ctx, P) {
    quad(ctx, P, 0, 0, 1, 1, '#86b257');
    line(ctx, P, [0.38, 0.5, 0], [0.5, 0.5, 3.4], '#ddd', 2.2); line(ctx, P, [0.62, 0.5, 0], [0.5, 0.5, 3.4], '#ddd', 2.2);
    line(ctx, P, [0.5, 0.2, 3.0], [0.5, 0.8, 3.0], '#ddd', 2.2);
    line(ctx, P, [0, 0.25, 2.6], [1, 0.25, 2.6], '#333', 1); line(ctx, P, [0, 0.75, 2.6], [1, 0.75, 2.6], '#333', 1);
  }, 14],
  park: [1, function(ctx, P) {
    quad(ctx, P, 0, 0, 1, 1, '#79a347');
    tree(ctx, P, 0.35, 0.45, 1.2, 0.3, 'round'); tree(ctx, P, 0.7, 0.75, 1.0, 0.7, 'pine');
  }, 10],
  residential: [3, function(ctx, P) { B.residential(ctx, P, 2, 1, 0.3); }, 6],
  commercial: [3, function(ctx, P) { B.commercial(ctx, P, 3, 2, 0.5); }, 4],
  industrial: [3, function(ctx, P) { B.industrial(ctx, P, 2, 0, 0.2); }, 6],
  police: [3, function(ctx, P) { B.civic(ctx, P, 'police'); }, 6],
  fire: [3, function(ctx, P) { B.civic(ctx, P, 'fire'); }, 6],
  stadium: [4, function(ctx, P) { B.stadium(ctx, P); }, 6],
  port: [4, function(ctx, P) { B.port(ctx, P); }, 6],
  airport: [6, function(ctx, P) { B.airport(ctx, P); }, 6],
  coal: [4, function(ctx, P) { B.coal(ctx, P); }, 2],
  nuclear: [4, function(ctx, P) { B.nuclear(ctx, P); }, 4],
  solar: [3, function(ctx, P) { B.solar(ctx, P); }, 8],
  fusion: [3, function(ctx, P) { B.fusion(ctx, P); }, 8],
  dcHelix: [3, function(ctx, P) { B.dataCenter(ctx, P, 'helix'); }, 8],
  dcCoop: [3, function(ctx, P) { B.dataCenter(ctx, P, 'coop'); }, 8],
  depotHelix: [3, function(ctx, P) { B.depot(ctx, P, 'helix'); }, 8],
  depotCoop: [3, function(ctx, P) { B.depot(ctx, P, 'coop'); }, 8],
  clinic: [3, function(ctx, P) { B.clinic(ctx, P); }, 8],
  lab: [3, function(ctx, P) { B.lab(ctx, P); }, 8]
};

function renderIcons() {
  $('.tbIcon').each(function() {
    var name = $(this).attr('data-icon'), spec = ICONS[name], url;
    if (!spec) return;
    if (typeof spec === 'function') {
      var c = document.createElement('canvas'); c.width = c.height = 88;
      spec(c.getContext('2d'));
      url = c.toDataURL();
    } else url = iconCanvas(spec[1], spec[0], spec[2]);
    $(this).css('background-image', 'url(' + url + ')');
  });
}

var commas = function(n) { return ('' + Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
var esc = function(t) { return $('<div>').text(t == null ? '' : '' + t).html(); };

var TOOL_COST = {
  bulldozer: 1, road: 10, rail: 20, wire: 5, park: 10,
  residential: 100, commercial: 100, industrial: 100,
  police: 500, fire: 500, stadium: 5000, port: 3000, airport: 10000,
  coal: 3000, nuclear: 5000, solar: 1500, lab: 1500,
  dcHelix: 100, dcCoop: 4000, depotHelix: 100, depotCoop: 2500, clinic: 1200, fusion: 8000
};

function toolReadout(layer, toolName) {
  if (!toolName) return null;
  var festus = layer.festus(), dev = layer.dev().short;
  var scale = buildScale();
  var priceOf = function(name, full, zone) {
    var base = TOOL_COST[name] || 0;
    if (name === 'solar' && layer.toolCostMultiplier('solar') < 1) base = Math.round(base * layer.toolCostMultiplier('solar'));
    var n = Math.max(1, Math.round(base * (full ? 1 : scale) * (zone ? zoneScale() : 1)));
    var s = money(n);
    if (!full && scale < 1) s += ' (' + Math.round((1 - scale) * 100) + '% off)';
    return s;
  };
  switch (toolName) {
    case 'query': return { text: 'Query \u00b7 inspect any building or lot', tone: 'neutral' };
    case 'bulldozer': return { text: 'Bulldoze \u00b7 ' + priceOf('bulldozer') + '/tile', tone: 'neutral' };
    case 'road': return { text: 'Road \u00b7 ' + priceOf('road') + '/tile', tone: 'neutral' };
    case 'rail': return { text: 'Rail \u00b7 ' + priceOf('rail') + '/tile', tone: 'neutral' };
    case 'wire': return { text: 'Power line \u00b7 ' + priceOf('wire') + '/tile', tone: 'neutral' };
    case 'park': return { text: 'Park \u00b7 ' + priceOf('park'), tone: 'neutral' };
    case 'residential': return { text: (festus ? 'Homes (R)' : 'Residential') + ' \u00b7 ' + priceOf('residential', false, true) + (festus ? ' \u00b7 8 houses/block' : ''), tone: 'neutral' };
    case 'commercial': return { text: (festus ? 'Shops (C)' : 'Commercial') + ' \u00b7 ' + priceOf('commercial', false, true), tone: 'neutral' };
    case 'industrial': return { text: (festus ? 'Factories (I)' : 'Industrial') + ' \u00b7 ' + priceOf('industrial', false, true), tone: 'neutral' };
    case 'police': return { text: 'Police \u00b7 ' + priceOf('police'), tone: 'neutral' };
    case 'fire': return { text: 'Fire \u00b7 ' + priceOf('fire'), tone: 'neutral' };
    case 'stadium': return { text: 'Stadium \u00b7 ' + priceOf('stadium'), tone: 'neutral' };
    case 'port': return { text: 'Seaport \u00b7 ' + priceOf('port'), tone: 'neutral' };
    case 'airport': return { text: 'Airport \u00b7 ' + priceOf('airport'), tone: 'neutral' };
    case 'coal': return { text: 'Coal plant \u00b7 ' + priceOf('coal'), tone: 'neutral' };
    case 'nuclear': return { text: 'Nuclear plant \u00b7 ' + priceOf('nuclear'), tone: 'neutral' };
    case 'solar': return { text: 'Solar farm \u00b7 ' + priceOf('solar') + (layer.has('cheap_solar') ? ' \u00b7 3\u00d7 clean power' : ' \u00b7 clean power'), tone: 'good' };
    case 'lab': return { text: 'Research Lab \u00b7 ' + priceOf('lab') + ' \u00b7 ' + (layer.labsOn() ? 'speeds breakthroughs' : 'brings breakthroughs'), tone: 'good' };
    case 'dcCoop':
      if (!layer.isUnlocked('dcCoop')) return { text: 'Co-op Data Center \u00b7 locked \u2014 needs a co-op bond', tone: 'warn' };
      return { text: 'Co-op Data Center \u00b7 ' + priceOf('dcCoop', true) + (festus ? ' \u00b7 Festus Fund (' + layer.bondPermits() + ' bonded)' : ' \u00b7 town-owned compute'), tone: 'good' };
    case 'dcHelix':
      if (festus) return { text: dev + ' Data Center \u00b7 negotiated through Town Hall offers', tone: 'warn' };
      if (!layer.s.policies.helixExpansion) return { text: dev + ' Data Center \u00b7 blocked by City Hall', tone: 'warn' };
      return { text: dev + ' Data Center \u00b7 ' + priceOf('dcHelix', true) + ' \u00b7 ' + dev + ' keeps profits', tone: 'neutral' };
    case 'depotHelix':
      if (festus) return { text: dev + ' Robot Depot \u00b7 not built by City Hall', tone: 'warn' };
      if (!layer.s.policies.helixExpansion) return { text: dev + ' Robot Depot \u00b7 blocked by City Hall', tone: 'warn' };
      return { text: dev + ' Robot Depot \u00b7 ' + priceOf('depotHelix') + ' \u00b7 ' + dev + ' owns fleet', tone: 'neutral' };
    case 'depotCoop': return { text: 'Co-op Robot Depot \u00b7 ' + priceOf('depotCoop') + ' \u00b7 town-owned robots', tone: 'good' };
    case 'clinic':
      if (!layer.isUnlocked('clinic')) return { text: 'Healing Clinic \u00b7 locked \u2014 research AI therapies', tone: 'warn' };
      return { text: 'Healing Clinic \u00b7 ' + priceOf('clinic') + ' \u00b7 lifts Purpose & health', tone: 'good' };
    case 'fusion':
      if (!layer.isUnlocked('fusion')) return { text: 'Fusion Plant \u00b7 locked \u2014 research Compact fusion', tone: 'warn' };
      return { text: 'Fusion Plant \u00b7 ' + priceOf('fusion') + ' \u00b7 6,000 clean power', tone: 'good' };
    default: return { text: toolName, tone: 'neutral' };
  }
}

function AfterlightUI(game) {
  this.game = game;
  this._last = 0;
  var self = this;
  renderIcons();

  // tooltips for anything with data-tip
  var tip = $('#tooltip');
  $(document).on('mouseenter', '[data-tip]', function() {
    if (game.gameCanvas.lastTouchTime && Date.now() - game.gameCanvas.lastTouchTime() < 800) return;
    if ($('body').hasClass('touchUI')) return;
    var r = this.getBoundingClientRect();
    tip.text($(this).attr('data-tip')).removeClass('hidden');
    var tw = tip.outerWidth(), th = tip.outerHeight();
    var x = Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2));
    var y = r.top - th - 8;
    if (y < 4) y = r.bottom + 8;
    tip.css({left: x + 'px', top: y + 'px'});
  });
  $(document).on('mouseleave', '[data-tip]', function() { tip.addClass('hidden'); });
  $(document).on('mousedown', function() { tip.addClass('hidden'); });

  // speed controls drive the existing pause toggle and the sim speed
  $('.speedButton').on('click', function(e) {
    e.preventDefault();
    self.setSpeed(+$(this).attr('data-speed'));
  });

  // touch: a tap on the map is a click for the selected tool (pans and pinches are handled by the iso view)
  game.gameCanvas.onTap = function(x, y) {
    var input = game.inputStatus;
    if (!input.currentTool || game.dialogOpen) return;
    input.mouseX = x; input.mouseY = y;          // show the footprint where the tap landed
    input._emitEvent(TOOL_CLICKED, {x: x, y: y});
  };
  var touchUI = window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (touchUI) $('body').addClass('touchUI');
  $('body').addClass('inGame');
  // Festus: the top bar shows household income instead of the engine's score, and every price is in real dollars
  var festus = game.simulation.afterlight.s.scenario === 'festus';
  $('body').toggleClass('alFestus', festus);
  // build tools keep their engine-dollar tip in data-tip0, so the price can follow the robot crews (panel.js)
  $('#controls .toolButton[data-tip]').not('[data-tool^="dc"]').each(function() {
    $(this).attr('data-tip0', $(this).attr('data-tip')).attr('data-tip', buildText($(this).attr('data-tip'), /^(residential|commercial|industrial)$/.test($(this).attr('data-tool')) ? zoneScale() : 1)); });
  if (festus) {
    $('[data-tip]:not([data-tip0])').each(function() { $(this).attr('data-tip', moneyText($(this).attr('data-tip'))); });
    var dev = game.simulation.afterlight.dev().short;
    $('#dcHelixButton').attr('data-tip', dev + ' data center \u00b7 built through negotiated Town Hall offers');
    $('#depotHelixButton').removeAttr('data-tip0').attr('data-tip', dev + ' robot depot \u00b7 not built by City Hall');
  }
  // active-tool readout pill: hidden when idle; shows live name, price, status and a tap-to-clear button
  this._toolErr = null;
  this._toolErrTimer = null;
  if (!$('#toolClear').length) {
    $('#toolInfo').append('<button id="toolClear" type="button" aria-label="Clear tool" title="Clear tool (Esc)">&times;</button>');
    $('#toolClear').on('click', function(e) { e.preventDefault(); e.stopPropagation(); game.inputStatus.clearTool(); });
  }
  game.inputStatus.onToolChange = function() {
    self._clearToolErr();
    self.updateToolInfo();
  };
  this.updateToolInfo();
  var compact = window.matchMedia && window.matchMedia('(max-width: 760px), (max-height: 500px)');
  if (compact && compact.matches) $('#alPanel').addClass('collapsed');
  // stop iOS page pinch and double-tap zoom over the game; the map has its own pinch
  ['gesturestart', 'gesturechange'].forEach(function(t) { document.addEventListener(t, function(e) { e.preventDefault(); }, {passive: false}); });
  $('#menuToggle').on('click', function(e) { e.preventDefault(); $('#menuButtons').toggleClass('open'); });
  $('#menuButtons').on('click', '.miscButton', function() { if (this.id !== 'moreRequest') $('#menuButtons').removeClass('open moreOpen'); $('#moreRequest').attr('aria-expanded', 'false'); });
  // New game: this game is already saved (Continue brings it back), so go back to the start screen
  $('#newGameRequest').on('click', function(e) { e.preventDefault(); if (game._alAutosave) game._alAutosave(true); window.location.reload(); });
  // More: the less-used buttons (desktop); a click anywhere else closes it
  $('#moreRequest').on('click', function(e) {
    e.preventDefault(); e.stopPropagation();
    var open = !$('#menuButtons').hasClass('moreOpen');
    $('#menuButtons').toggleClass('moreOpen', open); $(this).attr('aria-expanded', open ? 'true' : 'false');
  });
  $(document).on('click', function(e) {
    if (!$(e.target).closest('#menuButtons, #menuToggle').length) { $('#menuButtons').removeClass('moreOpen open'); $('#moreRequest').attr('aria-expanded', 'false'); }
  });

  // zoom buttons and ownership map overlay toggle
  this._ownershipOn = false;
  var devShort = game.simulation.afterlight.dev().short;
  $('#canvasContainer').append(
    '<div id="alOwnBox">' +
      '<button id="alOwnBtn" aria-pressed="false" data-tip="Ownership map view (O): see what the town, residents and ' + devShort + ' own">' +
        '<span class="alOwnGlyph" aria-hidden="true"></span><span>Ownership</span></button>' +
      '<div id="alOwnLegend" class="hidden" role="region" aria-label="Ownership map legend">' +
        '<div class="alOwnRow"><i class="swTown"></i><span class="alOwnLbl">Town &amp; co-op</span><b id="alOwnTownMeta"></b></div>' +
        '<div class="alOwnRow hidden" id="alOwnSplitRow"><i class="swSplit"></i><span class="alOwnLbl" id="alOwnSplitLbl"></span><b id="alOwnSplitMeta"></b></div>' +
        '<div class="alOwnRow" id="alOwnDevRow"><i class="swDev"></i><span class="alOwnLbl" id="alOwnDevLbl"></span><b id="alOwnDevMeta"></b></div>' +
        '<div class="alOwnRow"><i class="swRes"></i><span class="alOwnLbl">Residents &amp; local</span><b>homes, shops</b></div>' +
        '<div class="alOwnFoot" id="alOwnFoot"></div>' +
      '</div></div>' +
    '<div id="zoomButtons" class="initialHiddenNo"><button id="zoomIn" data-tip="Zoom in (mouse wheel)">+</button>' +
    '<button id="zoomOut" data-tip="Zoom out (mouse wheel)">&#x2212;</button></div>' +
    '<div id="hint">' + (touchUI ? 'Drag to pan · pinch to zoom · pick a tool, then tap to build' :
      'Drag to pan · wheel to zoom · right-drag pans while building') + '</div>');
  $('#alOwnBtn').on('click', function(e) { e.preventDefault(); e.stopPropagation(); self.setOwnershipView(!self._ownershipOn); });
  $(document).on('keydown', function(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || game.dialogOpen) return;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'o' || e.key === 'O') self.setOwnershipView(!self._ownershipOn);
    else if (e.key === 'Escape' && self._ownershipOn) self.setOwnershipView(false);
  });
  $('#zoomIn').on('click', function() { game.gameCanvas.zoomIn(); });
  $('#zoomOut').on('click', function() { game.gameCanvas.zoomOut(); });
  setTimeout(function() { $('#hint').addClass('fade'); }, 9000);

  // About panel (credits and licenses)
  game.aboutWindow = {
    open: function() { $('#opaque').removeClass('hidden'); $('#aboutWindow').removeClass('hidden'); },
    close: function() { $('#aboutWindow').addClass('hidden'); $('#opaque').addClass('hidden'); game.dialogOpen = false; game._openWindow = null; }
  };
  $('#aboutRequest').on('click', function(e) {
    e.preventDefault();
    if (game.dialogOpen) return;
    game.dialogOpen = true; game._openWindow = 'aboutWindow'; game.aboutWindow.open();
  });
  $('#aboutForm').on('submit', function(e) { e.preventDefault(); game.aboutWindow.close(); });

  // panel collapse
  var syncCollapse = function() { $('#alCollapse').html($('#alPanel').hasClass('collapsed') ? '+' : '&#x2013;'); };
  $('#alCollapse').on('click', function(e) { e.stopPropagation(); $('#alPanel').toggleClass('collapsed'); syncCollapse(); });
  syncCollapse();
  $('#alPanel .alTitle').on('click', function() { if (compact && compact.matches) $('#alPanel').toggleClass('collapsed'); syncCollapse(); });

  // RCI demand meter, beside the zone tools (tips say why: mayor.js demandTips)
  $('#alRCI').html(['res', 'com', 'ind'].map(function(k, i) {
    return '<div class="rciCol rci_' + k + '" data-tip="' + ['Residential', 'Commercial', 'Industrial'][i] + ' demand">' +
      '<div class="rciTrack"><div class="rciUp"><span id="rci_' + k + 'Up"></span></div><div class="rciDown"><span id="rci_' + k + 'Down"></span></div></div>' +
      '<div class="rciLetter">' + 'RCI'[i] + '</div></div>';
  }).join(''));
  // newspaper photo: a still of the place the story is about
  game.alPanel.onPaperOpen = function(data) {
    var c = document.getElementById('alPaperPhoto');
    var x = data.x, y = data.y;
    if (x === undefined) {
      var st = game.starterTown;
      x = st ? st.x + 13 : game.gameMap.width / 2; y = st ? st.y + 11 : game.gameMap.height / 2;
    }
    try { game.gameCanvas.renderPhoto(c, x, y, 3); } catch (e) { console.warn('photo failed', e); }
    $('#alPaperCaption').text(data.x !== undefined ? 'The scene this week. Ledger photo' : 'Downtown this week. Ledger photo');
  };

  this.frame();
}

AfterlightUI.prototype.setSpeed = function(s) {
  var game = this.game;
  if (s === 0) {
    if (!game.isPaused) $('#pauseRequest').click();
  } else {
    game.defaultSpeed = s;
    if (game.isPaused) $('#pauseRequest').click();
    game.simulation.setSpeed(s);
  }
  this.frame(true);
};

AfterlightUI.prototype.setOwnershipView = function(on) {
  this._ownershipOn = !!on;
  $('#alOwnBtn').toggleClass('active', this._ownershipOn).attr('aria-pressed', this._ownershipOn ? 'true' : 'false');
  $('#alOwnLegend').toggleClass('hidden', !this._ownershipOn);
  if (!this._ownershipOn) this.game.gameCanvas.setOwnershipView(null);
  else this._refreshOwnership();
};

AfterlightUI.prototype._refreshOwnership = function() {
  var L = this.game.simulation.afterlight;
  var ov = L.ownershipView();
  this.game.gameCanvas.setOwnershipView(ov);
  var c = ov.counts, parts = [];
  if (c.coopDC) parts.push(c.coopDC + (c.coopDC === 1 ? ' hall' : ' halls'));
  if (c.solar + c.fusion) parts.push((c.solar + c.fusion) + (c.fusion ? ' clean power' : ' solar'));
  if (c.labs) parts.push(c.labs + (c.labs === 1 ? ' lab' : ' labs'));
  if (c.clinics) parts.push(c.clinics + (c.clinics === 1 ? ' clinic' : ' clinics'));
  if (c.coopDepot) parts.push(c.coopDepot + (c.coopDepot === 1 ? ' depot' : ' depots'));
  if (ov.projects.length) parts.push(ov.projects.length + (ov.projects.length === 1 ? ' project' : ' projects'));
  $('#alOwnTownMeta').text(parts.length ? parts.slice(0, 3).join(' \u00b7 ') : 'civic services');
  var eqPct = Math.round(ov.dcEquity * 100);
  var showSplit = eqPct > 0 && (c.devDC > 0 || ov.dcEquity > 0);
  $('#alOwnSplitRow').toggleClass('hidden', !showSplit);
  if (showSplit) {
    $('#alOwnSplitLbl').text('Shared (' + ov.devName + ')');
    $('#alOwnSplitMeta').text((c.devDC ? c.devDC + (c.devDC === 1 ? ' hall' : ' halls') + ' \u00b7 ' : '') + eqPct + '% town');
  }
  var showDev = !showSplit || (c.devDepot > 0 && ov.depotEquity === 0);
  $('#alOwnDevRow').toggleClass('hidden', !showDev);
  if (showDev) {
    var dParts = [];
    if (!showSplit && c.devDC) dParts.push(c.devDC + (c.devDC === 1 ? ' hall' : ' halls'));
    if (c.devDepot && (!showSplit || ov.depotEquity === 0)) dParts.push(c.devDepot + (c.devDepot === 1 ? ' depot' : ' depots'));
    $('#alOwnDevLbl').text(ov.devName);
    $('#alOwnDevMeta').text(dParts.length ? dParts.join(' \u00b7 ') : 'none built');
  }
  var foot = ov.computeTotal > 0
    ? 'Town owns ' + Math.round(ov.townShare * 100) + '% of compute' +
      (ov.festus ? ' \u00b7 ' + Math.round(ov.ownShare * 100) + '% of income from ownership' : '')
    : (ov.festus ? 'No halls built yet \u00b7 town solar and services are green' : 'No data centers built yet');
  $('#alOwnFoot').text(foot);
};

AfterlightUI.prototype.frame = function(force) {
  var now = Date.now();
  if (!force && now - this._last < 400) return;
  this._last = now;
  var game = this.game;
  var speed = game.isPaused ? 0 : game.defaultSpeed;
  $('.speedButton').each(function() { $(this).toggleClass('active', +$(this).attr('data-speed') === speed); });
  $('#fundsShown').text(money(game.simulation.budget.totalFunds));
  var v = game.simulation._valves;
  if (v) [['res', v.resValve, 2000], ['com', v.comValve, 1500], ['ind', v.indValve, 1500]].forEach(function(p) {
    var f = Math.max(-1, Math.min(1, p[1] / p[2]));
    $('#rci_' + p[0] + 'Up').css('height', Math.round(Math.max(0, f) * 100) + '%');
    $('#rci_' + p[0] + 'Down').css('height', Math.round(Math.max(0, -f) * 100) + '%');
  });
  var tips = game.simulation.afterlight.demandTips();
  ['res', 'com', 'ind'].forEach(function(k) { $('.rci_' + k).attr('data-tip', tips[k]); });
  // Aftersight: approval in the top bar, and any decision card waiting for the mayor
  var L = game.simulation.afterlight, m = L.s.mayor;
  var a = Math.round(m.approval);
  $('#alApproval').text(a + '%').css('color', a >= 60 ? '#5ee07a' : a >= 50 ? '#f2d36b' : a >= 40 ? '#f5a54a' : '#ff6b5e');
  var pu = Math.round(L.s.purpose);
  $('#alPurposeHud').text(pu).css('color', pu >= 60 ? '#8fb6ff' : pu >= 45 ? '#f2d36b' : '#ff6b5e');
  if (L.festus()) {
    var mix = L.incomeMix(), tot = Math.max(1, mix.total);
    $('#hudIncW').css('width', (mix.wages / tot * 100).toFixed(1) + '%');
    $('#hudIncO').css('width', (mix.own / tot * 100).toFixed(1) + '%');
    $('#hudIncT').css('width', (mix.transfers / tot * 100).toFixed(1) + '%');
    $('#hudOwn').text(Math.round(mix.ownShare * 100) + '% own');
  }
  var ne = L.nextElection();
  $('.hudApproval').attr('data-tip', m.gameOver ? 'You lost the ' + m.gameOver.year + ' election' :
    'Your approval. ' + (ne >= 0 ? 'Next election ' + L.monthName(ne) + ' (' + (ne - L.mi()) + ' months); under 50% and you\'re out.' : ''));
  if (L.s.card && !game.dialogOpen && !game.alNoPaper && game.alCards) game.alCards.open(L.s.card);
  if (this._ownershipOn) this._refreshOwnership();
  if (!this._toolErr && game.inputStatus.toolName) this.updateToolInfo();
  var pop = $('#population').text().replace(/,/g, '');
  if (/^\d+$/.test(pop)) $('#population').text(commas(+pop));
};

AfterlightUI.prototype._clearToolErr = function() {
  if (this._toolErrTimer) { clearTimeout(this._toolErrTimer); this._toolErrTimer = null; }
  this._toolErr = null;
};

AfterlightUI.prototype.flashToolError = function(msg) {
  var self = this;
  this._clearToolErr();
  this._toolErr = msg;
  this.updateToolInfo();
  this._toolErrTimer = setTimeout(function() {
    self._toolErr = null;
    self._toolErrTimer = null;
    self.updateToolInfo();
  }, 3200);
};

AfterlightUI.prototype.updateToolInfo = function() {
  var info = $('#toolInfo');
  var name = this.game.inputStatus.toolName;
  if (!name && !this._toolErr) {
    info.addClass('hidden').removeAttr('data-tone');
    $('body').removeClass('alToolActive');
    return;
  }
  var ro = this._toolErr ? { text: this._toolErr, tone: 'bad' } : toolReadout(this.game.simulation.afterlight, name);
  $('#toolOutput').text(ro ? ro.text : '');
  info.attr('data-tone', ro ? ro.tone : 'neutral').removeClass('hidden');
  $('body').addClass('alToolActive');
};

AfterlightUI.prototype.renderQuery = function(x, y) {
  var info = this.game.simulation.afterlight.queryInfo(x, y);
  if (!info) {
    $('#alQueryCard').addClass('hidden').empty();
    $('#queryWindow').removeClass('alQueryRich');
    $('#queryWindow .queryList').removeClass('hidden');
    $('#queryHeader').text('Query');
    return;
  }
  $('#queryHeader').text(info.title || $('#queryZoneType').text() || 'Query');
  var html = '';
  if (info.owner) {
    html += '<div class="alQueryHead"><span class="alQueryPill k-' + esc(info.owner.kind) + '"><i></i>' + esc(info.owner.label) + '</span></div>';
  }
  if (info.rows && info.rows.length) {
    html += '<table class="alQueryRows">' + info.rows.map(function(r) {
      return '<tr class="t-' + esc(r[2] || 'neutral') + '"><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>';
    }).join('') + '</table>';
  }
  if (info.note) html += '<p class="alQueryNote">' + esc(info.note) + '</p>';
  $('#alQueryCard').html(html).removeClass('hidden');
  $('#queryWindow').toggleClass('alQueryRich', !!info.hideClassic);
  $('#queryWindow .queryList').toggleClass('hidden', !!info.hideClassic);
};

export { AfterlightUI };
