import { getResidentAppearance } from '../data/residents.js';

const lines = {
  hall: 'M2 9 12 3l10 6ZM4 20h16M2 22h20M6 12v5m4-5v5m4-5v5m4-5v5',
  actions: 'M4 8h16v12H4zM9 8V4h6v4m-11 5h16m-9 0v2h2v-2',
  residents: 'M15 21v-2a6 6 0 0 0-12 0v2M5 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0m11-3a4 4 0 0 1 0 7m1 3q5 1 4 7',
  timelines: 'M4 4a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M4 20a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15 4a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M6.5 7v10M17.5 7q0 5-5.5 5t-5.5 5',
  Compute: 'M5 5h14v14H5ZM9 9h6v6H9ZM8 2v3m8-3v3M8 19v3m8-3v3M2 8h3m-3 8h3m14-8h3m-3 8h3',
  Contracts: 'M14 2H5v19h14V7zM14 2v5h5M8 11h7m-7 4h5',
  Utilities: 'M13 2 4 14h7l-1 8L20 9h-8z',
  Reserves: 'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
  Policy: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zm5 10h4v6h-4z',
  Recovery: 'M12 2 2 20h20ZM12 9v4m0 3v.5',
  Ledger: 'M4 3h16v17H4ZM8 4v15m4-11h4m-4 4h4',
  pledge: 'M5 22V3m0 1c5-5 10 4 16-1v11c-7 5-9-4-16 0',
  compare: 'M2 20h20M5 16V9m5 7V4m5 12v-4m5 4V6',
  arrow: 'm9 6 6 6-6 6', close: 'M6 6l12 12m0-12L6 18',
  plus: 'M5 12h14M12 5v14', check: 'M4 12l5 5 11-11',
};
export function icon(key, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor"
    stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${lines[key] || lines.hall}"/></svg>`;
}

function repeat(count, draw) {
  return Array.from({ length: count }, (_, i) => draw(i)).join('');
}

