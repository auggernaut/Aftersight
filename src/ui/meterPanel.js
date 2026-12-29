import {
  clamp,
  formatMonth,
  formatMonthlyNet,
  formatPop,
  formatTreasury,
  makeMeterPoint,
  meterState,
} from '../sim/state.js';
import {
  METER_META,
  computeCashflowBreakdown,
  getCashflowDrivers,
  getMeterFactors,
  getMilestoneStatus,
  getRecentMeterImpacts,
} from '../sim/metrics.js';

import { activeEvent, eventProfile } from '../sim/outlook.js';

const LEVEL_STROKE = {
  green: '#1f9d73',
  yellow: '#c98a10',
  red: '#df4036',
};

export class MeterPanel {
  constructor({ onClose, onUserClose, onOpenTownHall } = {}) {
    this.host = document.getElementById('meterPanel');
    this.pulseStrip = document.getElementById('pulseStrip');
    this.onClose = onClose || (() => {});
    this.onUserClose = onUserClose || (() => {});
    this.onOpenTownHall = onOpenTownHall || null;
    this.activeMetric = null;
    this.anchorEl = null;

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) {
        this.close();
      }
    });

    document.addEventListener('click', (e) => {
      if (!this.isOpen()) return;
      if (this.host.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.pulse-item, .stage-badge')) return;
      this.close();
    });
  }

  isOpen() {
    return Boolean(this.activeMetric && !this.host.classList.contains('hidden'));
  }

  open(metricKey, state, anchorEl = null) {
    const meta = METER_META[metricKey];
    if (!meta || !state) return;
    this.activeMetric = metricKey;
    this.anchorEl = anchorEl || this.pulseStrip?.querySelector(`[data-metric="${metricKey}"]`) || null;
    this.render(metricKey, state);
    this.host.classList.remove('hidden');
    this.position(this.anchorEl);
  }

  refresh(state) {
    if (!this.isOpen() || !state) return;
    this.render(this.activeMetric, state);
    this.position(this.anchorEl);
  }

  close() {
    if (!this.activeMetric && this.host.classList.contains('hidden')) return;
    this.activeMetric = null;
    this.anchorEl = null;
    this.host.classList.add('hidden');
    this.host.innerHTML = '';
    this.host.style.left = '';
    this.host.style.top = '';
    this.host.style.bottom = '';
    delete this.host.dataset.metric;
    delete this.host.dataset.level;
    delete this.host.dataset.layout;
    this.onClose();
  }

  position(anchorEl = this.anchorEl) {
    if (!this.isOpen()) return;
    const vw = window.innerWidth;

    if (vw < 840) {
      this.host.style.left = '';
      this.host.style.top = '';
      this.host.style.bottom = '';
      this.host.dataset.layout = 'sheet';
      return;
    }

    const panelRect = this.host.getBoundingClientRect();
    const panelW = panelRect.width || 332;
    const margin = 12;
    const stripRect = this.pulseStrip?.getBoundingClientRect();
    const targetRect = anchorEl?.getBoundingClientRect() || stripRect;

    const top = stripRect ? Math.round(stripRect.bottom + 8) : 108;
    const anchorCenterX = targetRect ? targetRect.left + targetRect.width / 2 : vw / 2;
    const left = Math.round(Math.max(margin, Math.min(vw - panelW - margin, anchorCenterX - panelW / 2)));

    this.host.style.left = `${left}px`;
    this.host.style.top = `${top}px`;
    this.host.style.bottom = 'auto';
    this.host.dataset.layout = 'popover';
  }

  render(metricKey, state) {
    const meta = METER_META[metricKey];
    const isTreasury = Boolean(meta.isTreasury);
    const isPopulation = Boolean(meta.isPopulation);
    let level;
    let valueHtml;

    if (isTreasury) {
      const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
      const net = typeof state.monthlyNet === 'number' ? state.monthlyNet : 0;
      level = treasury >= 8 ? 'green' : treasury >= 0 ? 'yellow' : 'red';
      const netSign = net > 0.04 ? 'pos' : net < -0.04 ? 'neg' : 'flat';
      valueHtml = `
        <span class="meter-val" data-level="${level}">${escapeHtml(formatTreasury(treasury))}</span>
        <span class="meter-net-pill" data-sign="${netSign}">${escapeHtml(formatMonthlyNet(net))}</span>
      `;
    } else if (isPopulation) {
      const pop = typeof state.population === 'number' ? state.population : 11800;
      level = 'neutral';
      valueHtml = `<span class="meter-val" data-level="neutral">${escapeHtml(formatPop(pop))}</span>`;
    } else {
      const raw = state.forces?.[metricKey] ?? 0;
      level = meterState(metricKey, raw);
      valueHtml = `<span class="meter-val" data-level="${level}">${Math.round(raw)}%</span>`;
    }

    const history = Array.isArray(state.meterHistory) && state.meterHistory.length > 0
      ? state.meterHistory
      : [makeMeterPoint(state)];
    const chartHtml = isTreasury
      ? renderTreasuryChart(history)
      : isPopulation
        ? renderPopulationChart(history, state)
        : renderPercentChart(history, metricKey, level);

    const isNarrow = window.innerWidth < 840;
    const factorLimit = isNarrow && isPopulation ? 3 : 4;
    const movingHtml = isTreasury
      ? renderCashflowSection(state, isNarrow, Boolean(this.onOpenTownHall))
      : renderFactorsSection(state, metricKey, factorLimit);

    const milestoneHtml = isPopulation ? renderMilestoneSection(state) : '';

    const movingTitle = isTreasury
      ? 'Monthly cashflow'
      : isPopulation
        ? 'What’s changing it'
        : 'What’s moving it';

    const recentLimit = isNarrow ? (isTreasury || isPopulation ? 2 : 3) : 4;
    const recentHtml = renderRecentSection(state, metricKey, recentLimit);

    this.host.dataset.metric = metricKey;
    this.host.dataset.level = level;
    this.host.setAttribute('aria-label', `${meta.name} details`);
    this.host.innerHTML = `
      <div class="meter-card" data-level="${level}">
        <div class="meter-head">
          <div class="meter-title-group">
            <h2 class="meter-name">${escapeHtml(meta.name)}</h2>
            <div class="meter-readout">${valueHtml}</div>
          </div>
          <button class="meter-close" type="button" title="Close" aria-label="Close">&times;</button>
        </div>
        <p class="meter-def">${escapeHtml(meta.definition)}</p>
        <div class="meter-chart-wrap">${chartHtml}</div>
        ${milestoneHtml}
        <div class="meter-section">
          <div class="meter-section-title">${movingTitle}</div>
          ${movingHtml}
        </div>
        <div class="meter-section">
          <div class="meter-section-title">Recent changes</div>
          ${recentHtml}
        </div>
      </div>
    `;

    const closeBtn = this.host.querySelector('.meter-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onUserClose();
        this.close();
      });
    }

    const hallBtn = this.host.querySelector('.meter-hall-btn');
    if (hallBtn && this.onOpenTownHall) {
      hallBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const section = hallBtn.dataset.hallSection || 'Ledger';
        this.onOpenTownHall(section);
      });
    }
  }
}

