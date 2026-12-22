// Small landscape prints for Valley Outlook. All six share the horizon of
// Cedar Ridge. Coordinates are in the 520 × 126 strip, with room to crop.
const ink = '#173b47';
const ivory = '#fff3cd';
const each = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const path = (fill, d) => `<path fill="${fill}" d="${d}"/>`;
const line = (color, width, d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const box = (x, y, w, h, fill, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const place = (x, y, scale, art) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const wash = (alpha, art) => `<g opacity="${alpha}">${art}</g>`;
const ramp = (name, top, bottom) => `<linearGradient id="${name}" x1="0" y1="0" x2="0" y2="1">
  <stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;

// Sky, low clouds, far mountains, middle ridge, tree line, sun position.
const palettes = {
  breakthrough: ['#202858', '#ed8c88', '#725789', '#4d4578', '#193658', 260, 54, 0],
  compute: ['#2c4e72', '#86cdd1', '#52859e', '#436981', '#1e455f', 415, 49, 25],
  recession: ['#587a8a', '#ffce98', '#9f8b80', '#607381', '#405766', 372, 53, 18],
  migration: ['#53b2cf', '#ffebbe', '#85afa6', '#538c85', '#28685f', 405, 43, 25],
  drought: ['#e46e46', '#ffdc86', '#df9254', '#af6040', '#81433a', 325, 41, 31],
  policy: ['#7ca5c3', '#ffb6a0', '#aa8190', '#6e788d', '#365771', 127, 58, 27],
  quiet: ['#eb8c75', '#ffe0a6', '#c98773', '#6b8580', '#366860', 209, 43, 24],
};

function pines(x, base, count, gap, height, color, light) {
  // Trees at the edges also frame the narrow phone crop.
  const tree = path(color, 'M-1 0v-7l-8 1 5-9-3 1 5-10-2 1 4-12 4 12-2-1 5 10-3-1 5 9-8-1v7Z')
    + path(light, 'M0-35l4 12-2-1 5 10-3-1 5 9-7-4-2-6 3 1-3-7 1 1Z');
  return each(count, i => place(x + gap * i, base + i % 3 * 3, (height * (1 - (i * 13 % 8) * .06)).toFixed(2), tree));
}

function backdrop(id, [sky, haze, ridge, hills, woods, x, y, r]) {
  const clouds = path(ivory, 'M0 18h35q4-5 15-4 12-14 35-3 12-3 20 3h23l15 4H0M82 23h54l31 2H75ZM330 35l13-2h21q4-4 14-4 13-12 27-2 9-3 14 1h36q14-11 30-7 13-12 35-8v22ZM420 13h37l-4 2h-49Z');
  return `<defs>${ramp(id, sky, haze)}${ramp(id + 'm', ridge, haze)}</defs>`
    + box(0, 0, 520, 75, `url(#${id})`)
    + wash(.12, dot(x, y, r * 1.8, ivory) + dot(x, y, r * 1.34, ivory))
    + dot(x, y, r, '#fff3b5')
    + wash(r ? .62 : .2, x % 2 ? `<g transform="translate(520 0) scale(-1 1)">${clouds}</g>` : clouds)
    + path(`url(#${id}m)`, 'M0 45l28-9 8 2 25-10 25 11 5-1 29 10 12-2 13 5 13-4 14 5 20-6 20 1 30 11 60-21 7 1 17-5 28 13 15-3 45 12 40-19 9 1 16-8 41 12v53H0Z')
    + wash(.28, path(ivory, 'M61 28l-15 16 12-8-5 10 15-11 10 4ZM326 33l-17 15 15-7 17 5ZM479 29l-7 9 9-2 28 7Z'))
    + path(hills, 'M0 36q47 4 89 22l66-5 68 11 42-3 54 3 66-17 33 3 32-6 53 2 17-4v54H0Z')
    + path(woods, 'M0 49q54-9 113 17l64 8 61-6 55 7 55-8 51-2q58-21 121-21v83H0Z')
    + pines(0, 65, 9, 11, .65, woods, woods) + pines(431, 61, 9, 11, .55, woods, woods);
}

const birds = line(ink, 1.3, 'M0 0q6 0 8 4 2-5 7-6m10-6q3 0 5 2 2-3 6-4m-10 16q3 0 5 2 1-3 5-4');

function village(x, y, color) {
  return each(10, i => {
    const h = 6 + (i * 7) % 8;
    return place(x + i * 14, y - h, 1,
      path(color, `M0 ${h}V2l5-4 6 4V${h}Z`) + box(2, 4, 2, 2, '#ffcf71')
      + (i % 3 ? box(6, 4, 3, 2, '#fff1ad') : ''));
  });
}

function river(id) {
  return `<defs>${ramp(id + 'r', '#ffc887', '#698eb0')}</defs>`
    + path(`url(#${id}r)`, 'M224 76h64c211 22-212 17 50 52H116c-9-38 310-32 108-52Z')
    + line('#ffdf9d', 1, 'M270 80h22m-14 3h54m-63 5h29m-56 6h58m-68 4h29m-72 11h16m-10 5h46m-30 5h62m-107 0h15');
}

function breakthrough(id) {
  const blue = '#80fcf2';
  const deep = '#122844';
  const spark = path(ivory, 'M0-5Q0 0 4 0 0 0 0 5 0 0-4 0 0 0 0-5');
  return wash(.38, path(blue, 'M185 0h56l15 75Zm129 0h-43l-7 75Z'))
    + each(39, i => dot(i * 97 % 507, 3 + i * 67 % 34, i % 6 ? .7 : 1.2, ivory))
    + place(189, 13, 1, spark) + place(357, 23, .8, spark) + place(112, 38, .8, spark)
    + village(80, 88, '#222f53') + village(323, 82, '#203056') + river(id)
    + path(deep, 'M0 72q74 1 209 54H0ZM520 72q-74 1-201 54h201Z')
    + pines(0,126,8,16,2.34,deep,'#214263') + pines(415,127,8,14,1.97,deep,'#214263')
    + `<defs><radialGradient id="${id}halo"><stop stop-color="#50fbff"/>
        <stop offset="1" stop-color="#50fbff" stop-opacity="0"/></radialGradient></defs>`
    + dot(260, 41, 63, `url(#${id}halo)`)
    + each(2, i => `<g transform="translate(260 43) scale(${i ? -1 : 1} 1)">`
      + line(blue, 1.2, 'M-87-15h23l13 12h37m-94 31h22l18-17h53m-35 26 18-17h16M-58-25l13 13h27')
      + dot(-87,-15,2.7,blue) + dot(-108,28,3,blue) + dot(-50,24,2.5,blue) + dot(-58,-25,2,blue) + '</g>')
    + each(4, i => `<g transform="translate(260 41) rotate(${i*90})">`
      + each(6, j => box(-16 + 6*j,-26,2,7,ivory,1)) + '</g>')
    + box(239,20,42,42,deep,6) + box(241,22,38,38,blue,5) + box(243,24,34,34,'#21687a',4)
    + path('#082e51','M243 58l34-34v30q0 4-4 4Z')
    + place(260,41,2.7,spark) + place(269,32,.83,spark) + place(250,51,.6,spark);
}

function compute(id) {
  const wall = '#102d48';
  function hall(x,y,s) {
    return place(x,y,s,
      path('#405a75','M0 12 45 0 202 6 164 18Z')
      + path(wall,'M0 12l164 6 38-12v46l-38 12L0 57Z')
      + path('#285575','M164 18l38-12v46l-38 12Z')
      + line('#99e7e4',2,'M0 13l164 6 38-12')
      + each(10,i=>place(i*16+6,22+i*.6,1,
        box(0,0,10,28,'#32576f') + box(1,1,5,26,'#183654')
        + line(i%4?'#7ad8db':'#f4be74',1,'M2 3h5M2 6h5M2 9h5')))
      + each(4, i=>box(26+30*i,2+i,22,6,'#243950') + box(26+30*i,i,22,2,'#718b9d'))
      + each(5, i=>box(168+7*i,23-i*2,2,32,'#498297')));
  }
  return hall(348,52,.75) + hall(-10,40,1.28) + hall(201,60,.92)
    + path('#183d50','M0 103q115 12 244 4l179-9 97-9v37H0Z')
    + line('#598896',2,'M149 125l313-28m-211 27 210-23')
    + pines(1,124,6,14,1.65,ink,'#2f626f') + pines(439,121,7,14,1.84,ink,'#2f626f')
    + `<defs>${ramp(id+'fall','#f47762','#ffaf65')}</defs>`
    + wash(.19,path(`url(#${id}fall)`,'M99 20 147 32 180 18 225 58 261 39 300 73 325 62 399 99H99Z'))
    + line('#5b3e56',6,'M99 22 147 34 180 20 225 60 261 41 300 75 325 64 393 99')
    + line('#ff9867',4,'M99 20 147 32 180 18 225 58 261 39 300 73 325 62 393 97')
    + path('#ff9867','M379 82l24 20-30-3 16-4Z')
    + dot(180,18,5,ivory) + dot(261,39,5,ivory) + dot(325,62,4,ivory);
}

function recession() {
  const slate = '#273c4d';
  const gold = '#f7bb67';
  const shed = path('#925954','M0 0l52-20v59H0Z')
    + path(slate, 'M0 1l52-20v17H0ZM8 39V9h36v30Z')
    + line('#889193',2,'M7-1l40-15v14M12 11h28m-28 4h28m-28 4h28m-28 4h28m-28 4h28m-28 4h28m-28 4h28')
    + line('#db966f',2,'M-2 0 53-21');
  const wagon = box(0,0,79,23,'#ab5847',2) + box(27,1,26,21,slate)
    + box(29,2,22,18,'#823e36') + box(-2,22,83,4,slate)
    + each(4,i=>dot(7+i*21,27,4,'#0e2835'))
    + each(5,i=>line('#cf7a53',1,`M${4+i*4} 3v17m55-17v17`))
    + line(gold,1,'M2 1h75M4 19h5m60 0h5');
  return path('#48616f','M0 0h520v15h-50q-18 5-41 0H239l-67 9H32l-32 5Z')
    + wash(.26,path('#fce5bb','M319 14 195 97h83l84-83Zm54 0-67 83h38l42-83Z'))
    + box(0,89,520,37,'#906453')
    + path(slate,'M91 62l3-41h10l4 41ZM121 63l2-30h10l3 30Z')
    + line('#d38b62',4,'M93 28h11m18 13h11')
    + box(44,57,135,40,'#734447')
    + each(3,i=>place(94+i*53,59,1,shed))
    + line(slate,3,'M282 96l7-49h22l7 49m-32-34 29 23m-2-23-30 23')
    + box(278,30,43,28,'#4e5d63',3) + box(281,30,26,27,'#8e8a7e',3)
    + path(slate,'M274 31l25-12 26 12Z') + line(slate,2,'M276 53h47m-47-17h47')
    + line('#ffcc80',2,'M317 34v18')
    + place(336,64,1,wagon) + place(419,64,1,wagon)
    + line(ink,4,'M0 96h520M0 108h520') + line('#e39c67',1,'M0 94h520M0 105h520')
    + path(slate,'M0 117l40-11 45 7 76 4 69 9H0ZM326 126l65-11 44 3 85-13v21Z')
    + each(2,i=>place(i?448:57,119,1,
      line(slate,3,'M0 0v-87l26 9') + path(slate,'M13-75l13-6 12 9Z')
      + dot(26,-72,3,gold) + wash(.16,dot(26,-72,14,gold))))
    + line(slate,1,'M-30 7Q14 35 57 35T207 12')
    + wash(.32, each(22, i => line('#c0d6df', .9, `M${i*51%517} ${i*37%52}l-7 14`)));
}

function migration(id) {
  const dark = '#204b50';
  const car = box(0,0,86,24,'#ef6343',3) + box(0,4,86,12,ivory)
    + each(8,i=>box(5+10*i,6,7,8,dark,1.4)+box(6+10*i,7,5,2,'#73abe1'))
    + line('#ffd373',1,'M1 2h84m-84 17h84') + box(3,22,78,4,dark);
  const arch = path('#4d4549','M0 0h79v70H65V42a27 27 0 0 0-54 0v28H0Z')
    + path('#a7674f','M0 0h79v70H69V42a28 28 0 0 0-56 0v28H0Z')
    + line('#e2a773',5,'M10 68V42a31 31 0 0 1 62 0v26')
    + line('#c37b50',2,'M1 20h10M4 26h4M1 34h4M75 16h4M0 8h79');
  return place(308, 17, .75, birds)
    + river(id)
    + each(7,i=>place(-18+i*79,68,1,arch))
    + box(0,64,520,8,dark) + box(0,68,520,3,'#e4a166')
    + line(ink,1.5,'M0 50h520M0 56h520')
    + each(4,i=>place(-29+i*88,38,1,car))
    + place(323,38,1,
      path('#ee5535','M0 0h43q15 0 34 16 5 6-9 7H0Z')
      + path(ivory,'M0 4h54l17 12H0Z')
      + path(dark,'M43 5h13l11 8H48Z')
      + line('#a2d2d1',2,'M47 7h11')
      + each(3,i=>box(5+i*11,6,8,8,dark,2))
      + line('#ffcc60',1.7,'M0 2h48M0 19h63')
      + box(1,22,63,4,dark) + dot(72,17,2.3,ivory))
    + line(ink,1.3,'M108 38l15-7-14-6h26l-14 6 5 7M0 15q96 14 213 8T530 19')
    + each(3,i=>place(75+i*202,67,1,line(dark,3,'M0 0v-56m-9 7H9')))
    + path('#264e43','M0 84l90 21 73 21H0ZM327 126q141-32 193-44v44Z')
    + pines(-4,130,9,14,2.48,'#164c43','#378867')
    + pines(434,129,7,15,2.14,'#154b42','#428961');
}

function drought() {
  const earth = '#995139';
  const sand = '#eda752';
  const barn = path('#b63e26','M0 22 17 3l56-3 18 21v29H0Z')
    + path('#852f24','M0 21 17 3 36 23v27H0Z')
    + path('#623233','M-4 23 14 1l61-3 22 25H34L17 6 2 23Z')
    + line('#ed9360',2,'M-4 22 16 1 36 22H96M35 22V48')
    + box(7,26,22,24,ivory) + box(9,28,18,22,'#582634')
    + line('#fbcd93',1.5,'M9 28l17 20m0-20L9 48m9-20v20')
    + each(3,i=>box(42+i*16,27,10,12,ivory)+box(43+i*16,28,8,10,'#582634'));
  return place(236, 21, 1, birds)
    + path(sand,'M0 61Q75 55 131 71L315 78Q464 50 520 59V126H0Z')
    + path('#cb773a','M325 80q83-25 195-19v6Zm24 3 171-14v9ZM0 74l213 5L0 62ZM0 84l190-2L0 77Z')
    + path('#fdd17e','M243 78Q426 73 244 93T394 126H23Q5 98 203 90T243 78Z')
    + path('#cf874b','M270 79q96 4-36 12-165 14 49 35H160Q18 99 216 90t54-11Z')
    + path('#579290','M290 81q15 6-80 11-113 9-10 34h-13q-114-27 21-35t82-10Z')
    + line(ivory,1,'M193 94h23m-61 8h28m-12 10h13')
    + line('#b06b3d',1.3,'M324 126l-30-10-48 5-21-9 19-3 19-13m-19 13 35-1 31-11 47 12-12 8 22 9m-70-10-18-8m78 1 68 3M0 95l43 9 23-14m-23 14 26 9 42-6m-42 6-6 13')
    + place(65,32,1,barn)
    + path('#f7bd5f','M89 44h46l6 7h-46Z')
    + line('#733d33',2,'M166 84l10-56 10 56m-17-12 13-13h-12l13 13h-14')
    + each(10,i=>`<g transform="translate(176 28) rotate(${i*36})">${path('#6d3a30','M0 0-1-15h6Z')}</g>`)
    + dot(176,28,3,ivory)
    + line('#753a31',3,'M414 101l3-32-8-16m8 16 11-10 5-13m-19 17-13-6-3-8m20 31 11-6 7-8m-26-11 3-11')
    + path('#8c4730','M0 107l14 4-5-14 20 15 8-20 4 21 21 8 12-5 31 10H0ZM351 126l68-18-10-9 13 3-2-12 9 11 42-8-7-14 13 11 5-23 7 22 31-9v46Z');
}

function policy() {
  const marigold = '#ffbe65';
  const blue = '#275268';
  const teal = '#397381';
  const stone = '#ffd5a0';
  const bright = '#fff3ce';
  const column = box(0,0,6,24,stone) + box(0,0,3,24,bright) + box(-1,-1,8,2,bright) + box(-1,22,8,3,bright);
  const wing = box(0,0,92,35,'#c18768') + box(-3,-4,98,6,stone)
    + box(-3,-6,98,3,teal)
    + each(7,i=>box(4+i*13,6,6,11,blue,2) + box(4+i*13,21,6,7,blue,1)
      + box(11+i*13,3,2,27,stone)) + box(-4,32,100,3,stone);
  const flag = line(ink,1.5,'M0 0v-48')
    + path('#ca4838','M0-47q6-5 15-1t14 0l-4 6 4 6q-6 4-14 0t-15 1Z')
    + line(ivory,2,'M0-41q6-5 15-1t11 1')
    + box(0,-47,10,7,ink) + dot(4,-44,1,ivory) + dot(0,-49,1.7,marigold);
  return place(339, 24, .85, birds)
    + village(14,78,blue) + village(372,78,blue)
    + path('#6f905d','M0 83h520v43H0Z')
    + path('#ffd798','M229 96h62l54 30H175Z')
    + line('#dda376',1.5,'M198 116h125m-112-6h102m-91-6h81')
    + place(136,62,1,wing) + place(292,62,1,wing)
    + path(blue,'M228 53A32 31 0 0 1 292 53Z')
    + path(teal,'M228 53q9-33 32-31c6 0 15 10 17 31Z')
    + line('#7ac0ba',1.6,'M236 51q1-22 24-29-12 12-12 29m12-29v29')
    + box(253,13,14,10,bright) + box(258,15,5,7,blue)
    + path(blue,'M251 14l9-7 9 7Z') + dot(260,7,2,marigold)
    + box(226,46,68,23,stone) + box(224,45,72,3,bright)
    + each(7,i=>box(230+i*9,50,5,12,blue,2))
    + box(215,67,90,29,'#785e62') + box(248,72,24,23,blue,5)
    + each(8,i=>place(217+i*11.5,70,1,column))
    + path(bright,'M207 68l53-16 53 16v4H207Z')
    + path('#d09373','M221 67l39-12 39 12Z')
    + dot(260,62,4,marigold)
    + each(3,i=>box(210-i*5,95+i*3,100+10*i,2.5,bright))
    + place(122,104,1.5,flag) + place(399,104,1.5,flag)
    + each(2,i=>`<g transform="translate(${i?520:0}) scale(${i?-1:1} 1)">`
      + each(6,j=>dot(18+j*30,89+j*3,36-4*j,'#204b49')+dot(21+j*30,81+j*3,30-4*j,'#487852')
        + dot(26+j*30,79+j*3,20-3*j,'#8f9a51'))
      + path('#173f3f','M0 96q30-15 61 0l30 7 32 2q35-3 70 21H0Z')+'</g>');
}

const scenes = {
  breakthrough, compute, recession, migration, drought, policy,
  quiet: id => river(id) + village(78,84,ink) + village(352,85,ink)
    + pines(0,137,10,14,2.41,ink,'#377166') + pines(406,135,9,14,2.2,ink,'#377166'),
};

let printId = 0;

export function outlookArt(kind) {
  if (!Object.hasOwn(scenes, kind)) kind = 'quiet';
  const id = 'valley-print-' + ++printId;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 126" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
    ${backdrop(id, palettes[kind])}${scenes[kind](id)}</svg>`;
}

const icons = {
  quiet: 'M5 5H2v13a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2V3H6v15a2 2 0 0 1-2 2M10 7h7m-7 4h7m-7 4h4',
  breakthrough: 'M5 5h14v14H5ZM10 5V2m4 3V2m-4 17v3m4-3v3M5 10H2m3 4H2m17-4h3m-3 4h3M12 9l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z',
  compute: 'M3 5l6 6 4-4 8 12M14 18l7 1 1-7',
  recession: 'M3 20V5h4v7l7-5v5l7-5v13H3Zm5-4h1m4 0h1m4 0h1',
  migration: 'M5 6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3ZM5 11h14m-7 0V3M8 15h1m6 0h1M8 18l-3 3m11-3 3 3',
  drought: 'M7 11a5 5 0 1 1 10 0 5 5 0 0 1-10 0ZM12 2v1M3 11h1m16 0h1M5 4l1 1m12 0 1-1M3 20h7l3-2 1 3 2-1h5',
  policy: 'M2 9l10-6 10 6ZM3 21h18M4 18h16M6 12v4m4-4v4m4-4v4m4-4v4',
};

export function outlookIcon(kind) {
  const d = Object.hasOwn(icons, kind) ? icons[kind] : icons.quiet;
  return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