// A layered evening skyline, with the cupola from the civic square.
export function skyline() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 114" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
    <defs><linearGradient id="hallSky" x2="0" y2="1">
      <stop stop-color="#74aaa0"/><stop offset=".52" stop-color="#fcd084"/><stop offset="1" stop-color="#ef9458"/>
    </linearGradient><linearGradient id="hallWash">
      <stop stop-color="#123f43"/><stop offset=".5" stop-color="#123f43" stop-opacity="0"/>
    </linearGradient></defs>
    <path fill="url(#hallSky)" d="M0 0h520v114H0z"/>
    <circle cx="245" cy="61" r="27" fill="#fff3c0"/>
    <path fill="#fff3ca" opacity=".66" d="M136 42q14-6 34-4 16-10 29-2l36 6zm146-23 56-6 36 6zm120 20 67-9 22 4 29 1v5z"/>
    <path fill="#bd8162" d="M0 64 87 36 171 68 205 57 249 71 303 42 370 61 428 40 496 69 520 44v70H0z"/>
    <path fill="#527e70" d="M0 58 89 54 204 85 248 73 328 85 420 60 500 52 520 64v50H0z"/>
    <path fill="#235657" d="M0 47 110 64 209 87 301 79 374 88 520 63v51H0z"/>
    <g fill="none" stroke="#194d4e" stroke-width="1.6" stroke-linecap="round">
      <path d="M279 30q4-2 8 2 3-5 8-5m-42-5q3 0 6 3 2-4 6-4m40 18 5 2 5-4"/>
    </g>
    <g transform="translate(369 0)">
      <path stroke="#233b3f" stroke-width="1.7" d="M0 3v24"/>
      <path fill="#d65334" d="M1 4q12-5 24 1v7Q13 7 1 12Z"/>
      <path fill="#264448" d="M-112 77-90 55H75L104 76Z"/>
      <path fill="#b36545" d="M-100 76H93v38h-193z"/>
      <path fill="#f9cf8b" d="M-102 75H95v4h-197z"/>
      ${repeat(12,i=>`<path d="M${-93+i*16} 110v-22a4 4 0 0 1 8 0v22z" fill="${i%3===1?'#ffe0a0':'#284c4c'}"/>`)}
      <path fill="#fff0be" d="M-16 65V33h32v32z"/><path fill="#d4995d" d="M8 65V33h8v32z"/>
      <path fill="#295052" d="M-20 35-11 29Q-9 20 0 18q9 2 11 11l9 6z"/>
      <circle cy="44" r="7" fill="#1b4d51"/><circle cy="44" r="5.3" fill="#fff7da"/>
      <path d="M0 40v4l3 2" stroke="#193a40" stroke-width="1.5" fill="none"/>
      <path fill="#4a3c35" d="M-43 79h86v35h-86z"/>
      <path fill="#f8cc8e" d="M-54 78 0 49l54 29v4H-54Z"/>
      <path fill="#a95e43" d="M-39 75 0 55l39 20Z"/><circle cy="68" r="4" fill="#ffdc8e"/>
      ${repeat(6,i=>`<path fill="#ffdfa6" d="M${-46+i*17} 83h8v30h-8z"/>`)}
      <path fill="#efbc76" d="M-53 110H53v4H-53Z"/>
    </g>
    ${[175,188,201,213,227,260,280,445,458,490,510].map((x,i)=>`<g transform="translate(${x} 114) scale(${.7+(i%4)*.21})" fill="${i%2?'#103d3f':'#1b5050'}">
      <path d="M0-49-10-27h5l-10 14h7L-19 0h38L8-13h7L4-27h6Z"/></g>`).join('')}
    <path d="M0 0h520v114H0z" fill="url(#hallWash)"/>
  </svg>`;
}

export function portrait(resident) {
  const { skin, hair, outfit, prop, accent } = getResidentAppearance(resident);
  const hat = prop === 'straw_hat' || prop === 'trucker_cap';
  const curls = prop === 'book' || prop === 'laptop';
  const long = ['laptop','apron','nurse_cross'].includes(prop);
  return `<svg viewBox="0 0 72 72" aria-hidden="true" class="hall-face">
    <rect width="72" height="72" fill="${long?'#e6c694':'#b0d1bc'}"/>
    <path d="M0 56 30 27 72 53V72H0Z" fill="#234548" opacity=".15"/>
    <path fill="${hair}" d="M16 33C9 1 63-2 56 41l${long?'4 19h-49':'-7 1H16'}z"/>
    <path fill="${outfit}" d="M6 75q2-22 30-22t30 22"/>
    <path fill="${skin}" d="M30 46h12v10l-6 6-6-6z"/>
    <path fill="#543529" opacity=".22" d="M30 46h12v8l-12 1z"/>
    <path fill="${skin}" d="M20 33Q11 28 19 41h2Q24 52 36 53q12 0 15-12h2q8-13-1-8V22L27 17l-7 8z"/>
    <path fill="${hair}" d="M18 32q-1-23 16-22 24-1 20 23l-5-6-6-9q-7 8-20 8Z"/>
    ${curls?repeat(6,i=>`<circle cx="${18+7*i}" cy="${20-6*Math.sin(i*.65)}" r="6.8" fill="${hair}"/>`):''}
    <g stroke="${hair}" stroke-linecap="round" stroke-width="1.5" fill="none"><path d="M25 31l6-1m10 0 6 1M32 44q4 3 8 0"/></g>
    <path stroke="#613522" opacity=".35" stroke-linecap="round" stroke-width="1.5" d="M36 36v4h2" fill="none"/>
    <g fill="#282021"><circle cx="28.5" cy="35.5" r="1.8"/><circle cx="43.5" cy="35.5" r="1.8"/></g>
    ${prop==='laptop'?'<path stroke="#392e29" stroke-width="1.8" fill="none" d="M22 33h12v6q-6 6-12 0zM38 33h12v6q-6 6-12 0zM34 35h4"/>':''}
    ${hat?`<path fill="${prop==='trucker_cap'?outfit:'#e1a44c'}" d="M16 22Q15 4 35 5q19 0 20 17l-5 3H19z"/>
      <ellipse cx="36" cy="23" rx="${prop==='trucker_cap'?22:31}" ry="4" fill="${prop==='trucker_cap'?accent:'#ffcf79'}"/>`:''}
    <path d="M24 54 36 62l12-8-4 13-8-4-8 4Z" fill="${accent}"/>
  </svg>`;
}
