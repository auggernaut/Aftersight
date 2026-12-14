const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright-core');

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const OUT_DIR = process.env.OUT ? path.resolve(process.cwd(), process.env.OUT) : path.resolve(__dirname, '..', 'shots');
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const THRIVING_PICKS = {
  keystone_arrival: 'demand_terms',
  keystone_counter: 'big_equity_waiver',
  tax_waiver_squeeze: 'bridge_notes',
  bond_crunch: 'raise_local_tax',
  coop_compute_fund: 'full_coop',
  school_ai_tutors: 'open_local_tutors',
  robot_crews_construction: 'worker_robot_coop',
  union_strike: 'transition_fund',
  farmers_river_water: 'split_drip',
  displaced_worker_clinic: 'makers_guild',
  solar_microgrid: 'solar_coop',
  ai_therapy_clinic: 'hybrid_clinic',
  coop_growing_pains: 'hire_pro_managers',
  main_street_vacancies: 'coop_market',
  dividend_debate: 'split_kids_trust',
  agri_robotics_coop: 'finance_agri_coop',
  civic_assembly_hall: 'neighbor_robot_build',
  land_trust_housing: 'create_land_trust',
  night_hum_complaints: 'enforce_noise_cap',
  keystone_expansion: 'conditional_expansion',
  open_model_breakthrough: 'release_commons',
  regional_grid_blackout: 'shed_industrial',
  automation_wave_2030: 'short_week_equity',
  valley_charter_future: 'commons_charter',
  contractor_petition: 'public_retrofit_bond',
  rival_campus_offer: 'meridian_clean_equity',
  ridge_health_fallout: 'mandate_retrofit',
  keystone_civic_takeover: 'municipal_fiber',
  valley_transit_bots: 'coop_shuttles',
  elder_care_bots: 'assisted_bot_coop',
  local_gazette_ai: 'reader_newsroom',
  valley_ai_assistant: 'private_valley_agent',
  dividend_residency: 'civic_hours_vest',
  teen_ai_companions: 'afterschool_guilds',
  regional_grid_export: 'cost_solidarity',
  civic_ai_oversight: 'open_permit_tools',
  abundance_arts_commons: 'arts_conservatory',
  meridian_phase_two: 'meridian_solar_expand',
  local_microfactory: 'coop_microfactory',
  waste_heat_greenhouses: 'district_heat_coop',
  open_clinic_diagnostics: 'local_open_screening',
  fire_drone_watch: 'town_fire_bots',
  apprentice_bot_hours: 'paid_youth_guild',
  robot_bakery_row: 'worker_owned_cafes',
  data_co_op_royalties: 'charter_data_coop',
  night_delivery_curfew: 'widen_shaded_walks',
  coop_dividend_dip: 'smooth_and_diversify',
  soil_carbon_river_ai: 'open_watershed_sensors',
  music_theater_commons: 'human_stage_theater',
  intertown_compute_pact: 'valley_mutual_pact',
  clinic_longevity_lab: 'sliding_scale_care_coop',
  shared_bot_library: 'bot_lending_shed',
  agrivoltaics_meadow: 'fund_agrivoltaics',
  forest_school_ai: 'outdoor_craft_school',
  climate_micro_cluster: 'cluster_closed_solar',
  electric_river_barges: 'coop_river_barges',
  community_dining_halls: 'fund_supper_halls',
  compounding_pharmacy_coop: 'back_pharmacy_coop',
  keystone_fellowship: 'negotiate_local_service',
  dark_sky_curfew: 'dark_sky_ordinance',
  ai_neighbor_mediation: 'ai_prep_neighbor_panel',
  stormwater_smart_weirs: 'sponge_gardens_sensors',
  coop_hardware_refresh: 'modular_repair_upgrade',
  coop_volunteer_burnout: 'civic_sabbaticals',
  newcomer_boom_tension: 'seed_upriver_towns',
  human_craft_festival_rule: 'dual_craft_categories',
  post_work_quiet_drift: 'civic_mentors_guilds',
  pulse_youth_robotics: 'host_fair',
  pulse_river_cleanup: 'restore_wetlands',
  pulse_small_biz_grant: 'fund_microgrants',
  pulse_housing_repair: 'barn_raising',
  pulse_harvest_festival: 'street_festival',
  pulse_grid_upgrade: 'canopy_batteries',
  pulse_tool_library: 'sponsor_repair_cafe',
  pulse_orchard_commons: 'plant_edible_walks',
};

