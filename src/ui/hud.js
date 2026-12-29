import { MILESTONES, formatMonth, formatMonthlyNet, formatPop, formatTreasury, meterState } from '../sim/state.js';
import { getMilestoneStatus, getPopulationTrend } from '../sim/metrics.js';

export class HudView {
  constructor({ onSpeedChange, onResetCamera, onRotate, onZoom, onToggleDayCycle, onNewGame, onSelectMetric, onToggleAudio, onUiTap }) {
    this.hud = document.getElementById('hud');
    this.onUiTap = onUiTap || (() => {});
    this.pulseStrip = document.getElementById('pulseStrip');
    this.stageBadge = document.getElementById('stageBadge');
    this.dateLabel = document.getElementById('dateLabel');

    this.barMood = document.getElementById('barMood');
    this.barWealth = document.getElementById('barWealth');
    this.barLand = document.getElementById('barLand');
    this.popVal = document.getElementById('popVal');
    this.popTrend = document.getElementById('popTrend');
    this.fundsVal = document.getElementById('fundsVal');
    this.fundsNet = document.getElementById('fundsNet');
    this.metricItems = {
      mood: this.pulseStrip.querySelector('[data-metric="mood"]'),
      wealthSpread: this.pulseStrip.querySelector('[data-metric="wealthSpread"]'),
      energyWater: this.pulseStrip.querySelector('[data-metric="energyWater"]'),
      population: this.pulseStrip.querySelector('[data-metric="population"]'),
      treasury: this.pulseStrip.querySelector('[data-metric="treasury"]'),
    };
    this.flashTimer = null;

    if (onSelectMetric) {
      for (const [key, item] of Object.entries(this.metricItems)) {
        if (!item) continue;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onUiTap();
          onSelectMetric(key, item);
        });
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            this.onUiTap();
            onSelectMetric(key, item);
          }
        });
      }
      if (this.stageBadge) {
        this.stageBadge.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onUiTap();
          onSelectMetric('population', this.metricItems.population);
        });
      }
    }

    this.toastStack = document.getElementById('toastStack');
    this.lotTip = document.getElementById('lotTip');
    this.menuPopover = document.getElementById('menuPopover');
    this.menuDayCycle = document.getElementById('menuDayCycle');

    this.speedButtons = [
      document.getElementById('btnPause'),
      document.getElementById('btnPlay'),
      document.getElementById('btnFast'),
    ];

    for (const btn of this.speedButtons) {
      btn.addEventListener('click', () => {
        this.onUiTap();
        onSpeedChange(Number(btn.dataset.speed));
      });
    }

    const btnMenu = document.getElementById('btnMenu');
    btnMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onUiTap();
      this.menuPopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!this.menuPopover.classList.contains('hidden') && !this.menuPopover.contains(e.target) && e.target !== btnMenu) {
        this.menuPopover.classList.add('hidden');
      }
    });

    document.getElementById('menuCenter').addEventListener('click', () => {
      this.onUiTap();
      this.menuPopover.classList.add('hidden');
      onResetCamera();
    });

    this.menuDayCycle.addEventListener('click', () => {
      this.onUiTap();
      const enabled = onToggleDayCycle();
      this.menuDayCycle.textContent = enabled ? 'Lighting: Auto day/dusk' : 'Lighting: Always sunny';
      this.menuPopover.classList.add('hidden');
    });

    document.getElementById('menuReplay').addEventListener('click', () => {
      this.onUiTap();
      this.menuPopover.classList.add('hidden');
      if (window.confirm('Restart this valley with the same outside events? This replaces all saved timelines.')) onNewGame(true);
    });

    document.getElementById('menuNewGame').addEventListener('click', () => {
      this.onUiTap();
      this.menuPopover.classList.add('hidden');
      onNewGame();
    });

    this.camera = document.getElementById('camera');
    this.btnAudio = document.getElementById('btnAudio');
    if (this.btnAudio && onToggleAudio) {
      this.btnAudio.addEventListener('click', () => {
        onToggleAudio();
      });
    }
    this.btnRotate = document.getElementById('rotateView');
    if (this.btnRotate && onRotate) {
      this.btnRotate.addEventListener('click', () => {
        this.onUiTap();
        onRotate();
      });
    }
    document.getElementById('zoomIn').addEventListener('click', () => {
      this.onUiTap();
      onZoom(1.3);
    });
    document.getElementById('zoomOut').addEventListener('click', () => {
      this.onUiTap();
      onZoom(1 / 1.3);
    });
    document.getElementById('fitView').addEventListener('click', () => {
      this.onUiTap();
      onResetCamera();
    });

    this.tipTimer = null;
  }

  setMuted(muted) {
    if (!this.btnAudio) return;
    const isMuted = Boolean(muted);
    this.btnAudio.classList.toggle('is-muted', isMuted);
    this.btnAudio.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    const label = isMuted ? 'Unmute sound' : 'Mute sound';
    this.btnAudio.setAttribute('aria-label', label);
    this.btnAudio.title = label;
  }

  setActiveMetric(activeKey) {
    for (const [key, item] of Object.entries(this.metricItems)) {
      if (!item) continue;
      const isActive = key === activeKey;
      item.classList.toggle('active', isActive);
      item.setAttribute('aria-expanded', isActive ? 'true' : 'false');
    }
    if (this.stageBadge) {
      const isPop = activeKey === 'population';
      this.stageBadge.classList.toggle('active', isPop);
      this.stageBadge.setAttribute('aria-expanded', isPop ? 'true' : 'false');
    }
  }

  getMetricItem(key) {
    return this.metricItems[key] || null;
  }

  setVisible(visible) {
    this.camera.classList.toggle('hidden', !visible);
    this.hud.classList.toggle('hidden', !visible);
    this.pulseStrip.classList.toggle('hidden', !visible);
  }

  update(state, speed) {
    const ms = getMilestoneStatus(state);
    const milestone = ms.current || MILESTONES[0];
    this.stageBadge.textContent = milestone.name;
    this.stageBadge.dataset.tier = String(milestone.id);
    this.stageBadge.dataset.slipping = ms.slipping ? 'true' : 'false';
    this.stageBadge.title = ms.slipping
      ? `${milestone.name} (town slipping — tap for details)`
      : `${milestone.name} · tap for milestone details`;
    this.stageBadge.setAttribute(
      'aria-label',
      ms.slipping ? `Town milestone: ${milestone.name}, town slipping` : `Town milestone: ${milestone.name}`,
    );

    this.dateLabel.textContent = formatMonth(state.month);

    this.setBar(this.barMood, 'mood', state.forces.mood);
    this.setBar(this.barWealth, 'wealthSpread', state.forces.wealthSpread);
    this.setBar(this.barLand, 'energyWater', state.forces.energyWater);

    if (this.popVal) {
      const popText = formatPop(state.population);
      this.popVal.textContent = popText;
      const trend = getPopulationTrend(state);
      const arrow = trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→';
      const trendWord = trend === 'up' ? 'rising' : trend === 'down' ? 'falling' : 'steady';
      if (this.popTrend) {
        this.popTrend.textContent = arrow;
        this.popTrend.dataset.trend = trend;
      }
      const popItem = this.metricItems.population;
      if (popItem) {
        delete popItem.dataset.level;
        popItem.setAttribute('aria-label', `Population: ${popText}, ${trendWord}`);
      }
    }

    if (this.fundsVal) {
      const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
      const level = treasury >= 8 ? 'green' : treasury >= 0 ? 'yellow' : 'red';
      this.fundsVal.textContent = formatTreasury(treasury);
      this.fundsVal.dataset.level = level;
      const fundsItem = this.metricItems.treasury;
      if (fundsItem) {
        fundsItem.dataset.level = level;
        fundsItem.dataset.negative = treasury < 0 ? 'true' : 'false';
        fundsItem.setAttribute('aria-label', `Funds: ${formatTreasury(treasury)}, ${formatMonthlyNet(state.monthlyNet ?? 0)}`);
      }
    }
    if (this.fundsNet) {
      const net = typeof state.monthlyNet === 'number' ? state.monthlyNet : 0;
      this.fundsNet.textContent = formatMonthlyNet(net);
      this.fundsNet.dataset.sign = net > 0.04 ? 'pos' : net < -0.04 ? 'neg' : 'flat';
    }

    for (const btn of this.speedButtons) {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    }
  }

  setBar(el, key, val) {
    const clamped = Math.max(4, Math.min(100, Math.round(val)));
    const level = meterState(key, val);
    el.style.width = `${clamped}%`;
    el.dataset.level = level;
    const item = el.closest('.pulse-item');
    if (item) {
      item.dataset.level = level;
      const names = {
        mood: 'Mood',
        wealthSpread: 'Wealth',
        energyWater: 'Environment',
      };
      if (names[key]) {
        item.setAttribute('aria-label', `${names[key]}: ${Math.round(val)}%`);
      }
    }
  }

  showImpact(deltas, source = 'choice') {
    if (!deltas || this.pulseStrip.classList.contains('hidden')) return;

    const meterKeys = ['mood', 'wealthSpread', 'energyWater'];
    for (const key of meterKeys) {
      const raw = deltas[key];
      if (typeof raw !== 'number' || raw === 0) continue;
      const item = this.metricItems[key];
      if (!item) continue;
      const val = Math.round(raw);
      if (val === 0) continue;
      this.spawnFloater(item, key, val > 0 ? `+${val}` : `${val}`, val > 0 ? 'pos' : 'neg', source, val);
    }

    if (typeof deltas.treasury === 'number' && deltas.treasury !== 0) {
      const item = this.metricItems.treasury;
      const val = Math.round(deltas.treasury * 10) / 10;
      if (item && val !== 0) {
        const label = val > 0 ? `+$${Math.abs(val)}M` : `-$${Math.abs(val)}M`;
        this.spawnFloater(item, 'treasury', label, val > 0 ? 'pos' : 'neg', source, val);
        clearTimeout(this.flashTimer);
        item.classList.remove('flash-gain', 'flash-spend');
        void item.offsetWidth;
        item.classList.add(val > 0 ? 'flash-gain' : 'flash-spend');
        this.flashTimer = setTimeout(() => {
          item.classList.remove('flash-gain', 'flash-spend');
        }, 700);
      }
    }
  }

  spawnFloater(hostEl, metric, text, sign, source, value = 0) {
    hostEl.querySelectorAll('.hud-floater').forEach((prev) => prev.remove());
    const el = document.createElement('span');
    el.className = `hud-floater ${sign}`;
    el.dataset.metric = metric;
    el.dataset.sign = sign;
    el.dataset.source = source;
    el.dataset.value = String(value);
    el.textContent = text;
    hostEl.appendChild(el);
    // A choice can rebuild the town before the next paint. Give the player
    // the full reading time after that first frame, including on slow GPUs.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.classList.add('drifting');
      setTimeout(() => el.remove(), 1850);
    }));
  }

  showToast() {
    // Banner toasts are folded into map-anchored headlines (HeadlineLayer).
  }

  showLotTip(tile, clientX, clientY) {
    clearTimeout(this.tipTimer);
    if (!tile) {
      this.lotTip.classList.add('hidden');
      return;
    }

    const title = tile.lot ? tile.lot.label : tile.label;
    const desc = tile.lot
      ? tile.lot.statusText
      : tile.statusText
        ? tile.statusText
        : tile.kind === 'water'
          ? 'Valley river & collector wells'
          : 'Cedar Valley';

    this.lotTip.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span>`;
    this.lotTip.classList.remove('hidden');

    // Clamp position inside viewport
    const margin = 12;
    const rect = this.lotTip.getBoundingClientRect();
    const x = Math.max(margin, Math.min(window.innerWidth - rect.width - margin, clientX - rect.width / 2));
    const y = Math.max(76, Math.min(window.innerHeight - rect.height - 20, clientY - rect.height - 18));
    this.lotTip.style.left = `${x}px`;
    this.lotTip.style.top = `${y}px`;

    this.tipTimer = setTimeout(() => {
      this.lotTip.classList.add('hidden');
    }, 3600);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
