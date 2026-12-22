// Fictional shocks, not forecasts. Effects are monthly impulses at ordinary
// severity. A response changes those impulses and may also have an up-front cost.
export const FORCES = {
  breakthrough: {
    title: 'AI learns the night shift', short: 'AI breakthrough',
    story: 'A new AI can run an entire order desk overnight. Regional employers are rewriting their hiring plans.',
    related: ['school_ai_tutors', 'displaced_worker_clinic', 'adult_night_academy', 'apprentice_bot_hours'],
    local(f) {
      const ready = f.schoolLocalAi || f.youthGuilds || f.makersGuild;
      return ready
        ? { why: (f.schoolLocalAi ? 'The school’s AI classes' : 'Local guilds') + ' give workers a shot at the new jobs supervising these systems.',
            effects: { jobs: -0.6, wealthSpread: 0.6, treasury: 0.08 } }
        : { why: 'Without local training, most of the new contracts go to firms outside the valley.',
            effects: { jobs: -1.6, wealthSpread: -0.5, treasury: 0.08 } };
    },
    who: 'jaylen', headline: 'Jaylen found just one entry-level opening on a job board that used to fill the window.',
    options: [
      { id: 'learn', label: 'Pay people to retrain', cost: 1.8, change: { jobs: 1.15, wealthSpread: 0.25 },
        detail: 'Cover lost wages while workers learn to supervise AI.',
        headline: 'Jaylen signed up for a paid evening class at the school.' },
      { id: 'share', label: 'Share the new tools', cost: 0, change: { wealthSpread: 1.15, energyWater: -0.4 },
        detail: 'Let small shops use school servers. Power demand rises.',
        headline: 'Jaylen helped a neighbor set up a shop account on the school servers.' },
    ],
  },
  compute: {
    title: 'Compute prices collapse', short: 'Compute gets cheaper',
    story: 'A glut of new servers has pushed rental prices down across the country. Even the smallest storefront can afford a cluster now.',
    related: ['coop_compute_fund', 'intertown_compute_pact', 'coop_hardware_refresh', 'local_microfactory'],
    local(f) {
      const sales = (f.coopComputeMature ? 0.18 : f.coopCompute || f.coopComputeSmall ? 0.07 : 0)
        + (f.equityRevenueActive ? (f.bigEquity ? 0.42 : 0.18) : 0) + (f.regionalHosting ? 0.12 : 0);
      return {
        why: sales ? 'Businesses save on computing, but the town earns less from selling server time.'
          : f.dcApproved ? 'Fixed payments from the campus hold steady while local businesses save on software.'
            : 'The valley buys more computing than it sells. Lower bills leave money to hire locally.',
        effects: { wealthSpread: 0.8, jobs: 0.55, treasury: 0.04 - sales },
      };
    },
    who: 'priya', headline: 'Priya got three offers for server time below last month’s lowest bid.',
    options: [
      { id: 'credits', label: 'Buy a block for startups', cost: 1.5, change: { jobs: 0.7, wealthSpread: 0.2 },
        detail: 'Give local founders a head start on hiring.',
        headline: 'Priya helped a two-person shop run its first large simulation.' },
      { id: 'broker', label: 'Broker regional contracts', cost: 0, change: { treasury: 0.19, wealthSpread: -0.7 },
        detail: 'Earn fees by putting big buyers ahead of Main Street.',
        headline: 'Priya watched an out-of-town buyer take the cheapest block of server hours.' },
    ],
  },
  recession: {
    title: 'A recession reaches Main Street', short: 'Regional recession',
    story: 'Factory orders are drying up across the region. Shorter shifts mean fewer customers at lunch and less sales tax for town hall.',
    related: ['main_street_vacancies', 'pulse_small_biz_grant', 'dividend_debate', 'community_dining_halls'],
    local(f) {
      const buffer = f.dividendActive || f.coopMarket || f.supperHalls;
      return {
        why: f.dividendActive ? 'The town dividend gives families spending money between shifts.'
          : buffer ? 'Affordable meals leave more of each paycheck to spend at other local shops.'
          : 'Families depend on wages for essentials. As paychecks shrink, more households leave.',
        effects: { jobs: -1, wealthSpread: buffer ? -0.25 : -0.8, population: buffer ? -28 : -75, treasury: buffer ? -0.16 : -0.27 },
      };
    },
    who: 'mei', headline: 'Mei counted half the usual foot traffic at lunchtime on Main Street.',
    options: [
      { id: 'work', label: 'Hire a repair crew', cost: 2.1, change: { jobs: 0.95, population: 30, wealthSpread: 0.4 },
        detail: 'Keep people on payroll fixing sidewalks and roofs.',
        headline: 'Mei saw the repair crew pass by with lunch bags from the corner store.' },
      { id: 'defer', label: 'Delay public maintenance', cost: 0, change: { treasury: 0.21, trust: -0.7 },
        detail: 'Protect reserves. Residents wait longer for repairs.',
        headline: 'Mei put a warning sign over the cracked curb outside the shop.' },
    ],
  },
  migration: {
    title: 'Families head for the valley', short: 'New arrivals',
    story: 'Rents in nearby cities have jumped. Families are touring Cedar Valley on weekends, looking for homes near the schools.',
    related: ['land_trust_housing', 'pulse_housing_repair', 'newcomer_boom_tension', 'valley_childcare_commons'],
    local(f) {
      const room = f.landTrust || f.childcareCommons;
      return {
        why: f.landTrust ? 'The land trust keeps homes affordable as demand rises.'
          : room ? 'Shared child care leaves parents more money for rent.'
          : 'New spending helps shops, but competition for rentals squeezes people already living here.',
        effects: { population: room ? 210 : 160, jobs: 0.5, wealthSpread: room ? 0.2 : -0.6, treasury: -0.12 },
      };
    },
    who: 'rosa', headline: 'Rosa met three families trying to enroll their children at the clinic on the same morning.',
    options: [
      { id: 'convert', label: 'Convert empty upper floors', cost: 2.2, change: { population: 64, wealthSpread: 0.75 },
        detail: 'Make room for more families and ease pressure on rents.',
        headline: 'Rosa helped a family carry a crib upstairs above the pharmacy.' },
      { id: 'hosts', label: 'Match families with hosts', cost: 0, change: { wealthSpread: 0.8, mood: -0.45 },
        detail: 'Save rent by sharing homes. Crowded rooms wear on hosts.',
        headline: 'Rosa lent a folding bed to a neighbor hosting a family of four.' },
    ],
  },
  drought: {
    title: 'The Cedar runs low', short: 'Regional drought',
    story: 'Rain has missed the upper valley for weeks. At this rate, the reservoir can’t supply every pump along the river.',
    related: ['farmers_river_water', 'stormwater_smart_weirs', 'agrivoltaics_meadow', 'living_river_salmon_run'],
    local(f) {
      const cooling = f.dcRiverCooling && !f.farmWaterProtected;
      const saved = f.wetlandsRestored || f.agrivoltaics || f.farmWaterProtected;
      return {
        why: cooling ? 'Server cooling draws from the same water as farms. Irrigation has no guaranteed share.'
          : f.farmWaterProtected ? 'Guaranteed irrigation rights keep more fields in production.'
          : f.wetlandsRestored ? 'Restored wetlands hold water longer and slow the decline in river flows.'
          : f.agrivoltaics ? 'The shade under the solar panels keeps more moisture in the soil.'
            : 'Without water reserves for crops, farms lose income as the river falls.',
        effects: { energyWater: (cooling ? -2.4 : -1.65) + (saved ? 0.7 : 0), wealthSpread: saved ? -0.2 : -0.6, treasury: -0.15 },
      };
    },
    who: 'tessa', headline: 'Tessa marked the falling waterline on a fence post beside the river.',
    options: [
      { id: 'reuse', label: 'Bring in water recyclers', cost: 1.7, change: { energyWater: 1.05, wealthSpread: 0.45 },
        detail: 'Rent mobile treatment units to keep irrigation running.',
        headline: 'Tessa turned the irrigation line back on with reclaimed water.' },
      { id: 'ration', label: 'Rotate water restrictions', cost: 0, change: { energyWater: 1.5, mood: -0.7 },
        detail: 'Protect the river. Each block gets days without outdoor taps.',
        headline: 'Tessa pinned the new watering schedule to the farm gate.' },
    ],
  },
  policy: {
    // Later policy cycles can tighten standards instead of offering a grant.
    standard: {
      title: 'A new federal grid standard', short: 'Grid rules tighten',
      story: 'Congress has ordered utilities to cut peak demand. Towns that miss the target must buy expensive backup power.',
      related: ['regional_grid_export', 'solar_microgrid', 'weatherization_bot_blitz', 'seasonal_battery_dome'],
      local(f) {
        const clean = f.solarCoop || f.dcSolarPowered || f.agrivoltaics;
        return clean
          ? { why: 'Daytime solar generation keeps the valley below its peak limit.',
              effects: { treasury: 0.03, energyWater: 0.5, jobs: 0.2 } }
          : { why: 'Without local solar power, the valley must pay for backup capacity.',
              effects: { treasury: f.dcApproved ? -0.32 : -0.18, energyWater: 0.2, wealthSpread: -0.3 } };
      },
      who: 'dale', headline: 'Dale got a notice from the power company about the cost of charging at rush hour.',
      options: [
        { id: 'retrofit', label: 'Insulate homes', cost: 1.2, change: { treasury: 0.1, wealthSpread: 0.6, jobs: 0.6 },
          detail: 'Hire local crews to cut heating and cooling bills.',
          headline: 'Dale helped a crew seal drafty windows on the block.' },
        { id: 'stagger', label: 'Stagger factory shifts', cost: 0, change: { treasury: 0.14, mood: -0.6 },
          detail: 'Reduce peak demand by moving more work into the night.',
          headline: 'Dale set an alarm for the first overnight shift at the depot.' },
      ],
    },
    title: 'Congress backs clean power', short: 'Federal energy grants',
    story: 'A new federal law pays towns for clean electricity they generate locally. The first round of funding is limited.',
    related: ['solar_microgrid', 'regional_grid_export', 'agrivoltaics_meadow', 'geothermal_archive_vault'],
    local(f) {
      const eligible = f.solarCoop || f.agrivoltaics || f.microHydroCompute || f.geothermalVault;
      return eligible
        ? { why: 'Locally owned generation qualifies the valley for the full production credit.',
            effects: { treasury: 0.32, energyWater: 0.55, jobs: 0.55 } }
        : { why: 'Without a local clean power project, the valley qualifies only for planning funds.',
            effects: { treasury: 0.08, energyWater: 0.15, jobs: 0.2 } };
    },
    who: 'dale', headline: 'Dale saw a line of contractors outside town hall asking about the new power grants.',
    options: [
      { id: 'match', label: 'Match rooftop grants', cost: 1.7, change: { energyWater: 0.65, wealthSpread: 0.55 },
        detail: 'Help households cut their power bills with solar panels.',
        headline: 'Dale helped a neighbor measure the roof for a row of solar panels.' },
      { id: 'contract', label: 'Invite a national installer', cost: 0, change: { energyWater: 1.05, jobs: -0.35 },
        detail: 'Get panels up quickly with crews from out of town.',
        headline: 'Dale watched the installation crews drive home across the county line.' },
    ],
  },
};