function renderPercentChart(history, key, level) {
  const W = 300;
  const H = 90;
  const padL = 28;
  const padR = 8;
  const padT = 7;
  const padB = 7;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yFor = (v) => padT + (1 - clamp(v, 0, 100) / 100) * plotH;

  const y100 = yFor(100);
  const y65 = yFor(65);
  const y40 = yFor(40);
  const y0 = yFor(0);
  const stroke = LEVEL_STROKE[level] || LEVEL_STROKE.green;

  const n = history.length;
  const coords = history.map((pt, i) => {
    const x = n > 1 ? padL + (i / (n - 1)) * plotW : padL + 8;
    const y = yFor(Number(pt[key] ?? 0));
    return { x, y };
  });

  let seriesSvg = '';
  if (coords.length >= 2) {
    const d = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    seriesSvg = `
      <path class="chart-line" d="${d}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <circle class="chart-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.2" fill="${stroke}" stroke="#fffbef" stroke-width="1.4" />
    `;
  } else if (coords.length === 1) {
    const pt = coords[0];
    const noteY = Math.max(padT + 11, Math.min(padT + plotH - 4, pt.y + 3));
    seriesSvg = `
      <circle class="chart-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="${stroke}" stroke="#fffbef" stroke-width="1.4" />
      <text class="chart-empty-note" x="${(pt.x + 10).toFixed(1)}" y="${noteY.toFixed(1)}">Just getting started</text>
    `;
  }

  const firstM = history[0]?.m ?? 0;
  const lastM = history[history.length - 1]?.m ?? firstM;
  const endLabel = n > 1 ? formatMonth(lastM) : 'Just getting started';

  return `
    <svg class="meter-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="History over time">
      <rect x="${padL}" y="${y100.toFixed(1)}" width="${plotW}" height="${(y65 - y100).toFixed(1)}" fill="#3fd09b" fill-opacity="0.11" />
      <rect x="${padL}" y="${y65.toFixed(1)}" width="${plotW}" height="${(y40 - y65).toFixed(1)}" fill="#f0b429" fill-opacity="0.11" />
      <rect x="${padL}" y="${y40.toFixed(1)}" width="${plotW}" height="${(y0 - y40).toFixed(1)}" fill="#ff4d42" fill-opacity="0.11" />
      <line class="chart-band-line" data-band="65" x1="${padL}" y1="${y65.toFixed(1)}" x2="${W - padR}" y2="${y65.toFixed(1)}" stroke="#229970" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="3 3" />
      <line class="chart-band-line" data-band="40" x1="${padL}" y1="${y40.toFixed(1)}" x2="${W - padR}" y2="${y40.toFixed(1)}" stroke="#d9453a" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="3 3" />
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(y100 + 3).toFixed(1)}">100</text>
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(y65 + 3).toFixed(1)}">65</text>
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(y40 + 3).toFixed(1)}">40</text>
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(y0 + 1).toFixed(1)}">0</text>
      ${seriesSvg}
    </svg>
    <div class="meter-chart-dates">
      <span>${escapeHtml(formatMonth(firstM))}</span>
      <span>${escapeHtml(endLabel)}</span>
    </div>
  `;
}

