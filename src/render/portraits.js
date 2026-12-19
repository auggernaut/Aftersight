/* Procedural SVG speaker portraits so every decision card feels grounded in real neighbors. */

const SPEAKERS = {
  marcus: { bg: '#2c3547', skin: '#d8a684', hair: '#2c292b', shirt: '#1f2937', tie: '#9d5cff', glasses: true, style: 'short' },
  nadia:  { bg: '#26453e', skin: '#7c4d35', hair: '#1d191a', shirt: '#2b8f74', collar: '#f3ede2', style: 'curly' },
  elena:  { bg: '#3e3552', skin: '#c98e6b', hair: '#2c1e1a', shirt: '#c96b45', glasses: true, style: 'bob' },
  ray:    { bg: '#47382a', skin: '#dfa888', hair: '#6b6561', shirt: '#3a5d85', hardhat: '#e8b338', beard: true, style: 'short' },
  tessa:  { bg: '#2d4731', skin: '#e0b38f', hair: '#1d1b20', shirt: '#4f8c47', collar: '#e5d4a6', style: 'bun' },
  devon:  { bg: '#313d4a', skin: '#8d593d', hair: '#1f1c1d', shirt: '#5b6c7d', beard: true, style: 'short' },
  omar:   { bg: '#243e4d', skin: '#b9825c', hair: '#221f22', shirt: '#2f7899', glasses: true, beard: true, style: 'short' },
  samira: { bg: '#26444a', skin: '#aa7350', hair: '#1c181b', shirt: '#eef4f5', collar: '#2e9e7e', style: 'bob' },
  hector: { bg: '#4a3529', skin: '#c48a65', hair: '#3b3330', shirt: '#9c4c38', apron: '#4a3a2f', style: 'short' },
  clara:  { bg: '#3b3a4a', skin: '#e8bca0', hair: '#cfd2d9', shirt: '#6f5c8a', glasses: true, style: 'bob' },
  priya:  { bg: '#472d3c', skin: '#b37855', hair: '#1c171c', shirt: '#9c435a', collar: '#f0dec4', glasses: true, style: 'curly' },
  walter: { bg: '#334239', skin: '#e3b89a', hair: '#d4d6dc', shirt: '#566d52', collar: '#e8e2d3', beard: true, style: 'short' },
  lin:    { bg: '#253c47', skin: '#e6c1a3', hair: '#1d1e24', shirt: '#2b6f80', collar: '#dcebf0', style: 'bob' },
  maya:   { bg: '#3f3529', skin: '#e6c3a5', hair: '#8a4c2a', shirt: '#2e7d67', apron: '#6c4f38', style: 'bun' },
  diego:  { bg: '#452b2a', skin: '#c78c68', hair: '#211d1c', shirt: '#2e4a6b', collar: '#e6a838', beard: true, style: 'short' },
  rosa:   { bg: '#27434a', skin: '#c9936d', hair: '#241b19', shirt: '#eef2f0', collar: '#2e8c78', glasses: true, style: 'bun' },
  graham: { bg: '#2e3e4a', skin: '#deb08e', hair: '#7a7570', shirt: '#4f6d82', collar: '#e5d8bd', beard: true, style: 'short' },
  keiko:  { bg: '#232c45', skin: '#e8c6a8', hair: '#1a1b24', shirt: '#3a5780', collar: '#f0d88b', glasses: true, style: 'bob' },
};

export function renderPortraitSVG(key) {
  const s = SPEAKERS[key] || SPEAKERS.nadia;
  const parts = [];

  parts.push(`<rect width="64" height="64" rx="14" fill="${s.bg}"/>`);
  parts.push(`<circle cx="32" cy="30" r="24" fill="rgba(255,255,255,0.06)"/>`);

  // Shoulders & shirt
  parts.push(`<path d="M10 64 C12 49, 21 44, 32 44 C43 44, 52 49, 54 64 Z" fill="${s.shirt}"/>`);
  if (s.collar) {
    parts.push(`<path d="M25 44 L32 51 L39 44" fill="none" stroke="${s.collar}" stroke-width="2.5" stroke-linecap="round"/>`);
  }
  if (s.tie) {
    parts.push(`<polygon points="30,45 34,45 35,58 32,62 29,58" fill="${s.tie}"/>`);
  }
  if (s.apron) {
    parts.push(`<rect x="22" y="48" width="20" height="16" rx="2" fill="${s.apron}"/>`);
  }

  // Hair back for longer styles
  if (s.style === 'bob') {
    parts.push(`<ellipse cx="32" cy="29" rx="16.5" ry="18" fill="${s.hair}"/>`);
  } else if (s.style === 'curly') {
    parts.push(`<circle cx="20" cy="24" r="8" fill="${s.hair}"/><circle cx="44" cy="24" r="8" fill="${s.hair}"/><circle cx="32" cy="17" r="10" fill="${s.hair}"/>`);
  } else if (s.style === 'bun') {
    parts.push(`<circle cx="32" cy="11" r="6" fill="${s.hair}"/>`);
  }

  // Neck & head
  parts.push(`<rect x="28" y="38" width="8" height="8" rx="3" fill="${s.skin}"/>`);
  parts.push(`<ellipse cx="32" cy="29" rx="12.5" ry="14" fill="${s.skin}"/>`);

  // Hair top
  if (s.hardhat) {
    parts.push(`<path d="M18 24 C18 14, 46 14, 46 24 Z" fill="${s.hardhat}"/>`);
    parts.push(`<rect x="16" y="23" width="32" height="3.2" rx="1.6" fill="#d49e26"/>`);
  } else {
    parts.push(`<path d="M19.5 26 C19.5 15, 44.5 15, 44.5 26 C40 21, 24 21, 19.5 26 Z" fill="${s.hair}"/>`);
  }

  // Eyes & warm expression
  parts.push(`<circle cx="27" cy="29" r="1.5" fill="#1e1b18"/><circle cx="37" cy="29" r="1.5" fill="#1e1b18"/>`);
  if (s.glasses) {
    parts.push(`<rect x="22.5" y="26" width="8.5" height="6" rx="2" fill="none" stroke="#1e242c" stroke-width="1.3"/>`);
    parts.push(`<rect x="33" y="26" width="8.5" height="6" rx="2" fill="none" stroke="#1e242c" stroke-width="1.3"/>`);
    parts.push(`<line x1="31" y1="29" x2="33" y2="29" stroke="#1e242c" stroke-width="1.3"/>`);
  }

  if (s.beard) {
    parts.push(`<path d="M22 33 C23 41, 41 41, 42 33 C39 37, 25 37, 22 33 Z" fill="${s.hair}" opacity="0.72"/>`);
  }
  // Gentle smile
  parts.push(`<path d="M28 35.5 Q32 38.2 36 35.5" fill="none" stroke="#6b3f30" stroke-width="1.5" stroke-linecap="round"/>`);

  return `<svg class="speaker-avatar" viewBox="0 0 64 64" width="46" height="46" aria-hidden="true">${parts.join('')}</svg>`;
}
