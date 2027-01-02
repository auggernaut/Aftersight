// Painted layers for the Main Street windows. The back counter and the
// customers sit on separate planes, so the booths shift as you walk past.
export const SHOP_ART = {
  kitchen: [0, 1536, 768, 320],
  blade: [768, 1536, 96, 360],
  menu: [864, 1536, 160, 184],
  flowers: [864, 1720, 160, 176],
  booth: [0, 1856, 368, 192],
  marquee: [368, 1856, 400, 88],
};
export const PENDANTS = [71, 208, 417, 683];
export const CANVAS_COLORS = ['#b04032', '#14645d', '#c2812b', '#305982', '#847873'];
export const stripeArea = i => [368, 1944 + i * 20, 655, 20];

function box(c, color, x, y, w, h, r = 0) {
  c.fillStyle = color;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function oval(c, color, x, y, w, h = w, angle = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  c.fill();
}

function glow(c, x, y, radius) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, '#fffce0');
  g.addColorStop(0.2, '#ffce69ab');
  g.addColorStop(1, '#ff8a2300');
  box(c, g, x - radius, y - radius, radius * 2, radius * 2);
}

function person(c, x, y, facing, jacket, hair, skin, bun) {
  c.save();
  c.translate(x, y);
  c.scale(facing, 1);
  if (bun) oval(c, hair, -25, -29, 16);
  oval(c, '#663329', 0, 79, 51, 51);
  oval(c, jacket, -3, 79, 47, 52);
  box(c, skin, -13, 15, 26, 24, 8);
  oval(c, '#fee9ba', 0, 35, 18, 6);
  oval(c, hair, -3, -6, 36, 37);
  oval(c, skin, 10, 1, 26, 29);
  oval(c, skin, 35, 6, 5, 4);
  oval(c, hair, -2, -25, 31, 16, -0.34);
  oval(c, hair, -15, -10, 16, 22, 0.32);
  oval(c, skin, -2, 6, 7);
  oval(c, '#41202a', 25, 0, 3.4, 5);
  oval(c, '#ffe0af', 26, -1, 1.3);
  oval(c, '#cf633d', 15, 10, 6, 3);
  oval(c, '#733229', 28, 15, 5, 2, -0.2);
  if (bun) {
    box(c, '#fff4c7', -25, 42, 51, 45, 5);
    for (const a of [-22, 19]) box(c, '#fff4c7', a, 30, 4, 21);
  }
  oval(c, jacket, -26, 71, 24, 17, 0.5);
  oval(c, skin, 14, 83, 39, 8, 0.08);
  c.restore();
}

function kitchen(c) {
  box(c, '#64372c', 0, 0, 768, 320);
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 20; i++) {
      box(c, j % 2 ? '#e19756' : '#eba761', i * 42 - j % 2 * 21, 36 + j * 23, 40, 21, 3);
    }
  }
  for (const x of [16, 213, 544]) {
    box(c, '#472626', x - 4, 0, 191, 221);
    for (let j = 1; j < 4; j++) {
      const y = 59 * j;
      for (let i = 0; i < 8; i++) {
        const a = x + i * 22 + 6;
        if ((i + j) % 5 < 2) {
          for (let k = 0; k < 4; k++) box(c, '#efc388', a, y - 6 * k - 5, 20, 5, 2);
        } else {
          const color = ['#ba5d33', '#ffc369', '#737347', '#dfa36b'][i % 4];
          const h = 15 + i * j % 13;
          box(c, color, a, y - h, 14, h, 4);
          box(c, color, a + 4, y - h - 8, 6, 14);
          box(c, '#ffe0a2', a + 1, y - 12, 12, 8);
        }
      }
      box(c, '#b46535', x, y, 183, 9);
      box(c, '#ffcf73', x, y, 183, 2);
    }
  }
  glow(c, 433, 139, 151);
  person(c, 484, 144, -1, '#38665e', '#4f231c', '#f7b36c', true);
  box(c, '#733521', 0, 221, 768, 99);
  for (let i = 0; i < 22; i++) box(c, '#a74926', i * 36, 238, 32, 82, 6);
  box(c, '#ffda8d', 0, 221, 768, 6);
  box(c, '#422623', 0, 228, 768, 10);
  for (const a of [130, 288, 380, 410, 622]) {
    box(c, '#fff2bd', a, 204, 21, 17, 5);
    oval(c, '#733520', a + 10, 205, 10, 3);
  }
  for (const a of PENDANTS) glow(c, a, 107, 119);
  for (const x of [106, 370, 670]) {
    box(c, '#fff4dc16', x, 0, 66, 320);
    box(c, '#fff4dc22', x + 74, 0, 12, 320);
  }
}

