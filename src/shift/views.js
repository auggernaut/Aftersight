import { chapter, choices, ending } from './story.js';
import { portrait } from '../ui/hallArt.js';

const shapes={
  mark:'M2 5h10l5 7-5 7H2l5-7zM15 5h3l5 7-5 7h-3l5-7z',
  start:'M4 12h15M13 5l7 7-7 7',
  back:'M20 12H5M11 5l-7 7 7 7',
  camera:'M3 8h4l2-3h6l2 3h4v11H3zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  pause:'M8 5v14M16 5v14',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  van:'M2 17V6h13v11H8m7-8h4l3 5v3h-2M6 19a2 2 0 1 1 0-4 2 2 0 1 1 0 4M18 19a2 2 0 1 1 0-4 2 2 0 1 1 0 4',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  power:'M13 1 4 14h7l-1 9 10-13h-8Z',
  rewind:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2',
  arrow:'M12 21V4m-7 7 7-7 7 7',
  stop:'M8 7v10M16 7v10M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
};
export const icon=(id,w=22)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="${id==='mark'?'currentColor':'none'}" stroke="currentColor" stroke-width="${id==='mark'?0:2.2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[id]}"/></svg>`;
export const cash=n=>(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US');
export const signed=n=>(n>0?'+':'')+cash(n);
export const time=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const button=(id,label,emphasis='primary',glyph='start')=>`<button class="btn ${emphasis}" data-do="${id}">${label} ${icon(glyph,20)}</button>`;
const speaker=({speaker:name,line})=>`<div class="voice">${portrait({id:name.toLowerCase(),name})}
  <div><strong>${name} <i>•</i> Radio</strong><p>“${line}”</p></div></div>`;
const modes={delivery:'Courier',rush:'Rival race',blackout:'Emergency',festival:'Star Night'};
const goals={
  delivery:'Drive through the yellow rings to hand off each parcel. Fast drops build your streak.',
  rush:'Beat the pink driverless van to each stop for a $65 racing bonus. Late deliveries still count.',
  blackout:'Get a battery to Rosa at the clinic yourself. Deliver the remaining packs to bring the grid back online.',
  festival:'Take the telescope lens to Star Hill yourself. Get the party supplies into town before dark.',
};
const titles=['Your last paycheck','A second pair of hands','Backup power','Room for Jaylen','The old freight shed','Whose sky is it?'];
const link=()=>location.protocol==='file:'?'AfterSight-Blender.html':'../';
const timeline=i=>`<div class="years" aria-label="Shift ${i+1} of 7">${[2026,2027,2028,2030,2032,2034,2036].map((y,k)=>`<span class="${i===k?'current':k<i?'past':''}">${y}</span>`).join('')}</div>`;
const balances=s=>`<div class="figures"><span>${s.role}</span><b>${cash(s.cash)}</b><span>Trust <b>${s.trust}</b></span></div>`;

export function titleView(save){
  return `<div class="home">
    <div class="brand">${icon('mark',32)} AfterSight <i></i> <span>Cedar Valley</span></div>
    <div class="poster">
      <div class="eyebrow"><i class="live-dot"></i> 2026 – 2036 &nbsp; / &nbsp; Seven shifts</div>
      <h1>The last<br><em>Human</em><br>Shift<span>.</span></h1>
      <p>Driverless vans take over at midnight.<br>You’ve got one last route on the payroll.</p>
      <div class="actions">${save?button('continue',save.phase==='end'?'Your 2036':'Continue · '+chapter(save.career).year)+button('new','New run','subtle','rewind'):button('new','Start engine')}</div>
    </div>
    <div class="base"><a href="${link()}">${icon('back',16)} Mayor campaign</a><span>Solo &nbsp; / &nbsp; 15–20 min</span></div>
  </div>`;
}

const tip=s=>s.index===0?'Tap ↑ to cruise. Queue turns before the junction. Follow the cyan arrows and boost to pass through traffic.':
  chapter(s).fleet?'Dispatch a van to take your current job. You’ll get a new one right away. Each van needs 22 seconds to recharge.':
    'Boost to slip through traffic. Orange crystals refill your boost.';
const keys=()=>`<div class="controls">
  <span><kbd>WASD</kbd> Steer</span><span><kbd>Space</kbd> Boost</span>
  <span><kbd>Shift</kbd> Brake</span><span><kbd>F</kbd> Dispatch</span><span><kbd>C</kbd> View</span><span><kbd>Esc</kbd> Pause</span>