const DECLINING_PICKS = {
  keystone_arrival: 'accept_as_is',
  coop_compute_fund: 'decline_coop',
  school_ai_tutors: 'accept_helix',
  robot_crews_construction: 'corp_robot_leases',
  union_strike: 'clear_road',
  farmers_river_water: 'prioritize_industry',
  displaced_worker_clinic: 'let_market',
  solar_microgrid: 'gas_lock',
  ai_therapy_clinic: 'ai_kiosks',
  main_street_vacancies: 'luxury_condos',
  dividend_debate: 'cut_land_tax',
  agri_robotics_coop: 'invite_agritech',
  civic_assembly_hall: 'sell_storage',
  land_trust_housing: 'freeze_permits',
  night_hum_complaints: 'offer_buyouts',
  keystone_expansion: 'rubber_stamp',
  regional_grid_blackout: 'diesel_generators',
  automation_wave_2030: 'deregulate_wages',
  valley_charter_future: 'enterprise_zone',
  contractor_petition: 'hold_budget',
  rival_campus_offer: 'meridian_river_gas',
  ridge_health_fallout: 'pr_air_study',
  keystone_civic_takeover: 'hand_over_poles',
  valley_transit_bots: 'corp_robotaxis',
  elder_care_bots: 'corp_care_sub',
  local_gazette_ai: 'sell_ai_feed',
  valley_ai_assistant: 'commercial_superapps',
  dividend_residency: 'five_year_vest',
  teen_ai_companions: 'hands_off_screens',
  regional_grid_export: 'market_export',
  civic_ai_oversight: 'deploy_drones',
  abundance_arts_commons: 'keep_reserves',
  meridian_phase_two: 'meridian_grid_cash',
  local_microfactory: 'lights_out_plant',
  waste_heat_greenhouses: 'private_grower_pipe',
  open_clinic_diagnostics: 'pharma_ai_trial',
  fire_drone_watch: 'insurer_roof_drones',
  apprentice_bot_hours: 'corp_cert_track',
  robot_bakery_row: 'hands_off_kitchens',
  data_co_op_royalties: 'open_free_scrape',
  night_delivery_curfew: 'fleet_priority_curbs',
  coop_dividend_dip: 'borrow_flat_dividend',
  soil_carbon_river_ai: 'sell_agritech_data',
  music_theater_commons: 'touring_hologram_venue',
  intertown_compute_pact: 'keep_coop_local_only',
  clinic_longevity_lab: 'private_river_spa',
  shared_bot_library: 'app_bot_rentals',
  agrivoltaics_meadow: 'lease_utility_panels',
  forest_school_ai: 'shorter_school_day',
  climate_micro_cluster: 'cluster_river_grid',
  electric_river_barges: 'private_freight_pier',
  community_dining_halls: 'let_diners_lead',
  compounding_pharmacy_coop: 'wait_federal_rules',
  keystone_fellowship: 'accept_fellowships',
  dark_sky_curfew: 'bright_24h_streets',
  ai_neighbor_mediation: 'commercial_claims_app',
  stormwater_smart_weirs: 'concrete_floodwall',
  coop_hardware_refresh: 'rent_keystone_blades',
  coop_volunteer_burnout: 'slim_town_programs',
  newcomer_boom_tension: 'draw_growth_ring',
  human_craft_festival_rule: 'open_unlimited_fair',
  post_work_quiet_drift: 'let_people_wander',
  pulse_youth_robotics: 'corp_sponsor',
  pulse_river_cleanup: 'defer_audit',
  pulse_small_biz_grant: 'invite_chains',
  pulse_housing_repair: 'auction_lots',
  pulse_harvest_festival: 'expo_booths',
  pulse_grid_upgrade: 'patch_transformers',
  pulse_tool_library: 'let_appliances_turn',
  pulse_orchard_commons: 'keep_mowed_turf',
};

