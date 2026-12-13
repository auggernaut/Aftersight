import { MILESTONES, formatMonth, formatPop, formatTreasury } from '../sim/state.js';

export class HudView {
  constructor({ onSpeedChange, onResetCamera, onZoom, onToggleDayCycle, onNewGame }) {
    this.hud = document.getElementById('hud');
    this.pulseStrip = document.getElementById('pulseStrip');
    this.stageBadge = document.getElementById('stageBadge');
    this.dateLabel = document.getElementById('dateLabel');
    this.popLabel = document.getElementById('popLabel');

    this.barMood = document.getElementById('barMood');
    this.barOwn = document.getElementById('barOwn');
    this.barWealth = document.getElementById('barWealth');
    this.barLand = document.getElementById('barLand');
    this.fundsVal = document.getElementById('fundsVal');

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
        onSpeedChange(Number(btn.dataset.speed));
      });
    }

    const btnMenu = document.getElementById('btnMenu');
    btnMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      this.menuPopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!this.menuPopover.classList.contains('hidden') && !this.menuPopover.contains(e.target) && e.target !== btnMenu) {
        this.menuPopover.classList.add('hidden');
      }
    });

    document.getElementById('menuCenter').addEventListener('click', () => {
      this.menuPopover.classList.add('hidden');
      onResetCamera();
    });

    this.menuDayCycle.addEventListener('click', () => {
      const enabled = onToggleDayCycle();
      this.menuDayCycle.textContent = enabled ? 'Lighting: Auto day/dusk' : 'Lighting: Always sunny';
      this.menuPopover.classList.add('hidden');
    });

    document.getElementById('menuNewGame').addEventListener('click', () => {
      this.menuPopover.classList.add('hidden');
      onNewGame();
    });

    this.camera = document.getElementById('camera');
    document.getElementById('zoomIn').addEventListener('click', () => onZoom(1.3));
    document.getElementById('zoomOut').addEventListener('click', () => onZoom(1 / 1.3));
    document.getElementById('fitView').addEventListener('click', onResetCamera);

    this.tipTimer = null;
  }

  setVisible(visible) {
    this.camera.classList.toggle('hidden', !visible);
    this.hud.classList.toggle('hidden', !visible);
    this.pulseStrip.classList.toggle('hidden', !visible);
  }

  update(state, speed) {
    const milestone = MILESTONES[state.highestMilestone] || MILESTONES[0];
    this.stageBadge.textContent = milestone.name;
    this.stageBadge.dataset.tier = String(milestone.id);

    this.dateLabel.textContent = formatMonth(state.month);
    this.popLabel.textContent = formatPop(state.population);

    this.setBar(this.barMood, state.forces.mood);
    this.setBar(this.barOwn, state.forces.localOwnership);
    this.setBar(this.barWealth, state.forces.wealthSpread);
    this.setBar(this.barLand, state.forces.energyWater);

    if (this.fundsVal) {
      const treasury = typeof state.treasury === 'number' ? state.treasury : 12;
      this.fundsVal.textContent = formatTreasury(treasury);
      this.fundsVal.dataset.level = treasury >= 8 ? 'high' : treasury >= 0 ? 'mid' : 'low';
    }

    for (const btn of this.speedButtons) {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    }
  }

  setBar(el, val) {
    const clamped = Math.max(4, Math.min(100, Math.round(val)));
    el.style.width = `${clamped}%`;
    el.dataset.level = clamped >= 65 ? 'high' : clamped >= 40 ? 'mid' : 'low';
  }

  showToast(message, kind = 'choice') {
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.textContent = message;
    this.toastStack.appendChild(el);

    // Keep max 2 toasts on screen so canvas stays unobstructed
    while (this.toastStack.children.length > 2) {
      this.toastStack.firstChild.remove();
    }

    const duration = kind === 'milestone' ? 5500 : 3800;
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 350);
    }, duration);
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
