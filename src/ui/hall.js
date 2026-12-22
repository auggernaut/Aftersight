import './hall.css';
import { icon, skyline } from './hallArt.js';
import { actionView, esc, money, publicView } from './hallViews.js';
import { pathView } from './hallPaths.js';
import { formatMonth } from '../sim/state.js';
import { availableActions } from '../sim/civic.js';
import { describePerception } from '../sim/perception.js';

const pages = { actions: 'Actions', residents: 'Residents', timelines: 'Timelines' };
const activePath = engine => engine.timelines.branches.find(b => b.id === engine.timelines.activeId);

export class HallView {
  constructor(engine, renderer, sound, links) {
    this.engine = engine;
    this.renderer = renderer;
    this.sound = sound;
    this.links = links;
    this.button = document.getElementById('hallButton');
    this.dialog = document.getElementById('hallPanel');
    this.button.addEventListener('click', () => this.open());
    this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.close(); });
    this.dialog.addEventListener('keydown', e => e.stopPropagation());
    this.dialog.addEventListener('click', e => {
      if (e.target === this.dialog) return this.close();
      const button = e.target.closest('button[type=button]');
      if (button) this.dispatch(button);
    });
    this.dialog.addEventListener('submit', e => {
      e.preventDefault();
      const name = e.target.elements.name.value;
      const ok = this.engine.manageTimeline(this.ui.section, name);
      this.ui.edit = !ok;
      this.note = ok ? 'Timeline renamed.' : 'Use a unique name up to 32 characters.';
      this.draw();
    });
  }

  update(s) {
    const p = s.perception;
    const latest = p.promises[0];
    const result = latest && s.month >= latest.due && s.month < latest.due + 3;
    const reminder = latest?.status === 'open' && latest.due - s.month <= 2;
    const branch = activePath(this.engine);
    const urgent = this.engine.saveProblem ? 'Save failed' : s.civic.defaulted ? 'Debt default'
      : result ? 'Promise ' + latest.status : reminder ? 'Promise due' : '';
    const context = this.engine.timelines.branches.length > 1 ? branch.name : 'Town Hall';
    this.button.dataset.urgent = String(Boolean(urgent));
    this.button.innerHTML = `<i>${icon('hall',22)}</i><span><small>${esc(urgent || p.support + '% support')}</small><b>${esc(context)}</b></span>`;
    this.button.setAttribute('aria-label', 'Town Hall · ' + context + ' · ' + (urgent || p.support + '% support'));
    this.button.title = 'Town Hall · ' + branch.name;
    this.prompt = result || reminder;
  }

  open(tab, section, pending) {
    if (!this.dialog.open) {
      this.links.prepare();
      this.engine.hallOpen = true;
      this.renderer.setInputBlocked(true);
      this.sound.playSfx('sfx-ui-tap');
    }
    const s = this.engine.state;
    if (!tab && this.prompt && !s.civic.defaulted) {
      tab = 'residents';
      section = 'pledges';
    }
    tab ??= 'actions';
    this.ui = { tab, section, pending, metric:'treasury' };
    this.note = '';
    this.draw();
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.querySelector('[data-close]').focus({ preventScroll:true });
    this.reveal();
  }

  close() {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.engine.hallOpen = false;
    this.renderer.setInputBlocked(false);
  }

  draw(keep = false) {
    const s = this.engine.state;
    const { tab } = this.ui;
    const path = activePath(this.engine);
    const people = describePerception(s);
    const { rows,body } = tab === 'actions' ? actionView(s,this.ui)
      : tab === 'residents' ? publicView(s,this.ui,people)
        : pathView(s,this.ui,this.engine.timelineReport());
    const prev = this.dialog.querySelector('.hall-scroll');
    const rail = this.dialog.querySelector('.hall-rail');
    const top = keep && prev ? prev.scrollTop : 0;
    const left = rail?.scrollLeft || 0;
    const warning = this.engine.saveProblem ? 'Autosave failed. Keep this tab open and free browser storage.'
      : s.civic.defaulted ? 'Town in default. Open Debt relief under Actions to restructure.' : '';
    this.dialog.innerHTML = `<header class="hall-header">
      ${skyline()}<div><small>Cedar Valley · ${formatMonth(s.month)}</small>
        <h2 id="hallTitle">Town Hall</h2>
        <button type="button" data-tab="timelines" class="hall-path">${icon('timelines',14)}<span>${esc(path.name)}</span></button></div>
      <button type="button" aria-label="Close Town Hall" data-close>${icon('close')}</button>
    </header>
    <nav aria-label="Town Hall sections">${Object.entries(pages).map(([id,title])=>
      `<button type="button" data-tab="${id}" aria-pressed="${id===tab}">${icon(id,18)}${title}</button>`).join('')}</nav>
    <div class="hall-panels">
      <aside class="hall-rail">${rows}</aside>
      <section class="hall-scroll" tabindex="0" aria-label="${pages[tab]}">
        ${warning?`<p role="alert" class="hall-warning">${esc(warning)}</p>`:''}
        ${this.note ? `<p role="status" class="hall-feedback">${esc(this.note)}${this.ui.showReactions && people.residents.length ? '<button type="button" data-tab="residents">See resident reactions →</button>' : ''}</p>` : ''}
        ${body}
      </section>
    </div>
    <footer>
      <span>Funds <b>${money(s.treasury)}</b></span>
      <span>Monthly <b class="${s.monthlyNet<0?'down':'up'}">${s.monthlyNet>0?'+':''}${money(s.monthlyNet)}</b></span>
      <span>${people.residents.length?'Support':'Trust'} <b>${people.support}%</b></span>
    </footer>`;
    this.dialog.querySelector('.hall-scroll').scrollTop = top;
    this.dialog.querySelector('.hall-rail').scrollLeft = left;
  }

  reveal() {
    const selector = this.dialog.querySelector('.hall-rail [aria-pressed=true]');
    selector?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.dialog.querySelector('.hall-option.selected')?.scrollIntoView({ block: 'nearest' });
  }

  dispatch(button) {
    const data = button.dataset;
    const engine = this.engine;
    const ui = this.ui;
    const s = engine.state;
    ui.showReactions = false;
    this.note = '';
    this.sound.playSfx('sfx-ui-tap', { volume: .45 });
    if ('close' in data) return this.close();
    if (data.visit) {
      this.close();
      return this.links.visit(data.visit);
    }
    let keep = false;
    if (data.tab) {
      this.ui = { tab:data.tab,metric:'treasury' };
    } else if (data.section) {
      Object.assign(ui, { section:data.section, pending:null, edit:false });
    } else if (data.review) {
      ui.pending = ui.pending === data.review ? null : data.review;
      keep = true;
    } else if (data.enact || data.pledge) {
      const success = data.enact ? engine.takeAction(data.enact) : engine.makePromise(data.pledge);
      if (success) {
        this.sound.playSfx('sfx-choice-confirm');
        this.note = data.enact ? s.civic.history[0].label + ' · Approved ' + formatMonth(s.month)
          : 'Promise made. Residents will track the next six months.';
        ui.showReactions = Boolean(data.enact);
        if (data.enact === 'restructure') ui.section = 'Ledger';
      } else this.note = 'This offer has changed. Review the current terms.';
      ui.pending = null;
    } else if (data.measure) {
      ui.metric = data.measure;
      keep = true;
    } else if (data.switch || data.fork) {
      const result = data.switch ? engine.switchTimeline(data.switch)
        : engine.forkTimeline(data.fork === 'today' ? null : data.fork);
      if (result) {
        this.renderer.resetCamera({ instant:true });
        const d = result.decision;
        if (d?.kind === 'pin') {
          this.close();
          return engine.openPin(d.target);
        }
        if (d?.kind === 'outlook') {
          this.close();
          return this.links.outlook();
        }
        if (d?.kind === 'promise') return this.open('residents','pledges',d.target);
        if (d?.kind === 'civic') {
          const proposal = availableActions(result.state).find(a=>a.id === d.target);
          return this.open('actions',proposal?.group,d.target);
        }
        ui.section = engine.timelines.activeId;
        ui.pending = null;
        this.note = (data.switch ? 'Resumed ' : 'Created ') + activePath(engine).name + '. Close Town Hall to play.';
      } else this.note = 'This timeline is unavailable. Check the saved paths and available slots.';
    } else if ('rename' in data) {
      ui.edit = true;
    } else if (data.remove) {
      if (!window.confirm('Delete this inactive timeline and its decisions? This cannot be undone.')) return;
      if (engine.manageTimeline(data.remove,null)) {
        ui.section = 'new';
        this.note = 'Timeline deleted.';
      }
    }
    this.draw(keep);
    this.reveal();
    if (this.ui.edit) return this.dialog.querySelector('input')?.select();
    // Preserve keyboard navigation when the detail markup is replaced.
    const controls = this.dialog.querySelectorAll('button');
    const match = Array.from(controls).find(b => Object.keys(data).every(k => b.dataset[k] === data[k]));
    (match || this.dialog.querySelector('.hall-scroll')).focus({preventScroll:true});
  }
}
