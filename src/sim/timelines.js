import { CARD_BY_ID } from '../data/cards.js';
import { formatMonth, makeMeterPoint } from './state.js';

// Only inactive paths need a stored town. The current path uses the normal
// campaign state, so an older save can always continue without a timeline.
const PATH_LIMIT = 4;
const RECENT_DECISIONS = 6;
const SNAPSHOT_BUDGET = 1_600_000; // UTF-16 units, leaving space for all four towns
const KINDS = new Set(['pin', 'outlook', 'promise', 'civic']);
const currentPath = t => t.branches.find(b => b.id === t.activeId);
const count = n => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER - PATH_LIMIT;
const validId = (id, prefix) => typeof id === 'string' && id.startsWith(prefix)
  && count(Number(id.slice(prefix.length))) && /^[1-9]\d*$/.test(id.slice(prefix.length));
const cleanName = s => typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : '';
const copy = value => JSON.parse(JSON.stringify(value));

// Construction metadata and monthly meter samples repeat the same keys
// hundreds of times. Store the keys once, leaving older irregular rows alone.
function pack(rows) {
  const keys = Object.keys(rows[0] || {});
  return [keys, rows.map(row =>
    Object.keys(row).length === keys.length && keys.every(k => Object.hasOwn(row, k))
      ? keys.map(k => row[k]) : row)];
}

function unpack([keys, rows]) {
  return rows.map(row => Array.isArray(row)
    ? Object.fromEntries(keys.map((k, i) => [k, row[i]])) : row);
}

function snapshot(s) {
  const { timelines, tileMeta, meterHistory, ...state } = s;
  return JSON.stringify({
    state, history: pack(meterHistory),
    cells: Object.keys(tileMeta), tiles: pack(Object.values(tileMeta)),
  });
}

function validTown(s, seed) {
  return s?.version === 7 && s.seed === seed && count(s.month) && !('timelines' in s)
    && Number.isFinite(s.population) && Number.isFinite(s.treasury)
    && s.flags && s.tileMeta && s.outlook && Number.isFinite(s.forces?.mood)
    && [s.pins, s.residents, s.history, s.meterHistory, s.cardQueue, s.delayed, s.impactLog].every(Array.isArray)
    && s.pins.every(p => p && Object.hasOwn(CARD_BY_ID, p.cardId))
    && s.meterHistory.every(row => count(row?.m) && row.m <= s.month);
}

function validTarget(s, kind, target) {
  if (!KINDS.has(kind) || typeof target !== 'string' || !target) return false;
  if (kind === 'pin') return s.pins.some(pin => pin.id === target);
  if (kind === 'outlook') return s.outlook.event?.id === target && !s.outlook.event.response;
  return true;
}

function restore(point, seed) {
  try {
    const { state, history, cells, tiles } = JSON.parse(point.snapshot);
    const meta = unpack(tiles);
    if (cells.length !== meta.length || state.month !== point.month) return null;
    state.tileMeta = Object.fromEntries(cells.map((cell, i) => [cell, meta[i]]));
    state.meterHistory = unpack(history);
    return validTown(state, seed) && validTarget(state, point.kind, point.target) ? state : null;
  } catch {
    return null;
  }
}

// Metadata only. Never send a mutable snapshot or a whole town to the view.
function decisionInfo({ id, kind, target, title, label, month }) {
  return { id, kind, target, title, label, month };
}

function dropOlder(points) {
  // Keep the Keystone deal even if a promise or investment preceded it.
  // Other paths retain the first decision made after the split.
  const opening = points.findIndex(p => p.kind === 'pin' && p.target.endsWith('_keystone_arrival'));
  const oldest = points.length - 1;
  const index = opening >= 0 && opening < oldest ? oldest : Math.max(0, oldest - 1);
  return points.splice(index, 1)[0];
}

function trimHistory(t) {
  let used = 0;
  for (const branch of t.branches) {
    const points = branch.decisions;
    while (points.length > RECENT_DECISIONS + 1) dropOlder(points);
    for (const point of points) used += point.size;
  }
  while (used > SNAPSHOT_BUDGET) {
    // Trim the path with the most rewind points. Never discard an actual town.
    const { decisions } = t.branches.reduce((a, b) => a.decisions.length >= b.decisions.length ? a : b);
    used -= dropOlder(decisions).size;
    t.warning = 'Some rewind points were trimmed to fit this save. All towns are still here.';
  }
}