</div>`;
const explain=()=>`<p class="touch-tip">Use the arrows or swipe to turn. Hold the bolt for boost and the brake to slow down.</p>`;

function brief(s,m){
  return `${timeline(s.index)}
    <div class="split">
      <div class="col-a">
        <div class="eyebrow">Shift 0${s.index+1} / ${modes[m.mode]}</div>
        <h2>${m.title}</h2><p class="headline">${m.headline}</p>
        ${speaker(m)}
      </div>
      <div class="col-b">
        <div class="payout">
          <div>${icon('box')}<b>${m.goal}</b> drops</div><div>${icon('time')}<b>${time(m.seconds)}</b></div>
          <div>${icon('van')}<b>${m.fleet}</b> auto</div>
        </div>
        <p class="objective">${goals[m.mode]}</p>
        <p class="tip">${tip(s)}</p>${keys()}${explain()}
        <div class="actions">${button('drive','Clock in')}<span class="bonus">+${cash(m.bonus)} target bonus</span></div>
      </div>
    </div>`;
}

function receipt(r){
  const row=(name,value)=>`<div><span>${name}</span><b>${value}</b></div>`;
  return `<div class="receipt">
    ${row('Delivery pay · '+r.manual+' by hand, '+r.auto+' by van',cash(r.pay))}
    ${r.bonus?row(r.mastered?'Target + stretch bonus':'Target bonus',signed(r.bonus)):''}
    ${r.breakdown.map(it=>row(it.label,signed(it.amount))).join('')}
    ${row('Take-home pay',signed(r.delta))}
  </div>`;
}
function result(s,m){
  const r=s.results[s.index],penalties=[];
  if(r.latePenalty)penalties.push(r.missed+' late (−'+r.latePenalty+')');
  if(r.bumpPenalty)penalties.push(r.crashes+' bumps (−'+r.bumpPenalty+')');
  return `<div class="split">
    <div class="col-a">
      <div class="eyebrow">${m.year} / ${r.mastered?'Stretch target met':r.hit?'Target met':'Target missed'}</div>
      <h2>${r.title}</h2>
      <div class="stats"><span><b>${r.delivered} / ${r.goal}</b> drops</span><span><b>${r.combo}×</b> best streak</span><span><b>${r.trustDelta>0?'+':''}${r.trustDelta}</b> trust</span></div>
      ${receipt(r)}
    </div>
    <div class="col-b">
      ${penalties.length?`<p class="tip">Trust lost · ${penalties.join(' · ')}</p>`:''}
      ${r.favorLine?`<p class="tip">${r.favorLine}</p>`:''}
      ${speaker(r)}
      <div class="actions">${button('next',s.index===6?'See your future':'What comes next?')}</div>
    </div>
  </div>`;
}

function decision(s,m){
  const r=s.results[s.index];
  return `<div class="split">
    <div class="col-a">
      <div class="eyebrow">After hours / ${m.year}</div>
      <h2>${titles[s.index]}</h2>
      ${speaker(r)}
    </div>
    <div class="col-b">
      <div class="choices">${choices(s).map(o=>`<button data-choice="${o.id}" ${o.disabled?'disabled':''}>
        <span class="offer"><strong>${o.title}</strong><b>${o.price?signed(-o.price):'No fee'}</b></span>
        <span class="detail">${o.detail}</span>
        <small>${o.disabled||o.tag} ${o.disabled?'':'↗'}</small>
      </button>`).join('')}</div>
    </div>
  </div>`;
}

function future(s,previous){
  const e=ending(s);
  const line=v=>`<div class="comparison"><strong>${v.role}</strong><span>${cash(v.cash)}</span><span>${v.trust} trust</span><span>${v.results.filter(r=>r.hit).length}/7 targets</span></div>`;
  return `<div class="split">
    <div class="col-a">
      <div class="eyebrow">Cedar Valley / 2036</div>
      <h2>${e.title}</h2>${speaker(e)}
      <p class="objective">${e.personal}</p><p class="tip">${e.town}</p>
    </div>
    <div class="col-b">
      <h3>Your shift log</h3>${line(s)}
      ${previous?`<h3>Previous future · ${ending(previous).title}</h3>${line(previous)}`:''}
      <div class="actions">${button('rewind','Rewind to the offer','primary','rewind')}${button('title','Main menu','subtle','back')}</div>
      <p class="tip">Keep your first shift and the same outside events. Play another career and compare both futures here.</p>
    </div>
  </div>`;
}

export function panelView(phase,s,previous) {
  const m=chapter(s);
  const body=phase==='brief'?brief(s,m):phase==='settle'?result(s,m):phase==='choose'?decision(s,m):
    phase==='end'?future(s,previous):`<div class="split">
      <div class="col-a">
        <div class="eyebrow">Off the clock · ${m.year}</div><h2>Paused</h2>
        <p class="objective">${goals[m.mode]}</p>
        <p class="tip">Tap a direction to cruise. Choose the next turn in advance. Boost through traffic to avoid a $25 repair bill. Late deliveries and repeat bumps cost trust. Orange crystals top up your boost.</p>
      </div>
      <div class="col-b">
        <p class="tip">${m.fleet?'Send a van for $90 per drop while you drive the next job. ':''}${m.goal} drops for ${cash(m.bonus)}. Reach ${m.stretch} for another ${cash(m.stretchBonus)}.</p>
        ${keys()}${explain()}
        <div class="actions">${button('resume','Resume')}${button('title','Save & exit','subtle','back')}</div>
      </div>
    </div>`;
  return `<div class="scrim"><section class="sheet ${phase}">
    <header><span>${icon('mark',25)}<span class="brand-name">CV Express</span></span>${balances(s)}</header>
    <div class="content">${body}</div>
  </section>${phase==='brief'||phase==='choose'?'<button class="exit" data-do="title" aria-label="Save and exit">← Menu</button>':''}</div>`;
}

export function driveView(run) {
  const m=run.chapter;
  return `<div class="cockpit">
    <section class="mission"><div class="trip"><b id="progress"></b><span id="year">${m.year} · ${modes[m.mode]}</span></div>
      <div id="clock"></div><button data-do="camera" aria-label="Switch driving camera" title="Switch camera (C)">${icon('camera',20)}</button><button data-do="pause" aria-label="Pause">${icon('pause',21)}</button></section>
    <div class="nav"><div id="arrow">${icon('arrow',31)}</div><div><strong id="destination"></strong><div id="cargo"></div></div></div>
    <div id="tipClock"><div id="tipFill"></div></div>
    <div id="feedback" role="status"></div><div id="jolt"></div>
    <div id="hint"></div>
    <button id="favor" data-do="favor" hidden><b id="favorWho"></b><span id="favorText"></span><strong id="favorAction"></strong></button>
    <div class="radar"><canvas width="356" height="356" id="mini" aria-label="Street map with active route"></canvas></div>
    <section class="instrument">
      <div class="speed"><b id="speed"></b> km/h <strong id="earnings"></strong></div>
      <div class="charge"><div id="bar"></div></div>
      <div class="autostat"><span id="queue"></span><span id="chain"></span></div>
    </section>
    <div class="pad">${['Up','Right','Down','Left'].map((n,i)=>`<button data-dir="${i}" aria-label="${n}">${icon('arrow',24)}</button>`).join('')}</div>
    <div class="pedals">
      ${m.fleet?`<button id="send" data-do="send">${icon('van')} <span id="avail"></span><kbd>F</kbd></button>`:''}
      <button data-hold="brake">${icon('stop')}<span>Brake</span><kbd>Shift</kbd></button>
      <button data-hold="boost">${icon('power')}<span>Boost</span><kbd>Space</kbd></button>
    </div>
  </div>`;
}