async function playYears(page, picks, targetMonths = 54, { onAfterChoice } = {}) {
  let answered = 0;
  for (let safety = 0; safety < 65; safety++) {
    const snap = await page.evaluate(() => {
      window.__AS.fastForward(4);
      return window.__AS.snapshot();
    });
    if (snap.activeCardId) {
      const cardId = snap.activeCardId;
      const wanted = picks[cardId];
      const selector = wanted
        ? `.choice-btn[data-option="${wanted}"]`
        : '.choice-btn';
      await page.waitForSelector(selector, { state: 'visible', timeout: 3000 });
      await page.locator(selector).first().click();
      answered++;
      if (onAfterChoice) {
        const afterSnap = await page.evaluate(() => window.__AS.snapshot());
        await onAfterChoice(cardId, afterSnap);
      }
    }
    const after = await page.evaluate(() => window.__AS.snapshot());
    if (after.month >= targetMonths && !after.activeCardId) break;
  }
  return answered;
}

async function saveShot(page, name) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const localPath = path.join(OUT_DIR, name);
  await page.screenshot({ path: localPath });
  if (fs.existsSync(ARTIFACT_DIR)) {
    fs.copyFileSync(localPath, path.join(ARTIFACT_DIR, name));
  }
  return localPath;
}

async function run() {
  assert(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'dist/index.html missing — run npm run build first');
  const { server, url } = await startStaticServer(DIST_DIR);
  const errors = [];

  const browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    // --- 1. DESKTOP PLAYTEST (1280x800) ---
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktopCtx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('#titleScreen', { state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await saveShot(page, 'v2-title.png');
    await page.click('#btnStart');
    await page.waitForSelector('#hud', { state: 'visible' });
    await page.evaluate(() => {
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(300);

    const startSnap = await page.evaluate(() => window.__AS.snapshot());
    console.log('Early town snapshot:', {
      date: startSnap.date,
      pop: startSnap.population,
      treasury: startSnap.treasury,
      roadStage: startSnap.roadStage,
      summary: startSnap.summary,
    });
    assert.strictEqual(startSnap.treasury, 12, 'Town should start with $12M treasury');
    const startFundsText = await page.locator('#fundsVal').innerText();
    assert.strictEqual(startFundsText, '$12M', 'HUD should display starting $12M treasury');

    // Save BEFORE screenshot (early compact valley town in Mar 2026)
    const earlyShot = await saveShot(page, 'v2-evolve-early.png');
    console.log('Saved early town shot:', earlyShot);

    // The camera must return to the same framing without advancing the town.
    const zoom = () => page.evaluate(() => window.__AS.renderer.zoom);
    const fitted = await zoom();
    await page.click('#zoomIn');
    assert((await zoom()) > fitted, 'Zoom in should enlarge the town');
    await page.click('#zoomOut');
    assert(Math.abs((await zoom()) - fitted) < 0.001, 'Zoom out should undo a zoom step');
    await page.click('#zoomIn');
    await page.click('#fitView');
    assert.strictEqual(await zoom(), fitted, 'Fit should restore the initial framing');

    // Verify building tap inspector works
    await page.mouse.click(640, 400);
    await page.waitForSelector('#lotTip:not(.hidden)', { timeout: 2000 });
    const tipText = await page.locator('#lotTip').innerText();
    assert(tipText.length > 3, 'Expected building inspector tooltip text');

    // Track construction phases, highlight pulses, and co-op fiscal tension cards
    let sawConstruction = false;
    let sawHighlightPulse = false;
    let savedConstructionShot = false;
    let sawTaxWaiverSqueeze = false;
    let sawBondCrunch = false;
    let sawCoopGrowingPains = false;
    let minTreasurySeen = startSnap.treasury;

    const thrivingDecisions = await playYears(page, THRIVING_PICKS, 54, {
      onAfterChoice: async (cardId, s) => {
        if (s.summary.underConstruction > 0) sawConstruction = true;
        if (s.activePulses > 0) sawHighlightPulse = true;
        if (cardId === 'tax_waiver_squeeze') sawTaxWaiverSqueeze = true;
        if (cardId === 'bond_crunch') sawBondCrunch = true;
        if (cardId === 'coop_growing_pains') sawCoopGrowingPains = true;
        if (s.treasury < minTreasurySeen) minTreasurySeen = s.treasury;
        if (!savedConstructionShot && s.summary.underConstruction >= 3 && s.activePulses > 0 && s.month >= 14) {
          savedConstructionShot = true;
          await page.waitForTimeout(350);
          const midShot = await saveShot(page, 'v2-evolve-construction.png');
          console.log('Saved mid-construction + pulse shot:', midShot);
        }
      },
    });

    // Advance 3 calm months with no pending card so final constructions complete cleanly
    await page.evaluate(() => {
      window.__AS.engine.state.nextCardMonth = window.__AS.engine.state.month + 10;
      window.__AS.fastForward(4);
    });

    const thrivingSnap = await page.evaluate(() => window.__AS.snapshot());
    console.log('Thriving town snapshot:', {
      date: thrivingSnap.date,
      decisions: thrivingDecisions,
      pop: thrivingSnap.population,
      milestone: thrivingSnap.milestone,
      roadStage: thrivingSnap.roadStage,
      vitality: thrivingSnap.vitality,
      summary: thrivingSnap.summary,
    });

    assert(thrivingDecisions >= 12, `Expected >=12 decisions, got ${thrivingDecisions}`);
    assert(sawConstruction, 'Answering cards & growing town must trigger visible construction phases');
    assert(sawHighlightPulse, 'Answering cards must trigger highlight pulses on changed spots');
    assert(sawTaxWaiverSqueeze, 'Big equity tax waiver should trigger early budget squeeze card');
    assert(sawBondCrunch, 'Spending aggressively on co-ops before equity vests should trigger municipal bond crunch');
    assert(sawCoopGrowingPains, 'High local ownership should trigger co-op governance tension card');
    assert(minTreasurySeen < 0, `Aggressive co-op spending should dip treasury into deficit, min seen: ${minTreasurySeen}`);
    assert(thrivingSnap.roadStage >= 2, `Expected roads to expand to stage >= 2, got ${thrivingSnap.roadStage}`);
    assert(
      thrivingSnap.summary.roadsCount > startSnap.summary.roadsCount + 15,
      `Expected many new roads paved (${startSnap.summary.roadsCount} -> ${thrivingSnap.summary.roadsCount})`
    );
    assert(
      thrivingSnap.summary.activeBuildings > startSnap.summary.activeBuildings + 20,
      `Expected >=20 net new buildings (${startSnap.summary.activeBuildings} -> ${thrivingSnap.summary.activeBuildings})`
    );
    assert(
      thrivingSnap.summary.plattedNewLots >= 20,
      `Expected >=20 newly platted lots filled, got ${thrivingSnap.summary.plattedNewLots}`
    );
    assert(
      thrivingSnap.summary.landmarksBuilt >= 7,
      `Expected >=7 distinct choice landmarks built, got ${thrivingSnap.summary.landmarksBuilt}`
    );
    assert(thrivingSnap.population > startSnap.population + 3000, 'Thriving town should grow substantially');
    assert(thrivingSnap.milestone >= 2, `Expected milestone >= 2, got ${thrivingSnap.milestone}`);
    assert(thrivingSnap.summary.solarRoofs > 10, 'Thriving town should show solar roofs');
    assert(thrivingSnap.summary.housesBoarded === 0, 'Thriving town should have no boarded homes');

    // Verify priority-weighted draw surfaces mid-tier civic cards (no priority starvation)
    const deckDiversity = await page.evaluate(() => {
      const seen = Object.keys(window.__AS.engine.state.seenCards);
      return { seenCount: seen.length, seen };
    });
    assert(deckDiversity.seenCount >= 14, `Expected >=14 distinct cards seen, got ${deckDiversity.seenCount}`);

    // Verify newly constructed homes & shops get real names instead of stale "Platted Valley Lot" labels
    const staleBuiltLabels = await page.evaluate(() =>
      window.__AS.engine.town.tiles.filter(
        (t) => t.lot && t.lot.level > 0 && /Platted|Open Main St/.test(t.lot.label)
      ).length
    );
    assert.strictEqual(staleBuiltLabels, 0, `Built lots should not keep empty-lot labels, found ${staleBuiltLabels}`);

    // Verify permanent milestone never flips back
    const permanentCheck = await page.evaluate(() => {
      const before = window.__AS.engine.state.highestMilestone;
      window.__AS.engine.state.forces.mood = 25;
      window.__AS.engine.state.population = 9000;
      window.__AS.engine.checkMilestones();
      const after = window.__AS.engine.state.highestMilestone;
      return { before, after };
    });
    assert.strictEqual(permanentCheck.after, permanentCheck.before, 'Town milestone must never flip back');

    // Verify different seeds produce varied card sequences (real replayability)
    const replayDiff = await page.evaluate(() => {
      const runSeed = (seed) => {
        window.__AS.startNew(seed);
        const ids = [];
        for (let i = 0; i < 16; i++) {
          window.__AS.fastForward(4);
          const c = window.__AS.activeCard();
          if (c) {
            ids.push(c.id);
            window.__AS.choose(c.options[0].id);
          }
        }
        return ids;
      };
      const a = runSeed(202603);
      const b = runSeed(774129);
      const diffs = a.filter((id, i) => b[i] !== id).length;
      return { a: a.slice(0, 8), b: b.slice(0, 8), diffs };
    });
    assert(replayDiff.diffs >= 3, `Different seeds should yield varied card orders, got only ${replayDiff.diffs} diffs`);

    // Verify decision consequences render visibly without landmark slot collisions (coop & corporate)
    const visualConseq = await page.evaluate(() => {
      window.__AS.startNew(202603);
      const eng = window.__AS.engine;
      // Co-op abundance features coexist across split depot/school/clinic/riverfront slots
      Object.assign(eng.state.flags, {
        dcApproved: true,
        keystoneOnRidge: true,
        dcClosedLoop: true,
        dcSolarPowered: true,
        equityDeal: true,
        noiseCapped: true,
        robotCrewsCoop: true,
        microfactoryCoop: true,
        youthGuilds: true,
        hybridClinic: true,
        preventiveCareFree: true,
        humanTheater: true,
        muniFiber: true,
        commonsCharter: true,
        agrivoltaics: true,
        darkSky: true,
      });
      eng.advanceOneMonth();
      const depot0 = eng.town.get(6, 13).lot.archetype;
      const depot1 = eng.town.get(7, 13).lot.archetype;
      const school1 = eng.town.get(10, 9).lot.archetype;
      const clinic0 = eng.town.get(9, 10).lot.archetype;
      const clinic1 = eng.town.get(10, 10).lot.archetype;
      const riverEast = eng.town.get(15, 6).lot.archetype;
      const ridgeBerm = Boolean(eng.town.get(1, 2).lot.noiseCapped);
      const roadFiber = eng.town.get(8, 8).statusText || '';
      const agrivoltaicFarms = eng.town.tiles.filter((t) => t.lot && t.lot.agrivoltaics).length;

      // Trigger a world-level sky/street card directly to confirm pulse + drone spawning
      window.__AS.renderer.pulses = [];
      eng.state.activeCardId = 'fire_drone_watch';
      eng.chooseOption('town_fire_bots');
      const fireDrones = eng.agents.drones.filter((d) => d.kind === 'fire_scout').length;
      const firePulses = window.__AS.renderer.pulses.length;

      // Corporate path visuals: surveillance drones, insurer drones, sensor poles, hologram arena & lights-out factory
      window.__AS.startNew(202603);
      Object.assign(eng.state.flags, {
        robotCrewsCorp: true,
        lightsOutFactory: true,
        surveillanceDrones: true,
        insurerDrones: true,
        corpStreets: true,
        hologramVenue: true,
      });
      eng.advanceOneMonth();
      const corpDepot0 = eng.town.get(6, 13).lot.archetype;
      const corpDepot1 = eng.town.get(7, 13).lot.archetype;
      const corpRiver = eng.town.get(15, 6).lot.archetype;
      const corpRoad = eng.town.get(8, 8).statusText || '';
      const patrolDrones = eng.agents.drones.filter((d) => d.kind === 'patrol').length;
      const insurerDrones = eng.agents.drones.filter((d) => d.kind === 'insurer').length;

      return {
        depot0, depot1, school1, clinic0, clinic1, riverEast, ridgeBerm, roadFiber, agrivoltaicFarms,
        fireDrones, firePulses,
        corpDepot0, corpDepot1, corpRiver, corpRoad, patrolDrones, insurerDrones,
      };
    });
    assert.strictEqual(visualConseq.depot0, 'robot_coop', 'Slot 0 of Mill St. depot should show Robot Co-op');
    assert.strictEqual(visualConseq.depot1, 'makers_guild', 'Slot 1 of Mill St. depot should show Makers/Microfactory alongside Robot Co-op');
    assert.strictEqual(visualConseq.school1, 'youth_guild', 'Youth Guilds should appear on school slot 1');
    assert.strictEqual(visualConseq.clinic0, 'hybrid_clinic', 'Hybrid Clinic should appear on clinic slot 0');
    assert.strictEqual(visualConseq.clinic1, 'care_pavilion', 'Preventive Care Pavilion should appear on clinic slot 1');
    assert.strictEqual(visualConseq.riverEast, 'music_theater', 'Human-Stage Theater should appear on east riverbank');
    assert.strictEqual(visualConseq.ridgeBerm, true, 'Noise cap should enable acoustic berm on Cedar Ridge');
    assert(visualConseq.roadFiber.includes('fiber'), `Municipal fiber should update street status, got: ${visualConseq.roadFiber}`);
    assert(visualConseq.roadFiber.includes('Dark-sky'), `Dark-sky lamps should update street status, got: ${visualConseq.roadFiber}`);
    assert(visualConseq.agrivoltaicFarms >= 5, `Agrivoltaics should shade multiple farm lots, got ${visualConseq.agrivoltaicFarms}`);
    assert(visualConseq.fireDrones >= 2, `Expected >=2 fire-scout drones, got ${visualConseq.fireDrones}`);
    assert(visualConseq.firePulses >= 1, 'Choosing fire-scout drones should pulse Cedar Ridge');
    assert.strictEqual(visualConseq.corpDepot0, 'robot_corp', 'Corporate Robot Yard should appear on depot slot 0');
    assert.strictEqual(visualConseq.corpDepot1, 'lights_out_factory', 'Lights-Out Factory should appear on depot slot 1');
    assert.strictEqual(visualConseq.corpRiver, 'hologram_arena', 'Hologram Arena should appear on east riverbank');
    assert(visualConseq.corpRoad.includes('Corporate-managed'), `Corp streets should update street status, got: ${visualConseq.corpRoad}`);
    assert(visualConseq.patrolDrones >= 3 && visualConseq.insurerDrones >= 2, 'Corporate drones should fly over town');

    // Re-run thriving cleanly so screenshot reflects true thriving state with settled camera
    await page.evaluate(() => window.__AS.startNew(202603));
    await page.evaluate(() => window.__AS.setDaylight(true));
    await playYears(page, THRIVING_PICKS, 54);
    await page.evaluate(() => {
      window.__AS.engine.state.nextCardMonth = window.__AS.engine.state.month + 10;
      window.__AS.fastForward(4);
      document.getElementById('toastStack').innerHTML = '';
      document.getElementById('lotTip').classList.add('hidden');
      window.__AS.renderer.selectedTile = null;
      window.__AS.renderer.pulses = [];
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(350);
    const thrivingShot = await saveShot(page, 'v2-evolve-thriving.png');
    console.log('Saved thriving town shot:', thrivingShot);

    // Verify autosave & Continue on reload
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#btnContinue:not(.hidden)', { timeout: 2500 });
    await page.click('#btnContinue');
    const reloadedSnap = await page.evaluate(() => window.__AS.snapshot());
    assert(reloadedSnap.month >= 50, `Expected reloaded save month >= 50, got ${reloadedSnap.month}`);

    // Play 4.5+ years on Declining path
    await page.evaluate(() => window.__AS.startNew(202603));
    await page.evaluate(() => window.__AS.setDaylight(true));
    const decliningDecisions = await playYears(page, DECLINING_PICKS, 54);
    await page.evaluate(() => {
      window.__AS.engine.state.nextCardMonth = window.__AS.engine.state.month + 10;
      window.__AS.fastForward(4);
    });
    const decliningSnap = await page.evaluate(() => window.__AS.snapshot());
    console.log('Declining town snapshot:', {
      date: decliningSnap.date,
      decisions: decliningDecisions,
      pop: decliningSnap.population,
      milestone: decliningSnap.milestone,
      roadStage: decliningSnap.roadStage,
      vitality: decliningSnap.vitality,
      summary: decliningSnap.summary,
    });

    assert(decliningDecisions >= 12, `Expected >=12 decisions on declining path, got ${decliningDecisions}`);
    assert(decliningSnap.vitality < 35, `Expected low vitality on declining path, got ${decliningSnap.vitality}`);
    assert(decliningSnap.treasury >= 40, `Corporate extraction path should end rich-and-empty (treasury >= 40), got ${decliningSnap.treasury}`);
    assert(decliningSnap.population < startSnap.population - 1000, 'Declining town should lose population');
    assert(decliningSnap.summary.housesBoarded >= 10, `Expected many boarded/empty homes, got ${decliningSnap.summary.housesBoarded}`);
    assert(decliningSnap.summary.demolishedOrEmpty >= 5, `Expected demolished shells & overgrown lots, got ${decliningSnap.summary.demolishedOrEmpty}`);
    assert(decliningSnap.summary.landmarksBuilt >= 4, `Expected corporate/declining landmarks built, got ${decliningSnap.summary.landmarksBuilt}`);
    assert(decliningSnap.milestone === 0, 'Declining town should not earn city milestones');

    await page.evaluate(() => {
      document.getElementById('toastStack').innerHTML = '';
      document.getElementById('lotTip').classList.add('hidden');
      window.__AS.renderer.selectedTile = null;
      window.__AS.renderer.pulses = [];
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(400);
    const decliningShot = await saveShot(page, 'v2-evolve-declining.png');
    console.log('Saved declining town shot:', decliningShot);

    await desktopCtx.close();

    // --- 2. PHONE PORTRAIT PLAYTEST (390x664) ---
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (m) => {
      if (m.type() === 'error') errors.push(`mobile console.error: ${m.text()}`);
    });
    mPage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));

    await mPage.goto(url, { waitUntil: 'networkidle' });
    await saveShot(mPage, 'v2-mobile-title.png');
    await mPage.click('#btnStart');
    await mPage.evaluate(() => window.__AS.setDaylight(true));

    await mPage.evaluate(() => window.__AS.fastForward(2));
    await mPage.waitForSelector('.decision-card', { state: 'visible', timeout: 3000 });
    await mPage.waitForTimeout(550);
    await saveShot(mPage, 'v2-mobile-card.png');

    const layout = await mPage.evaluate(() => {
      const hud = document.getElementById('hud').getBoundingClientRect();
      const pulse = document.getElementById('pulseStrip').getBoundingClientRect();
      const card = document.querySelector('.decision-card').getBoundingClientRect();
      const costBadges = document.querySelectorAll('.choice-cost').length;
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        hudWidth: hud.width,
        hudBottom: hud.bottom,
        pulseWidth: pulse.width,
        pulseRight: pulse.right,
        cardTop: card.top,
        cardBottom: card.bottom,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        costBadges,
      };
    });
    console.log('Mobile layout check:', layout);
    assert(!layout.overflowX, 'Mobile layout should have zero horizontal overflow');
    assert(layout.pulseRight <= layout.viewportW, 'Pulse strip with Funds readout must fit within phone width');
    assert(layout.costBadges >= 1, 'Decision card should show treasury cost/gain pills');
    assert(layout.cardTop > layout.hudBottom + 140, 'Upper half of phone screen should stay open for the town');
    assert(layout.cardBottom <= layout.viewportH + 2, 'Decision card should fit inside phone viewport');

    // Verify all 75+ cards fit cleanly on a 390x664 phone without vertical overflow
    const allCardIds = Object.keys(THRIVING_PICKS);
    assert(allCardIds.length >= 75, `Expected >=75 cards in deck, got ${allCardIds.length}`);
    const mobileCardAudit = await mPage.evaluate((ids) => {
      const eng = window.__AS.engine;
      const savedActive = eng.state.activeCardId;
      const overflows = [];
      let checked = 0;
      for (const id of ids) {
        eng.state.activeCardId = id;
        const c = eng.getActiveCard();
        if (!c) continue;
        checked++;
        eng.onCardOpen(c, eng.state);
        const el = document.querySelector('.decision-card');
        if (el && el.scrollHeight > el.clientHeight + 4) {
          overflows.push({ id, overflow: Math.round(el.scrollHeight - el.clientHeight) });
        }
      }
      eng.state.activeCardId = savedActive;
      if (savedActive && eng.getActiveCard()) {
        eng.onCardOpen(eng.getActiveCard(), eng.state);
      }
      return { checked, overflows };
    }, allCardIds);
    assert(mobileCardAudit.checked >= 75, `Expected >=75 valid cards rendered on phone, got ${mobileCardAudit.checked}`);
    assert.strictEqual(
      mobileCardAudit.overflows.length,
      0,
      `Some cards overflowed on 390x664 phone: ${JSON.stringify(mobileCardAudit.overflows)}`
    );

    const mStartBuildings = await mPage.evaluate(() => window.__AS.snapshot().summary.activeBuildings);
    await playYears(mPage, THRIVING_PICKS, 42);
    await mPage.evaluate(() => {
      window.__AS.engine.state.nextCardMonth = window.__AS.engine.state.month + 10;
      window.__AS.fastForward(3);
    });
    const mobileThriving = await mPage.evaluate(() => window.__AS.snapshot());
    assert(mobileThriving.population > 14000, 'Mobile playtest should grow town');
    assert(
      mobileThriving.summary.activeBuildings > mStartBuildings + 15,
      `Mobile playtest should visibly add buildings (${mStartBuildings} -> ${mobileThriving.summary.activeBuildings})`
    );

    await mPage.evaluate(() => {
      document.getElementById('toastStack').innerHTML = '';
      window.__AS.renderer.pulses = [];
      window.__AS.renderer.resetCamera();
    });
    await mPage.waitForTimeout(300);
    const mobileShot = await saveShot(mPage, 'v2-evolve-mobile.png');
    console.log('Saved mobile thriving shot:', mobileShot);

    await mobileCtx.close();

    assert.strictEqual(errors.length, 0, `Console/page errors detected:\n${errors.join('\n')}`);
    console.log('ALL V2 EVOLUTION E2E CHECKS PASSED WITH 0 ERRORS.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