export function createTimelines(s, saved = null) {
  const fresh = {
    version: 1, seed: s.seed, activeId: 'path-1', nextPath: 2, nextChoice: 1, warning: null,
    branches: [{ id: 'path-1', name: 'Original valley', origin: 'First term', state: null, decisions: [] }],
  };
  if (!saved) return fresh;
  const warning = 'Some saved paths or decisions could not be restored. Your current town is intact.';
  if (saved.version !== 1 || saved.seed !== s.seed || !Array.isArray(saved.branches)
      || !saved.branches.some(b => b && b.id === saved.activeId && b.state === null)) {
    return { ...fresh, warning };
  }

  const t = { ...fresh, activeId: saved.activeId, branches: [], warning: cleanName(saved.warning) || null };
  if (count(saved.nextPath)) t.nextPath = Math.max(t.nextPath, saved.nextPath);
  if (count(saved.nextChoice)) t.nextChoice = Math.max(t.nextChoice, saved.nextChoice);
  const seen = new Set();
  for (const b of saved.branches) {
    const active = b?.id === t.activeId;
    if (!validId(b?.id, 'path-') || seen.has(b.id) || !cleanName(b.name)
        || t.branches.length >= PATH_LIMIT || (active ? b.state !== null : !validTown(b.state, s.seed))) {
      t.warning = warning;
      continue;
    }
    seen.add(b.id);
    t.nextPath = Math.max(t.nextPath, Number(b.id.slice(5)) + 1);
    const branch = { id: b.id, name: cleanName(b.name), origin: cleanName(b.origin), state: b.state, decisions: [] };
    t.branches.push(branch);
    const month = active ? s.month : b.state.month;
    for (const p of Array.isArray(b.decisions) ? b.decisions : []) {
      if (!validId(p?.id, 'choice-') || seen.has(p.id) || p.month > month
          || !cleanName(p.title) || !cleanName(p.label) || !restore(p, s.seed)) {
        t.warning = warning;
        continue;
      }
      seen.add(p.id);
      t.nextChoice = Math.max(t.nextChoice, Number(p.id.slice(7)) + 1);
      branch.decisions.push({ ...decisionInfo(p), snapshot: p.snapshot, size: JSON.stringify(p.snapshot).length });
    }
  }
  if (!currentPath(t)) return { ...fresh, warning };
  trimHistory(t);
  return t;
}

// Capture before applying effects. Remember only after the command succeeds,
// so failed payments cannot push valid decisions out of the history.
export function captureDecision(s, { kind, target, title, label }) {
  if (!validTarget(s, kind, target) || !cleanName(title) || !cleanName(label)) return null;
  const data = snapshot(s);
  return { kind, target, title, label, month: s.month, snapshot: data, size: JSON.stringify(data).length };
}

export function rememberDecision(t, point) {
  if (!point) return false;
  currentPath(t).decisions.unshift({ ...point, id: 'choice-' + t.nextChoice++ });
  trimHistory(t);
  return true;
}

function changePath(t, s, destination, state, decision = null) {
  currentPath(t).state = copy(s);
  destination.state = null;
  t.activeId = destination.id;
  return { state, decision };
}

export function forkTimeline(t, s, decisionId = null) {
  if (t.branches.length >= PATH_LIMIT || !validTown(s, t.seed)) return null;
  const source = currentPath(t);
  const point = source.decisions.find(p => p.id === decisionId);
  if (decisionId !== null && !point) return null;
  const state = point ? restore(point, t.seed) : copy(s);
  if (!state) return null;
  const topic = point?.kind === 'civic' || point?.kind === 'promise' ? point.label : point?.title;
  const origin = point ? 'Before ' + topic : 'From ' + source.name;
  let number;
  do { number = t.nextPath++; } while (t.branches.some(b => b.name.toLowerCase() === 'path ' + number));
  const destination = {
    id: 'path-' + number, name: 'Path ' + number,
    origin: origin + ' · ' + formatMonth(state.month), decisions: [],
  };
  t.branches.push(destination);
  return changePath(t, s, destination, state, point ? decisionInfo(point) : null);
}

export function switchTimeline(t, s, branchId) {
  const destination = t.branches.find(b => b.id === branchId);
  if (!destination || branchId === t.activeId || !validTown(s, t.seed) || !validTown(destination.state, t.seed)) return null;
  return changePath(t, s, destination, copy(destination.state));
}

export function deleteTimeline(t, id) {
  const i = t.branches.findIndex(b => b.id === id);
  if (id === t.activeId || i < 0) return false;
  t.branches.splice(i, 1);
  return true;
}

export function renameTimeline(t, id, value) {
  const branch = t.branches.find(b => b.id === id);
  const name = cleanName(value);
  if (!branch || !name || name.length > 32 || t.branches.some(b =>
    b !== branch && b.name.toLowerCase() === name.toLowerCase())) return false;
  branch.name = name;
  return true;
}

function samples(s) {
  const rows = new Map(s.meterHistory.map(p => [p.m, p]));
  rows.set(s.month, makeMeterPoint(s));
  return rows;
}

function compare(current, other) {
  // A switch freezes the town you left. Compare the last overlapping month,
  // so a longer-running town does not get credit merely for being older.
  const series = [];
  for (const [month, sample] of samples(other)) {
    const now = current.get(month);
    if (now) series.push({ month, current: { ...now }, other: { ...sample } });
  }
  if (!series.length) return null;
  return { ...series.at(-1), series: series.slice(-60) };
}

export function describeTimelines(t, s) {
  const active = currentPath(t);
  const current = samples(s);
  return {
    activeId: t.activeId, limit: PATH_LIMIT, canFork: t.branches.length < PATH_LIMIT, warning: t.warning,
    branches: t.branches.map(b => ({
      id: b.id, name: b.name, origin: b.origin, active: b === active,
      month: b === active ? s.month : b.state.month,
      comparison: b === active ? null : compare(current, b.state),
    })),
    decisions: active.decisions.map(decisionInfo),
  };
}