function booth(c) {
  person(c, 75, 57, 1, '#b46827', '#482c26', '#cb7d50', false);
  oval(c, '#d79a5d', 80, 27, 49, 10);
  person(c, 287, 57, -1, '#284052', '#722f1b', '#f3ae75', false);
  box(c, '#ffde90', 86, 137, 202, 7);
  for (const x of [150, 195]) {
    oval(c, '#fffbea', x + 21, 128, 7);
    oval(c, '#bc6732', x + 21, 128, 4);
    box(c, '#fff7d6', x, 117, 22, 20, 5);
    oval(c, '#914724', x + 11, 119, 10, 3);
  }
  box(c, '#6f261d', 4, 143, 360, 58, 16);
  for (let i = 0; i < 10; i++) {
    box(c, '#ad4126', 7 + 35 * i, 145, 33, 55, 8);
    box(c, '#f69552', 9 + 35 * i, 145, 30, 4, 2);
  }
}

function neon(c, vertical) {
  const [,, w, h] = vertical ? SHOP_ART.blade : SHOP_ART.marquee;
  const r = vertical ? 48 : 16;
  box(c, '#702129', 0, 0, w, h, r);
  c.shadowColor = '#ff5923';
  c.shadowBlur = 12;
  box(c, '#ffce70', 6, 6, w - 12, h - 12, r - 6);
  box(c, '#812027', 10, 10, w - 20, h - 20, r - 10);
  c.font = 'bold 60px Georgia, serif';
  c.fillStyle = '#fff7b9';
  c.textAlign = 'center';
  if (vertical) {
    [...'DINER'].forEach((letter, i) => c.fillText(letter, w / 2, 80 + i * 60));
  } else {
    c.fillText('D I N E R', 200, 64, 210);
    for (const x of [36, 317]) box(c, '#ffe59b', x, 41, 47, 4);
  }
}

function menu(c) {
  box(c, '#bc6e38', 0, 0, 160, 184);
  box(c, '#342b2d', 11, 10, 138, 164);
  c.strokeStyle = '#ffe9bf';
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(78, 83, 33, 7, 0, 0, Math.PI * 2);
  c.moveTo(45, 83);
  c.bezierCurveTo(50, 154, 106, 154, 111, 83);
  c.moveTo(111, 92);
  c.bezierCurveTo(145, 77, 127, 124, 102, 120);
  c.moveTo(33, 138);
  c.quadraticCurveTo(81, 159, 123, 138);
  for (const a of [62, 78, 94]) {
    c.moveTo(a, 65);
    c.bezierCurveTo(a + 14, 55, a - 12, 46, a + 5, 30);
  }
  c.stroke();
}

function flowers(c) {
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i) * 6.7;
    oval(c, ['#698941', '#41602b', '#94b64a'][i % 3], 80 + r * Math.cos(a), 82 + r * Math.sin(a), 8, 17, -a);
  }
  for (let i = 0; i < 25; i++) {
    const x = 80 + Math.sin(i * 7) * 54;
    const y = 45 + Math.cos(i * 4.3) * 32;
    for (let j = 0; j < 7; j++) {
      oval(c, i % 3 ? '#ff895d' : '#ffedbb', x + 5 * Math.cos(j * 0.9), y + 5 * Math.sin(j * 0.9), 3.7);
    }
    oval(c, '#ffc333', x, y, 3);
  }
}

export function paintShopArt(paint, interior) {
  if (interior) {
    paint(...SHOP_ART.kitchen, c => {
      const [,, w, h] = SHOP_ART.kitchen;
      c.drawImage(interior, 0, 0, w, h);
      // Broad soft reflections on the top half of the glazing.
      const sky = c.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, '#ffe3b322');
      sky.addColorStop(1, '#ffe3b300');
      box(c, sky, 0, 0, w, h);
    });
  } else {
    paint(...SHOP_ART.kitchen, kitchen);
    paint(...SHOP_ART.booth, booth);
  }
  for (const [key, draw] of Object.entries({ menu, flowers, blade: c => neon(c, true), marquee: c => neon(c, false) })) {
    paint(...SHOP_ART[key], draw);
  }
  CANVAS_COLORS.forEach((color, i) => paint(...stripeArea(i), c => {
    for (let j = 0; j < 11; j++) {
      const x = j * 59.5;
      c.fillStyle = j % 2 ? '#fff1d6' : color;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 60, 0);
      c.lineTo(x + 60, 17);
      c.quadraticCurveTo(x + 30, 23, x, 17);
      c.fill();
      box(c, '#fff8d82e', x, 0, 3, 15);
      box(c, '#4420213b', x + 57, 0, 3, 15);
    }
    box(c, '#fff5cdcf', 0, 16, 655, 1);
  }));
}
