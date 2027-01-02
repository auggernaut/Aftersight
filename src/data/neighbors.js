// Short-lived passersby keep a recognizable face and name for the whole trip.
// They don't belong to the six residents whose histories are saved.
const NAMES = [
  'Kit', 'Drew', 'Marisol', 'Jules', 'Lou', 'Nico', 'Ada', 'Mac', 'Jo', 'Finn',
  'Elle', 'Imani', 'Luis', 'Sasha', 'Omar', 'Alice', 'Noor', 'Luz', 'Toby', 'Grace',
  'Leo', 'Tariq', 'Ruby', 'Mina', 'Bea', 'Max', 'Wes', 'Cleo', 'Luca', 'Theo',
  'Olive', 'Amir', 'Dana', 'Ren', 'Will', 'Lily', 'Jade', 'Ellis', 'Rae', 'Iris',
];
const JOBS = {
  solarCrew: 'Solar installer',
  worker: 'Site crew',
  picket: 'On the picket line',
  gather: 'At the town gathering',
  idle: 'Cedar Valley neighbor',
};
const SKIN = ['#d79569', '#f4c7a8', '#8b523b', '#efb988', '#b9744f', '#f2c8a0'];
const HAIR = ['#452d26', '#733f2d', '#2b2023', '#c18443', '#372e35', '#867875'];
const profiles = new WeakMap();

export function neighborProfile(walker) {
  let profile = profiles.get(walker);
  if (profile) return profile;
  // Site IDs also contain a role and lot. Include both so each crew has
  // distinct faces even when the members share the same index on other sites.
  let n = 0;
  for (const ch of String(walker.id)) n = (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0;
  const crew = walker.kind === 'solarCrew' || walker.kind === 'worker';
  profile = {
    id: walker.id,
    neighbor: true,
    name: NAMES[n % NAMES.length],
    job: JOBS[walker.kind] || 'Cedar Valley neighbor',
    appearance: {
      outfit: walker.color || (crew ? '#188065' : '#935d43'),
      accent: crew ? '#ffb82f' : ['#f7c561', '#e6e0c9', '#356484'][n % 3],
      skin: SKIN[n % SKIN.length],
      hair: HAIR[(n * 5 + 1) % HAIR.length],
      prop: crew ? 'hardhat' : ['curls', 'bun', 'beanie', 'part'][n % 4],
    },
  };
  profiles.set(walker, profile);
  return profile;
}

export function findWalker(agents, id) {
  return agents.residentWalkers.find(w => w.id === id)
    || agents.walkers.find(w => w.id === id)
    || agents.siteAgents.find(w => w.kind !== 'crewBot' && w.id === id);
}