function renderTreasuryChart(history) {
  const W = 300;
  const H = 90;
  const padL = 34;
  const padR = 8;
  const padT = 8;
  const padB = 8;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = history.map((pt) => Number(pt.treasury ?? 0));
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(0, ...vals);
  const span = Math.max(12, rawMax - rawMin);
  const pad = span * 0.14;
  const yMin = rawMin < 0 ? Math.floor((rawMin - pad) / 2) * 2 : 0;
  let yMax = Math.ceil((rawMax + pad) / 2) * 2;
  if (rawMin >= 0 && yMax < 16) yMax = 16;
  if (yMax <= yMin) yMax = yMin + 10;

  const yFor = (v) => padT + ((yMax - v) / (yMax - yMin)) * plotH;
  const yZero = yFor(0);
  const yTop = padT;
  const yBot = padT + plotH;

  const n = history.length;
  const pts = vals.map((v, i) => ({
    x: n > 1 ? padL + (i / (n - 1)) * plotW : padL + 8,
    y: yFor(v),
    v,
  }));

  let seriesSvg = '';
  if (pts.length >= 2) {
    const posSegs = [];
    const negSegs = [];
    const negFills = [];

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a.v >= 0 && b.v >= 0) {
        posSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      } else if (a.v < 0 && b.v < 0) {
        negSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
        negFills.push(
          `M ${a.x.toFixed(1)} ${yZero.toFixed(1)} L ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)} L ${b.x.toFixed(1)} ${yZero.toFixed(1)} Z`
        );
      } else {
        const t = (0 - a.v) / (b.v - a.v);
        const cx = a.x + t * (b.x - a.x);
        const cy = yZero;
        if (a.v >= 0) {
          posSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${cx.toFixed(1)} ${cy.toFixed(1)}`);
          negSegs.push(`M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
          negFills.push(
            `M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)} L ${b.x.toFixed(1)} ${yZero.toFixed(1)} Z`
          );
        } else {
          negSegs.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${cx.toFixed(1)} ${cy.toFixed(1)}`);
          posSegs.push(`M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
          negFills.push(
            `M ${a.x.toFixed(1)} ${yZero.toFixed(1)} L ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${cx.toFixed(1)} ${cy.toFixed(1)} Z`
          );
        }
      }
    }

    const last = pts[pts.length - 1];
    const dotColor = last.v < 0 ? LEVEL_STROKE.red : last.v < 8 ? LEVEL_STROKE.yellow : LEVEL_STROKE.green;
    seriesSvg = `
      ${negFills.length ? `<path class="chart-area-neg" d="${negFills.join(' ')}" fill="#ff4d42" fill-opacity="0.18" />` : ''}
      ${posSegs.length ? `<path class="chart-line chart-line-pos" d="${posSegs.join(' ')}" fill="none" stroke="${LEVEL_STROKE.green}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${negSegs.length ? `<path class="chart-line chart-line-neg" d="${negSegs.join(' ')}" fill="none" stroke="${LEVEL_STROKE.red}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      <circle class="chart-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.2" fill="${dotColor}" stroke="#fffbef" stroke-width="1.4" />
    `;
  } else if (pts.length === 1) {
    const pt = pts[0];
    const dotColor = pt.v < 0 ? LEVEL_STROKE.red : pt.v < 8 ? LEVEL_STROKE.yellow : LEVEL_STROKE.green;
    const noteY = Math.max(padT + 11, Math.min(padT + plotH - 4, pt.y + 3));
    seriesSvg = `
      <circle class="chart-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="${dotColor}" stroke="#fffbef" stroke-width="1.4" />
      <text class="chart-empty-note" x="${(pt.x + 10).toFixed(1)}" y="${noteY.toFixed(1)}">Just getting started</text>
    `;
  }

  const topTick = Math.abs(yZero - yTop) > 12
    ? `<text class="chart-axis-lbl" x="${padL - 4}" y="${(yTop + 3).toFixed(1)}">${escapeHtml(formatShortMoney(yMax))}</text>`
    : '';
  const botTick = yMin < 0 && Math.abs(yBot - yZero) > 12
    ? `<text class="chart-axis-lbl" x="${padL - 4}" y="${(yBot + 2).toFixed(1)}">${escapeHtml(formatShortMoney(yMin))}</text>`
    : '';

  const firstM = history[0]?.m ?? 0;
  const lastM = history[history.length - 1]?.m ?? firstM;
  const endLabel = n > 1 ? formatMonth(lastM) : 'Just getting started';

  return `
    <svg class="meter-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Treasury history over time">
      <rect x="${padL}" y="${yTop.toFixed(1)}" width="${plotW}" height="${Math.max(0, yZero - yTop).toFixed(1)}" fill="#3fd09b" fill-opacity="0.07" />
      ${yMin < 0 ? `<rect x="${padL}" y="${yZero.toFixed(1)}" width="${plotW}" height="${Math.max(0, yBot - yZero).toFixed(1)}" fill="#ff4d42" fill-opacity="0.10" />` : ''}
      <line class="chart-zero-line" data-band="0" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#486165" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="3 3" />
      ${topTick}
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(yZero + 3).toFixed(1)}">$0</text>
      ${botTick}
      ${seriesSvg}
    </svg>
    <div class="meter-chart-dates">
      <span>${escapeHtml(formatMonth(firstM))}</span>
      <span>${escapeHtml(endLabel)}</span>
    </div>
  `;
}

function renderPopulationChart(history, state) {
  const W = 300;
  const H = 90;
  const padL = 34;
  const padR = 8;
  const padT = 8;
  const padB = 8;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const stroke = '#3b5d63';

  const currentPop = Math.round(typeof state?.population === 'number' ? state.population : 11800);
  const firstHistM = history[0]?.m ?? (state?.month || 0);
  const lastHistM = history[history.length - 1]?.m ?? (state?.month || 0);

  let popPts = history
    .filter((pt) => typeof pt?.population === 'number')
    .map((pt) => ({ m: pt.m, population: pt.population }));

  if (popPts.length === 0) {
    popPts = history.length >= 2
      ? [
          { m: firstHistM, population: currentPop },
          { m: lastHistM, population: currentPop },
        ]
      : [{ m: lastHistM, population: currentPop }];
  } else if (popPts.length === 1) {
    if (history.length >= 2 && popPts[0].m > firstHistM) {
      popPts = [{ m: firstHistM, population: currentPop }, popPts[0]];
    } else if (lastHistM > popPts[0].m) {
      popPts = [popPts[0], { m: lastHistM, population: currentPop }];
    }
  }

  const vals = popPts.map((pt) => Number(pt.population));
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = Math.max(800, rawMax - rawMin);
  const pad = span * 0.18;
  const step = span > 4000 ? 1000 : 200;
  const yMin = Math.max(0, Math.floor((rawMin - pad) / step) * step);
  let yMax = Math.ceil((rawMax + pad) / step) * step;
  if (yMax <= yMin) yMax = yMin + 1000;

  const yFor = (v) => padT + ((yMax - v) / (yMax - yMin)) * plotH;
  const yTop = padT;
  const yBot = padT + plotH;

  const n = popPts.length;
  const coords = popPts.map((pt, i) => ({
    x: n > 1 ? padL + (i / (n - 1)) * plotW : padL + 8,
    y: yFor(Number(pt.population)),
  }));

  let seriesSvg = '';
  if (coords.length >= 2) {
    const d = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    seriesSvg = `
      <path class="chart-line" d="${d}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <circle class="chart-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.2" fill="${stroke}" stroke="#fffbef" stroke-width="1.4" />
    `;
  } else if (coords.length === 1) {
    const pt = coords[0];
    const noteY = Math.max(padT + 11, Math.min(padT + plotH - 4, pt.y + 3));
    seriesSvg = `
      <circle class="chart-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="${stroke}" stroke="#fffbef" stroke-width="1.4" />
      <text class="chart-empty-note" x="${(pt.x + 10).toFixed(1)}" y="${noteY.toFixed(1)}">Just getting started</text>
    `;
  }

  const firstM = popPts[0]?.m ?? firstHistM;
  const lastM = popPts[popPts.length - 1]?.m ?? lastHistM;
  const endLabel = n > 1 ? formatMonth(lastM) : 'Just getting started';

  return `
    <svg class="meter-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Population history over time">
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(yTop + 3).toFixed(1)}">${escapeHtml(formatPop(yMax))}</text>
      <text class="chart-axis-lbl" x="${padL - 4}" y="${(yBot + 2).toFixed(1)}">${escapeHtml(formatPop(yMin))}</text>
      ${seriesSvg}
    </svg>
    <div class="meter-chart-dates">
      <span>${escapeHtml(formatMonth(firstM))}</span>
      <span>${escapeHtml(endLabel)}</span>
    </div>
  `;
}

function renderMilestoneSection(state) {
  const ms = getMilestoneStatus(state);
  const slipBadge = ms.slipping && ms.next
    ? '<span class="milestone-slip-pill">Slipping</span>'
    : '';
  const statusTag = ms.next
    ? `<span class="milestone-next">Next: ${escapeHtml(ms.next.name)}</span>`
    : ms.slipping
      ? '<span class="milestone-slip">Slipping · badge stays</span>'
      : '<span class="milestone-earned">Top milestone earned</span>';
  const checksHtml = ms.checks.length
    ? `<div class="milestone-checks">${ms.checks
        .map(
          (c) =>
            `<span class="milestone-check${c.met ? ' met' : ''}" data-milestone-check="${escapeHtml(c.key)}">${c.met ? '✓' : '○'} ${escapeHtml(c.label)}</span>`,
        )
        .join('')}</div>`
    : '';
  return `
    <div class="milestone-box" data-milestone-tier="${ms.current.id}" data-slipping="${ms.slipping ? 'true' : 'false'}">
      <div class="milestone-row">
        <span class="milestone-title-wrap"><span class="milestone-current">${escapeHtml(ms.current.name)}</span>${slipBadge}</span>
        ${statusTag}
      </div>
      ${checksHtml}
    </div>
  `;
}

function renderFactorsSection(state, key, limit = 4) {
  const factors = getMeterFactors(state, key, limit);
  if (factors.length === 0) {
    return '<p class="meter-empty">Holding steady.</p>';
  }
  const chips = factors
    .map((f) => {
      const cls = f.dir === '+' ? 'pos' : 'neg';
      const sign = f.dir === '+' ? '+' : '−';
      return `<span class="factor-chip factor-${cls}">${escapeHtml(f.label)} <b aria-hidden="true">${sign}</b></span>`;
    })
    .join('');
  return `<div class="factor-chips">${chips}</div>`;
}

function formatDriverMoney(amount) {
  const abs = Math.abs(amount);
  const formatted = abs >= 1
    ? `$${Number(abs.toFixed(2))}M`
    : `$${Math.round(abs * 1000)}k`;
  return `${amount > 0 ? '+' : '−'}${formatted}`;
}

function getFundsTownHallAction(state, cf) {
  const c = state?.civic;
  if (c?.defaulted) {
    return { label: 'Debt default · Restructure in Town Hall', section: 'Recovery', tone: 'urgent' };
  }
  const exchangeItem = (cf.items || []).find((it) => it.id === 'civic_compute');
  if (c?.compute === 'coop' && exchangeItem && exchangeItem.amount <= -0.05) {
    return { label: 'AI exchange losing funds · Manage in Town Hall', section: 'Compute', tone: 'warn' };
  }
  const treasury = typeof state?.treasury === 'number' ? state.treasury : 12;
  if (treasury < 0 || cf.net < -0.04) {
    const section = (c?.hiring || c?.relief)
      ? 'Policy'
      : c?.reserveEnd
        ? 'Reserves'
        : (c?.compute || c?.contract)
          ? 'Ledger'
          : 'Compute';
    return { label: 'Manage budget & contracts in Town Hall', section, tone: 'warn' };
  }
  if (c && (c.compute || c.contract || c.utility || c.hiring || c.relief || c.reserveEnd)) {
    return { label: 'View holdings in Town Hall', section: 'Ledger', tone: 'calm' };
  }
  return null;
}

function renderCashflowSection(state, isNarrow = false, canOpenHall = false) {
  const cf = computeCashflowBreakdown(state);
  const netSign = cf.net > 0.04 ? 'pos' : cf.net < -0.04 ? 'neg' : 'flat';
  const incomeText = `+${cf.income.toFixed(1)}`;
  const upkeepText = cf.upkeep > 0.04 ? `−${cf.upkeep.toFixed(1)}` : '0.0';
  const interestText = cf.interest > 0.04 ? `−${cf.interest.toFixed(1)}` : '0.0';
  const netText = formatMonthlyNet(cf.net).replace('-', '−');
  const hallAction = canOpenHall ? getFundsTownHallAction(state, cf) : null;
  const driverLimit = isNarrow ? ((hallAction || (cf.civic && cf.external)) ? 2 : 3) : 4;
  const drivers = getCashflowDrivers(state, driverLimit);
  const driversHtml = drivers.length
    ? `<div class="factor-chips cashflow-drivers" aria-label="Main monthly cashflow drivers">${drivers
        .map((d) => {
          const cls = d.amount > 0 ? 'pos' : 'neg';
          return `<span class="factor-chip factor-${cls}" data-cashflow-driver="${escapeHtml(d.id)}">${escapeHtml(d.label)} <b>${escapeHtml(formatDriverMoney(d.amount))}</b></span>`;
        })
        .join('')}</div>`
    : '';
  const hallBtnHtml = hallAction
    ? `<button class="meter-hall-btn" type="button" data-hall-section="${escapeHtml(hallAction.section)}" data-tone="${escapeHtml(hallAction.tone)}"><span>${escapeHtml(hallAction.label)}</span><span aria-hidden="true">→</span></button>`
    : '';

  return `
    <div class="cashflow-rows">
      <div class="cashflow-row" data-cashflow-row="income">
        <span class="cf-label">Income</span>
        <span class="cf-val pos">${escapeHtml(incomeText)}</span>
      </div>
      <div class="cashflow-row" data-cashflow-row="upkeep">
        <span class="cf-label">Upkeep</span>
        <span class="cf-val ${cf.upkeep > 0.04 ? 'neg' : 'muted'}">${escapeHtml(upkeepText)}</span>
      </div>
      <div class="cashflow-row" data-cashflow-row="interest">
        <span class="cf-label">Debt interest</span>
        <span class="cf-val ${cf.interest > 0.04 ? 'neg' : 'muted'}">${escapeHtml(interestText)}</span>
      </div>
      ${cf.civic ? `<div class="cashflow-row">
        <span class="cf-label">Town Hall · included in ${cf.civic > 0 ? 'income' : 'upkeep'}</span>
        <span class="cf-val ${cf.civic > 0 ? 'pos' : 'neg'}">${cf.civic > 0 ? '+' : '−'}${Math.abs(cf.civic).toFixed(2)}</span>
      </div>` : ''}
      ${cf.external ? `<div class="cashflow-row">
        <span class="cf-label">${escapeHtml(eventProfile(activeEvent(state)).short)} · included in ${cf.external > 0 ? 'income' : 'upkeep'}</span>
        <span class="cf-val ${cf.external > 0 ? 'pos' : 'neg'}">${cf.external > 0 ? '+' : '−'}${Math.abs(cf.external).toFixed(2)}</span>
      </div>` : ''}
      <div class="cashflow-row cashflow-net" data-cashflow-row="net">
        <span class="cf-label">Net</span>
        <span class="cf-val ${netSign}">${escapeHtml(netText)}</span>
      </div>
    </div>
    ${driversHtml}
    ${hallBtnHtml}
  `;
}

function renderRecentSection(state, key, limit) {
  const items = getRecentMeterImpacts(state, key, limit);
  if (items.length === 0) {
    return '<p class="meter-empty">No recent changes to show.</p>';
  }
  const rows = items
    .map((item) => {
      const isPos = item.sign ? item.sign === 'pos' : item.delta >= 0;
      const cls = isPos ? 'pos' : 'neg';
      let deltaText;
      if (key === 'treasury') {
        const abs = Math.abs(item.delta);
        const formatted = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
        deltaText = isPos ? `+$${formatted}M` : `−$${formatted}M`;
      } else if (key === 'population') {
        const formatted = Math.abs(item.delta).toLocaleString('en-US');
        deltaText = isPos ? `+${formatted}` : `−${formatted}`;
      } else {
        const abs = Math.abs(item.delta);
        const formatted = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
        deltaText = isPos ? `+${formatted}` : `−${formatted}`;
      }
      return `
        <li class="recent-item">
          <span class="recent-label" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
          <span class="recent-delta ${cls}">${escapeHtml(deltaText)}</span>
        </li>
      `;
    })
    .join('');
  return `<ul class="recent-list">${rows}</ul>`;
}

function formatShortMoney(v) {
  const n = Math.round(v);
  if (n === 0) return '$0';
  return n < 0 ? `-$${Math.abs(n)}M` : `$${n}M`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
