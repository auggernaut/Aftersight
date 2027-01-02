import { GRID_SIZE, isRoadTile } from './town.js';

const DIRS = [
  { du: 1, dv: 0 },
  { du: -1, dv: 0 },
  { du: 0, dv: 1 },
  { du: 0, dv: -1 },
];

// Reusable BFS scratch buffers for cheap road pathfinding (18x18 = 324 tiles)
const CELL_COUNT = GRID_SIZE * GRID_SIZE;
const bfsVisited = new Uint32Array(CELL_COUNT);
const bfsParent = new Int16Array(CELL_COUNT);
const bfsQueue = new Int16Array(CELL_COUNT);
let bfsStamp = 1;

export function bfsRoadPath(town, su, sv, gu, gv, heading = null) {
  if (!town) return [{ u: su, v: sv }];
  const startIdx = sv * GRID_SIZE + su;
  const goalIdx = gv * GRID_SIZE + gu;
  if (startIdx === goalIdx) return [{ u: su, v: sv }];

  bfsStamp += 1;
  if (bfsStamp >= 0xfffffff0) {
    bfsVisited.fill(0);
    bfsStamp = 1;
  }

  let head = 0;
  let tail = 0;
  bfsQueue[tail++] = startIdx;
  bfsVisited[startIdx] = bfsStamp;
  bfsParent[startIdx] = -1;

  let found = false;
  while (head < tail) {
    const cur = bfsQueue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cu = cur % GRID_SIZE;
    const cv = (cur - cu) / GRID_SIZE;
    for (let i = 0; i < 4; i++) {
      const nu = cu + DIRS[i].du;
      const nv = cv + DIRS[i].dv;
      // Leaving a curb, prefer making the block over an immediate U-turn.
      if (cur === startIdx && heading && heading.du * DIRS[i].du + heading.dv * DIRS[i].dv < 0) continue;
      if (nu < 0 || nv < 0 || nu >= GRID_SIZE || nv >= GRID_SIZE) continue;
      const nIdx = nv * GRID_SIZE + nu;
      if (bfsVisited[nIdx] === bfsStamp) continue;
      if (!isRoadTile(nu, nv, town)) continue;
      bfsVisited[nIdx] = bfsStamp;
      bfsParent[nIdx] = cur;
      bfsQueue[tail++] = nIdx;
    }
  }

  if (!found) {
    // A dead end or farm spur has no alternative route.
    if (heading) return bfsRoadPath(town, su, sv, gu, gv);
    return [{ u: su, v: sv }];
  }

  const rev = [];
  let p = goalIdx;
  while (p !== -1) {
    const pu = p % GRID_SIZE;
    const pv = (p - pu) / GRID_SIZE;
    rev.push({ u: pu, v: pv });
    p = bfsParent[p];
  }
  rev.reverse();
  return rev;
}

export function findNearestRoadTile(town, world, u, v) {
  if (isRoadTile(u, v, town)) return { u, v };

  // Prefer directly adjacent road tile (right in front of the building)
  let bestAdj = null;
  let bestAdjDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const nu = u + DIRS[i].du;
    const nv = v + DIRS[i].dv;
    if (nu >= 0 && nv >= 0 && nu < GRID_SIZE && nv < GRID_SIZE && isRoadTile(nu, nv, town)) {
      const d = Math.hypot(nu - 8, nv - 8);
      if (d < bestAdjDist) {
        bestAdjDist = d;
        bestAdj = { u: nu, v: nv };
      }
    }
  }
  if (bestAdj) return bestAdj;

  // Otherwise scan cached road tiles
  const roads = world?.roadTiles || [];
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const d = (r.u - u) * (r.u - u) + (r.v - v) * (r.v - v);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? { u: best.u, v: best.v } : { u: 8, v: 8 };
}
