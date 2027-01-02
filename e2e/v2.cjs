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
  '.mp3': 'audio/mpeg',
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

async function reloadTitle(page) {
  await page.reload({ waitUntil: 'networkidle' });
  // Network idle can precede shader compilation on software WebGL. Verify
  // the first rendered frame separately from the Continue and HUD checks.
  await page.waitForFunction(() => window.__AS?.renderStats().drawCalls > 0, null, { timeout: 10000 });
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
  tax_waiver_squeeze: 'freight_impact_fee',
  bond_crunch: 'raise_local_tax',
  coop_compute_fund: 'full_coop',
  school_ai_tutors: 'open_local_tutors',
  robot_crews_construction: 'worker_robot_coop',
  union_strike: 'transition_fund',
  farmers_river_water: 'protect_farms',
  displaced_worker_clinic: 'makers_guild',
  solar_microgrid: 'solar_coop',
  ai_therapy_clinic: 'hybrid_clinic',
  coop_growing_pains: 'hire_pro_managers',
  main_street_vacancies: 'tax_bots',
  dividend_debate: 'split_kids_trust',
  agri_robotics_coop: 'finance_agri_coop',
  civic_assembly_hall: 'neighbor_robot_build',
  land_trust_housing: 'create_land_trust',
  night_hum_complaints: 'enforce_noise_cap',
  keystone_expansion: 'conditional_expansion',
  open_model_breakthrough: 'license_fund',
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
  valley_ai_assistant: 'opt_in_library_desks',
  dividend_residency: 'civic_hours_vest',
  teen_ai_companions: 'afterschool_guilds',
  regional_grid_export: 'market_export',
  civic_ai_oversight: 'open_permit_tools',
  abundance_arts_commons: 'arts_conservatory',
  meridian_phase_two: 'meridian_solar_expand',
  local_microfactory: 'coop_microfactory',
  waste_heat_greenhouses: 'district_heat_coop',
  open_clinic_diagnostics: 'local_open_screening',
  fire_drone_watch: 'volunteer_fire_burns',
  apprentice_bot_hours: 'paid_youth_guild',
  robot_bakery_row: 'craft_window_seal',
  data_co_op_royalties: 'charter_data_coop',
  night_delivery_curfew: 'widen_shaded_walks',
  coop_dividend_dip: 'float_transparent_check',
  soil_carbon_river_ai: 'open_watershed_sensors',
  music_theater_commons: 'square_lawn_nights',
  intertown_compute_pact: 'wholesale_hosting_deal',
  clinic_longevity_lab: 'sliding_scale_care_coop',
  shared_bot_library: 'bot_lending_shed',
  agrivoltaics_meadow: 'fund_agrivoltaics',
  forest_school_ai: 'outdoor_craft_school',
  climate_micro_cluster: 'cluster_closed_solar',
  electric_river_barges: 'coop_river_barges',
  community_dining_halls: 'fund_supper_halls',
  compounding_pharmacy_coop: 'partner_regional_hospital',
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
  pulse_harvest_festival: 'small_farmers_market',
  pulse_grid_upgrade: 'canopy_batteries',
  pulse_tool_library: 'sponsor_repair_cafe',
  pulse_orchard_commons: 'plant_edible_walks',
  fu_ridge_wells: 'mandate_ridge_loop',
  fu_ridge_grid_peak: 'throttle_ridge_peaks',
  fu_coop_rack_crunch: 'cap_local_queue',
  fu_solar_hail_storage: 'curtail_noon_solar',
  fu_robot_coop_bid: 'stay_local_crews',
  fu_school_ai_audit: 'hire_curriculum_coaches',
  fu_farm_runoff_check: 'rotate_water_turns',
  fu_clinic_waitlist: 'fund_evening_shift',
  fu_main_st_rent: 'cap_commercial_hikes',
  fu_agri_cold_storage: 'donate_surplus_local',
  fu_hall_winter_bills: 'charge_outside_tickets',
  fu_housing_sewer_tie: 'replace_sewer_main',
  fu_microfactory_safety: 'cap_workshop_hours',
  fu_transit_curb_jam: 'stagger_pickup_times',
  fu_makers_tool_wear: 'rotate_guild_cohorts',
  fu_pharmacy_audit: 'narrow_formulary',
  river_hydro_compute: 'weir_hydro_closed',
  automated_dentist_van: 'coop_mobile_clinic',
  company_town_bundle: 'require_mixed_village',
  self_repair_tractor_law: 'valley_right_to_repair',
  ai_music_copyright_cafe: 'hybrid_front_back',
  elder_youth_house_swap: 'fund_home_share_coop',
  three_day_school_week: 'mentor_fridays',
  valley_biotech_foundry: 'bio_geothermal_closed',
  fu_bio_patents: 'open_seed_commons',
  coop_inheritance_rule: 'residency_tied_shares',
  robot_wilderness_trail: 'rewild_with_neighbors',
  ai_hospice_companions: 'care_bots_plus_visitors',
  regional_rail_pod_link: 'valley_rail_coop',
  fu_rail_commuter_surge: 'resident_priority_deeds',
  seasonal_battery_dome: 'town_iron_air_bank',
  post_labor_craft_guild: 'open_craft_commons',
  ai_civic_memory_library: 'valley_memory_vault',
  next_generation_summit: 'young_builders_endowment',
  weatherization_bot_blitz: 'coop_weatherize_bond',
  car_free_main_street: 'weekend_walking_plaza',
  fu_main_st_plaza_crowd: 'dawn_cargo_bots',
  agrivoltaic_edge_barn: 'barn_closed_solar_coop',
  adult_night_academy: 'paid_evening_guild',
  valley_childcare_commons: 'fund_childcare_commons',
  ridge_heat_bathhouse: 'build_cedar_bathhouse',
  participatory_ai_budget: 'open_budget_salons',
  living_river_salmon_run: 'restore_fish_ladder',
  fu_river_angler_boom: 'visitor_steward_pass',
  bot_home_kit_coop: 'coop_timber_kit_yard',
  neighbor_town_compute_aid: 'at_cost_valley_intertie',
  geothermal_archive_vault: 'vault_geothermal_closed',
  ridge_community_observatory: 'build_ridge_observatory',
  sabbatical_year_commons: 'launch_civic_sabbaticals',
  fu_sabbatical_harvest: 'stagger_sabbatical_rotations',
  sister_valley_exchange: 'open_sister_valley_hub',
  valley_second_century_trust: 'enact_century_trust',
  valley_seed_vault_ai: 'build_open_seed_vault',
  fu_seed_vault_blight: 'publish_open_blight_lines',
  autonomous_ambulance_drones: 'town_medic_drone_bay',
  open_home_energy_bots: 'coop_virtual_power_plant',
  river_cooling_microgrid_offer: 'hub_closed_solar_equity',
  ai_tutor_parent_split: 'screen_free_mornings_ai_lab',
  cooperative_legal_aid_ai: 'fund_local_legal_clinic',
  abandoned_mall_robotics_commons: 'open_strip_craft_commons',
  fu_craft_commons_orders: 'fund_apprentice_second_shift',
  valley_commons_credit_union: 'charter_valley_credit_union',
  night_shift_elder_choir: 'fund_evening_elder_club',
  bioregional_timber_robotics: 'selective_steward_forestry',
  edge_ai_hospital_hub: 'med_cluster_closed_solar',
  fu_medical_ai_privacy: 'patient_commons_data_trust',
  four_day_civic_maintenance: 'launch_friday_commons',
  valley_open_robotics_blueprint: 'publish_open_robot_arm',
  intergenerational_housing_courtyards: 'build_courtyard_commons',
  valley_citizens_ai_jury: 'charter_citizens_ai_jury',
  open_river_festival_decade: 'host_river_craft_gathering',
  floodplain_sensor_co_op: 'open_gauges_sponge_meadows',
  neighborhood_solar_roof_bots: 'coop_solar_roof_loan',
  waterworks_ai_plant: 'municipal_open_filtration',
  valley_orchard_cannery: 'coop_orchard_cannery',
  fu_cannery_harvest_quota: 'seasonal_valley_label',
  wastewater_heat_compute: 'meadow_closed_solar',
  school_bus_autonomy: 'stewarded_electric_buses',
  fu_minibus_ice_storm: 'local_weather_override',
  volunteer_firehouse_bots: 'public_firehouse_bots',
  adaptive_mobility_shop: 'clinic_adaptive_bench',
  autonomous_postal_co_op: 'postal_commons_hub',
  youth_ai_film_radio_house: 'fund_valley_radio_studio',
  district_heat_compute_annex: 'materials_closed_solar_heat',
  fu_district_heat_freeze: 'build_thermal_tanks',
  riverfront_amphitheater_stage: 'build_river_amphitheater',
  night_freight_rail_spur: 'build_rail_transfer_coop',
  coop_surplus_endowment: 'zero_utility_shuttle_bills',
  last_hand_craft_row: 'protect_hand_craft_row',
  valley_microgrid_corps: 'launch_microgrid_corps',
  robot_orchard_canopy: 'fund_wildflower_corridors',
  maker_tool_refurb_depot: 'open_robot_refurb_coop',
  fu_refurb_parts_shortage: 'fund_open_controller_board',
  zero_bill_porch_homes: 'town_zero_bill_bond',
  living_archives_oral_commons: 'open_time_craft_commons',
  solar_hydro_compute_commons: 'south_research_closed_solar',
  fu_regional_research_surge: 'expand_cistern_batteries',
  valley_music_instrument_guild: 'open_instrument_library',
  river_watershed_rights_charter: 'charter_watershed_guardianship',
  intergenerational_apprentice_homes: 'fund_land_trust_adus',
  open_clinic_preventive_genomics: 'town_privacy_locked_lab',
  fu_clinic_data_subpoena: 'encrypt_patient_commons_trust',
  autonomous_orchard_harvest_feast: 'launch_harvest_commons_baskets',
  civic_timebank_care_network: 'back_valley_timebank_hall',
  decade_valley_commons_compact: 'sign_three_town_compact',
  meadow_agri_compute_barn: 'agri_barn_closed_solar',
  fu_agri_barn_winter_snap: 'add_barn_thermal_storage',
  river_electric_waterbus: 'launch_solar_waterbus',
  open_home_repair_robots: 'stock_open_repair_bots',
  valley_memory_oral_archive: 'fund_local_memory_archive',
  youth_civic_gap_year: 'launch_valley_gap_year',
  human_service_guarantee: 'enact_human_service_guarantee',
  valley_quiet_sky_compact: 'enact_quiet_sky_compact',
  community_biosensor_water_lab: 'build_open_biosensor_lab',
  fu_biosensor_upstream_alert: 'publish_live_plume_alert',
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
  fu_ridge_wells: 'pump_surcharge',
  fu_ridge_grid_peak: 'allow_backup_gas',
  fu_coop_rack_crunch: 'lease_overflow_cloud',
  fu_solar_hail_storage: 'sell_raw_noon',
  fu_robot_coop_bid: 'take_county_bid',
  fu_school_ai_audit: 'opt_out_ai_grades',
  fu_farm_runoff_check: 'waive_flow_floor',
  fu_clinic_waitlist: 'add_ai_triage',
  fu_main_st_rent: 'let_rents_float',
  fu_agri_cold_storage: 'regional_distributor',
  fu_hall_winter_bills: 'charge_outside_tickets',
  fu_housing_sewer_tie: 'builder_hookup_fee',
  fu_microfactory_safety: 'keep_night_shifts',
  fu_transit_curb_jam: 'surge_curb_tolls',
  fu_makers_tool_wear: 'guild_member_dues',
  fu_pharmacy_audit: 'outsource_compounding',
  river_hydro_compute: 'weir_river_grid',
  automated_dentist_van: 'franchise_care_pods',
  company_town_bundle: 'approve_private_village',
  self_repair_tractor_law: 'leave_to_growers',
  ai_music_copyright_cafe: 'allow_unmanned_kiosks',
  elder_youth_house_swap: 'keep_single_family',
  three_day_school_week: 'keep_five_day_bell',
  valley_biotech_foundry: 'bio_river_grid_grant',
  fu_bio_patents: 'sell_exclusive_seed',
  coop_inheritance_rule: 'open_share_market',
  robot_wilderness_trail: 'lease_quarry_fill',
  ai_hospice_companions: 'ai_companion_subsidy',
  regional_rail_pod_link: 'private_toll_pods',
  fu_rail_commuter_surge: 'let_commuters_boom',
  seasonal_battery_dome: 'regional_grid_lease',
  post_labor_craft_guild: 'keep_small_club',
  ai_civic_memory_library: 'public_regional_archive',
  next_generation_summit: 'earn_your_way',
  weatherization_bot_blitz: 'utility_onbill_plan',
  car_free_main_street: 'robot_loading_zones',
  fu_main_st_plaza_crowd: 'keep_alley_jam',
  agrivoltaic_edge_barn: 'barn_evap_grid_lease',
  adult_night_academy: 'corp_online_vouchers',
  valley_childcare_commons: 'franchise_care_pods',
  ridge_heat_bathhouse: 'private_bath_concession',
  participatory_ai_budget: 'vendor_smart_city_suite',
  living_river_salmon_run: 'leave_river_allocations',
  fu_river_angler_boom: 'private_fishing_lodge',
  bot_home_kit_coop: 'license_flatpack_corp',
  neighbor_town_compute_aid: 'commercial_wholesale_tie',
  geothermal_archive_vault: 'vault_gas_evap_fast',
  ridge_community_observatory: 'private_laser_relay',
  sabbatical_year_commons: 'hold_reserves_steady',
  fu_sabbatical_harvest: 'pause_next_cohort',
  sister_valley_exchange: 'paid_advisory_brand',
  valley_second_century_trust: 'allow_minority_sale_line',
  valley_seed_vault_ai: 'license_agritech_traits',
  fu_seed_vault_blight: 'sell_blight_royalty',
  autonomous_ambulance_drones: 'private_air_medic_app',
  open_home_energy_bots: 'utility_remote_thermostat',
  river_cooling_microgrid_offer: 'hub_evap_grid_bonus',
  ai_tutor_parent_split: 'full_ai_personalized_track',
  cooperative_legal_aid_ai: 'corporate_legal_portal',
  abandoned_mall_robotics_commons: 'lease_dark_store_hub',
  fu_craft_commons_orders: 'license_designs_retailer',
  valley_commons_credit_union: 'invite_fintech_lender',
  night_shift_elder_choir: 'private_assisted_annex',
  bioregional_timber_robotics: 'sell_clearcut_timber',
  edge_ai_hospital_hub: 'med_cluster_evap_gas',
  fu_medical_ai_privacy: 'exclusive_pharma_sale',
  four_day_civic_maintenance: 'outsource_street_crews',
  valley_open_robotics_blueprint: 'patent_spinout_company',
  intergenerational_housing_courtyards: 'sell_infill_build_to_rent',
  valley_citizens_ai_jury: 'vendor_self_certify',
  open_river_festival_decade: 'license_tech_summit',
  floodplain_sensor_co_op: 'private_flood_telemetry',
  neighborhood_solar_roof_bots: 'third_party_roof_lease',
  waterworks_ai_plant: 'private_water_concession',
  valley_orchard_cannery: 'corp_packing_depot',
  fu_cannery_harvest_quota: 'year_round_import_runs',
  wastewater_heat_compute: 'meadow_evap_gas',
  school_bus_autonomy: 'unmanned_school_pods',
  fu_minibus_ice_storm: 'remote_vendor_teleop',
  volunteer_firehouse_bots: 'private_fire_subscription',
  adaptive_mobility_shop: 'vendor_device_leasing',
  autonomous_postal_co_op: 'corp_parcel_lockers',
  youth_ai_film_radio_house: 'automated_regional_ai_radio',
  district_heat_compute_annex: 'materials_evap_gas_bonus',
  fu_district_heat_freeze: 'buy_peak_winter_power',
  riverfront_amphitheater_stage: 'lease_drone_staging_pad',
  night_freight_rail_spur: 'toll_night_semis',
  coop_surplus_endowment: 'split_modest_reserve',
  last_hand_craft_row: 'let_craft_market_decide',
  valley_microgrid_corps: 'commercial_advisory_contracts',
  robot_orchard_canopy: 'lease_pollinator_drones',
  maker_tool_refurb_depot: 'sign_vendor_bot_tradein',
  fu_refurb_parts_shortage: 'pay_vendor_unlock_fee',
  zero_bill_porch_homes: 'allow_fintech_solar_liens',
  living_archives_oral_commons: 'ticketed_creative_club',
  solar_hydro_compute_commons: 'south_research_evap_gas',
  fu_regional_research_surge: 'bill_peak_research_surcharge',
  valley_music_instrument_guild: 'sponsor_ai_music_kiosks',
  river_watershed_rights_charter: 'launch_water_credit_market',
  intergenerational_apprentice_homes: 'allow_short_term_adu_apps',
  open_clinic_preventive_genomics: 'join_national_health_network',
  fu_clinic_data_subpoena: 'trade_trends_for_discounts',
  autonomous_orchard_harvest_feast: 'export_luxury_valley_crates',
  civic_timebank_care_network: 'license_gig_care_app',
  decade_valley_commons_compact: 'sell_regional_utility_access',
  meadow_agri_compute_barn: 'agri_barn_evap_diesel',
  fu_agri_barn_winter_snap: 'truck_emergency_fuel',
  river_electric_waterbus: 'permit_toll_bridge_lane',
  open_home_repair_robots: 'allow_locked_home_bot_subs',
  valley_memory_oral_archive: 'use_free_cloud_nostalgia_app',
  youth_civic_gap_year: 'accept_corp_talent_vouchers',
  human_service_guarantee: 'zero_fee_automated_desks',
  valley_quiet_sky_compact: 'sell_night_corridor_passes',
  community_biosensor_water_lab: 'contract_private_bio_chain',
  fu_biosensor_upstream_alert: 'accept_quiet_plant_settlement',
};

async function playYears(page, picks, targetMonths = 54, { onAfterChoice, useTouch = false } = {}) {
  let answered = 0;
  for (let safety = 0; safety < 140; safety++) {
    let snap = await page.evaluate(() => window.__AS.snapshot());
    if (snap.pins.length === 0) {
      snap = await page.evaluate(() => {
        window.__AS.fastForward(1);
        return window.__AS.snapshot();
      });
    }
    while (snap.pins.length > 0) {
      const pin = snap.pins[0];
      const cardId = pin.cardId;
      // Ensure the pin is framed in view before tapping it via the real UI
      await page.evaluate(() => window.__AS.renderer.resetCamera());
      await page.waitForTimeout(30);
      const pinLocator = page.locator(`.map-pin[data-pin-id="${pin.id}"]`);
      await pinLocator.waitFor({ state: 'visible', timeout: 3000 });
      if (useTouch) {
        await pinLocator.tap();
      } else {
        await pinLocator.click();
      }
      const wanted = picks[cardId];
      await page.waitForSelector('.choice-btn', { state: 'visible', timeout: 3000 });
      const wantedLoc = wanted ? page.locator(`.choice-btn[data-option="${wanted}"]:not([disabled])`) : null;
      const targetBtn = wantedLoc && (await wantedLoc.count()) > 0
        ? wantedLoc.first()
        : page.locator('.choice-btn:not([disabled])').first();
      if (useTouch) {
        await targetBtn.tap();
      } else {
        await targetBtn.click();
      }
      answered++;
      snap = await page.evaluate(() => window.__AS.snapshot());
      if (onAfterChoice) {
        await onAfterChoice(cardId, snap, pin);
      }
    }
    if (snap.month >= targetMonths && snap.pins.length === 0) break;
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

async function verifyAudio(page, { useTouch = false, label = 'desktop', hudShot, mutedShot = null } = {}) {
  const tapOrClick = async (selector) => {
    const loc = page.locator(selector);
    await loc.waitFor({ state: 'visible', timeout: 3000 });
    if (useTouch) await loc.tap();
    else await loc.click();
  };

  await page.evaluate(() => {
    window.__AS.startNew(202603);
    window.__AS.setDaylight(true);
    window.__AS.renderer.resetCamera();
    window.__AS.engine.setSpeed(0);
  });
  await page.waitForTimeout(180);

  // Wait for all 11 audio buffers to fetch & decode
  await page.waitForFunction(
    () => Boolean(window.__aftersightAudio && window.__aftersightAudio.loadedCount === 11),
    null,
    { timeout: 10000 },
  );

  // Check #btnAudio visibility, viewport bounds, touch target size, and non-overlap
  const geom = await page.evaluate(() => {
    const btn = document.getElementById('btnAudio');
    if (!btn) return { exists: false };
    const r = btn.getBoundingClientRect();
    const style = getComputedStyle(btn);
    const visible = style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0.1 && r.width > 0 && r.height > 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const withinViewport = r.left >= 0 && r.top >= 0 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5;

    const overlaps = (a, b) => !(a.right <= b.left + 0.5 || a.left >= b.right - 0.5 || a.bottom <= b.top + 0.5 || a.top >= b.bottom - 0.5);
    const selectors = [
      '#btnPause',
      '#btnPlay',
      '#btnFast',
      '#btnMenu',
      '#pulseStrip',
      '#rotateView',
      '#zoomIn',
      '#zoomOut',
      '#fitView',
    ];
    const collisions = [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const br = el.getBoundingClientRect();
      if (br.width > 0 && br.height > 0 && overlaps(r, br)) {
        collisions.push({ sel, btn: { l: r.left, t: r.top, r: r.right, b: r.bottom }, other: { l: br.left, t: br.top, r: br.right, b: br.bottom } });
      }
    }
    for (const el of document.querySelectorAll('#pulseStrip .pulse-item')) {
      const br = el.getBoundingClientRect();
      if (br.width > 0 && br.height > 0 && overlaps(r, br)) {
        collisions.push({ sel: `.pulse-item[${el.dataset.metric}]` });
      }
    }

    return {
      exists: true,
      visible,
      withinViewport,
      width: r.width,
      height: r.height,
      collisions,
      ariaPressed: btn.getAttribute('aria-pressed'),
      ariaLabel: btn.getAttribute('aria-label'),
      audio: {
        muted: window.__aftersightAudio.muted,
        unlocked: window.__aftersightAudio.unlocked,
        aiBlend: window.__aftersightAudio.aiBlend,
        loadedCount: window.__aftersightAudio.loadedCount,
        ctxState: window.__aftersightAudio.ctxState,
      },
    };
  });

  assert(geom.exists && geom.visible, `${label}: #btnAudio must exist and be visible in game: ${JSON.stringify(geom)}`);
  assert(geom.withinViewport, `${label}: #btnAudio must sit within viewport bounds: ${JSON.stringify(geom)}`);
  assert(geom.width >= 32 && geom.height >= 32, `${label}: #btnAudio touch target must be >=32px, got ${geom.width}x${geom.height}`);
  assert.strictEqual(geom.collisions.length, 0, `${label}: #btnAudio overlapped HUD/camera elements: ${JSON.stringify(geom.collisions)}`);
  assert.strictEqual(geom.audio.loadedCount, 11, `${label}: expected 11 decoded audio buffers, got ${geom.audio.loadedCount}`);
  assert(
    typeof geom.audio.aiBlend === 'number' && geom.audio.aiBlend >= 0 && geom.audio.aiBlend <= 0.05,
    `${label}: initial aiBlend should be near 0, got ${geom.audio.aiBlend}`,
  );

  if (hudShot) {
    const shotPath = await saveShot(page, hudShot);
    console.log(`Saved ${label} audio HUD shot:`, shotPath);
  }

  // Toggle mute via #btnAudio -> unlocks audio, mutes, updates ARIA
  await tapOrClick('#btnAudio');
  await page.waitForTimeout(80);
  const afterMute = await page.evaluate(() => {
    const btn = document.getElementById('btnAudio');
    return {
      unlocked: window.__aftersightAudio.unlocked,
      muted: window.__aftersightAudio.muted,
      ariaPressed: btn.getAttribute('aria-pressed'),
      ariaLabel: btn.getAttribute('aria-label'),
      isMutedClass: btn.classList.contains('is-muted'),
      stored: localStorage.getItem('aftersight.muted'),
    };
  });
  assert.strictEqual(afterMute.unlocked, true, `${label}: tapping #btnAudio must unlock audio`);
  assert.strictEqual(afterMute.muted, true, `${label}: tapping #btnAudio must mute audio`);
  assert.strictEqual(afterMute.ariaPressed, 'true', `${label}: #btnAudio aria-pressed must be 'true' when muted`);
  assert.strictEqual(afterMute.isMutedClass, true, `${label}: #btnAudio must apply muted visual class`);
  assert.strictEqual(afterMute.stored, '1', `${label}: mute state must persist in localStorage`);

  if (mutedShot) {
    const mutedPath = await saveShot(page, mutedShot);
    console.log(`Saved ${label} muted HUD shot:`, mutedPath);
  }

  // Reload and re-enter game -> mute persists
  await reloadTitle(page);
  await page.waitForSelector('#titleScreen', { state: 'visible', timeout: 4000 });
  const hasContinue = await page.locator('#btnContinue:not(.hidden)').count();
  await tapOrClick(hasContinue > 0 ? '#btnContinue' : '#btnStart');
  await page.waitForSelector('#hud', { state: 'visible', timeout: 4000 });
  await page.waitForFunction(
    () => Boolean(window.__aftersightAudio && window.__aftersightAudio.loadedCount === 11),
    null,
    { timeout: 10000 },
  );
  const afterReload = await page.evaluate(() => {
    const btn = document.getElementById('btnAudio');
    return {
      muted: window.__aftersightAudio.muted,
      unlocked: window.__aftersightAudio.unlocked,
      ariaPressed: btn.getAttribute('aria-pressed'),
      isMutedClass: btn.classList.contains('is-muted'),
    };
  });
  assert.strictEqual(afterReload.muted, true, `${label}: muted state must persist across reload`);
  assert.strictEqual(afterReload.ariaPressed, 'true', `${label}: #btnAudio aria-pressed must stay 'true' after reload`);
  assert.strictEqual(afterReload.isMutedClass, true, `${label}: #btnAudio muted icon state must persist after reload`);

  // Toggle back to unmuted -> updates ARIA & plays sfx-ui-tap
  await tapOrClick('#btnAudio');
  await page.waitForTimeout(80);
  const afterUnmute = await page.evaluate(() => {
    const btn = document.getElementById('btnAudio');
    return {
      muted: window.__aftersightAudio.muted,
      unlocked: window.__aftersightAudio.unlocked,
      lastSfx: window.__aftersightAudio.lastSfx,
      ariaPressed: btn.getAttribute('aria-pressed'),
      isMutedClass: btn.classList.contains('is-muted'),
      stored: localStorage.getItem('aftersight.muted'),
    };
  });
  assert.strictEqual(afterUnmute.muted, false, `${label}: second tap on #btnAudio must unmute`);
  assert.strictEqual(afterUnmute.unlocked, true, `${label}: audio must remain unlocked after unmute`);
  assert.strictEqual(afterUnmute.ariaPressed, 'false', `${label}: aria-pressed must be 'false' when unmuted`);
  assert.strictEqual(afterUnmute.isMutedClass, false, `${label}: muted class must clear on unmute`);
  assert.strictEqual(afterUnmute.stored, '0', `${label}: unmuted state must persist in localStorage`);
  assert.strictEqual(afterUnmute.lastSfx, 'sfx-ui-tap', `${label}: unmuting via #btnAudio should play sfx-ui-tap`);

  // Trigger game events via window.__AS hooks and verify SFX + aiBlend progression
  await page.evaluate(() => {
    window.__AS.startNew(202603);
    window.__AS.setDaylight(true);
    window.__AS.renderer.resetCamera();
  });
  await page.waitForTimeout(80);

  const startBlend = await page.evaluate(() => window.__aftersightAudio.aiBlend);
  assert(typeof startBlend === 'number' && startBlend >= 0 && startBlend <= 0.05, `${label}: fresh game aiBlend should be near 0, got ${startBlend}`);

  // spawnPin + openPin + choose -> sfx-choice-confirm
  const choiceSfx = await page.evaluate(() => {
    const pin = window.__AS.spawnPin('keystone_arrival');
    window.__AS.openPin(pin.id);
    window.__AS.choose('demand_terms', pin.id);
    return window.__aftersightAudio.lastSfx;
  });
  assert.strictEqual(choiceSfx, 'sfx-choice-confirm', `${label}: choosing option must set lastSfx to sfx-choice-confirm, got ${choiceSfx}`);

  // The choice rebuilds the 3D town. Capture that result before timing
  // the next independent sound cue and camera flight on software WebGL.
  await saveShot(page, label + '-audio-choice.png');

  // openStreetResident -> sfx-swoop-in; closeStreet -> sfx-swoop-out
  const swoopResIn = await page.evaluate(() => {
    window.__AS.openStreetResident('dale');
    return window.__aftersightAudio.lastSfx;
  });
  assert.strictEqual(swoopResIn, 'sfx-swoop-in', `${label}: openStreetResident must play sfx-swoop-in, got ${swoopResIn}`);
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return s.open && !s.transitioning;
  }, null, { timeout: 3000 });

  const swoopResOut = await page.evaluate(() => {
    window.__AS.closeStreet();
    return window.__aftersightAudio.lastSfx;
  });
  assert.strictEqual(swoopResOut, 'sfx-swoop-out', `${label}: closeStreet from resident must play sfx-swoop-out, got ${swoopResOut}`);
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return !s.open && !s.transitioning;
  }, null, { timeout: 3000 });

  // openStreetBuilding -> sfx-swoop-in; closeStreet -> sfx-swoop-out
  const swoopBldgIn = await page.evaluate(() => {
    window.__AS.openStreetBuilding(9, 6);
    return window.__aftersightAudio.lastSfx;
  });
  assert.strictEqual(swoopBldgIn, 'sfx-swoop-in', `${label}: openStreetBuilding must play sfx-swoop-in, got ${swoopBldgIn}`);
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return s.open && !s.transitioning;
  }, null, { timeout: 3000 });

  const swoopBldgOut = await page.evaluate(() => {
    window.__AS.closeStreet();
    return window.__aftersightAudio.lastSfx;
  });
  assert.strictEqual(swoopBldgOut, 'sfx-swoop-out', `${label}: closeStreet from building must play sfx-swoop-out, got ${swoopBldgOut}`);
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return !s.open && !s.transitioning;
  }, null, { timeout: 3000 });

  // Speed button tap -> sfx-ui-tap
  await tapOrClick('#btnFast');
  await page.waitForTimeout(50);
  const speedSfx = await page.evaluate(() => window.__aftersightAudio.lastSfx);
  assert.strictEqual(speedSfx, 'sfx-ui-tap', `${label}: speed button tap must play sfx-ui-tap, got ${speedSfx}`);

  // Advance months + set AI flags -> aiBlend rises cleanly within [0, 1]
  const lateBlend = await page.evaluate(() => {
    window.__AS.setFlag('keystoneOnRidge', true);
    window.__AS.setFlag('robotCrewsCoop', true);
    window.__AS.setFlag('schoolLocalAi', true);
    window.__AS.engine.state.month = 30;
    window.__AS.engine.state.forces.corporatePresence = 36;
    window.__AS.setFlag('muniFiber', true);
    return window.__aftersightAudio.aiBlend;
  });
  assert(
    typeof lateBlend === 'number' && lateBlend > 0.25 && lateBlend <= 1,
    `${label}: late-game aiBlend should rise cleanly into (0.25, 1], got ${lateBlend}`,
  );
  console.log(`${label} audio checks passed (loaded=11, startBlend=${startBlend}, lateBlend=${lateBlend}).`);
}

/**
 * Verify 360° map rotation (#rotateView, right-drag / Q / E on desktop, two-finger twist on phone,
 * pin alignment & screen-aligned pan at rotated angles, #fitView reset, Street View swoop from rotated angle)
 * AND Google Street View-style exploration (drag to look, tap/click road to move, click another building,
 * click visible resident, ← Town exit) on both desktop and phone.
 */
async function verifyRotationAndStreetNav(page, { useTouch = false, label = 'desktop' } = {}) {
  const tapOrClick = async (sel) => {
    if (useTouch) await page.locator(sel).tap();
    else await page.click(sel);
  };
  const angleDiff = (a, b) => {
    let d = (a - b + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return d - Math.PI;
  };
  const waitCameraSettled = async (timeout = 3000) => {
    await page.waitForFunction(() => !window.__aftersightCamera.moving, null, { timeout });
    await page.waitForTimeout(80);
  };

  await page.evaluate(() => {
    window.__AS.startNew(202603);
    window.__AS.setDaylight(true);
    window.__AS.fastForward(1);
    // Keep this pin and the target buildings fixed during the orbit checks.
    window.__AS.engine.setSpeed(0);
    window.__AS.renderer.resetCamera({ instant: true });
  });
  await page.waitForSelector('.map-pin', { state: 'visible', timeout: 3000 });
  await page.waitForTimeout(160);
  await saveShot(page, label + '-before-rotation.png');

  // 1. #rotateView geometry, visibility, touch target, non-overlap & cluster bounds
  const rotGeom = await page.evaluate(() => {
    const btn = document.getElementById('rotateView');
    const cluster = document.getElementById('camera');
    if (!btn || !cluster) return { exists: false };
    const r = btn.getBoundingClientRect();
    const cr = cluster.getBoundingClientRect();
    const style = getComputedStyle(btn);
    const visible =
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      parseFloat(style.opacity) > 0.1 &&
      r.width > 0 &&
      r.height > 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const withinViewport = r.left >= 0 && r.top >= 0 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5;
    const clusterWithinViewport = cr.left >= 0 && cr.top >= 0 && cr.right <= vw + 0.5 && cr.bottom <= vh + 0.5;
    const overlaps = (a, b) =>
      !(a.right <= b.left + 0.5 || a.left >= b.right - 0.5 || a.bottom <= b.top + 0.5 || a.top >= b.bottom - 0.5);
    const collisions = [];
    for (const sel of ['#btnAudio', '#zoomIn', '#zoomOut', '#fitView', '#pulseStrip']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const br = el.getBoundingClientRect();
      if (br.width > 0 && br.height > 0 && overlaps(r, br)) {
        collisions.push(sel);
      }
    }
    return {
      exists: true,
      visible,
      withinViewport,
      clusterWithinViewport,
      width: r.width,
      height: r.height,
      collisions,
      ariaLabel: btn.getAttribute('aria-label'),
    };
  });
  assert(rotGeom.exists && rotGeom.visible, `${label}: #rotateView must exist and be visible: ${JSON.stringify(rotGeom)}`);
  assert(
    rotGeom.withinViewport && rotGeom.clusterWithinViewport,
    `${label}: #rotateView and #camera cluster must fit viewport: ${JSON.stringify(rotGeom)}`,
  );
  assert(
    rotGeom.width >= 32 && rotGeom.height >= 32,
    `${label}: #rotateView touch target >= 32px, got ${rotGeom.width}x${rotGeom.height}`,
  );
  assert.strictEqual(
    rotGeom.collisions.length,
    0,
    `${label}: #rotateView overlapped elements: ${JSON.stringify(rotGeom.collisions)}`,
  );

  // 2. Clicking #rotateView rotates ~90°; 4 clicks return near start yaw
  const yaw0 = await page.evaluate(() => window.__aftersightCamera.yaw);
  await tapOrClick('#rotateView');
  await waitCameraSettled();
  const yaw1 = await page.evaluate(() => window.__aftersightCamera.yaw);
  assert(
    Math.abs(angleDiff(yaw1 - yaw0, Math.PI / 2)) < 0.08,
    `${label}: clicking #rotateView must rotate ~+90° (got delta ${(yaw1 - yaw0).toFixed(3)} rad)`,
  );

  // Screenshot rotated overview (~135°, pins + rotate button visible)
  if (!useTouch) {
    await saveShot(page, 'town-rotated-desktop.png');
    console.log('Saved rotated desktop overview:', path.join(OUT_DIR, 'town-rotated-desktop.png'));
  } else {
    await saveShot(page, 'town-rotated-phone.png');
    console.log('Saved rotated phone overview:', path.join(OUT_DIR, 'town-rotated-phone.png'));
  }

  // 3. Pin alignment & screen-right drag pan at rotated yaw (~135°)
  const pinAlign = await page.evaluate(() => {
    const pins = window.__AS.pins();
    for (const pin of pins) {
      const el = document.querySelector(`.map-pin[data-pin-id="${pin.id}"]`);
      if (!el || el.classList.contains('is-offscreen')) continue;
      const r = el.getBoundingClientRect();
      const pt = window.__AS.projectTile(pin.u, pin.v);
      const domX = r.left + r.width / 2;
      const domAnchorY = r.top + r.height * 0.86;
      return {
        found: true,
        id: pin.id,
        dx: Math.abs(domX - pt.x),
        dy: Math.abs(domAnchorY - pt.y),
        domX,
        domAnchorY,
        ptX: pt.x,
        ptY: pt.y,
      };
    }
    return { found: false };
  });
  assert(pinAlign.found, `${label}: expected an on-screen .map-pin at rotated yaw`);
  assert(
    pinAlign.dx <= 10 && pinAlign.dy <= 14,
    `${label}: .map-pin drifted from projected tile at rotated yaw: ${JSON.stringify(pinAlign)}`,
  );

  // Screen-right drag at rotated yaw must pan the map screen-right
  const centerBeforePan = await page.evaluate(() => window.__aftersightCamera.project(9, 9, 0));
  if (!useTouch) {
    await page.mouse.move(460, 420);
    await page.mouse.down();
    await page.mouse.move(580, 420, { steps: 8 });
    await page.mouse.up();
  } else {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 140, y: 340, id: 11 }] });
    for (let s = 1; s <= 6; s++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: 140 + s * 16, y: 340, id: 11 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  await page.waitForTimeout(80);
  const centerAfterPan = await page.evaluate(() => window.__aftersightCamera.project(9, 9, 0));
  assert(
    centerAfterPan.x - centerBeforePan.x > 35,
    `${label}: screen-right drag at rotated yaw must move town center right (${centerBeforePan.x.toFixed(1)} -> ${centerAfterPan.x.toFixed(1)})`,
  );

  // Complete 4x #rotateView full circle (3 more taps)
  for (let i = 0; i < 3; i++) {
    const prevYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    await tapOrClick('#rotateView');
    await page.waitForFunction((p) => {
      const y = window.__aftersightCamera.yaw;
      let d = (y - p + Math.PI) % (Math.PI * 2);
      if (d < 0) d += Math.PI * 2;
      return !window.__aftersightCamera.moving && Math.abs(d - Math.PI) > 1.2;
    }, prevYaw, { timeout: 3000 });
    await page.waitForTimeout(80);
  }
  const yaw4 = await page.evaluate(() => window.__aftersightCamera.yaw);
  assert(
    Math.abs(angleDiff(yaw4, yaw0)) < 0.08,
    `${label}: 4 clicks on #rotateView must return near start yaw (${yaw0.toFixed(3)} vs ${yaw4.toFixed(3)})`,
  );

  // 4. Desktop right-drag + Q/E keys OR Phone two-finger twist
  if (!useTouch) {
    const preRightDragYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    await page.mouse.move(620, 420);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(780, 420, { steps: 10 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(80);
    const postRightDragYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    assert(
      Math.abs(angleDiff(postRightDragYaw, preRightDragYaw)) > 0.25,
      `${label}: right-drag must orbit overview yaw (${preRightDragYaw.toFixed(3)} -> ${postRightDragYaw.toFixed(3)})`,
    );

    // Q and E rotate by 90°
    await page.keyboard.press('e');
    await waitCameraSettled();
    const afterEYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    assert(
      Math.abs(angleDiff(afterEYaw - postRightDragYaw, Math.PI / 2)) < 0.08,
      `${label}: E key must rotate +90° (${postRightDragYaw.toFixed(3)} -> ${afterEYaw.toFixed(3)})`,
    );
    await page.keyboard.press('q');
    await waitCameraSettled();
    const afterQYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    assert(
      Math.abs(angleDiff(afterQYaw, postRightDragYaw)) < 0.08,
      `${label}: Q key must rotate -90° back (${afterEYaw.toFixed(3)} -> ${afterQYaw.toFixed(3)})`,
    );
  } else {
    const preTwistYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    const cdp = await page.context().newCDPSession(page);
    const cx = 195;
    const cy = 332;
    const rad = 75;
    const pt = (ang, id) => ({ x: Math.round(cx + Math.cos(ang) * rad), y: Math.round(cy + Math.sin(ang) * rad), id });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [pt(0, 21), pt(Math.PI, 22)],
    });
    for (let s = 1; s <= 10; s++) {
      const a = (s / 10) * 0.78; // ~45 deg twist
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [pt(a, 21), pt(Math.PI + a, 22)],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(100);
    const postTwistYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
    assert(
      Math.abs(angleDiff(postTwistYaw, preTwistYaw)) > 0.25,
      `${label}: two-finger twist must rotate overview yaw (${preTwistYaw.toFixed(3)} -> ${postTwistYaw.toFixed(3)})`,
    );
  }

  // 5. #fitView resets yaw back to ~45° (pi/4)
  await tapOrClick('#fitView');
  await waitCameraSettled();
  const afterFitYaw = await page.evaluate(() => window.__aftersightCamera.yaw);
  assert(
    Math.abs(angleDiff(afterFitYaw, Math.PI / 4)) < 0.05,
    `${label}: #fitView must reset yaw to ~45° (pi/4), got ${afterFitYaw.toFixed(3)}`,
  );

  // 6. Enter building Street View from a rotated overview (225°): no snap; exit returns to rotated yaw
  await page.evaluate(() => {
    window.__AS.renderer.resetCamera({ instant: true });
    window.__aftersightCamera.setYaw((5 * Math.PI) / 4);
  });
  await page.waitForTimeout(140);
  const rotatedPreStreet = await page.evaluate(() => ({
    yaw: window.__aftersightCamera.yaw,
    pos: window.__AS.cameraState().position,
    pt: window.__AS.projectTile(9, 6),
  }));

  if (!useTouch) {
    await page.mouse.click(rotatedPreStreet.pt.x, rotatedPreStreet.pt.y);
  } else {
    await page.touchscreen.tap(rotatedPreStreet.pt.x, rotatedPreStreet.pt.y);
  }
  const flightStart = await page.evaluate(() => {
    const fl = window.__AS.renderer.flight;
    return fl ? { x: fl.startPos.x, y: fl.startPos.y, z: fl.startPos.z } : null;
  });
  if (flightStart) {
    const snapDist = Math.hypot(
      flightStart.x - rotatedPreStreet.pos.x,
      flightStart.y - rotatedPreStreet.pos.y,
      flightStart.z - rotatedPreStreet.pos.z,
    );
    assert(
      snapDist < 0.2,
      `${label}: entering Street View from rotated overview must start at rotated camera (snapDist=${snapDist.toFixed(3)})`,
    );
  }
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return s.open && !s.transitioning;
  }, null, { timeout: 3500 });
  await page.waitForTimeout(120);

  // Restore foot traffic for the walk and target selection checks.
  await page.evaluate(() => window.__AS.engine.setSpeed(1));
  const initialStreet = await page.evaluate(() => ({
    mode: window.__aftersightCamera.mode,
    streetYaw: window.__aftersightCamera.streetYaw,
    streetPitch: window.__aftersightCamera.streetPitch,
    streetPos: window.__aftersightCamera.streetPos,
    title: document.querySelector('#streetInfo .street-bldg-title')?.textContent?.trim() || '',
  }));
  assert.strictEqual(initialStreet.mode, 'street', `${label}: must enter street mode from rotated overview`);
  assert(initialStreet.title.length > 0, `${label}: expected building title in #streetInfo`);

  // 7. Street View drag to look around (changes streetYaw and stays open)
  if (!useTouch) {
    await page.mouse.move(640, 340);
    await page.mouse.down();
    await page.mouse.move(460, 270, { steps: 10 });
    await page.mouse.up();
  } else {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 260, y: 310, id: 31 }] });
    for (let s = 1; s <= 8; s++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: 260 - s * 16, y: 310 - s * 6, id: 31 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  await page.waitForTimeout(220);

  const afterLook = await page.evaluate(() => ({
    open: window.__AS.streetState().open,
    mode: window.__aftersightCamera.mode,
    streetYaw: window.__aftersightCamera.streetYaw,
    freeRoam: window.__aftersightCamera.streetFreeRoam,
  }));
  assert.strictEqual(afterLook.open, true, `${label}: dragging in Street View must NOT close it`);
  assert.strictEqual(afterLook.mode, 'street', `${label}: must remain in street mode after look drag`);
  assert(
    Math.abs(angleDiff(afterLook.streetYaw, initialStreet.streetYaw)) > 0.2,
    `${label}: drag in Street View must change streetYaw (${initialStreet.streetYaw.toFixed(3)} -> ${afterLook.streetYaw.toFixed(3)})`,
  );
  assert.strictEqual(afterLook.freeRoam, true, `${label}: look drag must enable streetFreeRoam`);

  // 8. Click/tap a walkable ground point ahead to move down the street (stays inside [0, 18])
  const findGroundPoint = () =>
    page.evaluate((pointerType) => {
      const r = window.__AS.renderer;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const infoRect = document.getElementById('streetInfo')?.getBoundingClientRect();
      const backRect = document.getElementById('streetBack')?.getBoundingClientRect();
      const inRect = (rc, x, y) =>
        rc && rc.width > 0 && x >= rc.left - 8 && x <= rc.right + 8 && y >= rc.top - 8 && y <= rc.bottom + 8;
      const cur = window.__aftersightCamera.streetPos;
      let best = null;
      for (const fy of [0.64, 0.7, 0.76, 0.82, 0.86, 0.58, 0.52]) {
        for (const fx of [0.5, 0.35, 0.65, 0.22, 0.78, 0.14, 0.86]) {
          const sx = Math.round(w * fx);
          const sy = Math.round(h * fy);
          if (inRect(infoRect, sx, sy) || inRect(backRect, sx, sy)) continue;
          const hit = r.pickStreetTarget(sx, sy, { pointerType });
          if (hit && hit.kind === 'ground') {
            const dist = Math.hypot(hit.x - cur.x, hit.z - cur.z);
            if (dist >= 0.7 && (!best || dist > best.dist)) {
              best = { sx, sy, dist, hit };
            }
          }
        }
        if (best && best.dist >= 1.2) break;
      }
      return best;
    }, useTouch ? 'touch' : 'mouse');

  let groundProbe = await findGroundPoint();
  for (let turn = 0; !groundProbe && turn < 6; turn++) {
    await page.evaluate(() => window.__aftersightCamera.streetLook(Math.PI / 3, -0.05, { immediate: true }));
    await page.waitForTimeout(80);
    groundProbe = await findGroundPoint();
  }
  assert(groundProbe, `${label}: expected a walkable road/ground point ahead in Street View`);

  const posBeforeMove = await page.evaluate(() => window.__aftersightCamera.streetPos);
  let movedXZ = 0;
  let posAfterMove = posBeforeMove;
  for (let attempt = 0; attempt < 4; attempt++) {
    const probe = attempt === 0 ? groundProbe : await findGroundPoint();
    if (!probe) {
      await page.waitForTimeout(180);
      continue;
    }
    if (!useTouch) {
      await page.mouse.move(probe.sx, probe.sy);
      await page.waitForTimeout(120);
      await page.mouse.click(probe.sx, probe.sy);
    } else {
      await page.touchscreen.tap(probe.sx, probe.sy);
    }
    await waitCameraSettled(3500);
    posAfterMove = await page.evaluate(() => window.__aftersightCamera.streetPos);
    movedXZ = Math.hypot(posAfterMove.x - posBeforeMove.x, posAfterMove.z - posBeforeMove.z);
    if (movedXZ > 0.45) break;
    // A passing vehicle/walker can cross the probed Main St. lane between probe and tap; let traffic pass and retry.
    const tappedKind = await page.evaluate(() => window.__AS.streetState().kind);
    if (tappedKind !== 'vehicle' && tappedKind !== 'resident') break;
    await page.waitForTimeout(350);
  }
  assert(
    movedXZ > 0.45,
    `${label}: clicking/tapping ground in Street View must move streetPos in XZ (moved ${movedXZ.toFixed(3)})`,
  );
  assert(
    posAfterMove.x >= 0 && posAfterMove.x <= 18 && posAfterMove.z >= 0 && posAfterMove.z <= 18,
    `${label}: streetPos must stay inside [0,18], got ${JSON.stringify(posAfterMove)}`,
  );

  // Capture Street View look+move screenshot (hover a centered road spot on desktop so the ground target ring shows clearly)
  if (!useTouch) {
    const hoverRingPt = await page.evaluate(() => {
      const r = window.__AS.renderer;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const infoRect = document.getElementById('streetInfo')?.getBoundingClientRect();
      const inRect = (rc, x, y) =>
        rc && rc.width > 0 && x >= rc.left - 8 && x <= rc.right + 8 && y >= rc.top - 8 && y <= rc.bottom + 8;
      for (const fy of [0.72, 0.76, 0.68, 0.8]) {
        for (const fx of [0.5, 0.46, 0.54, 0.4, 0.6]) {
          const sx = Math.round(w * fx);
          const sy = Math.round(h * fy);
          if (inRect(infoRect, sx, sy)) continue;
          const hit = r.pickStreetTarget(sx, sy);
          if (hit && hit.kind === 'ground') return { sx, sy };
        }
      }
      return null;
    });
    if (hoverRingPt) {
      await page.mouse.move(hoverRingPt.sx, hoverRingPt.sy);
      await page.waitForTimeout(140);
    }
    await saveShot(page, 'streetview-look-desktop.png');
    console.log('Saved desktop Street View look/walk shot:', path.join(OUT_DIR, 'streetview-look-desktop.png'));
  } else {
    // Turn slightly right on phone so the shot frames cleanly down Main Street
    await page.evaluate(() => window.__aftersightCamera.streetLook(-0.45, 0.04, { immediate: true }));
    await page.waitForTimeout(120);
    await saveShot(page, 'streetview-phone.png');
    console.log('Saved phone Street View look/walk shot:', path.join(OUT_DIR, 'streetview-phone.png'));
  }

  // 9. Click/tap another visible building in Street View -> switches #streetInfo building card and stays in Street View
  const findOtherBuilding = () =>
    page.evaluate((isTouch) => {
      const r = window.__AS.renderer;
      const curState = window.__AS.streetState();
      const w = window.innerWidth;
      const h = window.innerHeight;
      const infoRect = document.getElementById('streetInfo')?.getBoundingClientRect();
      const backRect = document.getElementById('streetBack')?.getBoundingClientRect();
      const inRect = (rc, x, y) =>
        rc && rc.width > 0 && x >= rc.left - 8 && x <= rc.right + 8 && y >= rc.top - 8 && y <= rc.bottom + 8;
      for (const fy of [0.36, 0.44, 0.5, 0.3, 0.56]) {
        for (const fx of [0.5, 0.35, 0.65, 0.22, 0.78, 0.14, 0.86]) {
          const sx = Math.round(w * fx);
          const sy = Math.round(h * fy);
          if (inRect(infoRect, sx, sy) || inRect(backRect, sx, sy)) continue;
          const hit = r.pickStreetTarget(sx, sy, { pointerType: isTouch ? 'touch' : 'mouse' });
          if (hit && hit.kind === 'building' && (hit.u !== curState.u || hit.v !== curState.v)) {
            const tile = window.__AS.engine.town.get(hit.u, hit.v);
            if (tile?.lot?.label) {
              return { sx, sy, u: hit.u, v: hit.v, label: tile.lot.label };
            }
          }
        }
      }
      return null;
    }, useTouch);

  let otherBldg = await findOtherBuilding();
  for (let turn = 0; !otherBldg && turn < 6; turn++) {
    await page.evaluate(() => window.__aftersightCamera.streetLook(Math.PI / 3, 0, { immediate: true }));
    await page.waitForTimeout(90);
    otherBldg = await findOtherBuilding();
  }
  assert(otherBldg, `${label}: expected another visible building to click in Street View`);

  const prevTitle = await page.evaluate(() => document.querySelector('#streetInfo .street-bldg-title')?.textContent?.trim() || '');
  if (!useTouch) {
    await page.mouse.click(otherBldg.sx, otherBldg.sy);
  } else {
    await page.touchscreen.tap(otherBldg.sx, otherBldg.sy);
  }
  await waitCameraSettled(3500);

  const afterBldgClick = await page.evaluate(() => ({
    open: window.__AS.streetState().open,
    kind: window.__AS.streetState().kind,
    u: window.__AS.streetState().u,
    v: window.__AS.streetState().v,
    title: document.querySelector('#streetInfo .street-bldg-title')?.textContent?.trim() || '',
  }));
  assert.strictEqual(afterBldgClick.open, true, `${label}: clicking another building must stay in Street View`);
  assert.strictEqual(afterBldgClick.kind, 'building', `${label}: streetView kind must remain 'building'`);
  assert(
    afterBldgClick.u === otherBldg.u && afterBldgClick.v === otherBldg.v,
    `${label}: streetView must focus clicked building (${otherBldg.u},${otherBldg.v}), got (${afterBldgClick.u},${afterBldgClick.v})`,
  );
  assert(
    afterBldgClick.title !== prevTitle || afterBldgClick.title.includes(otherBldg.label),
    `${label}: #streetInfo building title must update to ${otherBldg.label} (was "${prevTitle}", now "${afterBldgClick.title}")`,
  );

  if (!useTouch) {
    await saveShot(page, 'streetview-building-click-desktop.png');
    console.log('Saved desktop Street View building click shot:', path.join(OUT_DIR, 'streetview-building-click-desktop.png'));
  }

  // 10. Try clicking a visible resident in Street View (look around gently if none is directly in frame)
  const findVisibleResident = () =>
    page.evaluate((touch) => {
      const r = window.__AS.renderer;
      const walkers = window.__AS.residentWalkers();
      const w = window.innerWidth;
      const h = window.innerHeight;
      const infoRect = document.getElementById('streetInfo')?.getBoundingClientRect();
      const inRect = (rc, x, y) =>
        rc && rc.width > 0 && x >= rc.left - 8 && x <= rc.right + 8 && y >= rc.top - 8 && y <= rc.bottom + 8;
      for (const wk of walkers) {
        if (wk.x < 30 || wk.x > w - 30 || wk.y < 60 || wk.y > h - 100) continue;
        if (inRect(infoRect, wk.x, wk.y)) continue;
        const hit = r.pickStreetTarget(wk.x, wk.y, { pointerType: touch ? 'touch' : 'mouse' });
        if (hit && hit.kind === 'resident') {
          return { sx: wk.x, sy: wk.y, id: hit.id, name: hit.name };
        }
      }
      return null;
    }, useTouch);

  let visibleResident = await findVisibleResident();
  for (let turn = 0; !visibleResident && turn < 6; turn++) {
    await page.evaluate(() => window.__aftersightCamera.streetLook(Math.PI / 3, 0, { immediate: true }));
    await page.waitForTimeout(80);
    visibleResident = await findVisibleResident();
  }
  if (visibleResident) {
    if (!useTouch) {
      await page.mouse.click(visibleResident.sx, visibleResident.sy);
    } else {
      await page.touchscreen.tap(visibleResident.sx, visibleResident.sy);
    }
    await waitCameraSettled(3500);
    const afterResClick = await page.evaluate(() => ({
      open: window.__AS.streetState().open,
      kind: window.__AS.streetState().kind,
      id: window.__AS.streetState().id,
      name: document.querySelector('#streetInfo .resident-name')?.textContent?.trim() || '',
    }));
    assert.strictEqual(afterResClick.open, true, `${label}: clicking visible resident must stay in Street View`);
    assert.strictEqual(afterResClick.kind, 'resident', `${label}: clicking visible resident must switch to resident card`);
    assert.strictEqual(afterResClick.id, visibleResident.id, `${label}: resident id mismatch after Street View tap`);
    console.log(`${label}: clicked visible resident ${afterResClick.name} in Street View OK`);
  } else {
    console.log(`${label}: no unobstructed resident currently in Street View frustum (skipped gracefully)`);
  }

  // 11. ← Town returns to overview at the exact rotated yaw (~225°)
  await tapOrClick('#streetBack');
  await page.waitForFunction(() => {
    const s = window.__AS.streetState();
    return !s.open && !s.transitioning;
  }, null, { timeout: 3500 });
  await page.waitForTimeout(120);

  const postExit = await page.evaluate(() => ({
    mode: window.__aftersightCamera.mode,
    yaw: window.__aftersightCamera.yaw,
  }));
  assert.strictEqual(postExit.mode, 'town', `${label}: ← Town must return to 'town' overview mode`);
  assert(
    Math.abs(angleDiff(postExit.yaw, rotatedPreStreet.yaw)) < 0.05,
    `${label}: exiting Street View must restore rotated overview yaw (${rotatedPreStreet.yaw.toFixed(3)} -> ${postExit.yaw.toFixed(3)})`,
  );

  // Restore clean default fit before returning
  await page.evaluate(() => window.__AS.renderer.resetCamera({ instant: true }));
  console.log(`${label} 360° map rotation & Street View exploration checks passed.`);
}

async function verifyIosSafariZoomAndPinIntegrity(page) {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.evaluate(() => {
    window.__AS.startNew(202603);
    window.__AS.setDaylight(true);
    window.__AS.renderer.resetCamera({ instant: true });
  });
  await page.waitForTimeout(160);

  // 1. iOS Safari gesturestart/gesturechange/gestureend & multi-touch touchmove/touchstart prevention
  const zoomGuard = await page.evaluate(() => {
    const gStart = new Event('gesturestart', { bubbles: true, cancelable: true });
    document.dispatchEvent(gStart);
    const gChange = new Event('gesturechange', { bubbles: true, cancelable: true });
    document.dispatchEvent(gChange);
    const gEnd = new Event('gestureend', { bubbles: true, cancelable: true });
    document.dispatchEvent(gEnd);

    const makeMultiTouchEvent = (type) => {
      try {
        if (typeof Touch === 'function' && typeof TouchEvent === 'function') {
          const t0 = new Touch({ identifier: 1, target: document.body, clientX: 120, clientY: 260 });
          const t1 = new Touch({ identifier: 2, target: document.body, clientX: 250, clientY: 380 });
          return new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: [t0, t1],
            targetTouches: [t0, t1],
            changedTouches: [t0, t1],
          });
        }
      } catch {
        // Fall back to synthetic cancelable Event with 2 touches
      }
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'touches', {
        value: [
          { identifier: 1, clientX: 120, clientY: 260 },
          { identifier: 2, clientX: 250, clientY: 380 },
        ],
      });
      return ev;
    };

    const ts2 = makeMultiTouchEvent('touchstart');
    document.dispatchEvent(ts2);
    const tm2 = makeMultiTouchEvent('touchmove');
    document.dispatchEvent(tm2);

    // Single-touch touchmove must NOT be cancelled globally (keeps scrollable panels scrollable)
    const tm1 = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(tm1, 'touches', {
      value: [{ identifier: 1, clientX: 180, clientY: 320 }],
    });
    document.dispatchEvent(tm1);

    const htmlStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    const stageStyle = getComputedStyle(document.getElementById('mapStage'));
    return {
      gestureStartPrevented: gStart.defaultPrevented,
      gestureChangePrevented: gChange.defaultPrevented,
      gestureEndPrevented: gEnd.defaultPrevented,
      multiTouchStartPrevented: ts2.defaultPrevented,
      multiTouchMovePrevented: tm2.defaultPrevented,
      singleTouchMovePrevented: tm1.defaultPrevented,
      htmlTouchAction: htmlStyle.touchAction,
      bodyPosition: bodyStyle.position,
      bodyOverscroll: bodyStyle.overscrollBehavior,
      stageTouchAction: stageStyle.touchAction,
    };
  });
  assert.strictEqual(zoomGuard.gestureStartPrevented, true, `gesturestart must be prevented: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.gestureChangePrevented, true, `gesturechange must be prevented: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.gestureEndPrevented, true, `gestureend must be prevented: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.multiTouchStartPrevented, true, `2-finger touchstart must be prevented: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.multiTouchMovePrevented, true, `2-finger touchmove must be prevented: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.singleTouchMovePrevented, false, `1-finger touchmove should remain unblocked for scrollable panels: ${JSON.stringify(zoomGuard)}`);
  assert.strictEqual(zoomGuard.bodyPosition, 'fixed', `body must be position:fixed to prevent Safari scroll/rubber-band: ${JSON.stringify(zoomGuard)}`);

  // Verify map two-finger pinch-to-zoom still works via pointer events despite multi-touch touchmove preventDefault
  const zoomBeforePinch = await page.evaluate(() => window.__AS.cameraState().zoom);
  const pinchCdp = await page.context().newCDPSession(page);
  await pinchCdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 155, y: 330, id: 41 },
      { x: 235, y: 330, id: 42 },
    ],
  });
  for (let s = 1; s <= 6; s++) {
    await pinchCdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 155 - s * 10, y: 330, id: 41 },
        { x: 235 + s * 10, y: 330, id: 42 },
      ],
    });
  }
  await pinchCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pinchCdp.detach();
  await page.waitForTimeout(80);
  const zoomAfterPinch = await page.evaluate(() => window.__AS.cameraState().zoom);
  assert(
    zoomAfterPinch > zoomBeforePinch * 1.18,
    `Map two-finger pinch-to-zoom must still zoom in (${zoomBeforePinch.toFixed(3)} -> ${zoomAfterPinch.toFixed(3)})`,
  );

  // 2. #camera pill fits inside 375px and 390px wide portrait viewports with >= 6px right margin & within bottom safe area
  for (const vp of [
    { width: 375, height: 667, shot: 'iosfix-phone-375.png' },
    { width: 390, height: 664, shot: 'iosfix-phone-390.png' },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera({ instant: true });
      window.__AS.spawnPin('tax_waiver_squeeze');
      window.__AS.spawnPin('bond_crunch');
    });
    await page.waitForTimeout(180);
    const camFit = await page.evaluate(() => {
      const cam = document.getElementById('camera');
      const r = cam.getBoundingClientRect();
      const btns = [...cam.querySelectorAll('button')].map((b) => {
        const br = b.getBoundingClientRect();
        return { id: b.id, left: br.left, right: br.right, top: br.top, bottom: br.bottom, w: br.width, h: br.height };
      });
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        rightMargin: window.innerWidth - r.right,
        bottomMargin: window.innerHeight - r.bottom,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        btns,
      };
    });
    assert.strictEqual(camFit.btns.length, 5, `#camera must contain all 5 buttons at ${vp.width}px: ${JSON.stringify(camFit)}`);
    assert(!camFit.overflowX, `No horizontal overflow at ${vp.width}px: ${JSON.stringify(camFit)}`);
    assert(
      camFit.left >= 6 && camFit.rightMargin >= 6 && camFit.top >= 0 && camFit.bottomMargin >= 6,
      `#camera must fit inside ${vp.width}x${vp.height} with >=6px right & bottom margin: ${JSON.stringify(camFit)}`,
    );
    for (const b of camFit.btns) {
      assert(
        b.left >= camFit.left - 0.5 && b.right <= camFit.right + 0.5 && b.top >= camFit.top - 0.5 && b.bottom <= camFit.bottom + 0.5,
        `#camera button ${b.id} must sit inside pill at ${vp.width}px: ${JSON.stringify({ b, camFit })}`,
      );
    }
    await saveShot(page, vp.shot);
  }

  // 3. Coordinate-space lock & hidden-pin tether guard (regression test for iOS visualViewport viewBox mismatch)
  await page.setViewportSize({ width: 390, height: 664 });
  await page.evaluate(() => {
    window.__AS.startNew(202603);
    window.__AS.setDaylight(true);
    window.__AS.renderer.resetCamera({ instant: true });
    window.__AS.spawnPin('tax_waiver_squeeze');
    window.__AS.spawnPin('bond_crunch');
    window.__AS.triggerResidentEvent('dale');
  });
  await page.waitForTimeout(200);

  const mismatchGuard = await page.evaluate(async () => {
    const origW = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const origH = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 244 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 415 });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const host = document.getElementById('pinLayer');
      const svg = host.querySelector('.pin-tethers');
      const viewBox = svg.getAttribute('viewBox');
      const hostW = host.clientWidth;
      const hostH = host.clientHeight;

      // Also verify hiding all .map-pin elements clears every tether on next frame
      const pinEls = [...host.querySelectorAll('.map-pin')];
      for (const el of pinEls) el.style.opacity = '0';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const tethersWhenPinsHidden = svg.querySelectorAll('.tether-line, .tether-dot').length;
      for (const el of pinEls) el.style.opacity = '';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { viewBox, expectedViewBox: `0 0 ${hostW} ${hostH}`, tethersWhenPinsHidden };
    } finally {
      if (origW) Object.defineProperty(window, 'innerWidth', origW);
      if (origH) Object.defineProperty(window, 'innerHeight', origH);
    }
  });
  assert.strictEqual(
    mismatchGuard.viewBox,
    mismatchGuard.expectedViewBox,
    `tetherSvg viewBox must track #pinLayer layout size even if window.innerWidth diverges: ${JSON.stringify(mismatchGuard)}`,
  );
  assert.strictEqual(
    mismatchGuard.tethersWhenPinsHidden,
    0,
    `No tether lines or dots may render when their .map-pin elements have opacity 0: ${JSON.stringify(mismatchGuard)}`,
  );

  // 4. Every visible on-screen pin, resident pin, tether line, and tether dot must project inside the
  // floating island's screen bounding box after rotating 90/180/270 deg and zooming in.
  // Intentional off-screen edge indicators (.map-pin[data-offscreen="true"]) are verified separately:
  // they must dock cleanly at viewport edges with zero tethers drawn for them.
  const rotAnglesDeg = [90, 180, 270];
  for (const deg of rotAnglesDeg) {
    for (const zoomed of [false, true]) {
      await page.evaluate(
        ({ degVal, doZoom }) => {
          const r = window.__AS.renderer;
          r.resetCamera({ instant: true });
          r.setYaw(Math.PI / 4 + (degVal * Math.PI) / 180, { preserveTarget: false });
          if (doZoom) {
            r.zoomBy(1.75, r.width * 0.5, r.height * 0.5);
          }
        },
        { degVal: deg, doZoom: zoomed },
      );
      await page.waitForTimeout(160);

      const check = await page.evaluate(() => {
        const r = window.__AS.renderer;
        const bounds = r._measureDioramaBounds(r.zoom, r.panX + r.nudgeX, r.panY + r.nudgeY, r.cameraYaw);
        const host = document.getElementById('pinLayer');
        const hostW = host.clientWidth;
        const hostH = host.clientHeight;
        const hostRect = host.getBoundingClientRect();
        const svg = host.querySelector('.pin-tethers');
        const viewBox = svg ? svg.getAttribute('viewBox') : null;

        // Visible portion of island bounds in screen space, plus margin for pins floating above roofs & nudged by collision
        const visMinX = Math.max(0, bounds.minX);
        const visMaxX = Math.min(hostW, bounds.maxX);
        const visMinY = Math.max(0, bounds.minY);
        const visMaxY = Math.min(hostH, bounds.maxY);

        const padX = 62;
        const padTop = 96;
        const padBottom = 56;
        const dotPadX = 28;
        const dotPadTop = 58;
        const dotPadBottom = 28;

        const inIsland = (x, y, px, pt, pb) =>
          x >= bounds.minX - px && x <= bounds.maxX + px && y >= bounds.minY - pt && y <= bounds.maxY + pb;

        const visibleOnScreenPins = [];
        const offscreenEdgePins = [];
        for (const el of document.querySelectorAll('.map-pin')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width * 0.5 - hostRect.left;
          const cy = rect.top + rect.height * 0.5 - hostRect.top;
          const tipY = rect.top + rect.height * 0.86 - hostRect.top;
          if (el.dataset.offscreen === 'true') {
            offscreenEdgePins.push({ cardId: el.dataset.cardId, cx, cy, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
          } else {
            visibleOnScreenPins.push({
              cardId: el.dataset.cardId,
              cx,
              cy,
              tipX: cx,
              tipY,
              inIsland: inIsland(cx, tipY, padX, padTop, padBottom),
            });
          }
        }

        const visibleResidentPins = [];
        for (const el of document.querySelectorAll('.resident-pin')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width * 0.5 - hostRect.left;
          const tipY = rect.top + rect.height * 0.92 - hostRect.top;
          visibleResidentPins.push({
            residentId: el.dataset.residentId,
            cx,
            tipY,
            inIsland: inIsland(cx, tipY, 36, 68, 36),
          });
        }

        const tetherLines = [...(svg?.querySelectorAll('.tether-line') || [])].map((line) => {
          const x1 = parseFloat(line.getAttribute('x1'));
          const y1 = parseFloat(line.getAttribute('y1'));
          const x2 = parseFloat(line.getAttribute('x2'));
          const y2 = parseFloat(line.getAttribute('y2'));
          const nearestPinDist = visibleOnScreenPins.reduce(
            (best, p) => Math.min(best, Math.hypot(p.tipX - x1, p.tipY - 2 - y1)),
            Infinity,
          );
          return {
            x1,
            y1,
            x2,
            y2,
            nearestPinDist,
            pinEndInIsland: inIsland(x1, y1, padX, padTop, padBottom),
            anchorInIsland: inIsland(x2, y2, dotPadX, dotPadTop, dotPadBottom),
          };
        });

        const tetherDots = [...(svg?.querySelectorAll('.tether-dot') || [])].map((dot) => {
          const cx = parseFloat(dot.getAttribute('cx'));
          const cy = parseFloat(dot.getAttribute('cy'));
          return {
            cx,
            cy,
            inIsland: inIsland(cx, cy, dotPadX, dotPadTop, dotPadBottom),
          };
        });

        return {
          hostW,
          hostH,
          viewBox,
          bounds: {
            minX: +bounds.minX.toFixed(1),
            maxX: +bounds.maxX.toFixed(1),
            minY: +bounds.minY.toFixed(1),
            maxY: +bounds.maxY.toFixed(1),
          },
          visBounds: { minX: visMinX, maxX: visMaxX, minY: visMinY, maxY: visMaxY },
          visibleOnScreenPins,
          offscreenEdgePins,
          visibleResidentPins,
          tetherLines,
          tetherDots,
        };
      });

      const tag = `phone rot=${deg}deg ${zoomed ? 'zoomed' : 'fit'}`;
      if (check.tetherLines.length > 0 || check.tetherDots.length > 0) {
        assert.strictEqual(
          check.viewBox,
          `0 0 ${check.hostW} ${check.hostH}`,
          `${tag}: tether SVG viewBox must match #pinLayer size: ${JSON.stringify(check)}`,
        );
      }
      for (const p of check.visibleOnScreenPins) {
        assert(p.inIsland, `${tag}: on-screen pin ${p.cardId} drifted outside island bounds: ${JSON.stringify({ p, bounds: check.bounds })}`);
      }
      for (const ep of check.offscreenEdgePins) {
        assert(
          ep.left >= 0 && ep.right <= check.hostW + 0.5 && ep.top >= 70 && ep.bottom <= check.hostH + 0.5,
          `${tag}: off-screen edge indicator ${ep.cardId} must stay docked inside viewport: ${JSON.stringify(ep)}`,
        );
      }
      for (const rp of check.visibleResidentPins) {
        assert(rp.inIsland, `${tag}: resident pin ${rp.residentId} drifted outside island bounds: ${JSON.stringify({ rp, bounds: check.bounds })}`);
      }
      for (const tl of check.tetherLines) {
        assert(
          tl.nearestPinDist <= 5,
          `${tag}: tether pin end must attach directly to a visible on-screen .map-pin (dist=${tl.nearestPinDist.toFixed(1)}px): ${JSON.stringify(tl)}`,
        );
        assert(
          tl.pinEndInIsland && tl.anchorInIsland,
          `${tag}: tether line drifted outside island bounds: ${JSON.stringify({ tl, bounds: check.bounds })}`,
        );
      }
      for (const td of check.tetherDots) {
        assert(
          td.inIsland,
          `${tag}: tether dot drifted outside island bounds: ${JSON.stringify({ td, bounds: check.bounds })}`,
        );
      }

      if (zoomed) {
        await saveShot(page, `iosfix-phone-rot${deg}-zoomed.png`);
      }
    }
  }
}

async function run() {
  assert(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'dist/index.html missing — run npm run build first');

  // --- 0. STATIC CARD DECK AUDIT ---
  const { CARDS, CARD_BY_ID } = await import('../src/data/cards.js');
  const { getDefaultOutcome } = await import('../src/sim/anchors.js');
  const { RESIDENT_DEFS, RESIDENT_DEF_BY_ID } = await import('../src/data/residents.js');
  assert(CARDS.length >= 145, `Expected >=145 cards, got ${CARDS.length}`);
  assert(RESIDENT_DEFS.length >= 5 && RESIDENT_DEFS.length <= 6, `Expected 5-6 named residents, got ${RESIDENT_DEFS.length}`);
  const followUpParents = new Set();
  let residentHookOptions = 0;
  for (const card of CARDS) {
    if (card.tag === 'Data Center') {
      const combined = `${card.text} ${card.options.map((o) => `${o.label} ${o.hint || ''}`).join(' ')}`.toLowerCase();
      assert(/cool|closed-loop|evaporative/.test(combined), `Data Center card ${card.id} must spell out cooling type`);
      assert(/power|solar|gas|grid|hydro|geothermal/.test(combined), `Data Center card ${card.id} must spell out power source`);
    }
    const def = getDefaultOutcome(card);
    const defTreasury = def.option ? (def.option.effects?.treasury ?? 0) : (def.effects?.treasury ?? 0);
    assert(defTreasury >= 0, `Card ${card.id} default outcome must never be blocked by affordability (got treasury=${defTreasury})`);
    for (const opt of card.options) {
      const e = opt.effects || {};
      const hasCost =
        (e.treasury < 0) ||
        (e.mood < 0) ||
        (e.jobs < 0) ||
        (e.wealthSpread < 0) ||
        (e.trust < 0) ||
        (e.localOwnership < 0) ||
        (e.energyWater < 0) ||
        (e.corporatePresence > 0) ||
        (e.population < 0);
      assert(hasCost, `Card ${card.id} option ${opt.id} has no negative trade-off: ${JSON.stringify(e)}`);
      if (Array.isArray(opt.residents) && opt.residents.length > 0) {
        residentHookOptions++;
        for (const rh of opt.residents) {
          assert(RESIDENT_DEF_BY_ID[rh.who], `Card ${card.id} option ${opt.id} references unknown resident ${rh.who}`);
          assert(!String(rh.headline || '').includes('!'), `Resident headline must not use exclamation marks: ${rh.headline}`);
        }
      }
      for (const d of opt.delayed || []) {
        if (d.followUp) {
          assert(CARD_BY_ID[d.followUp], `Card ${card.id} option ${opt.id} references unknown followUp ${d.followUp}`);
          followUpParents.add(card.id);
        }
      }
    }
  }
  assert(followUpParents.size >= 23, `Expected >=23 cards scheduling follow-up pins, got ${followUpParents.size}`);
  assert(residentHookOptions >= 145, `Expected >=145 card options with resident hooks, got ${residentHookOptions}`);
  console.log(`Static card audit passed: ${CARDS.length} cards, ${followUpParents.size} follow-up parents, ${residentHookOptions} resident-hook options, 0 free-win options.`);

  const { server, url } = await startStaticServer(DIST_DIR);
  const errors = [];

  const browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
    ],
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

    // Audit road network layout for starting town and across every roadStage 0..3
    const roadAudits = await page.evaluate(() => ({
      live: window.__AS.roadAudit(),
      stages: [0, 1, 2, 3].map((stage) => ({ stage, ...window.__AS.roadAudit(stage) })),
    }));
    const checkRoadAudit = (label, audit) => {
      assert.strictEqual(audit.components, 1, `${label}: expected 1 connected road component, got ${audit.components}`);
      assert.strictEqual(audit.deadEnds.length, 0, `${label}: unexpected dead-end/isolated road tiles: ${JSON.stringify(audit.deadEnds)}`);
      assert.strictEqual(audit.doubled.length, 0, `${label}: unexpected doubled parallel road corridors: ${JSON.stringify(audit.doubled)}`);
      assert.strictEqual(
        audit.edgeToEdgeRuns.length,
        1,
        `${label}: expected exactly 1 edge-to-edge highway run, got ${JSON.stringify(audit.edgeToEdgeRuns)}`
      );
      assert.strictEqual(audit.edgeToEdgeRuns[0].axis, 'h', `${label}: edge-to-edge highway should run horizontally`);
      assert.strictEqual(audit.edgeToEdgeRuns[0].line, 8, `${label}: edge-to-edge highway should be Main Street (v=8)`);
    };
    checkRoadAudit('starting town', roadAudits.live);
    for (const s of roadAudits.stages) {
      checkRoadAudit(`roadStage ${s.stage}`, s);
    }

    // Save BEFORE screenshot (early compact valley town in Mar 2026)
    const earlyShot = await saveShot(page, 'v2-evolve-early.png');
    console.log('Saved early town shot:', earlyShot);

    // Verify floating 3D diorama renders on a transparent WebGL canvas over the painted 2D valley backdrop
    const town3dCheck = await page.evaluate(() => {
      const eng = window.__AS.engine;
      const r = window.__AS.renderer;
      r.render(eng.town, eng.agents, eng.state, 0);
      const gl = r.glRenderer.getContext();
      const stats = window.__AS.renderStats();
      const cam = window.__AS.cameraState();
      const readWebGLPx = (cssX, cssY) => {
        const px = Math.max(0, Math.min(r.canvas.width - 1, Math.round(cssX * r.dpr)));
        const py = Math.max(0, Math.min(r.canvas.height - 1, r.canvas.height - 1 - Math.round(cssY * r.dpr)));
        const buf = new Uint8Array(4);
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return [buf[0], buf[1], buf[2], buf[3]];
      };
      const bgCanvas = document.getElementById('backdropCanvas');
      const bgCtx = bgCanvas ? bgCanvas.getContext('2d') : null;
      const readBgPx = (cssX, cssY) => {
        if (!bgCtx) return [0, 0, 0, 0];
        const px = Math.max(0, Math.min(bgCanvas.width - 1, Math.round(cssX * r.dpr)));
        const py = Math.max(0, Math.min(bgCanvas.height - 1, Math.round(cssY * r.dpr)));
        return [...bgCtx.getImageData(px, py, 1, 1).data];
      };
      const cornerWebGL = readWebGLPx(30, 140); // outside floating island -> transparent WebGL pixel
      const bgSkyCol = readBgPx(30, 140); // painted warm sky on #backdropCanvas
      const bgLakeCol = readBgPx(640, 740); // painted shimmering lake below horizon
      const grassPt = window.__AS.projectTile(1, 12);
      const bldgPt = window.__AS.projectTile(9, 6);
      const grassCol = readWebGLPx(grassPt.gx, grassPt.gy);
      const bldgCol = readWebGLPx(bldgPt.x, bldgPt.y);
      const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      return {
        stats,
        cam,
        hasBackdrop: Boolean(bgCanvas && bgCanvas.width > 0 && bgCanvas.height > 0),
        cornerWebGL,
        bgSkyCol,
        bgLakeCol,
        grassCol,
        bldgCol,
        diffSkyLake: dist(bgSkyCol, bgLakeCol),
        diffSkyGrass: dist(bgSkyCol, grassCol),
        diffGrassBldg: dist(grassCol, bldgCol),
      };
    });
    console.log('3D diorama render check:', JSON.stringify(town3dCheck));
    assert(town3dCheck.hasBackdrop, 'Expected #backdropCanvas to exist with non-zero dimensions');
    assert.strictEqual(town3dCheck.stats.webglAlpha, true, 'WebGL canvas must be initialized with alpha: true');
    assert.strictEqual(town3dCheck.stats.clearAlpha, 0, 'WebGL clear alpha must be 0 (transparent)');
    assert.strictEqual(town3dCheck.cornerWebGL[3], 0, `Expected transparent WebGL corner outside floating island, got ${JSON.stringify(town3dCheck.cornerWebGL)}`);
    assert(town3dCheck.bgSkyCol[3] === 255 && town3dCheck.diffSkyLake > 50, `Expected painted sky and lake on #backdropCanvas (${JSON.stringify(town3dCheck)})`);
    assert(town3dCheck.stats.drawCalls > 10 && town3dCheck.stats.drawCalls < 250, `Expected town drawCalls in (10, 250), got ${town3dCheck.stats.drawCalls}`);
    assert(town3dCheck.diffSkyGrass > 40, `Expected painted backdrop and island grass pixels to differ (${JSON.stringify(town3dCheck)})`);
    assert(town3dCheck.diffGrassBldg > 30, `Expected grass and building pixels to differ (${JSON.stringify(town3dCheck)})`);
    assert.strictEqual(town3dCheck.cam.mode, 'town', `Expected initial camera mode 'town', got ${town3dCheck.cam.mode}`);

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

    // Verify map tile inspector tooltip works on open meadow/road tiles
    const tipTilePt = await page.evaluate(() => window.__AS.projectTile(1, 12));
    await page.mouse.click(tipTilePt.gx, tipTilePt.gy);
    await page.waitForSelector('#lotTip:not(.hidden)', { timeout: 2000 });
    const tipText = await page.locator('#lotTip').innerText();
    assert(tipText.length > 3, 'Expected building inspector tooltip text');

    // --- MAP PINS CORE BEHAVIOR (DESKTOP) ---
    // 1. Pins appear on the map over time while the sim keeps running (no auto-opening free-floating card)
    // Start the pin lifetime here, independent of the time taken by the
    // WebGL screenshots and camera checks above.
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.fastForward(1);
    });
    await page.waitForSelector('.map-pin[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 3000 });
    const cardHiddenBeforeTap = await page.locator('#cardHost').evaluate((el) => el.classList.contains('hidden'));
    assert(cardHiddenBeforeTap, 'Decisions must appear as map pins instead of auto-opening a free-floating card');

    // Sim continues advancing with a pin open on the map and spawns a 2nd pin (1-3 active)
    await page.evaluate(() => window.__AS.fastForward(2));
    await page.waitForTimeout(100);
    const multiPinSnap = await page.evaluate(() => window.__AS.snapshot());
    assert(multiPinSnap.pins.length >= 2 && multiPinSnap.pins.length <= 3, `Expected 2-3 active map pins, got ${multiPinSnap.pins.length}`);
    await saveShot(page, 'v2-desktop-pins.png');

    // Hold the two decisions in place while measuring their hit targets.
    // The separate expiry test below advances past the full deadline.
    await page.evaluate(() => window.__AS.engine.setSpeed(0));
    // 2. Pin tap targets are >= 44x44 CSS px across zoom levels
    for (const zFactor of [1, 0.65, 1.8]) {
      if (zFactor !== 1) {
        await page.evaluate((f) => {
          window.__AS.renderer.resetCamera();
          window.__AS.renderer.zoomBy(f);
        }, zFactor);
        await page.waitForTimeout(60);
      }
      const pinBoxes = await page.locator('.map-pin').evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.dataset.cardId, w: r.width, h: r.height };
        })
      );
      for (const b of pinBoxes) {
        assert(b.w >= 44 && b.h >= 44, `Pin ${b.id} tap target too small at zoom x${zFactor}: ${b.w}x${b.h}`);
      }
    }
    await page.evaluate(() => window.__AS.renderer.resetCamera());
    await page.waitForTimeout(100);

    // 3. Tap/pan conflict: dragging > 8px starting ON a pin pans the camera and does NOT open the choice sheet
    const ridgePinBox = await page.locator('.map-pin[data-card-id="keystone_arrival"]').boundingBox();
    assert(ridgePinBox, 'Expected visible bounding box for Cedar Ridge pin');
    const panBeforeDrag = await page.evaluate(() => ({ x: window.__AS.renderer.panX, y: window.__AS.renderer.panY }));
    const startX = ridgePinBox.x + ridgePinBox.width / 2;
    const startY = ridgePinBox.y + ridgePinBox.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 42, startY + 26, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    const afterDrag = await page.evaluate(() => ({
      x: window.__AS.renderer.panX,
      y: window.__AS.renderer.panY,
      openPinId: window.__AS.snapshot().openPinId,
    }));
    assert(
      Math.hypot(afterDrag.x - panBeforeDrag.x, afterDrag.y - panBeforeDrag.y) > 20,
      'Dragging starting on a pin must still pan the camera'
    );
    assert.strictEqual(afterDrag.openPinId, null, 'Dragging starting on a pin must not open its choice sheet');

    // 4. Tapping a pin does NOT trigger a manual pan, opens the anchored choice UI + leader line + tile highlight
    await page.evaluate(() => window.__AS.renderer.resetCamera());
    await page.waitForTimeout(100);
    await page.locator('.map-pin[data-card-id="keystone_arrival"]').click();
    await page.waitForSelector('.decision-card[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 3000 });
    await page.waitForFunction(
      () => !document.getElementById('pinLeader')?.classList.contains('hidden'),
      null,
      { timeout: 3000 }
    );
    const openCheck = await page.evaluate(() => {
      const r = window.__AS.renderer;
      const leader = document.getElementById('pinLeader');
      const card = document.querySelector('.decision-card').getBoundingClientRect();
      return {
        hasManualCamera: r.hasManualCamera,
        focusedPin: r.focusedPin,
        leaderVisible: !leader.classList.contains('hidden'),
        cardLeft: card.left,
        cardRight: card.right,
        cardTop: card.top,
        cardBottom: card.bottom,
      };
    });
    assert.strictEqual(openCheck.hasManualCamera, false, 'Tapping a pin must not mark a manual pan');
    assert(openCheck.focusedPin && openCheck.focusedPin.u === 2 && openCheck.focusedPin.v === 1, 'Focused pin should highlight Cedar Ridge (2,1)');
    assert(openCheck.leaderVisible, 'Leader line should connect anchored desktop popover to the pin');
    await saveShot(page, 'v2-desktop-pin-open.png');

    await page.evaluate(() => window.__AS.engine.setSpeed(1));
    // Dismissing via close button leaves the pin on the map
    await page.click('.card-close');
    await page.waitForSelector('#cardHost', { state: 'hidden', timeout: 2000 });
    assert((await page.locator('.map-pin[data-card-id="keystone_arrival"]').count()) === 1, 'Dismissing sheet should keep pin on map');

    // 5. Choosing builds/changes RIGHT on that anchor tile (construction + highlight pulse + HUD delta floater + resident story pin, zero text pop-ups)
    await page.locator('.map-pin[data-card-id="keystone_arrival"]').click();
    await page.waitForSelector('.choice-btn[data-option="accept_as_is"]', { state: 'visible', timeout: 3000 });
    await page.click('.choice-btn[data-option="accept_as_is"]');
    await page.waitForTimeout(100);
    const afterRidgeChoice = await page.evaluate(() => {
      const snap = window.__AS.snapshot();
      const tile = window.__AS.engine.town.get(2, 1);
      const floaters = [...document.querySelectorAll('#pulseStrip .hud-floater')].map((el) => {
        const fr = el.getBoundingClientRect();
        const labelEl = el.closest('.pulse-item')?.querySelector('.pulse-label');
        const lr = labelEl ? labelEl.getBoundingClientRect() : null;
        return {
          metric: el.dataset.metric,
          text: el.textContent,
          value: Number(el.dataset.value),
          sign: el.dataset.sign,
          top: fr.top,
          labelBottom: lr ? lr.bottom : 0,
        };
      });
      const priya = snap.residents.find((r) => r.id === 'priya');
      const pinEl = document.querySelector('#residentPinLayer .resident-pin[data-resident-id="priya"]');
      const pinRect = pinEl ? pinEl.getBoundingClientRect() : null;
      const priyaWalker = window.__AS.residentWalkers().find((w) => w.id === 'priya');
      return {
        openPinId: snap.openPinId,
        hasPulseAtAnchor: snap.pulses.some((p) => p.u === 2 && p.v === 1),
        phaseAtAnchor: tile?.lot?.phase,
        levelAtAnchor: tile?.lot?.level,
        followupsScheduled: snap.followupsScheduled,
        floaters,
        toastCount: document.querySelectorAll('#toastStack .toast').length,
        headlineCount: document.querySelectorAll('.map-headline').length,
        hasHeadlineLayer: Boolean(document.getElementById('headlineLayer')),
        priya,
        priyaNews: window.__AS.hasResidentNews('priya'),
        priyaPin: pinEl
          ? {
              residentId: pinEl.dataset.residentId,
              text: pinEl.textContent.trim(),
              w: pinRect.width,
              h: pinRect.height,
              cx: pinRect.left + pinRect.width / 2,
              cy: pinRect.top + pinRect.height / 2,
            }
          : null,
        priyaWalker,
      };
    });
    assert.strictEqual(afterRidgeChoice.openPinId, null, 'Choosing should close the choice sheet');
    assert(afterRidgeChoice.hasPulseAtAnchor, 'Choosing on a pin must emit a highlight pulse at the anchor tile (2,1)');
    assert.strictEqual(afterRidgeChoice.phaseAtAnchor, 'constructing', 'Choosing Keystone on Cedar Ridge must start construction at (2,1)');
    assert(afterRidgeChoice.levelAtAnchor >= 2, 'Cedar Ridge anchor lot should upgrade after approval');
    assert(afterRidgeChoice.floaters.length >= 2, `Expected HUD delta floaters after choice, got ${JSON.stringify(afterRidgeChoice.floaters)}`);
    assert.strictEqual(afterRidgeChoice.toastCount, 0, 'Old #toastStack banners must not appear after choices');
    assert.strictEqual(afterRidgeChoice.headlineCount, 0, 'No map headline text pop-ups may appear after resident events');
    assert.strictEqual(afterRidgeChoice.hasHeadlineLayer, false, '#headlineLayer must be removed');
    for (const fl of afterRidgeChoice.floaters) {
      assert(
        fl.top >= fl.labelBottom - 1,
        `Desktop floater ${fl.metric} overlapped its label (floaterTop=${fl.top.toFixed(1)}, labelBottom=${fl.labelBottom.toFixed(1)})`
      );
    }
    assert(afterRidgeChoice.priya && afterRidgeChoice.priya.job === 'Keystone ridge tech', `Expected Priya job to update after accept_as_is, got ${JSON.stringify(afterRidgeChoice.priya)}`);
    assert(afterRidgeChoice.priya.historyCount >= 1, 'Expected Priya resident history to record the event');
    assert.strictEqual(afterRidgeChoice.priyaNews, true, 'Resident event must mark Priya as having unread story news');
    assert(afterRidgeChoice.priyaPin, 'Expected a tappable resident story pin above Priya after choice');
    assert.strictEqual(afterRidgeChoice.priyaPin.text, '', 'Resident story pin must contain zero prose text');
    assert(afterRidgeChoice.priyaPin.w >= 44 && afterRidgeChoice.priyaPin.h >= 44, `Resident pin tap target must be >= 44x44, got ${JSON.stringify(afterRidgeChoice.priyaPin)}`);
    assert(
      afterRidgeChoice.priyaWalker &&
        Math.hypot(afterRidgeChoice.priyaPin.cx - afterRidgeChoice.priyaWalker.x, afterRidgeChoice.priyaPin.cy - afterRidgeChoice.priyaWalker.y) < 90,
      `Resident pin should sit right above Priya walker (${JSON.stringify(afterRidgeChoice.priyaPin)} vs ${JSON.stringify(afterRidgeChoice.priyaWalker)})`
    );
    await page.waitForTimeout(240);
    await saveShot(page, 'v2-desktop-resident-pin.png');
    assert(afterRidgeChoice.followupsScheduled >= 1, 'Accepting Keystone as-is should schedule a delayed map follow-up');

    // 5a-2. Floaters exclude monthly drift: advance several months so drift happens, then choose an option
    // and assert each floater equals ONLY that option's applied delta (never including prior drift)
    const floaterDriftCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      // Advance 4 months so automation & env drift visibly moves meters away from start
      window.__AS.fastForward(4);
      const pin = window.__AS.spawnPin('coop_compute_fund');
      window.__AS.openPin(pin.id);
      const before = {
        forces: { ...window.__AS.engine.state.forces },
        treasury: window.__AS.engine.state.treasury,
      };
      window.__AS.choose('full_coop', pin.id);
      const after = {
        forces: { ...window.__AS.engine.state.forces },
        treasury: window.__AS.engine.state.treasury,
      };
      const impact = window.__AS.lastImpact();
      const floaters = [...document.querySelectorAll('#pulseStrip .hud-floater')].map((el) => ({
        metric: el.dataset.metric,
        value: Number(el.dataset.value),
        text: el.textContent,
        source: el.dataset.source,
      }));
      return { before, after, impact, floaters };
    });
    assert(floaterDriftCheck.floaters.length >= 4, `Expected >=4 floaters on full_coop, got ${JSON.stringify(floaterDriftCheck.floaters)}`);
    assert(
      !floaterDriftCheck.floaters.some((fl) => fl.metric === 'localOwnership'),
      `Must never show localOwnership floater, got ${JSON.stringify(floaterDriftCheck.floaters)}`
    );
    const fullCoopWealthFl = floaterDriftCheck.floaters.find((fl) => fl.metric === 'wealthSpread');
    assert(
      fullCoopWealthFl && fullCoopWealthFl.value > 3,
      `Expected Wealth floater on full_coop to include ownership share (>3), got ${JSON.stringify(fullCoopWealthFl)}`
    );
    for (const fl of floaterDriftCheck.floaters) {
      assert.strictEqual(fl.source, 'choice', `Expected choice floater source, got ${fl.source}`);
      if (fl.metric === 'treasury') {
        const expected = Math.round((floaterDriftCheck.after.treasury - floaterDriftCheck.before.treasury) * 10) / 10;
        assert.strictEqual(fl.value, expected, `Treasury floater ${fl.value} must equal option-only diff ${expected}`);
      } else {
        const expected = Math.round(floaterDriftCheck.after.forces[fl.metric] - floaterDriftCheck.before.forces[fl.metric]);
        assert.strictEqual(fl.value, expected, `Meter ${fl.metric} floater ${fl.value} must equal option-only diff ${expected} (no drift)`);
      }
    }

    // 5a-2b. Ownership-only choice (no direct wealthSpread effect) still raises Wealth, shows Wealth floater, no Owned floater, and appears in Wealth recent choices
    const ownToWealthCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      const pin = window.__AS.spawnPin('coop_compute_fund');
      window.__AS.openPin(pin.id);
      const beforeW = window.__AS.engine.state.forces.wealthSpread;
      window.__AS.choose('small_annex', pin.id);
      const afterW = window.__AS.engine.state.forces.wealthSpread;
      const floaters = [...document.querySelectorAll('#pulseStrip .hud-floater')].map((el) => ({
        metric: el.dataset.metric,
        value: Number(el.dataset.value),
        text: el.textContent,
      }));
      window.__AS.openMeter('wealthSpread');
      const recentLabels = [...document.querySelectorAll('#meterPanel .recent-label')].map((el) => el.textContent.trim());
      const recentDeltas = [...document.querySelectorAll('#meterPanel .recent-delta')].map((el) => el.textContent.trim());
      window.__AS.closeMeter();
      return { beforeW, afterW, floaters, recentLabels, recentDeltas };
    });
    assert(ownToWealthCheck.afterW > ownToWealthCheck.beforeW, `Ownership-only choice small_annex must raise Wealth (${ownToWealthCheck.beforeW} -> ${ownToWealthCheck.afterW})`);
    assert(ownToWealthCheck.floaters.some((fl) => fl.metric === 'wealthSpread' && fl.value > 0), `Expected positive Wealth floater on small_annex, got ${JSON.stringify(ownToWealthCheck.floaters)}`);
    assert(!ownToWealthCheck.floaters.some((fl) => fl.metric === 'localOwnership'), `Must not show Owned floater on small_annex, got ${JSON.stringify(ownToWealthCheck.floaters)}`);
    assert(ownToWealthCheck.recentLabels.length >= 1 && ownToWealthCheck.recentDeltas.some((d) => d.startsWith('+')), `Wealth recent choices must list ownership-changing choice small_annex, got ${JSON.stringify(ownToWealthCheck)}`);

    // 5a-3. Resident walkers, following headlines, news marker, resident card & left-town handling (desktop)
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(120);

    // 6 resident walkers exist and move smoothly while unpaused
    const walkersT0 = await page.evaluate(() => window.__AS.residentWalkers());
    assert.strictEqual(walkersT0.length, 6, `Expected 6 resident walkers at start, got ${walkersT0.length}`);
    for (const w of walkersT0) {
      assert(w.id && w.name && Number.isFinite(w.x) && Number.isFinite(w.y), `Invalid walker entry: ${JSON.stringify(w)}`);
    }
    await page.waitForTimeout(900);
    const walkersT1 = await page.evaluate(() => window.__AS.residentWalkers());
    let movedWalkers = 0;
    for (const w0 of walkersT0) {
      const w1 = walkersT1.find((x) => x.id === w0.id);
      if (w1 && Math.hypot(w1.x - w0.x, w1.y - w0.y) > 2) movedWalkers++;
    }
    assert(movedWalkers >= 4, `Expected resident walkers to move while unpaused, only ${movedWalkers}/6 moved`);

    // Clicking a walker's screen position flies the 3D camera smoothly down to street level;
    // pauses clock; wheel-out flies back to the exact pre-entry town camera
    const targetWalker = walkersT1.find((w) => w.id === 'dale') || walkersT1[0];
    const preWalkerCam = await page.evaluate(() => window.__AS.cameraState());
    const preWalkerZoom = preWalkerCam.zoom;
    await page.mouse.click(targetWalker.x, targetWalker.y);

    // Sample cameraState() mid-flight to prove continuous 3D camera swoop (no cut)
    const midFlightCam = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const samples = [];
          const t0 = performance.now();
          function poll() {
            const c = window.__AS.cameraState();
            samples.push(c);
            if (c.mode === 'flying' && c.position.y < preY * 0.92 && c.position.y > 1.2) {
              resolve({ matched: c, samplesCount: samples.length });
              return;
            }
            if (performance.now() - t0 > 1800 || c.mode === 'street') {
              const flying = samples.find((s) => s.mode === 'flying') || null;
              resolve({ matched: flying, samplesCount: samples.length });
              return;
            }
            requestAnimationFrame(poll);
          }
          const preY = window.__AS.cameraState().position.y;
          requestAnimationFrame(poll);
        }),
    );

    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    const streetResInfo = await page.evaluate(() => {
      const view = document.getElementById('streetView');
      const info = document.getElementById('streetInfo');
      const backRect = document.getElementById('streetBack').getBoundingClientRect();
      const st = window.__AS.streetState();
      const snap = window.__AS.snapshot();
      const cam = window.__AS.cameraState();
      return {
        streetState: st,
        cam,
        snapStreetOpen: snap.streetViewOpen,
        residentId: view.dataset.residentId,
        name: info.querySelector('.resident-name')?.textContent?.trim() || '',
        role: info.querySelector('.resident-role')?.textContent?.trim() || '',
        status: info.querySelector('.resident-status')?.textContent?.trim() || '',
        situation: info.querySelector('.resident-situation')?.textContent?.trim() || '',
        backW: backRect.width,
        backH: backRect.height,
        streetViewOpen: window.__AS.engine.streetViewOpen,
        clockPaused: window.__AS.engine.isClockPaused(),
      };
    });
    assert(
      midFlightCam.matched && midFlightCam.matched.mode === 'flying',
      `Expected mid-flight camera mode 'flying' during swoop: ${JSON.stringify(midFlightCam)}`,
    );
    assert(
      midFlightCam.matched.position.y < preWalkerCam.position.y && midFlightCam.matched.position.y > streetResInfo.cam.position.y,
      `Mid-flight camera y (${midFlightCam.matched.position.y}) must lie between town (${preWalkerCam.position.y}) and street (${streetResInfo.cam.position.y})`,
    );
    assert.strictEqual(streetResInfo.cam.mode, 'street', `Expected landed camera mode 'street', got ${streetResInfo.cam.mode}`);
    assert(streetResInfo.cam.position.y < 2.0, `Expected low eye-level street camera y < 2.0, got ${streetResInfo.cam.position.y}`);
    assert(streetResInfo.cam.fov > preWalkerCam.fov + 10, `Expected wider street FOV (${preWalkerCam.fov} -> ${streetResInfo.cam.fov})`);
    assert.strictEqual(streetResInfo.streetState.kind, 'resident', `Expected resident street view, got ${JSON.stringify(streetResInfo.streetState)}`);
    assert.strictEqual(streetResInfo.streetState.id, targetWalker.id, `Clicking walker ${targetWalker.id} should open their street view, got ${streetResInfo.streetState.id}`);
    assert.strictEqual(streetResInfo.name, targetWalker.name, `Resident street view name mismatch: ${streetResInfo.name}`);
    assert(streetResInfo.role.length > 2 && streetResInfo.status.length > 2 && streetResInfo.situation.length > 5, `Resident street view missing info fields: ${JSON.stringify(streetResInfo)}`);
    assert(streetResInfo.backW >= 44 && streetResInfo.backH >= 44, `Back button target too small: ${streetResInfo.backW}x${streetResInfo.backH}`);
    assert.strictEqual(streetResInfo.streetViewOpen, true, 'Engine should mark streetViewOpen true');
    assert.strictEqual(streetResInfo.snapStreetOpen, true, 'snapshot() must include streetViewOpen: true');
    assert.strictEqual(streetResInfo.clockPaused, true, 'Sim clock must be paused in street view');

    // Verify clock is paused while resident street view is open and resumes when closed via mouse wheel-out
    const resPauseMonth0 = await page.evaluate(() => {
      window.__AS.engine.setSpeed(2);
      return window.__AS.engine.state.month;
    });
    await page.waitForTimeout(2100);
    const resPauseMonthOpen = await page.evaluate(() => window.__AS.engine.state.month);
    assert.strictEqual(resPauseMonthOpen, resPauseMonth0, 'Clock must remain paused while resident street view is open');

    // Wheel-out on desktop exits street view and restores exact pre-entry town camera (position, target, fov, zoom)
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, 140);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    const postWheelCam = await page.evaluate(() => window.__AS.cameraState());
    assert.strictEqual(postWheelCam.mode, 'town', `Expected camera mode 'town' after wheel-out, got ${postWheelCam.mode}`);
    assert(
      Math.abs(postWheelCam.zoom - preWalkerZoom) < 0.01,
      `Wheel-out must restore pre-entry camera zoom (${preWalkerZoom.toFixed(3)} -> ${postWheelCam.zoom.toFixed(3)})`,
    );
    assert(
      Math.abs(postWheelCam.fov - preWalkerCam.fov) < 0.1 &&
        Math.hypot(
          postWheelCam.position.x - preWalkerCam.position.x,
          postWheelCam.position.y - preWalkerCam.position.y,
          postWheelCam.position.z - preWalkerCam.position.z,
        ) < 0.05 &&
        Math.hypot(
          postWheelCam.target.x - preWalkerCam.target.x,
          postWheelCam.target.y - preWalkerCam.target.y,
          postWheelCam.target.z - preWalkerCam.target.z,
        ) < 0.05,
      `Wheel-out must restore exact pre-entry 3D camera (${JSON.stringify(preWalkerCam)} -> ${JSON.stringify(postWheelCam)})`,
    );

    await page
      .waitForFunction((m0) => window.__AS.engine.state.month > m0, resPauseMonth0, { timeout: 4500 })
      .catch(() => {});
    const resPauseMonthClosed = await page.evaluate(() => {
      const m = window.__AS.engine.state.month;
      window.__AS.engine.setSpeed(1);
      return m;
    });
    assert(resPauseMonthClosed > resPauseMonth0, `Clock must resume after closing resident street view (${resPauseMonth0} -> ${resPauseMonthClosed})`);

    // Building street view (desktop): real pointer tap on Town Hall (9, 6), wheel-in stays open, Escape restores camera zoom
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(120);
    const bldgTarget = await page.evaluate(() => {
      const pt = window.__AS.projectTile(9, 6);
      return { x: pt.gx, y: pt.gy, zoom: window.__AS.renderer.zoom };
    });
    await page.mouse.click(bldgTarget.x, bldgTarget.y);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const bldgStreetInfo = await page.evaluate(() => {
      const r = window.__AS.renderer;
      const cam = window.__AS.cameraState();
      const fromPos = r.camera.position.clone();
      const toPos = r.streetRig.curTarget.clone();
      toPos.y = 0.35;
      const clearLOS = r.checkLineOfSight(fromPos, toPos, 9, 6);
      return {
        state: window.__AS.streetState(),
        cam,
        clearLOS,
        title: document.querySelector('#streetInfo .street-bldg-title')?.textContent?.trim() || '',
        sub: document.querySelector('#streetInfo .street-bldg-sub')?.textContent?.trim() || '',
        paused: window.__AS.engine.isClockPaused(),
      };
    });
    assert.strictEqual(bldgStreetInfo.state.kind, 'building', `Expected building street view, got ${JSON.stringify(bldgStreetInfo.state)}`);
    assert.strictEqual(bldgStreetInfo.state.u, 9, `Expected Town Hall u=9, got ${bldgStreetInfo.state.u}`);
    assert.strictEqual(bldgStreetInfo.state.v, 6, `Expected Town Hall v=6, got ${bldgStreetInfo.state.v}`);
    assert.strictEqual(bldgStreetInfo.clearLOS, true, `Town Hall street camera must not be inside a wall and raycast must hit Town Hall first: ${JSON.stringify(bldgStreetInfo.cam)}`);
    assert(bldgStreetInfo.title.includes('Town Hall'), `Expected Town Hall title, got "${bldgStreetInfo.title}"`);
    assert(bldgStreetInfo.sub.length > 3, `Expected building caption subtext, got "${bldgStreetInfo.sub}"`);
    assert.strictEqual(bldgStreetInfo.paused, true, 'Building street view must pause sim clock');

    // Wheel-in inside street view must NOT exit
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(180);
    const stillOpenAfterWheelIn = await page.evaluate(() => window.__AS.streetState().open);
    assert.strictEqual(stillOpenAfterWheelIn, true, 'Wheel-in inside street view must never exit');

    // Escape exits building street view and restores camera zoom
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const postBldgZoom = await page.evaluate(() => window.__AS.renderer.zoom);
    assert(
      Math.abs(postBldgZoom - bldgTarget.zoom) < 0.01,
      `Escape from building street view must restore zoom (${bldgTarget.zoom.toFixed(3)} -> ${postBldgZoom.toFixed(3)})`,
    );

    // Pin tap priority: tapping a map pin opens the pin sheet, NOT street view
    await page.evaluate(() => {
      window.__AS.spawnPin('keystone_arrival');
    });
    await page.waitForSelector('.map-pin[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 2000 });
    await page.locator('.map-pin[data-card-id="keystone_arrival"]').click();
    await page.waitForSelector('#cardHost:not(.hidden)', { state: 'visible', timeout: 2000 });
    const pinPriorityCheck = await page.evaluate(() => ({
      openPinId: window.__AS.engine.openPinId,
      streetOpen: window.__AS.streetState().open,
    }));
    assert(pinPriorityCheck.openPinId, 'Tapping a pin must open its pin sheet');
    assert.strictEqual(pinPriorityCheck.streetOpen, false, 'Tapping a pin must never open street view');
    await page.evaluate(() => window.__AS.closePin());

    // Triggering resident events shows a tappable story pin above each walker (zero text pop-ups);
    // the pin tracks the walker smoothly, tapping it swoops into street view with "Just happened" badge & clears the pin,
    // resident pins hide in street view and reappear for remaining unread residents after zooming out.
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.triggerResidentEvent('dale', {
        text: 'Dale pulled a fresh freight shift down the river highway.',
      });
      window.__AS.triggerResidentEvent('rosa', {
        text: 'Rosa opened a Saturday walk-in clinic hour on Main Street.',
      });
    });
    await page.waitForSelector('#residentPinLayer .resident-pin[data-resident-id="dale"]', { state: 'visible', timeout: 2000 });
    await page.waitForTimeout(100);
    const pinTrack0 = await page.evaluate(() => {
      const el = document.querySelector('#residentPinLayer .resident-pin[data-resident-id="dale"]');
      const r = el.getBoundingClientRect();
      const dale = window.__AS.residentWalkers().find((w) => w.id === 'dale');
      return {
        headlineCount: document.querySelectorAll('.map-headline').length,
        text: el.textContent.trim(),
        w: r.width,
        h: r.height,
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        daleX: dale.x,
        daleY: dale.y,
        visiblePins: window.__AS.residentPins().length,
      };
    });
    assert.strictEqual(pinTrack0.headlineCount, 0, 'Resident event must not show any map text headline pop-up');
    assert.strictEqual(pinTrack0.text, '', 'Resident story pin must have zero prose text');
    assert(pinTrack0.w >= 44 && pinTrack0.h >= 44, `Resident story pin must have >= 44x44 touch target, got ${pinTrack0.w}x${pinTrack0.h}`);
    assert(pinTrack0.visiblePins >= 2, `Expected 2 visible resident story pins (Dale + Rosa), got ${pinTrack0.visiblePins}`);

    await page.waitForTimeout(1200);
    const pinTrack1 = await page.evaluate(() => {
      const el = document.querySelector('#residentPinLayer .resident-pin[data-resident-id="dale"]');
      const r = el.getBoundingClientRect();
      const dale = window.__AS.residentWalkers().find((w) => w.id === 'dale');
      return {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        daleX: dale.x,
        daleY: dale.y,
      };
    });
    const walkerDelta = Math.hypot(pinTrack1.daleX - pinTrack0.daleX, pinTrack1.daleY - pinTrack0.daleY);
    const pinDelta = Math.hypot(pinTrack1.cx - pinTrack0.cx, pinTrack1.cy - pinTrack0.cy);
    assert(walkerDelta > 3, `Expected Dale walker to move during pin tracking, moved ${walkerDelta.toFixed(1)}px`);
    assert(pinDelta > 2, `Expected resident story pin to follow Dale as he moves, pin moved ${pinDelta.toFixed(1)}px`);

    // Tap Dale's resident story pin at its live screen coordinates -> swoops into street-level view, highlights newest event with "Just happened", clears Dale's pin, hides Rosa's pin in street view
    const dalePinTarget = await page.evaluate(() => window.__AS.residentPins().find((p) => p.id === 'dale'));
    assert(dalePinTarget, 'Expected Dale resident story pin to be reported by window.__AS.residentPins()');
    await page.mouse.click(dalePinTarget.x, dalePinTarget.y);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning && s.kind === 'resident' && s.id === 'dale';
    }, null, { timeout: 3000 });
    const afterPinTap = await page.evaluate(() => {
      const infoEl = document.getElementById('streetInfo');
      const newestEl = document.querySelector('#streetInfo .resident-event.is-newest');
      const badgeEl = document.querySelector('#streetInfo .resident-just-happened');
      const pinLayerStyle = getComputedStyle(document.getElementById('residentPinLayer'));
      const infoRect = infoEl ? infoEl.getBoundingClientRect() : null;
      const newestRect = newestEl ? newestEl.getBoundingClientRect() : null;
      return {
        daleNews: window.__AS.hasResidentNews('dale'),
        dalePinCount: document.querySelectorAll('#residentPinLayer .resident-pin[data-resident-id="dale"]').length,
        rosaNews: window.__AS.hasResidentNews('rosa'),
        pinLayerOpacity: parseFloat(pinLayerStyle.opacity),
        hasNewest: Boolean(newestEl),
        newestVisibleInCard: Boolean(
          infoRect && newestRect && newestRect.top >= infoRect.top - 1 && newestRect.bottom <= infoRect.bottom + 1,
        ),
        newestText: newestEl?.textContent?.trim() || '',
        badgeText: badgeEl?.textContent?.trim() || '',
      };
    });
    assert.strictEqual(afterPinTap.daleNews, false, 'Tapping resident story pin must mark Dale news read');
    assert.strictEqual(afterPinTap.dalePinCount, 0, 'Dale story pin must disappear once read');
    assert.strictEqual(afterPinTap.rosaNews, true, 'Other resident unread news (Rosa) must stay unread');
    assert(afterPinTap.pinLayerOpacity < 0.1, `Resident pins must hide while in street view, opacity=${afterPinTap.pinLayerOpacity}`);
    assert(afterPinTap.hasNewest, 'Resident street card must highlight the newest event at top');
    assert.strictEqual(afterPinTap.newestVisibleInCard, true, 'Desktop resident street card must show the "Just happened" story without clipping');
    assert.strictEqual(afterPinTap.badgeText, 'Just happened', `Newest event badge must read "Just happened", got "${afterPinTap.badgeText}"`);
    assert(afterPinTap.newestText.includes('fresh freight shift'), `Newest event should show Dale's event, got "${afterPinTap.newestText}"`);

    // Zoom out back to town view -> Rosa's unread resident story pin reappears!
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    await page.waitForFunction(
      () => parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity) > 0.9,
      null,
      { timeout: 1000 },
    ).catch(() => {});
    const afterZoomOut = await page.evaluate(() => ({
      camMode: window.__AS.cameraState().mode,
      pinLayerOpacity: parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity),
      rosaPinVisible: window.__AS.residentPins().some((p) => p.id === 'rosa'),
      dalePinVisible: window.__AS.residentPins().some((p) => p.id === 'dale'),
    }));
    assert.strictEqual(afterZoomOut.camMode, 'town', 'Escape must return to town view');
    assert(afterZoomOut.pinLayerOpacity > 0.9, 'Resident pin layer must be visible again after zooming out');
    assert.strictEqual(afterZoomOut.rosaPinVisible, true, 'Unread resident story pin (Rosa) must reappear after zooming out');
    assert.strictEqual(afterZoomOut.dalePinVisible, false, 'Read resident story pin (Dale) must stay cleared');

    // Unread resident story pin ages off the map after 4 months while keeping resident history intact
    await page.evaluate(() => {
      window.__AS.fastForward(4);
    });
    await page.waitForTimeout(80);
    const afterNewsExpire = await page.evaluate(() => {
      const rosa = window.__AS.residents().find((r) => r.id === 'rosa');
      return {
        rosaNews: window.__AS.hasResidentNews('rosa'),
        rosaPinVisible: window.__AS.residentPins().some((p) => p.id === 'rosa'),
        rosaHistoryHasClinic: Boolean(rosa?.history?.some((h) => h.text.includes('Saturday walk-in clinic'))),
      };
    });
    assert.strictEqual(afterNewsExpire.rosaNews, false, 'Unread resident story pin (Rosa) must expire after 4 months');
    assert.strictEqual(afterNewsExpire.rosaPinVisible, false, 'Expired resident story pin must leave the map');
    assert.strictEqual(afterNewsExpire.rosaHistoryHasClinic, true, 'Expiring a resident pin must preserve their story history');

    // Tapping a departed resident's home tile opens their street view with Left town status (no walker)
    const leftCheck = await page.evaluate(() => {
      const dale = window.__AS.engine.state.residents.find((r) => r.id === 'dale');
      dale.status = 'left';
      const walkers = window.__AS.residentWalkers();
      const pt = window.__AS.projectTile(dale.u, dale.v);
      return {
        walkerCount: walkers.length,
        hasDaleWalker: walkers.some((w) => w.id === 'dale'),
        gx: pt.gx,
        gy: pt.gy,
      };
    });
    assert.strictEqual(leftCheck.walkerCount, 5, `Setting a resident to 'left' must remove their walker, got ${leftCheck.walkerCount}`);
    assert.strictEqual(leftCheck.hasDaleWalker, false, 'Resident with status left must have no walker');
    await page.mouse.click(leftCheck.gx, leftCheck.gy);
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const leftCardInfo = await page.evaluate(() => ({
      id: document.getElementById('streetView')?.dataset.residentId,
      statusText: document.querySelector('#streetInfo .resident-status')?.textContent?.trim() || '',
    }));
    assert.strictEqual(leftCardInfo.id, 'dale', 'Tapping home tile of a departed resident must open their street view');
    assert.strictEqual(leftCardInfo.statusText, 'Left town', `Expected Left town status on departed resident view, got "${leftCardInfo.statusText}"`);
    await page.locator('#streetBack').click();
    await page.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });

    // 5a-4. 3D WebGL depth-buffer building occlusion: walkers & vehicles behind buildings are occluded,
    // entities in front are visible, and zoomed-in walker name tags remain above buildings
    const occlusionCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      const eng = window.__AS.engine;
      const r = window.__AS.renderer;
      eng.setSpeed(0);
      r.cameraTarget = null;
      r.hasManualCamera = true;
      r.zoom = 2.2;
      r.panX = 10;
      r.panY = 40;
      r._applyTownCamera();

      const dale = eng.agents.residentWalkers.find((w) => w.id === 'dale') || eng.agents.residentWalkers[0];
      const testVeh = { kind: 'car', owner: 'human', u: 8.5, v: 5.5, du: 1, dv: 0, color: '#ff2244' };
      const cleanAgents = {
        ...eng.agents,
        vehicles: [],
        deliveryBots: [],
        walkers: [],
        siteAgents: [],
        siteEffects: [],
        residentWalkers: [],
        puffs: [],
        drones: [],
        boats: [],
      };

      const gl = r.glRenderer.getContext();
      const dpr = r.dpr;
      const samplePatch = (cssX, cssY, half = 3) => {
        const size = half * 2 + 1;
        const x = Math.max(0, Math.min(r.canvas.width - size, Math.round(cssX * dpr) - half));
        const y = Math.max(0, Math.min(r.canvas.height - size, r.canvas.height - 1 - Math.round(cssY * dpr) - half));
        const buf = new Uint8Array(size * size * 4);
        gl.readPixels(x, y, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return Array.from(buf);
      };
      const patchDiff = (a, b) => {
        let sum = 0;
        for (let i = 0; i < a.length; i += 4) {
          sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        }
        return sum;
      };
      const projectPt = (u, v, rawY = 0) => {
        const p = r._projectRaw(u, rawY, v);
        return [p.x, p.y];
      };

      // Render empty scene baseline
      r.render(eng.town, cleanAgents, eng.state, 0);

      // 1) Walker directly behind Town Hall (9,6) at (8.84, 6.25)
      dale.u = 8.84;
      dale.v = 6.25;
      dale.state = 'paused';
      dale.bobPhase = 0;
      const [bwX, bwY] = projectPt(8.84, 6.25, 0.16);
      const baseBehindBody = samplePatch(bwX, bwY);

      r.render(eng.town, { ...cleanAgents, residentWalkers: [dale] }, eng.state, 0);
      const withBehindBody = samplePatch(bwX, bwY);
      const tagEl = document.querySelector(`.walker-tag-wrap[data-resident-id="${dale.id}"] .walker-name-tag`);
      const tagRect = tagEl ? tagEl.getBoundingClientRect() : null;
      const tagVisible = Boolean(tagEl && tagRect && tagRect.width > 12 && tagRect.height > 8);

      // 2) Walker in front of Main St. shop (7,7) at (7.50, 8.16)
      dale.u = 7.50;
      dale.v = 8.16;
      const [fwX, fwY] = projectPt(7.50, 8.16, 0.16);
      r.render(eng.town, cleanAgents, eng.state, 0);
      const baseFrontBody = samplePatch(fwX, fwY);
      r.render(eng.town, { ...cleanAgents, residentWalkers: [dale] }, eng.state, 0);
      const withFrontBody = samplePatch(fwX, fwY);

      // 3) Vehicle directly behind Town Hall (9,6) at (8.84, 6.25)
      const [bvX, bvY] = projectPt(8.84, 6.25, 0.1);
      r.render(eng.town, cleanAgents, eng.state, 0);
      const baseVehBehind = samplePatch(bvX, bvY);
      testVeh.u = 8.84;
      testVeh.v = 6.25;
      r.render(eng.town, { ...cleanAgents, vehicles: [testVeh] }, eng.state, 0);
      const withVehBehind = samplePatch(bvX, bvY);

      // 4) Vehicle in front of Main St. shop (7,7) at (7.50, 8.50)
      const [fvX, fvY] = projectPt(7.50, 8.50, 0.1);
      r.render(eng.town, cleanAgents, eng.state, 0);
      const baseVehFront = samplePatch(fvX, fvY);
      testVeh.u = 7.50;
      testVeh.v = 8.50;
      r.render(eng.town, { ...cleanAgents, vehicles: [testVeh] }, eng.state, 0);
      const withVehFront = samplePatch(fvX, fvY);

      return {
        walkerBehindBodyDiff: patchDiff(baseBehindBody, withBehindBody),
        walkerBehindTagVisible: tagVisible,
        walkerFrontBodyDiff: patchDiff(baseFrontBody, withFrontBody),
        vehBehindDiff: patchDiff(baseVehBehind, withVehBehind),
        vehFrontDiff: patchDiff(baseVehFront, withVehFront),
      };
    });
    console.log('Occlusion pixel check:', occlusionCheck);
    assert.strictEqual(
      occlusionCheck.walkerBehindBodyDiff,
      0,
      `Walker body behind Town Hall must be fully occluded (diff=${occlusionCheck.walkerBehindBodyDiff})`
    );
    assert.strictEqual(
      occlusionCheck.walkerBehindTagVisible,
      true,
      `Zoomed-in walker name tag must stay visible above buildings`
    );
    assert(
      occlusionCheck.walkerFrontBodyDiff > 400,
      `Walker in front of shop must be clearly visible (diff=${occlusionCheck.walkerFrontBodyDiff})`
    );
    assert.strictEqual(
      occlusionCheck.vehBehindDiff,
      0,
      `Vehicle behind Town Hall clock tower must be fully occluded (diff=${occlusionCheck.vehBehindDiff})`
    );
    assert(
      occlusionCheck.vehFrontDiff > 400,
      `Vehicle in front of shop must be clearly visible (diff=${occlusionCheck.vehFrontDiff})`
    );

    // Re-run Keystone accept_as_is to verify follow-up pin spawns 9 months later at (2,1)
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.fastForward(1);
      const p = window.__AS.pins().find((x) => x.cardId === 'keystone_arrival');
      window.__AS.openPin(p.id);
      window.__AS.choose('accept_as_is', p.id);
    });

    // 5b. Follow-up pin spawns 9 months later at the EXACT same tile (2,1) as the original Cedar Ridge pin
    await page.evaluate(() => window.__AS.fastForward(9));
    const followUpSnap = await page.evaluate(() => window.__AS.snapshot());
    const fuPin = followUpSnap.pins.find((p) => p.cardId === 'fu_ridge_wells');
    assert(fuPin, `Expected follow-up pin fu_ridge_wells to spawn after 9 months, active pins: ${JSON.stringify(followUpSnap.pins.map((p) => p.cardId))}`);
    assert.strictEqual(fuPin.u, 2, `Follow-up pin u should match original pin tile (2), got ${fuPin.u}`);
    assert.strictEqual(fuPin.v, 1, `Follow-up pin v should match original pin tile (1), got ${fuPin.v}`);

    // 5c. Unaffordable options are disabled in choice sheet & refused by engine, and negative treasury turns money pill red
    const debtAndAffordCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      const eng = window.__AS.engine;
      eng.state.treasury = -22;
      eng.state.monthlyNet = eng.computeMonthlyCashflow(eng.state);
      eng.onStateChange(eng.state, eng.town);
      const pin = eng.spawnCardPin('coop_compute_fund');
      eng.openPin(pin.id);
      const fullBtn = document.querySelector('.choice-btn[data-option="full_coop"]');
      const smallBtn = document.querySelector('.choice-btn[data-option="small_annex"]');
      const declineBtn = document.querySelector('.choice-btn[data-option="decline_coop"]');
      const cantAffordNote = fullBtn?.querySelector('.choice-cant-afford')?.textContent || '';
      const refused = eng.chooseOption('full_coop', pin.id);
      const fundsEl = document.getElementById('fundsVal');
      const fundsPill = document.querySelector('.pulse-funds');
      return {
        fullDisabled: Boolean(fullBtn?.disabled),
        fullUnaffordableClass: Boolean(fullBtn?.classList.contains('unaffordable')),
        smallDisabled: Boolean(smallBtn?.disabled),
        declineDisabled: Boolean(declineBtn?.disabled),
        cantAffordNote,
        refused,
        fundsText: fundsEl?.textContent,
        fundsLevel: fundsEl?.dataset.level,
        fundsNegative: fundsPill?.dataset.negative,
      };
    });
    assert.strictEqual(debtAndAffordCheck.fullDisabled, true, 'Unaffordable full_coop (-$11M at -$22M) must be disabled');
    assert.strictEqual(debtAndAffordCheck.fullUnaffordableClass, true, 'Unaffordable button must have unaffordable class');
    assert(debtAndAffordCheck.cantAffordNote.toLowerCase().includes('afford'), `Expected can't afford note, got "${debtAndAffordCheck.cantAffordNote}"`);
    assert.strictEqual(debtAndAffordCheck.smallDisabled, true, 'small_annex (-$4M at -$22M -> -$26M < -$25M) must also be disabled');
    assert.strictEqual(debtAndAffordCheck.declineDisabled, false, '$0 default option must remain enabled');
    assert.strictEqual(debtAndAffordCheck.refused, null, 'chooseOption must refuse unaffordable option');
    assert.strictEqual(debtAndAffordCheck.fundsText, '-$22M', `Expected -$22M in HUD, got ${debtAndAffordCheck.fundsText}`);
    assert.strictEqual(debtAndAffordCheck.fundsLevel, 'red', `Negative treasury must set funds level red, got ${debtAndAffordCheck.fundsLevel}`);
    assert.strictEqual(debtAndAffordCheck.fundsNegative, 'true', 'Negative treasury must mark .pulse-funds negative');

    // 5d. Meters reach red state in the HUD when town is neglected (do-nothing)
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.fastForward(30);
    });
    const redHudCheck = await page.evaluate(() => ({
      mood: document.getElementById('barMood')?.dataset.level,
      wealth: document.getElementById('barWealth')?.dataset.level,
      land: document.getElementById('barLand')?.dataset.level,
      popLevel: document.querySelector('#pulseStrip .pulse-item[data-metric="population"]')?.dataset.level || null,
      redCount: document.querySelectorAll('#pulseStrip .pulse-track > i[data-level="red"]').length,
    }));
    assert(
      redHudCheck.mood === 'red' || redHudCheck.wealth === 'red',
      `Expected mood or wealth HUD bar to turn red after 30 months of neglect, got ${JSON.stringify(redHudCheck)}`
    );
    assert.strictEqual(redHudCheck.popLevel, null, `Population item must never receive a data-level attribute, got ${redHudCheck.popLevel}`);
    await saveShot(page, 'v2-desktop-red-hud.png');

    // 6. Ignored pin expires after ~4 in-game months and applies the default outcome + visible expiry effect
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.fastForward(1); // month 1: keystone_arrival spawns at (2,1), expiresMonth = 5
    });
    const beforeExpire = await page.evaluate(() => window.__AS.snapshot());
    assert(beforeExpire.pins.some((p) => p.cardId === 'keystone_arrival'), 'Keystone pin should spawn at month 1');
    await page.evaluate(() => window.__AS.fastForward(4)); // month 5: keystone_arrival expires -> default 'reject' (keystoneLeft)
    const afterExpire = await page.evaluate(() => {
      const snap = window.__AS.snapshot();
      const toastCount = document.querySelectorAll('#toastStack .toast').length;
      const dale = snap.residents.find((r) => r.id === 'dale');
      return {
        expiredPins: snap.expiredPins,
        hasKeystonePin: snap.pins.some((p) => p.cardId === 'keystone_arrival'),
        keystoneLeft: snap.flags.includes('keystoneLeft'),
        hasExpirePulse: snap.pulses.some((p) => p.u === 2 && p.v === 1 && p.tone === 'expire'),
        puffsCount: window.__AS.engine.agents.puffs.length,
        toastCount,
        headlineCount: document.querySelectorAll('.map-headline').length,
        daleStatus: dale?.status,
        daleHasPin: window.__AS.hasResidentNews('dale'),
      };
    });
    assert(afterExpire.expiredPins >= 1, `Expected ignored pin to expire, got expiredPins=${afterExpire.expiredPins}`);
    assert(!afterExpire.hasKeystonePin, 'Expired pin must be removed from the map');
    assert(afterExpire.keystoneLeft, 'Expired keystone_arrival pin should apply default choice (keystoneLeft)');
    assert(afterExpire.hasExpirePulse && afterExpire.puffsCount > 0, 'Expired pin should show brief fade/puff at its anchor tile');
    assert.strictEqual(afterExpire.toastCount, 0, 'Expired pin must not show old #toastStack banners');
    assert.strictEqual(afterExpire.headlineCount, 0, 'Expired pin must not pop up map text headlines');
    assert.strictEqual(afterExpire.daleStatus, 'struggling', 'Expired keystone_arrival default (reject) should update Dale');
    assert.strictEqual(afterExpire.daleHasPin, true, 'Expired keystone_arrival resident update should show Dale story pin');

    // 7. Legacy v3 save migration test (activeCardId converts cleanly to a map pin)
    const migratedOk = await page.evaluate(() => {
      const legacy = {
        version: 3,
        seed: 202603,
        month: 6,
        population: 12100,
        treasury: 14,
        monthlyNet: 0.1,
        highestMilestone: 0,
        roadStage: 0,
        tileMeta: {},
        forces: { jobs: 62, wealthSpread: 54, trust: 58, localOwnership: 18, corporatePresence: 12, energyWater: 74, mood: 60 },
        flags: {},
        seenCards: { keystone_arrival: 1 },
        cooldowns: {},
        cardQueue: [],
        delayed: [],
        decisionsMade: 1,
        history: [],
        nextCardMonth: 8,
        activeCardId: 'coop_compute_fund',
      };
      localStorage.setItem('aftersight_v2_save', JSON.stringify(legacy));
      return window.__AS.engine.loadSavedGame();
    });
    assert(migratedOk, 'Legacy v3 save must load cleanly');
    const migratedSnap = await page.evaluate(() => window.__AS.snapshot());
    assert(
      migratedSnap.pins.some((p) => p.cardId === 'coop_compute_fund' && p.u === 6 && p.v === 6),
      'Legacy v3 activeCardId should migrate into a map pin at its anchor (6,6)'
    );
    assert.strictEqual(
      migratedSnap.residents.length,
      6,
      `Legacy save without residents must create the fresh resident cast, got ${migratedSnap.residents.length}`
    );

    // 7b. Strip structure (no Owned, Population in strip, no header #popLabel), Wealth label, tappable meter details panels, pause, cashflow & legacy save migration
    const stripStructure = await page.evaluate(() => {
      const items = [...document.querySelectorAll('#pulseStrip .pulse-item')];
      const metrics = items.map((el) => el.dataset.metric);
      const wealthItem = document.querySelector('#pulseStrip .pulse-item[data-metric="wealthSpread"]');
      const envItem = document.querySelector('#pulseStrip .pulse-item[data-metric="energyWater"]');
      const popItem = document.querySelector('#pulseStrip .pulse-item[data-metric="population"]');
      const longLbl = envItem?.querySelector('.long-label');
      return {
        metrics,
        hasLocalOwn: Boolean(document.querySelector('#pulseStrip [data-metric="localOwnership"]')),
        hasHeaderPopLabel: Boolean(document.getElementById('popLabel')),
        wealthText: wealthItem?.querySelector('.pulse-label')?.textContent?.trim() || '',
        wealthTitle: wealthItem?.getAttribute('title') || '',
        envText: (longLbl && getComputedStyle(longLbl).display !== 'none' ? longLbl.textContent : envItem?.querySelector('.pulse-label')?.textContent || '').trim(),
        envTitle: envItem?.getAttribute('title') || '',
        envRole: envItem?.getAttribute('role') || '',
        popRole: popItem?.getAttribute('role') || '',
        popVal: document.getElementById('popVal')?.textContent?.trim() || '',
        popTrend: document.getElementById('popTrend')?.textContent?.trim() || '',
        popLevel: popItem?.dataset.level || null,
        popAria: popItem?.getAttribute('aria-label') || '',
      };
    });
    assert.deepStrictEqual(
      stripStructure.metrics,
      ['mood', 'wealthSpread', 'energyWater', 'population', 'treasury'],
      `Pulse strip order must be [mood, wealthSpread, energyWater, population, treasury], got ${JSON.stringify(stripStructure.metrics)}`
    );
    assert.strictEqual(stripStructure.hasLocalOwn, false, 'localOwnership pulse item must be removed');
    assert.strictEqual(stripStructure.hasHeaderPopLabel, false, 'Header #popLabel must be removed');
    assert.strictEqual(stripStructure.wealthText, 'Wealth', `Desktop Wealth label must read "Wealth", got "${stripStructure.wealthText}"`);
    assert.strictEqual(stripStructure.wealthTitle, 'Wealth', `Wealth title attribute must read "Wealth", got "${stripStructure.wealthTitle}"`);
    assert.strictEqual(stripStructure.envText, 'Environment', `Desktop energyWater label must read "Environment", got "${stripStructure.envText}"`);
    assert.strictEqual(stripStructure.envTitle, 'River water, clean air & power grid', 'Environment title attribute must match');
    assert.strictEqual(stripStructure.envRole, 'button', 'Pulse item must have role="button"');
    assert.strictEqual(stripStructure.popRole, 'button', 'Population pulse item must have role="button"');
    assert(stripStructure.popVal.length > 0, 'Population value must be visible in strip');
    assert(['↑', '↓', '→'].includes(stripStructure.popTrend), `Population trend arrow must be ↑/↓/→, got "${stripStructure.popTrend}"`);
    assert.strictEqual(stripStructure.popLevel, null, 'Population item must never get a data-level');
    assert(stripStructure.popAria.startsWith('Population:'), `Population aria-label must describe population & trend, got "${stripStructure.popAria}"`);

    // Build ~24 months of history with real choices that move Wealth/Ownership, Environment, Population & Funds
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      const kPin = window.__AS.spawnPin('keystone_arrival');
      window.__AS.choose('demand_terms', kPin.id);
      const sPin = window.__AS.spawnPin('solar_microgrid');
      window.__AS.choose('solar_coop', sPin.id);
      window.__AS.fastForward(24);
      window.__AS.engine.setSpeed(0);
    });
    await page.waitForTimeout(100);

    const historyAfter24 = await page.evaluate(() => ({
      month: window.__AS.engine.state.month,
      histLen: window.__AS.engine.state.meterHistory.length,
      impactLen: window.__AS.engine.state.impactLog.length,
      popHasHistory: window.__AS.engine.state.meterHistory.every((pt) => typeof pt.population === 'number'),
      popTrend: document.getElementById('popTrend')?.textContent?.trim() || '',
    }));
    assert.strictEqual(historyAfter24.month, 24, 'Expected 24 months elapsed');
    assert.strictEqual(historyAfter24.histLen, 25, `Expected 25 meterHistory points (month 0..24), got ${historyAfter24.histLen}`);
    assert(historyAfter24.popHasHistory, 'Every meterHistory snapshot must record population');
    assert(['↑', '↓', '→'].includes(historyAfter24.popTrend), `Expected valid population trend arrow, got "${historyAfter24.popTrend}"`);
    assert(historyAfter24.impactLen >= 2, `Expected >=2 impactLog entries after choices, got ${historyAfter24.impactLen}`);

    const METER_EXPECT = [
      { key: 'mood', name: 'Mood', kind: 'percent' },
      { key: 'wealthSpread', name: 'Wealth', kind: 'percent' },
      { key: 'energyWater', name: 'Environment', kind: 'percent' },
      { key: 'population', name: 'Population', kind: 'population' },
      { key: 'treasury', name: 'Funds', kind: 'treasury' },
    ];

    for (const m of METER_EXPECT) {
      await page.locator(`#pulseStrip .pulse-item[data-metric="${m.key}"]`).click();
      await page.waitForSelector('#meterPanel:not(.hidden)', { state: 'visible', timeout: 2500 });
      const info = await page.evaluate((key) => {
        const panel = document.getElementById('meterPanel');
        const pulse = document.getElementById('pulseStrip').getBoundingClientRect();
        const rect = panel.getBoundingClientRect();
        const svg = panel.querySelector('svg.meter-chart-svg');
        const paths = [...(svg?.querySelectorAll('path.chart-line') || [])].map((p) => p.getAttribute('d') || '');
        const band40 = Boolean(svg?.querySelector('[data-band="40"]'));
        const band65 = Boolean(svg?.querySelector('[data-band="65"]'));
        const band0 = Boolean(svg?.querySelector('[data-band="0"]'));
        const bandRects = svg ? svg.querySelectorAll('rect').length : 0;
        const cfRows = [...panel.querySelectorAll('[data-cashflow-row]')].map((el) => el.dataset.cashflowRow);
        const cfDrivers = [...panel.querySelectorAll('[data-cashflow-driver]')].map((el) => ({
          id: el.dataset.cashflowDriver,
          text: el.textContent.trim(),
        }));
        const factorTexts = [...panel.querySelectorAll('.factor-chip')].map((el) => el.textContent.trim());
        const recentCount = panel.querySelectorAll('.recent-item').length;
        const recentLabels = [...panel.querySelectorAll('.recent-label')].map((el) => el.textContent.trim());
        const recentDeltas = [...panel.querySelectorAll('.recent-delta')].map((el) => el.textContent.trim());
        return {
          metric: panel.dataset.metric,
          level: panel.dataset.level,
          name: panel.querySelector('.meter-name')?.textContent?.trim() || '',
          def: panel.querySelector('.meter-def')?.textContent?.trim() || '',
          top: rect.top,
          left: rect.left,
          right: rect.right,
          pulseBottom: pulse.bottom,
          vw: window.innerWidth,
          hasSvg: Boolean(svg),
          pathCount: paths.filter((d) => d.length > 5).length,
          band40,
          band65,
          band0,
          bandRects,
          cfRows,
          cfDrivers,
          factorTexts,
          recentCount,
          recentLabels,
          recentDeltas,
          cf: window.__AS.cashflow(),
          monthlyNet: window.__AS.engine.state.monthlyNet,
        };
      }, m.key);
      assert.strictEqual(info.metric, m.key, `Panel metric mismatch for ${m.key}`);
      assert.strictEqual(info.name, m.name, `Panel name mismatch for ${m.key}: got "${info.name}"`);
      assert(info.def.length > 10, `Panel definition missing for ${m.key}`);
      assert(info.hasSvg && info.pathCount >= 1, `Panel SVG chart line missing data for ${m.key}`);
      assert(info.top >= info.pulseBottom - 1, `Desktop panel must sit below pulse strip (${info.top} >= ${info.pulseBottom})`);
      assert(info.left >= 0 && info.right <= info.vw + 1, `Desktop panel must stay inside viewport for ${m.key}`);
      if (m.kind === 'treasury') {
        assert(info.band0, 'Funds chart must include $0 dashed line');
        assert(
          ['income', 'upkeep', 'interest', 'net'].every((r) => info.cfRows.includes(r)),
          `Funds panel must show income/upkeep/interest/net rows, got ${JSON.stringify(info.cfRows)}`
        );
        assert(
          info.cfDrivers.length >= 1 && info.cfDrivers.every((d) => /\$/.test(d.text)),
          `Funds panel must show itemized cashflow driver chips with $ amounts, got ${JSON.stringify(info.cfDrivers)}`
        );
        assert.strictEqual(info.cf.net, info.monthlyNet, `Breakdown net (${info.cf.net}) must equal state.monthlyNet (${info.monthlyNet})`);
        assert(info.recentCount >= 1 && info.recentDeltas.some((d) => d.includes('$')), `Funds recent choices should show a $ delta, got ${JSON.stringify(info.recentDeltas)}`);
      } else if (m.kind === 'population') {
        assert.strictEqual(info.level, 'neutral', `Population panel must be neutral, got ${info.level}`);
        assert(!info.band40 && !info.band65 && !info.band0, 'Population chart must have no band or zero lines');
        assert.strictEqual(info.bandRects, 0, 'Population chart must have no color band rects');
        assert(info.recentCount >= 1 && info.recentDeltas.some((d) => /^[+−-]\d/.test(d)), `Population recent choices should show people delta from solar_coop, got ${JSON.stringify(info.recentDeltas)}`);
      } else {
        assert(info.band40 && info.band65, `${m.key} chart must include 40 and 65 band lines`);
      }
      if (m.key === 'wealthSpread') {
        assert(info.recentCount >= 2, `Wealth recent choices should include both demand_terms (ownership-only) and solar_coop, got ${JSON.stringify(info.recentLabels)}`);
        assert(
          info.factorTexts.some((t) => t.startsWith('Local ownership')),
          `Wealth drivers must name Local ownership clearly, got ${JSON.stringify(info.factorTexts)}`
        );
      }
      if (m.key === 'energyWater') {
        assert(info.recentCount >= 1 && info.recentDeltas.some((d) => /[+−-]/.test(d)), 'Environment recent choices should show solar co-op delta');
        await page.waitForTimeout(220);
        await saveShot(page, 'v2-desktop-meter-env.png');
        console.log('Saved desktop Environment meter shot:', path.join(OUT_DIR, 'v2-desktop-meter-env.png'));
      }
      await page.locator('#meterPanel .meter-close').click();
      await page.waitForSelector('#meterPanel', { state: 'hidden', timeout: 2000 });
    }

    // Funds panel Town Hall bridge: during deficit, jumping from Funds closes panel and opens Town Hall
    const fundsHallCheck = await page.evaluate(() => {
      const s = window.__AS.engine.state;
      const prevTreasury = s.treasury;
      s.treasury = -4;
      window.__AS.openMeter('treasury');
      const btn = document.querySelector('#meterPanel .meter-hall-btn');
      const result = {
        hasBtn: Boolean(btn),
        section: btn?.dataset.hallSection || null,
        label: btn?.textContent?.trim() || '',
      };
      if (btn) btn.click();
      const hallOpen = Boolean(document.getElementById('hallPanel')?.open);
      const meterClosed = !window.__AS.meterPanel.isOpen();
      window.__AS.hall.close();
      s.treasury = prevTreasury;
      window.__AS.hud.update(s, window.__AS.engine.speed);
      return { ...result, hallOpen, meterClosed };
    });
    assert(fundsHallCheck.hasBtn, `Expected Town Hall link inside Funds panel during deficit, got ${JSON.stringify(fundsHallCheck)}`);
    assert(fundsHallCheck.hallOpen && fundsHallCheck.meterClosed, `Clicking Funds Town Hall button must close Funds and open Town Hall, got ${JSON.stringify(fundsHallCheck)}`);

    // Pause while meter panel is open; resumes after closing
    await page.locator('#pulseStrip .pulse-item[data-metric="energyWater"]').click();
    await page.waitForSelector('#meterPanel:not(.hidden)', { state: 'visible', timeout: 2000 });
    const pauseMonthBefore = await page.evaluate(() => {
      window.__AS.engine.setSpeed(2);
      return window.__AS.engine.state.month;
    });
    await page.waitForTimeout(2200);
    const pauseMonthWhileOpen = await page.evaluate(() => window.__AS.engine.state.month);
    assert.strictEqual(pauseMonthWhileOpen, pauseMonthBefore, 'Month must not advance while meter panel is open');

    // Close via Escape and verify simulation resumes
    await page.keyboard.press('Escape');
    await page.waitForSelector('#meterPanel', { state: 'hidden', timeout: 2000 });
    await page.waitForTimeout(2300);
    const pauseMonthAfterClose = await page.evaluate(() => {
      const m = window.__AS.engine.state.month;
      window.__AS.engine.setSpeed(0);
      return m;
    });
    assert(pauseMonthAfterClose > pauseMonthBefore, `Month must resume advancing after closing meter panel (${pauseMonthBefore} -> ${pauseMonthAfterClose})`);

    // Mutual exclusion: opening pin closes meter panel and vice versa
    const mutEx = await page.evaluate(() => {
      const pin = window.__AS.spawnPin('coop_compute_fund');
      window.__AS.openMeter('mood');
      const meterWasOpen = window.__AS.engine.meterPanelOpen;
      window.__AS.openPin(pin.id);
      const afterPin = { openPinId: window.__AS.engine.openPinId, meterPanelOpen: window.__AS.engine.meterPanelOpen };
      window.__AS.openMeter('energyWater');
      const afterMeter = { openPinId: window.__AS.engine.openPinId, meterPanelOpen: window.__AS.engine.meterPanelOpen };
      window.__AS.closeMeter();
      return { meterWasOpen, afterPin, afterMeter };
    });
    assert(mutEx.meterWasOpen, 'Meter panel should be open before opening pin');
    assert(mutEx.afterPin.openPinId && !mutEx.afterPin.meterPanelOpen, 'Opening pin must close meter panel');
    assert(!mutEx.afterMeter.openPinId && mutEx.afterMeter.meterPanelOpen, 'Opening meter panel must close pin sheet');

    // History cap (240) + save/reload persistence + legacy v6 migration
    const persistenceCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      const pin = window.__AS.spawnPin('solar_microgrid');
      window.__AS.choose('solar_coop', pin.id);
      window.__AS.fastForward(255);
      const beforeHistLen = window.__AS.engine.state.meterHistory.length;
      const beforeFirstM = window.__AS.engine.state.meterHistory[0].m;
      const beforeImpactLen = window.__AS.engine.state.impactLog.length;
      window.__AS.engine.save();
      const loaded = window.__AS.engine.loadSavedGame();
      const afterHistLen = window.__AS.engine.state.meterHistory.length;
      const afterImpactLen = window.__AS.engine.state.impactLog.length;

      // Legacy v6 save without meterHistory / impactLog
      const legacyV6 = {
        version: 6,
        seed: 202603,
        month: 10,
        population: 12400,
        treasury: 9,
        monthlyNet: 0.2,
        highestMilestone: 0,
        roadStage: 0,
        tileMeta: {},
        forces: { jobs: 60, wealthSpread: 55, trust: 58, localOwnership: 22, corporatePresence: 14, energyWater: 70, mood: 61 },
        flags: {},
        seenCards: {},
        cooldowns: {},
        cardQueue: [],
        delayed: [],
        decisionsMade: 2,
        expiredPins: 0,
        followupsScheduled: 0,
        history: [],
        nextPinMonth: 12,
        pins: [],
        pinSeq: 1,
        residents: [],
      };
      localStorage.setItem('aftersight_v2_save', JSON.stringify(legacyV6));
      const v6Loaded = window.__AS.engine.loadSavedGame();
      const v6State = {
        version: window.__AS.engine.state.version,
        histLen: window.__AS.engine.state.meterHistory.length,
        histMonth: window.__AS.engine.state.meterHistory[0]?.m,
        histPop: window.__AS.engine.state.meterHistory[0]?.population,
        impactLen: window.__AS.engine.state.impactLog.length,
      };

      // Legacy v7 save with meterHistory points missing population
      const legacyNoPop = {
        ...legacyV6,
        version: 7,
        meterHistory: [
          { m: 7, mood: 60, localOwnership: 20, wealthSpread: 54, energyWater: 71, treasury: 10 },
          { m: 8, mood: 61, localOwnership: 21, wealthSpread: 55, energyWater: 70, treasury: 9.5 },
          { m: 9, mood: 61, localOwnership: 22, wealthSpread: 55, energyWater: 70, treasury: 9.2 },
          { m: 10, mood: 61, localOwnership: 22, wealthSpread: 55, energyWater: 70, treasury: 9 },
        ],
        impactLog: [],
      };
      localStorage.setItem('aftersight_v2_save', JSON.stringify(legacyNoPop));
      const noPopLoaded = window.__AS.engine.loadSavedGame();
      window.__AS.openMeter('population');
      const noPopPanel = {
        open: window.__AS.meterPanel.isOpen(),
        name: document.querySelector('#meterPanel .meter-name')?.textContent?.trim() || '',
        hasLine: Boolean(document.querySelector('#meterPanel svg.meter-chart-svg path.chart-line')),
      };
      window.__AS.closeMeter();
      return { beforeHistLen, beforeFirstM, beforeImpactLen, loaded, afterHistLen, afterImpactLen, v6Loaded, v6State, noPopLoaded, noPopPanel };
    });
    assert.strictEqual(persistenceCheck.beforeHistLen, 240, `meterHistory must cap at 240, got ${persistenceCheck.beforeHistLen}`);
    assert(persistenceCheck.beforeFirstM > 0, `Capped meterHistory must drop oldest entries, first month=${persistenceCheck.beforeFirstM}`);
    assert(persistenceCheck.loaded && persistenceCheck.afterHistLen === 240 && persistenceCheck.afterImpactLen === persistenceCheck.beforeImpactLen, 'Save + reload must preserve meterHistory and impactLog');
    assert(persistenceCheck.v6Loaded, 'Legacy v6 save without meterHistory/impactLog must load cleanly');
    assert.strictEqual(persistenceCheck.v6State.version, 7, 'Loaded v6 save must migrate to version 7');
    assert.strictEqual(persistenceCheck.v6State.histLen, 1, 'Migrated v6 save must initialize 1 meterHistory point');
    assert.strictEqual(persistenceCheck.v6State.histMonth, 10, 'Migrated v6 meterHistory point must match saved month');
    assert.strictEqual(persistenceCheck.v6State.histPop, 12400, 'Migrated v6 meterHistory point must seed population');
    assert.strictEqual(persistenceCheck.v6State.impactLen, 0, 'Migrated v6 save must initialize empty impactLog');
    assert(persistenceCheck.noPopLoaded, 'Legacy save without population in meterHistory must load cleanly');
    assert(persistenceCheck.noPopPanel.open && persistenceCheck.noPopPanel.name === 'Population' && persistenceCheck.noPopPanel.hasLine, `Legacy save without population history must still render Population chart line: ${JSON.stringify(persistenceCheck.noPopPanel)}`);

    // Reset fresh for full 54-month Thriving playtest through real map pins
    await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });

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

    // Advance 4 calm months with no pending pins so final constructions complete cleanly
    await page.evaluate(() => {
      window.__AS.engine.state.nextPinMonth = window.__AS.engine.state.month + 10;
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
        for (let i = 0; i < 45 && ids.length < 12; i++) {
          window.__AS.fastForward(1);
          const pins = window.__AS.pins();
          if (pins.length > 0) {
            const p = pins[0];
            window.__AS.openPin(p.id);
            const c = window.__AS.activeCard();
            if (c) {
              ids.push(c.id);
              window.__AS.choose(c.options[0].id, p.id);
            }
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
        ridgeObservatory: true,
        geothermalVault: true,
        bathhouseCommons: true,
        childcareCommons: true,
        elderCareCoop: true,
        sabbaticalCommons: true,
        centuryTrust: true,
        solarCoop: true,
        regionalSolidarity: true,
        seasonalBatteryDome: true,
        orchardCannery: true,
        postalCommons: true,
        hubSolarAnnex: true,
        medicDroneCoop: true,
        creditUnionCoop: true,
        districtHeatHub: true,
        riverAmphitheater: true,
        robotRefurbCoop: true,
        railTransferCoop: true,
        craftRowCoop: true,
        wildflowerCorridors: true,
        commonsTimeStudio: true,
        solarHydroCommons: true,
        watershedRights: true,
        timebankCoop: true,
        agriComputeBarn: true,
        riverWaterbus: true,
        farmWaterProtected: true,
        carFreeMainSt: true,
      });
      eng.advanceOneMonth();
      const depot0 = eng.town.get(6, 13).lot.archetype;
      const depot1 = eng.town.get(7, 13).lot.archetype;
      const school1 = eng.town.get(10, 9).lot.archetype;
      const clinic0 = eng.town.get(9, 10).lot.archetype;
      const clinic1 = eng.town.get(10, 10).lot.archetype;
      const riverEast = eng.town.get(15, 6).lot.archetype;
      const riverBathhouse = eng.town.get(15, 7).lot.archetype;
      const ridgeObs = eng.town.get(3, 2).lot.archetype;
      const ridgeGeo = eng.town.get(2, 2).lot.archetype;
      const mapleNursery = eng.town.get(9, 11).lot.archetype;
      const mapleElder = eng.town.get(11, 11).lot.archetype;
      const sabbaticalStudio = eng.town.get(10, 6).lot.archetype;
      const centuryArch = Boolean(eng.town.get(10, 7).lot.centuryArch);
      const gridLinkArch = eng.town.get(2, 11).lot.archetype;
      const gridLinkMode = eng.town.get(2, 11).lot.gridExport;
      const batteryDome = eng.town.get(3, 11).lot.archetype;
      const orchardCannery = eng.town.get(16, 11).lot.archetype;
      const postalCommons = eng.town.get(6, 9).lot.archetype;
      const solarInferenceHub = eng.town.get(1, 2).lot.archetype;
      const medicDronePadCoop = eng.town.get(9, 10).lot.medicDronePad;
      const medicCoopDrones = eng.agents.drones.filter((d) => d.kind === 'medic_coop').length;
      const creditUnionCoop = eng.town.get(7, 9).lot.archetype;
      const districtHeatHub = eng.town.get(3, 1).lot.archetype;
      const riverAmphitheater = eng.town.get(14, 15).lot.archetype;
      const robotRefurbShop = eng.town.get(4, 9).lot.archetype;
      const railTransferCoop = eng.town.get(13, 9).lot.archetype;
      const craftRowCoop = eng.town.get(3, 9).lot.archetype;
      const timeCommonsStudio = eng.town.get(11, 6).lot.archetype;
      const southResearchHub = eng.town.get(1, 11).lot.archetype;
      const watershedStation = eng.town.get(14, 12).lot.archetype;
      const timebankPavilion = eng.town.get(9, 7).lot.archetype;
      const agriComputeBarn = eng.town.get(2, 15).lot.archetype;
      const wildflowerFarms = eng.town.tiles.filter((t) => t.lot && t.lot.wildflowers).length;
      const ridgeBerm = Boolean(eng.town.get(1, 2).lot.noiseCapped);
      const roadFiber = eng.town.get(8, 8).statusText || '';
      const agrivoltaicFarms = eng.town.tiles.filter((t) => t.lot && t.lot.agrivoltaics).length;
      const irrigatedFarms = eng.town.tiles.filter((t) => t.lot && t.lot.irrigated).length;

      // Trigger a world-level sky/street card directly via pin to confirm pulse + drone spawning
      window.__AS.renderer.pulses = [];
      const firePin = eng.spawnCardPin('fire_drone_watch');
      eng.openPin(firePin.id);
      eng.chooseOption('town_fire_bots', firePin.id);
      const fireDrones = eng.agents.drones.filter((d) => d.kind === 'fire_scout').length;
      const firePulses = window.__AS.renderer.pulses.length;

      // Corporate path visuals: surveillance drones, insurer drones, sensor poles, hologram arena, lights-out factory & franchise daycare
      window.__AS.startNew(202603);
      Object.assign(eng.state.flags, {
        robotCrewsCorp: true,
        lightsOutFactory: true,
        surveillanceDrones: true,
        insurerDrones: true,
        corpStreets: true,
        hologramVenue: true,
        franchiseCare: true,
        corpElderCare: true,
        solarCoop: true,
        gridExportProfit: true,
        corpBatteryYard: true,
        corpPackingPlant: true,
        parcelLockers: true,
        hubEvapAnnex: true,
        corpAirMedic: true,
        fintechKiosk: true,
        evapMaterialsAnnex: true,
        droneStagingPad: true,
        vendorBotTradeIn: true,
        nightFreightTolls: true,
        corpPollinatorDrones: true,
        memberCreativeClub: true,
        evapResearchAnnex: true,
        waterCreditMarket: true,
        gigCareApp: true,
        evapAgriNode: true,
        geothermalGasVault: true,
      });
      eng.advanceOneMonth();
      const corpDepot0 = eng.town.get(6, 13).lot.archetype;
      const corpDepot1 = eng.town.get(7, 13).lot.archetype;
      const corpRiver = eng.town.get(15, 6).lot.archetype;
      const corpCare = eng.town.get(9, 11).lot.archetype;
      const corpElder = eng.town.get(11, 11).lot.archetype;
      const corpGridLink = eng.town.get(2, 11).lot.gridExport;
      const corpBattery = eng.town.get(3, 11).lot.archetype;
      const corpPacking = eng.town.get(16, 11).lot.archetype;
      const corpLockers = eng.town.get(6, 9).lot.archetype;
      const corpInferenceHub = eng.town.get(1, 2).lot.archetype;
      const medicDronePadCorp = eng.town.get(9, 10).lot.medicDronePad;
      const medicCorpDrones = eng.agents.drones.filter((d) => d.kind === 'medic_corp').length;
      const corpFintech = eng.town.get(7, 9).lot.archetype;
      const corpMaterials = eng.town.get(3, 1).lot.archetype;
      const corpDronePad = eng.town.get(14, 15).lot.archetype;
      const corpRefurb = eng.town.get(4, 9).lot.archetype;
      const corpTollPlaza = eng.town.get(13, 9).lot.archetype;
      const corpClub = eng.town.get(11, 6).lot.archetype;
      const corpResearchAnnex = eng.town.get(1, 11).lot.archetype;
      const corpWaterBroker = eng.town.get(14, 12).lot.archetype;
      const corpGigKiosk = eng.town.get(9, 7).lot.archetype;
      const corpAgriNode = eng.town.get(2, 15).lot.archetype;
      const pollinatorHiveFarms = eng.town.tiles.filter((t) => t.lot && t.lot.pollinatorHives).length;
      const corpGeo = eng.town.get(2, 2).lot.archetype;
      const corpRoad = eng.town.get(8, 8).statusText || '';
      const patrolDrones = eng.agents.drones.filter((d) => d.kind === 'patrol').length;
      const insurerDrones = eng.agents.drones.filter((d) => d.kind === 'insurer').length;

      return {
        depot0, depot1, school1, clinic0, clinic1, riverEast, riverBathhouse, ridgeObs, ridgeGeo,
        mapleNursery, mapleElder, sabbaticalStudio, centuryArch, gridLinkArch, gridLinkMode,
        batteryDome, orchardCannery, postalCommons, solarInferenceHub, medicDronePadCoop, medicCoopDrones, creditUnionCoop,
        districtHeatHub, riverAmphitheater, robotRefurbShop, railTransferCoop, craftRowCoop, timeCommonsStudio, southResearchHub, watershedStation, timebankPavilion, agriComputeBarn, wildflowerFarms,
        ridgeBerm, roadFiber, agrivoltaicFarms, irrigatedFarms,
        fireDrones, firePulses,
        corpDepot0, corpDepot1, corpRiver, corpCare, corpElder, corpGridLink, corpBattery, corpPacking, corpLockers, corpInferenceHub, medicDronePadCorp, medicCorpDrones, corpFintech, corpMaterials, corpDronePad, corpRefurb, corpTollPlaza, corpClub, corpResearchAnnex, corpWaterBroker, corpGigKiosk, corpAgriNode, pollinatorHiveFarms, corpGeo, corpRoad, patrolDrones, insurerDrones,
      };
    });
    assert.strictEqual(visualConseq.depot0, 'robot_coop', 'Slot 0 of Mill St. depot should show Robot Co-op');
    assert.strictEqual(visualConseq.depot1, 'makers_guild', 'Slot 1 of Mill St. depot should show Makers/Microfactory alongside Robot Co-op');
    assert.strictEqual(visualConseq.school1, 'youth_guild', 'Youth Guilds should appear on school slot 1');
    assert.strictEqual(visualConseq.clinic0, 'hybrid_clinic', 'Hybrid Clinic should appear on clinic slot 0');
    assert.strictEqual(visualConseq.clinic1, 'care_pavilion', 'Preventive Care Pavilion should appear on clinic slot 1');
    assert.strictEqual(visualConseq.riverEast, 'music_theater', 'Human-Stage Theater should appear on east riverbank');
    assert.strictEqual(visualConseq.riverBathhouse, 'bathhouse_commons', 'Waste-Heat Bathhouse should appear on east riverbank slot 27');
    assert.strictEqual(visualConseq.ridgeObs, 'ridge_observatory', 'Public Observatory dome should appear on Cedar Ridge slot 5');
    assert.strictEqual(visualConseq.ridgeGeo, 'geothermal_vault', 'Geothermal Science Vault should appear on Cedar Ridge slot 4');
    assert.strictEqual(visualConseq.mapleNursery, 'nursery_commons', 'Maple Ave. Neighborhood Nursery should appear on (9, 11)');
    assert.strictEqual(visualConseq.mapleElder, 'elder_commons', 'Maple Ave. Elder Care Commons should appear on (11, 11)');
    assert.strictEqual(visualConseq.sabbaticalStudio, 'sabbatical_studio', 'Civic Sabbatical Studio should appear on Town Square (10, 6)');
    assert.strictEqual(visualConseq.centuryArch, true, 'Century Trust lantern arch should appear on Town Square fountain (10, 7)');
    assert.strictEqual(visualConseq.gridLinkArch, 'solar_interconnect', 'Regional grid interconnect should appear on South Ridge Meadow (2, 11)');
    assert.strictEqual(visualConseq.gridLinkMode, 'solidarity', 'Mutual-aid grid interconnect should use solidarity mode');
    assert.strictEqual(visualConseq.batteryDome, 'battery_dome', 'Iron-Air Seasonal Battery Dome should appear on South Ridge Meadow (3, 11)');
    assert.strictEqual(visualConseq.orchardCannery, 'orchard_cannery', 'Co-op Orchard Cannery should appear on east-bank barn (16, 11)');
    assert.strictEqual(visualConseq.postalCommons, 'postal_commons', 'Main St. Co-op Post & Print should appear on (6, 9)');
    assert.strictEqual(visualConseq.solarInferenceHub, 'inference_solar_hub', 'Solar Inference Hub should appear on Cedar Ridge slot 3 (1, 2)');
    assert.strictEqual(visualConseq.medicDronePadCoop, 'coop', 'Public medical drone pad should appear on Valley Clinic (9, 10)');
    assert(visualConseq.medicCoopDrones >= 2, `Co-op medical supply drones should fly from Valley Clinic, got ${visualConseq.medicCoopDrones}`);
    assert.strictEqual(visualConseq.creditUnionCoop, 'credit_union', 'Valley Commons Credit Union should appear on Main St. (7, 9)');
    assert.strictEqual(visualConseq.districtHeatHub, 'district_heat_hub', 'Materials-AI District-Heat Hall should appear on Cedar Ridge slot 2 (3, 1)');
    assert.strictEqual(visualConseq.riverAmphitheater, 'river_amphitheater', 'Cedar River Timber Amphitheater should appear on south riverbank (14, 15)');
    assert.strictEqual(visualConseq.robotRefurbShop, 'robot_refurb_shop', 'Co-op Robot Refurb & Parts Bay should appear on Main St. West (4, 9)');
    assert.strictEqual(visualConseq.railTransferCoop, 'rail_transfer_coop', 'Co-op Rail Transfer Yard should appear beside River Bridge (13, 9)');
    assert.strictEqual(visualConseq.craftRowCoop, 'craft_row', 'Main St. Hand-Craft Row should appear on Main St. West (3, 9)');
    assert.strictEqual(visualConseq.timeCommonsStudio, 'time_commons_studio', 'Time & Craft Commons should appear beside Town Square (11, 6)');
    assert.strictEqual(visualConseq.southResearchHub, 'research_solar_hub', 'South Ridge Rainwater-Solar Research Hub should appear on South Ridge Meadow (1, 11)');
    assert.strictEqual(visualConseq.watershedStation, 'watershed_station', 'Cedar River Watershed Charter Station should appear on riverbank (14, 12)');
    assert.strictEqual(visualConseq.timebankPavilion, 'timebank_pavilion', 'Valley Timebank Care Porch should appear on Town Square (9, 7)');
    assert.strictEqual(visualConseq.agriComputeBarn, 'agri_compute_barn', 'South Meadow Agri-Compute Barn should appear on SW farm barn (2, 15)');
    assert(visualConseq.wildflowerFarms >= 5, `Wildflower corridors should bloom across multiple farm lots, got ${visualConseq.wildflowerFarms}`);
    assert.strictEqual(visualConseq.ridgeBerm, true, 'Noise cap should enable acoustic berm on Cedar Ridge');
    assert(visualConseq.roadFiber.includes('fiber'), `Municipal fiber should update street status, got: ${visualConseq.roadFiber}`);
    assert(visualConseq.roadFiber.includes('promenade'), `Car-free Main Street should update street status, got: ${visualConseq.roadFiber}`);
    assert(visualConseq.roadFiber.includes('Dark-sky'), `Dark-sky lamps should update street status, got: ${visualConseq.roadFiber}`);
    assert(visualConseq.agrivoltaicFarms >= 5, `Agrivoltaics should shade multiple farm lots, got ${visualConseq.agrivoltaicFarms}`);
    assert(visualConseq.irrigatedFarms >= 5, `Protected farm water should add drip irrigation to farm lots, got ${visualConseq.irrigatedFarms}`);
    assert(visualConseq.fireDrones >= 2, `Expected >=2 fire-scout drones, got ${visualConseq.fireDrones}`);
    assert(visualConseq.firePulses >= 1, 'Choosing fire-scout drones should pulse Cedar Ridge');
    assert.strictEqual(visualConseq.corpDepot0, 'robot_corp', 'Corporate Robot Yard should appear on depot slot 0');
    assert.strictEqual(visualConseq.corpDepot1, 'lights_out_factory', 'Lights-Out Factory should appear on depot slot 1');
    assert.strictEqual(visualConseq.corpRiver, 'hologram_arena', 'Hologram Arena should appear on east riverbank');
    assert.strictEqual(visualConseq.corpCare, 'franchise_daycare', 'Franchise Care Pod should appear on (9, 11)');
    assert.strictEqual(visualConseq.corpElder, 'corp_elder_annex', 'Gated Assisted-Living Annex should appear on (11, 11)');
    assert.strictEqual(visualConseq.corpGridLink, 'market', 'Market power export should set market mode on South Ridge Meadow (2, 11)');
    assert.strictEqual(visualConseq.corpBattery, 'corp_battery_yard', 'Utility Battery Lease Yard should appear on South Ridge Meadow (3, 11)');
    assert.strictEqual(visualConseq.corpPacking, 'corp_packing', 'Regional Bulk Packing Depot should appear on east-bank barn (16, 11)');
    assert.strictEqual(visualConseq.corpLockers, 'parcel_lockers', '24h Automated Parcel Lockers should appear on (6, 9)');
    assert.strictEqual(visualConseq.corpInferenceHub, 'inference_evap_hub', 'Evaporative Inference Annex should appear on Cedar Ridge slot 3 (1, 2)');
    assert.strictEqual(visualConseq.medicDronePadCorp, 'corp', 'Corporate air-medic pad should appear on Valley Clinic (9, 10)');
    assert(visualConseq.medicCorpDrones >= 2, `Corporate air-medic drones should fly from Valley Clinic, got ${visualConseq.medicCorpDrones}`);
    assert.strictEqual(visualConseq.corpFintech, 'fintech_branch', 'Instant-Credit Fintech Branch should appear on Main St. (7, 9)');
    assert.strictEqual(visualConseq.corpMaterials, 'evap_materials_annex', 'Evaporative Materials-AI Annex should appear on Cedar Ridge slot 2 (3, 1)');
    assert.strictEqual(visualConseq.corpDronePad, 'drone_staging_pad', 'Automated Drone Staging Pad should appear on south riverbank (14, 15)');
    assert.strictEqual(visualConseq.corpRefurb, 'vendor_bot_depot', 'Vendor Bot Trade-In Showroom should appear on Main St. West (4, 9)');
    assert.strictEqual(visualConseq.corpTollPlaza, 'freight_toll_plaza', 'Overnight Freight Toll Plaza should appear beside River Bridge (13, 9)');
    assert.strictEqual(visualConseq.corpClub, 'keycard_creative_club', 'Keycard Creative Member Club should appear beside Town Square (11, 6)');
    assert.strictEqual(visualConseq.corpResearchAnnex, 'evap_research_annex', 'Evaporative Research Annex should appear on South Ridge Meadow (1, 11)');
    assert.strictEqual(visualConseq.corpWaterBroker, 'water_broker_kiosk', 'Regional Water-Credit Metering Station should appear on riverbank (14, 12)');
    assert.strictEqual(visualConseq.corpGigKiosk, 'gig_care_kiosk', 'Neighborhood Gig-App Dispatch Kiosk should appear on Town Square (9, 7)');
    assert.strictEqual(visualConseq.corpAgriNode, 'evap_agri_node', 'Evaporative Cold-Chain Compute Node should appear on SW farm barn (2, 15)');
    assert(visualConseq.pollinatorHiveFarms >= 5, `Corporate pollinator drone hives should appear across farm lots, got ${visualConseq.pollinatorHiveFarms}`);
    assert.strictEqual(visualConseq.corpGeo, 'geothermal_gas_vault', 'Ridge Gas-Turbine Vault should appear on Cedar Ridge slot 4');
    assert(visualConseq.corpRoad.includes('Corporate-managed'), `Corp streets should update street status, got: ${visualConseq.corpRoad}`);
    assert(visualConseq.patrolDrones >= 3 && visualConseq.insurerDrones >= 2, 'Corporate drones should fly over town');

    // Verify floating landmark pulse badges are capped and separated without overlapping each other or pins
    await page.evaluate(() => {
      window.__AS.renderer.resetCamera({ instant: true });
      window.__AS.renderer.pulses = [];
      window.__AS.triggerResidentEvent('dale', { text: 'Dale tested the new credit union rates.' });
      window.__AS.triggerResidentEvent('rosa', { text: 'Rosa launched a clinic medical drone drop.' });
      window.__AS.spawnPin('valley_commons_credit_union');
      for (const spot of [
        { u: 9, v: 6, tone: 'coop', label: 'Town Hall' },
        { u: 9, v: 9, tone: 'coop', label: 'Cedar Valley High' },
        { u: 9, v: 10, tone: 'coop', label: 'Valley Clinic' },
        { u: 7, v: 9, tone: 'coop', label: 'Valley Commons Credit Union' },
        { u: 16, v: 11, tone: 'coop', label: 'Co-op Orchard Cannery' },
      ]) {
        window.__AS.renderer.focusAndPulse([spot]);
      }
    });
    await page.waitForTimeout(160);
    const pulseBadgeCheck = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const els = [...document.querySelectorAll('.pulse-landmark-badge')].filter((el) => getComputedStyle(el).display !== 'none');
      const rects = els.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      const pinRects = [
        ...document.querySelectorAll('.map-pin:not(.pin-obscured)'),
        ...document.querySelectorAll('.resident-pin:not(.resident-pin-hidden)'),
      ].map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      let overlaps = 0;
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          if (!(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1)) {
            overlaps++;
          }
        }
      }
      let pinOverlaps = 0;
      for (const a of rects) {
        for (const b of pinRects) {
          if (!(a.right <= b.left + 2 || a.left >= b.right - 2 || a.bottom <= b.top + 2 || a.top >= b.bottom - 2)) {
            pinOverlaps++;
          }
        }
      }
      const inBounds = rects.every((r) => r.left >= 0 && r.right <= vw + 1 && r.top >= 96 && r.bottom <= vh - 80);
      return { count: rects.length, overlaps, pinOverlaps, pinCount: pinRects.length, inBounds, rects };
    });
    assert(pulseBadgeCheck.count >= 2 && pulseBadgeCheck.count <= 3, `Expected 2-3 visible desktop pulse badges, got ${JSON.stringify(pulseBadgeCheck)}`);
    assert.strictEqual(pulseBadgeCheck.overlaps, 0, `Desktop pulse badges must not overlap: ${JSON.stringify(pulseBadgeCheck.rects)}`);
    assert.strictEqual(pulseBadgeCheck.pinOverlaps, 0, `Desktop pulse badges must stay clear of map/resident pins: ${JSON.stringify(pulseBadgeCheck)}`);
    assert(pulseBadgeCheck.inBounds, `Desktop pulse badges must stay inside HUD-safe viewport: ${JSON.stringify(pulseBadgeCheck.rects)}`);

    // Re-run thriving cleanly so screenshot reflects true thriving state with settled camera
    await page.evaluate(() => window.__AS.startNew(202603));
    await page.evaluate(() => window.__AS.setDaylight(true));
    await playYears(page, THRIVING_PICKS, 54);
    await page.evaluate(() => {
      window.__AS.engine.state.nextPinMonth = window.__AS.engine.state.month + 10;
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

    // Verify autosave & Continue on reload (including full residents state round-trip)
    const residentsBeforeReload = await page.evaluate(() => window.__AS.residents());
    assert(residentsBeforeReload.length === 6, 'Expected 6 residents before reload');
    assert(
      residentsBeforeReload.some((r) => r.history.length > 0),
      'Expected at least one resident to have recorded events before reload'
    );
    await reloadTitle(page);
    await page.waitForSelector('#btnContinue:not(.hidden)', { timeout: 2500 });
    await page.click('#btnContinue');
    const reloadedSnap = await page.evaluate(() => ({
      snap: window.__AS.snapshot(),
      residents: window.__AS.residents(),
    }));
    assert(reloadedSnap.snap.month >= 50, `Expected reloaded save month >= 50, got ${reloadedSnap.snap.month}`);
    assert.deepStrictEqual(
      reloadedSnap.residents.map((r) => ({ id: r.id, name: r.name, job: r.job, status: r.status, situation: r.situation, u: r.u, v: r.v, historyLen: r.history.length })),
      residentsBeforeReload.map((r) => ({ id: r.id, name: r.name, job: r.job, status: r.status, situation: r.situation, u: r.u, v: r.v, historyLen: r.history.length })),
      'Residents state must round-trip cleanly across save and reload'
    );

    // Play 4.5+ years on Declining path
    await page.evaluate(() => window.__AS.startNew(202603));
    await page.evaluate(() => window.__AS.setDaylight(true));
    const decliningDecisions = await playYears(page, DECLINING_PICKS, 54);
    await page.evaluate(() => {
      window.__AS.engine.state.nextPinMonth = window.__AS.engine.state.month + 10;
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

    // --- 1c. ABUNDANCE LANDMARKS, RIVER CRAFT, TEMPORARY DIESEL & HEADLINE CLEARANCE ---
    const visualCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      const eng = window.__AS.engine;
      // Ensure healthy budget to exercise all abundance landmarks cleanly
      eng.state.treasury = 35;

      const pick = (cardId, optionId) => {
        const pin = eng.spawnCardPin(cardId);
        eng.openPin(pin.id);
        eng.chooseOption(optionId, pin.id);
        eng.closePin('chosen');
      };

      pick('coop_compute_fund', 'full_coop');
      pick('shared_bot_library', 'bot_lending_shed');
      pick('community_dining_halls', 'fund_supper_halls');
      pick('compounding_pharmacy_coop', 'back_pharmacy_coop');
      pick('electric_river_barges', 'coop_river_barges');
      pick('climate_micro_cluster', 'cluster_closed_solar');
      pick('solar_microgrid', 'solar_coop');
      // Advance 4 months so all constructions finish and appear on the map
      eng.fastForward(4);

      const tBot = eng.town.get(7, 6)?.lot;
      const tCoop = eng.town.get(6, 6)?.lot;
      const tSupper = eng.town.get(11, 9)?.lot;
      const tPharm = eng.town.get(10, 10)?.lot;
      const tClimateSolar = eng.town.get(14, 13)?.lot;
      const coopBoats = (eng.agents.boats || []).map((b) => b.kind);

      // Fire emergency diesel while solar microgrid is active: slot 0 shows diesel, slots 1-2 preserve solar; clears after 12 months
      pick('regional_grid_blackout', 'diesel_generators');
      const dieselSlot0 = eng.town.get(1, 11)?.lot?.archetype;
      const solarSlot1 = eng.town.get(2, 11)?.lot?.archetype;
      const solarSlot2 = eng.town.get(3, 11)?.lot?.archetype;
      eng.fastForward(12);
      const afterDieselCleared = {
        flagStillSet: Boolean(eng.state.flags.dieselEmergency),
        slot0After: eng.town.get(1, 11)?.lot?.archetype,
      };

      // Verify river-cooled climate hall & corporate river freight contrast on a separate run
      const prevRun = {
        coopArchetype: tCoop?.archetype,
        botArchetype: tBot?.archetype,
        supperArchetype: tSupper?.archetype,
        pharmArchetype: tPharm?.archetype,
        climateSolarArchetype: tClimateSolar?.archetype,
        climateSolarFlag: Boolean(tClimateSolar?.climateSolar),
        coopBoats,
        dieselSlot0,
        solarSlot1,
        solarSlot2,
        afterDieselCleared,
      };
      return prevRun;
    });

    assert.strictEqual(visualCheck.coopArchetype, 'coop_commons', 'Co-op Compute Commons should stay on slot 0 (6,6)');
    assert.strictEqual(visualCheck.botArchetype, 'bot_library', 'Bot Lending Shed should build on slot 1 (7,6) without overwriting Compute Hall');
    assert.strictEqual(visualCheck.supperArchetype, 'supper_hall', 'Neighborhood Supper Hall should build on Main St. (11,9)');
    assert.strictEqual(visualCheck.pharmArchetype, 'pharmacy_coop', 'Open Compounding Pharmacy Co-op should build on Clinic wing (10,10)');
    assert.strictEqual(visualCheck.climateSolarArchetype, 'science_lab', 'Closed-loop solar climate cluster should render solar science lab on (14,13)');
    assert.strictEqual(visualCheck.climateSolarFlag, true, 'Closed-loop solar climate cluster should mark climateSolar carport');
    assert(visualCheck.coopBoats.includes('coop_barge'), `Expected co-op electric barges on Cedar River, got ${JSON.stringify(visualCheck.coopBoats)}`);
    assert.strictEqual(visualCheck.dieselSlot0, 'diesel_yard', 'Emergency diesel should appear on energy slot 0');
    assert.strictEqual(visualCheck.solarSlot1, 'solar_field', 'Emergency diesel must not wipe out existing Solar Microgrid on slot 1');
    assert.strictEqual(visualCheck.solarSlot2, 'solar_field', 'Emergency diesel must not wipe out existing Battery Bank on slot 2');
    assert.strictEqual(visualCheck.afterDieselCleared.flagStillSet, false, 'Temporary dieselEmergency must clear after 12 months');
    assert.strictEqual(visualCheck.afterDieselCleared.slot0After, 'solar_field', 'Energy slot 0 should return to Solar Microgrid after diesel clears');

    // Save a visual shot of the completed abundance landmarks & river barges
    await page.evaluate(() => {
      window.__AS.renderer.pulses = [];
      window.__AS.renderer.resetCamera();
    });
    await page.waitForTimeout(300);
    await saveShot(page, 'v2-desktop-abundance-landmarks.png');

    // Verify MeterPanel opens cleanly on desktop without unsolicited headline pop-ups
    await page.evaluate(() => {
      window.__AS.openMeter('energyWater');
    });
    await page.waitForTimeout(120);
    const meterOpenCheck = await page.evaluate(() => ({
      hasMeterCard: Boolean(document.querySelector('#meterPanel .meter-card')),
      headlineCount: document.querySelectorAll('.map-headline').length,
    }));
    assert(meterOpenCheck.hasMeterCard, 'Desktop MeterPanel should open cleanly');
    assert.strictEqual(meterOpenCheck.headlineCount, 0, 'No map headline pop-ups should exist');
    await page.evaluate(() => window.__AS.closeMeter());

    // Verify corporate river freight & river-cooled climate cluster contrast
    const contrastCheck = await page.evaluate(() => {
      window.__AS.startNew(202603);
      const eng = window.__AS.engine;
      const pick = (cardId, optionId) => {
        const pin = eng.spawnCardPin(cardId);
        eng.openPin(pin.id);
        eng.chooseOption(optionId, pin.id);
        eng.closePin('chosen');
      };
      pick('electric_river_barges', 'private_freight_pier');
      pick('climate_micro_cluster', 'cluster_river_grid');
      eng.fastForward(4);
      return {
        riverClimateArchetype: eng.town.get(14, 13)?.lot?.archetype,
        boats: (eng.agents.boats || []).map((b) => b.kind),
      };
    });
    assert.strictEqual(contrastCheck.riverClimateArchetype, 'climate_river_hall', 'River-cooled climate cluster should render climate_river_hall on (14,13)');
    assert(contrastCheck.boats.includes('corp_barge'), `Expected corporate freight barges on Cedar River, got ${JSON.stringify(contrastCheck.boats)}`);

    // --- 1c. AMBIENT DIRECTOR: AUTOMATION, LIVERIES & CHOICE SIGNATURES ---
    const ambientChecks = await page.evaluate(() => {
      const eng = window.__AS.engine;

      // 1. Early game (month 0, no flags): zero/near-zero robots, human cars & walkers present
      window.__AS.startNew(202603);
      const early = window.__AS.ambient();

      // 2. Corporate automation path: robotCrewsCorp + corpWarehouses + lightsOutFactory, low jobs, fast forward
      Object.assign(eng.state.flags, {
        dcApproved: true,
        keystoneOnRidge: true,
        dcGasTurbines: true,
        dcRiverCooling: true,
        robotCrewsCorp: true,
        corpWarehouses: true,
        lightsOutFactory: true,
        corpRobotaxis: true,
      });
      eng.state.forces.jobs = 18;
      eng.state.forces.corporatePresence = 76;
      eng.state.forces.localOwnership = 14;
      eng.state.nextPinMonth = 999;
      window.__AS.fastForward(16);
      eng.state.forces.jobs = 18;
      window.__AS.syncAmbient();
      const lateCorp = window.__AS.ambient();

      // 3. Co-op automation path: robotCrewsCoop + solarCoop + shuttleCoop + high localOwnership
      window.__AS.startNew(202603);
      Object.assign(eng.state.flags, {
        robotCrewsCoop: true,
        solarCoop: true,
        shuttleCoop: true,
        coopMarket: true,
        botLibrary: true,
        makersGuild: true,
        agriCoop: true,
      });
      eng.state.forces.localOwnership = 82;
      eng.state.forces.corporatePresence = 8;
      eng.state.forces.jobs = 44;
      eng.state.forces.mood = 74;
      eng.state.nextPinMonth = 999;
      window.__AS.fastForward(12);
      eng.state.forces.localOwnership = 82;
      eng.state.forces.corporatePresence = 8;
      window.__AS.syncAmbient();
      const lateCoop = window.__AS.ambient();

      // 4. Union strike -> picket > 0; High mood + supperHalls -> gather > 0
      window.__AS.startNew(202603);
      Object.assign(eng.state.flags, {
        robotCrewsCorp: true,
        unionStrike: true,
        supperHalls: true,
      });
      eng.state.forces.mood = 76;
      eng.state.nextPinMonth = 999;
      window.__AS.fastForward(2);
      eng.state.forces.mood = 76;
      window.__AS.syncAmbient();
      const strikeAndMood = window.__AS.ambient();

      return { early, lateCorp, lateCoop, strikeAndMood };
    });

    console.log('Ambient checks:', {
      early: { robots: ambientChecks.early.robots.total, cars: ambientChecks.early.car, walkers: ambientChecks.early.walker, humanTruck: ambientChecks.early.humanTruck },
      lateCorp: { robots: ambientChecks.lateCorp.robots, autoTruck: ambientChecks.lateCorp.autoTruck, cars: ambientChecks.lateCorp.car, idle: ambientChecks.lateCorp.idle, total: ambientChecks.lateCorp.total },
      lateCoop: { robots: ambientChecks.lateCoop.robots, solarCrew: ambientChecks.lateCoop.solarCrew, shuttle: ambientChecks.lateCoop.shuttle, total: ambientChecks.lateCoop.total },
      strikeAndMood: { picket: ambientChecks.strikeAndMood.picket, gather: ambientChecks.strikeAndMood.gather },
    });

    assert(ambientChecks.early.robots.total <= 1, `Early game should have zero/near-zero robots, got ${JSON.stringify(ambientChecks.early)}`);
    assert(ambientChecks.early.car >= 3 && ambientChecks.early.walker >= 3, `Early game should have human cars & walkers, got ${JSON.stringify(ambientChecks.early)}`);
    assert(ambientChecks.early.total <= 110, `Desktop ambient agents exceeded cap: ${ambientChecks.early.total}`);

    assert(ambientChecks.lateCorp.robots.total >= 6, `Late corp should spawn robots, got ${JSON.stringify(ambientChecks.lateCorp)}`);
    assert(
      ambientChecks.lateCorp.robots.corp > ambientChecks.lateCorp.robots.coop,
      `Late corp robots should be majority corp livery: ${JSON.stringify(ambientChecks.lateCorp.robots)}`
    );
    assert(ambientChecks.lateCorp.deliveryBot.corp > ambientChecks.lateCorp.deliveryBot.coop, `Late corp delivery bots should be majority corp: ${JSON.stringify(ambientChecks.lateCorp.deliveryBot)}`);
    assert(ambientChecks.lateCorp.crewBot.corp > ambientChecks.lateCorp.crewBot.coop, `Late corp crew bots should be majority corp: ${JSON.stringify(ambientChecks.lateCorp.crewBot)}`);
    assert(ambientChecks.lateCorp.autoTruck > 0, `Late corp should have autonomous trucks > 0, got ${ambientChecks.lateCorp.autoTruck}`);
    assert(
      ambientChecks.lateCorp.car < ambientChecks.early.car,
      `Late corp with collapsed jobs should have fewer commuter cars than early (${ambientChecks.lateCorp.car} vs ${ambientChecks.early.car})`
    );
    assert(ambientChecks.lateCorp.idle > 0, `Late corp with low jobs should have idle people at plaza > 0, got ${ambientChecks.lateCorp.idle}`);
    assert(ambientChecks.lateCorp.total <= 110, `Late corp desktop ambient agents exceeded cap: ${ambientChecks.lateCorp.total}`);

    assert(ambientChecks.lateCoop.robots.total >= 4, `Late co-op should spawn co-op robots, got ${JSON.stringify(ambientChecks.lateCoop)}`);
    assert(
      ambientChecks.lateCoop.robots.coop > ambientChecks.lateCoop.robots.corp,
      `Late co-op robots should be majority co-op livery: ${JSON.stringify(ambientChecks.lateCoop.robots)}`
    );
    assert(ambientChecks.lateCoop.solarCrew > 0, `solarCoop should spawn solar maintenance crew, got ${ambientChecks.lateCoop.solarCrew}`);
    assert(ambientChecks.lateCoop.shuttle > 0, `shuttleCoop should spawn co-op shuttles, got ${ambientChecks.lateCoop.shuttle}`);

    assert(ambientChecks.strikeAndMood.picket >= 5, `unionStrike should spawn picket line, got ${ambientChecks.strikeAndMood.picket}`);
    assert(ambientChecks.strikeAndMood.gather > 0, `High mood (>=65) should spawn plaza/supper gatherings, got ${ambientChecks.strikeAndMood.gather}`);

    // Desktop audio HUD, unlock, mute persistence & SFX event checks
    await verifyAudio(page, { useTouch: false, label: 'desktop', hudShot: 'desktop-audio-hud.png' });

    // Desktop 360° map rotation & Google Street View-style exploration checks
    await verifyRotationAndStreetNav(page, { useTouch: false, label: 'desktop' });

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
    await mPage.tap('#btnStart');
    await mPage.evaluate(() => {
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });

    // Advance 1 month -> pin appears on Cedar Ridge, check >= 44x44 tap target across zooms
    await mPage.evaluate(() => window.__AS.fastForward(1));
    await mPage.waitForSelector('.map-pin[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 3000 });
    await mPage.waitForTimeout(150);
    await saveShot(mPage, 'v2-mobile-pins.png');

    for (const zFactor of [1, 0.7, 1.7]) {
      if (zFactor !== 1) {
        await mPage.evaluate((f) => {
          window.__AS.renderer.resetCamera();
          window.__AS.renderer.zoomBy(f);
        }, zFactor);
        await mPage.waitForTimeout(60);
      }
      const mPinBox = await mPage.locator('.map-pin[data-card-id="keystone_arrival"]').boundingBox();
      assert(mPinBox && mPinBox.width >= 44 && mPinBox.height >= 44, `Mobile pin tap target too small at zoom x${zFactor}: ${JSON.stringify(mPinBox)}`);
    }
    await mPage.evaluate(() => window.__AS.renderer.resetCamera());
    await mPage.waitForTimeout(100);

    // Touch pan starting ON a pin must pan the camera without opening the sheet
    const mPanCheck = await mPage.evaluate(() => {
      const pinEl = document.querySelector('.map-pin[data-card-id="keystone_arrival"]');
      const rect = pinEl.getBoundingClientRect();
      const sx = rect.left + rect.width / 2;
      const sy = rect.top + rect.height / 2;
      const before = { x: window.__AS.renderer.panX, y: window.__AS.renderer.panY };
      const mk = (type, x, y) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
      pinEl.dispatchEvent(mk('pointerdown', sx, sy));
      pinEl.dispatchEvent(mk('pointermove', sx + 28, sy + 20));
      pinEl.dispatchEvent(mk('pointerup', sx + 28, sy + 20));
      return {
        moved: Math.hypot(window.__AS.renderer.panX - before.x, window.__AS.renderer.panY - before.y),
        openPinId: window.__AS.snapshot().openPinId,
      };
    });
    assert(mPanCheck.moved > 18, `Touch drag starting on mobile pin must pan camera, moved=${mPanCheck.moved}`);
    assert.strictEqual(mPanCheck.openPinId, null, 'Touch drag starting on mobile pin must not open choice sheet');

    // Mobile walker tap -> bottom sheet card; touch drag starting on a walker pans and does NOT open the card
    await mPage.evaluate(() => {
      window.__AS.renderer.resetCamera();
      window.__AS.renderer.zoomBy(1.7);
    });
    await mPage.waitForTimeout(120);
    const mWalkerDrag = await mPage.evaluate(() => {
      const stage = document.getElementById('mapStage');
      const r = window.__AS.renderer;
      const walkers = window.__AS.residentWalkers();
      const w = walkers.find((x) => x.x > 40 && x.x < 350 && x.y > 120 && x.y < 580) || walkers[0];
      const before = { x: r.panX, y: r.panY };
      const mk = (type, x, y) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 13, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
      stage.dispatchEvent(mk('pointerdown', w.x, w.y));
      stage.dispatchEvent(mk('pointermove', w.x + 34, w.y + 22));
      stage.dispatchEvent(mk('pointerup', w.x + 34, w.y + 22));
      return {
        moved: Math.hypot(r.panX - before.x, r.panY - before.y),
        cardOpen: window.__AS.residentCard.isOpen(),
      };
    });
    assert(mWalkerDrag.moved > 20, `Touch drag starting on a walker must pan camera, moved=${mWalkerDrag.moved}`);
    assert.strictEqual(mWalkerDrag.cardOpen, false, 'Touch drag starting on a walker must not open resident card');

    const mWalkerTapTarget = await mPage.evaluate(() => {
      window.__AS.renderer.resetCamera();
      window.__AS.renderer.zoomBy(1.5);
      const walkers = window.__AS.residentWalkers();
      const pinRects = [...document.querySelectorAll('.map-pin')].map((el) => el.getBoundingClientRect());
      const clearWalker = walkers.find((w) => {
        if (w.x < 35 || w.x > 355 || w.y < 110 || w.y > 590) return false;
        return !pinRects.some((r) => w.x >= r.left - 8 && w.x <= r.right + 8 && w.y >= r.top - 8 && w.y <= r.bottom + 8);
      }) || walkers[0];
      const stage = document.getElementById('mapStage');
      const mk = (type, x, y) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 14, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
      const preZoom = window.__AS.renderer.zoom;
      stage.dispatchEvent(mk('pointerdown', clearWalker.x, clearWalker.y));
      stage.dispatchEvent(mk('pointerup', clearWalker.x, clearWalker.y));
      return { id: clearWalker.id, name: clearWalker.name, preZoom };
    });
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const mResStreet = await mPage.evaluate(() => {
      const view = document.getElementById('streetView');
      const info = document.getElementById('streetInfo');
      const backRect = document.getElementById('streetBack').getBoundingClientRect();
      const rect = info.getBoundingClientRect();
      return {
        state: window.__AS.streetState(),
        id: view.dataset.residentId,
        name: info.querySelector('.resident-name')?.textContent?.trim() || '',
        bottom: rect.bottom,
        top: rect.top,
        vh: window.innerHeight,
        backW: backRect.width,
        backH: backRect.height,
        paused: window.__AS.engine.streetViewOpen,
      };
    });
    assert.strictEqual(mResStreet.state.kind, 'resident', `Mobile walker tap must open resident street view: ${JSON.stringify(mResStreet.state)}`);
    assert.strictEqual(mResStreet.id, mWalkerTapTarget.id, `Mobile walker tap opened wrong resident: ${mResStreet.id} vs ${mWalkerTapTarget.id}`);
    assert.strictEqual(mResStreet.name, mWalkerTapTarget.name, `Mobile resident street name mismatch: ${mResStreet.name}`);
    assert(Math.abs(mResStreet.bottom - mResStreet.vh) <= 2, `Mobile resident info panel must sit at viewport bottom (${mResStreet.bottom} vs ${mResStreet.vh})`);
    assert(mResStreet.top >= mResStreet.vh * 0.56, `Mobile resident info panel must leave upper ~60% for figure (top=${mResStreet.top} vs vh=${mResStreet.vh})`);
    assert(mResStreet.backW >= 44 && mResStreet.backH >= 44, `Mobile back button too small: ${mResStreet.backW}x${mResStreet.backH}`);
    assert.strictEqual(mResStreet.paused, true, 'Mobile resident street view must pause the clock');

    // Back button returns to iso map and restores camera zoom
    await mPage.locator('#streetBack').tap();
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const mPostResZoom = await mPage.evaluate(() => window.__AS.renderer.zoom);
    assert(
      Math.abs(mPostResZoom - mWalkerTapTarget.preZoom) < 0.01,
      `Mobile back button must restore camera zoom (${mWalkerTapTarget.preZoom.toFixed(3)} -> ${mPostResZoom.toFixed(3)})`,
    );

    // Mobile building street view (Town Hall at 9, 6) + simulated two-finger pinch-in returns to map
    const mBldgTap = await mPage.evaluate(() => {
      const pt = window.__AS.projectTile(9, 6);
      const preZoom = window.__AS.renderer.zoom;
      const stage = document.getElementById('mapStage');
      const mk = (type, x, y) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
      stage.dispatchEvent(mk('pointerdown', pt.gx, pt.gy));
      stage.dispatchEvent(mk('pointerup', pt.gx, pt.gy));
      return { preZoom };
    });
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const mBldgState = await mPage.evaluate(() => window.__AS.streetState());
    assert.strictEqual(mBldgState.kind, 'building', `Mobile Town Hall tap must open building street view, got ${JSON.stringify(mBldgState)}`);
    assert.strictEqual(mBldgState.u, 9);
    assert.strictEqual(mBldgState.v, 6);

    // Simulate two-finger pinch-in via CDP Input.dispatchTouchEvent -> must exit street view & restore camera zoom
    const mCdp = await mobileCtx.newCDPSession(mPage);
    await mCdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 110, y: 260, id: 1 },
        { x: 280, y: 260, id: 2 },
      ],
    });
    await mCdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 145, y: 260, id: 1 },
        { x: 245, y: 260, id: 2 },
      ],
    });
    await mCdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 175, y: 260, id: 1 },
        { x: 215, y: 260, id: 2 },
      ],
    });
    await mCdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });
    const mPostPinchZoom = await mPage.evaluate(() => window.__AS.renderer.zoom);
    assert(
      Math.abs(mPostPinchZoom - mBldgTap.preZoom) < 0.01,
      `Mobile pinch-in must restore camera zoom (${mBldgTap.preZoom.toFixed(3)} -> ${mPostPinchZoom.toFixed(3)})`,
    );
    await mPage.evaluate(() => window.__AS.renderer.resetCamera());
    await mPage.waitForTimeout(80);

    // Double pinch-zoom regression check: staggered finger release with slight drift must never jump the camera or open a pin
    for (const [orderIdx, liftOrder] of ['finger1-first', 'finger2-first'].entries()) {
      await mPage.evaluate(() => {
        window.__AS.closePin();
        window.__AS.renderer.resetCamera();
      });
      await mPage.waitForTimeout(80);

      const pinchRun = await mPage.evaluate(({ liftOrder, baseId }) => {
        const r = window.__AS.renderer;
        const stage = document.getElementById('mapStage');
        const midX = 185;
        const midY = 315;
        const before = { zoom: r.zoom, panX: r.panX, panY: r.panY };
        const worldAnchor = r.screenToGroundXZ(midX, midY);

        const mk = (type, id, x, y, isPrimary) =>
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: id,
            pointerType: 'touch',
            clientX: x,
            clientY: y,
            isPrimary,
          });

        const doPinch = (id1, id2, startSpanX, startSpanY, endSpanX, endSpanY) => {
          let f1x = midX - startSpanX;
          let f1y = midY - startSpanY;
          let f2x = midX + startSpanX;
          let f2y = midY + startSpanY;

          stage.dispatchEvent(mk('pointerdown', id1, f1x, f1y, true));
          stage.dispatchEvent(mk('pointerdown', id2, f2x, f2y, false));

          const steps = 4;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            f1x = midX - (startSpanX + (endSpanX - startSpanX) * t);
            f1y = midY - (startSpanY + (endSpanY - startSpanY) * t);
            f2x = midX + (startSpanX + (endSpanX - startSpanX) * t);
            f2y = midY + (startSpanY + (endSpanY - startSpanY) * t);
            stage.dispatchEvent(mk('pointermove', id1, f1x, f1y, true));
            stage.dispatchEvent(mk('pointermove', id2, f2x, f2y, false));
          }

          const panBeforeLift = { x: r.panX, y: r.panY };

          if (liftOrder === 'finger1-first') {
            stage.dispatchEvent(mk('pointerup', id1, f1x, f1y, true));
            for (const [ddx, ddy] of [[2, 1], [2, 1], [1, 1]]) {
              f2x += ddx;
              f2y += ddy;
              stage.dispatchEvent(mk('pointermove', id2, f2x, f2y, false));
            }
            stage.dispatchEvent(mk('pointerup', id2, f2x, f2y, false));
          } else {
            stage.dispatchEvent(mk('pointerup', id2, f2x, f2y, false));
            for (const [ddx, ddy] of [[-2, -1], [-2, -1], [-1, -1]]) {
              f1x += ddx;
              f1y += ddy;
              stage.dispatchEvent(mk('pointermove', id1, f1x, f1y, true));
            }
            stage.dispatchEvent(mk('pointerup', id1, f1x, f1y, true));
          }

          const panAfterLift = { x: r.panX, y: r.panY };
          return {
            panBeforeLift,
            panAfterLift,
            releaseJump: Math.hypot(panAfterLift.x - panBeforeLift.x, panAfterLift.y - panBeforeLift.y),
            zoom: r.zoom,
          };
        };

        const p1 = doPinch(baseId, baseId + 1, 45, 15, 70, 23);
        const p2 = doPinch(baseId + 2, baseId + 3, 42, 14, 63, 21);
        return { midX, midY, before, worldAnchor, p1, p2 };
      }, { liftOrder, baseId: 20 + orderIdx * 10 });

      await mPage.waitForTimeout(500);

      const afterPinch = await mPage.evaluate(({ midX, midY, worldAnchor }) => {
        const r = window.__AS.renderer;
        const proj = r._projectWorld(worldAnchor.u, worldAnchor.v, 0);
        const sx = proj.x;
        const sy = proj.y;
        const card = document.querySelector('.decision-card');
        const cardVisible = Boolean(card && card.offsetParent !== null);
        return {
          zoom: r.zoom,
          panX: r.panX,
          panY: r.panY,
          worldDrift: Math.hypot(sx - midX, sy - midY),
          openPinId: window.__AS.snapshot().openPinId,
          cardVisible,
        };
      }, { midX: pinchRun.midX, midY: pinchRun.midY, worldAnchor: pinchRun.worldAnchor });

      assert(
        afterPinch.zoom > pinchRun.before.zoom * 1.6,
        `Double pinch (${liftOrder}) should zoom in cleanly: before=${pinchRun.before.zoom.toFixed(2)}, after=${afterPinch.zoom.toFixed(2)}`
      );
      assert.strictEqual(afterPinch.openPinId, null, `Double pinch (${liftOrder}) must not open any pin`);
      assert(!afterPinch.cardVisible, `Double pinch (${liftOrder}) must not show any decision card`);
      assert(
        pinchRun.p1.releaseJump <= 12,
        `First pinch (${liftOrder}) jumped on release by ${pinchRun.p1.releaseJump.toFixed(1)}px`
      );
      assert(
        pinchRun.p2.releaseJump <= 12,
        `Second pinch (${liftOrder}) jumped on release by ${pinchRun.p2.releaseJump.toFixed(1)}px`
      );
      assert(
        afterPinch.worldDrift <= 24,
        `Double pinch (${liftOrder}) drifted world anchor by ${afterPinch.worldDrift.toFixed(1)}px`
      );
    }

    // After double pinch, one-finger drag must still pan and a single tap on a pin must still open it
    const postPinchDrag = await mPage.evaluate(() => {
      const stage = document.getElementById('mapStage');
      const r = window.__AS.renderer;
      const before = { x: r.panX, y: r.panY };
      const mk = (type, x, y) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true });
      stage.dispatchEvent(mk('pointerdown', 180, 310));
      stage.dispatchEvent(mk('pointermove', 216, 338));
      stage.dispatchEvent(mk('pointerup', 216, 338));
      return {
        moved: Math.hypot(r.panX - before.x, r.panY - before.y),
        openPinId: window.__AS.snapshot().openPinId,
      };
    });
    assert(postPinchDrag.moved > 25, `One-finger drag after double pinch must still pan, moved=${postPinchDrag.moved}`);
    assert.strictEqual(postPinchDrag.openPinId, null, 'One-finger drag after double pinch must not open a pin');

    await mPage.evaluate(() => window.__AS.renderer.resetCamera());
    await mPage.waitForTimeout(100);
    await mPage.locator('.map-pin[data-card-id="keystone_arrival"]').tap();
    await mPage.waitForSelector('.decision-card[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 3000 });
    await mPage.locator('.card-close').tap();
    await mPage.waitForTimeout(80);
    assert.strictEqual(await mPage.evaluate(() => window.__AS.snapshot().openPinId), null, 'Closing pin sheet after post-pinch tap should clear openPinId');

    // Mobile ghost-click swallow check: touch-tap a pin, then immediately dispatch a synthesized
    // mobile click at the exact tap coordinates onto a choice button in the newly opened sheet.
    // The capture-phase swallow must cancel it so the sheet stays open and no choice is made!
    await mPage.evaluate(() => window.__AS.renderer.resetCamera());
    await mPage.waitForTimeout(100);
    const ghostCheck = await mPage.evaluate(async () => {
      const pinEl = document.querySelector('.map-pin[data-card-id="keystone_arrival"]');
      if (!pinEl) return { missingPin: true };
      const rect = pinEl.getBoundingClientRect();
      const tapX = rect.left + rect.width / 2;
      const tapY = rect.top + rect.height / 2;
      const beforeDecisions = window.__AS.snapshot().decisionsMade;

      pinEl.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 77,
          pointerType: 'touch',
          clientX: tapX,
          clientY: tapY,
          isPrimary: true,
        }),
      );
      pinEl.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 77,
          pointerType: 'touch',
          clientX: tapX,
          clientY: tapY,
          isPrimary: true,
        }),
      );

      // Simulate mobile browser's delayed synthetic click (~40ms later) falling through onto a choice button
      await new Promise((r) => setTimeout(r, 40));
      const choiceBtn = document.querySelector('.decision-card .choice-btn');
      const ghostEv = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        clientX: tapX + 2,
        clientY: tapY - 2,
      });
      const notCancelled = (choiceBtn || document.body).dispatchEvent(ghostEv);

      // Also check a second synthetic click on the stage backdrop cannot dismiss the sheet
      await new Promise((r) => setTimeout(r, 30));
      const snapAfterGhost = window.__AS.snapshot();
      const cardVisible = Boolean(
        document.querySelector('.decision-card[data-card-id="keystone_arrival"]')?.offsetParent !== null,
      );
      return {
        beforeDecisions,
        afterDecisions: snapAfterGhost.decisionsMade,
        openPinId: snapAfterGhost.openPinId,
        cardVisible,
        ghostPrevented: !notCancelled || ghostEv.defaultPrevented,
      };
    });
    assert(!ghostCheck.missingPin, 'Expected keystone_arrival pin for ghost-click swallow check');
    assert(ghostCheck.ghostPrevented, `Expected synthesized ghost click to be swallowed: ${JSON.stringify(ghostCheck)}`);
    assert(ghostCheck.openPinId !== null && ghostCheck.cardVisible, `Pin sheet must remain open after synthesized ghost click: ${JSON.stringify(ghostCheck)}`);
    assert.strictEqual(ghostCheck.afterDecisions, ghostCheck.beforeDecisions, `Ghost click must not trigger a choice button: ${JSON.stringify(ghostCheck)}`);
    // Wait past the 260ms swallow window and close cleanly
    await mPage.waitForTimeout(280);
    await mPage.locator('.card-close').tap();
    await mPage.waitForTimeout(80);
    assert.strictEqual(await mPage.evaluate(() => window.__AS.snapshot().openPinId), null, 'Closing pin sheet after ghost-click window should succeed');

    // Reset camera, then real touch .tap() on the pin opens the compact bottom sheet + leader line
    await mPage.evaluate(() => window.__AS.renderer.resetCamera());
    await mPage.waitForTimeout(100);
    await mPage.locator('.map-pin[data-card-id="keystone_arrival"]').tap();
    await mPage.waitForSelector('.decision-card[data-card-id="keystone_arrival"]', { state: 'visible', timeout: 3000 });
    await mPage.waitForTimeout(550);
    await saveShot(mPage, 'v2-mobile-card.png');

    const layout = await mPage.evaluate(() => {
      const hud = document.getElementById('hud').getBoundingClientRect();
      const pulse = document.getElementById('pulseStrip').getBoundingClientRect();
      const card = document.querySelector('.decision-card').getBoundingClientRect();
      const pinEl = document.querySelector('.map-pin[data-card-id="keystone_arrival"]');
      const pinRect = pinEl ? pinEl.getBoundingClientRect() : null;
      const leaderVisible = !document.getElementById('pinLeader').classList.contains('hidden');
      const costBadges = document.querySelectorAll('.choice-cost').length;
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        hudWidth: hud.width,
        hudBottom: hud.bottom,
        pulseWidth: pulse.width,
        pulseRight: pulse.right,
        cardTop: card.top,
        cardBottom: card.bottom,
        pinCenterY: pinRect ? pinRect.top + pinRect.height / 2 : -1,
        leaderVisible,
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
    assert(layout.leaderVisible, 'Mobile bottom sheet should display a leader line pointing to the highlighted spot');
    assert(
      layout.pinCenterY > layout.hudBottom && layout.pinCenterY < layout.cardTop,
      `Highlighted mobile pin should be visible above the bottom sheet (pinY=${layout.pinCenterY}, hudBottom=${layout.hudBottom}, cardTop=${layout.cardTop})`
    );

    // Choose via touch tap and verify pulse triggers at the anchor spot + zero text pop-ups + zero old .toast banners
    await mPage.locator('.choice-btn[data-option="demand_terms"]').tap();
    await mPage.waitForTimeout(100);
    const mAfterChoice = await mPage.evaluate(() => ({
      snap: window.__AS.snapshot(),
      toastCount: document.querySelectorAll('#toastStack .toast').length,
      headlineCount: document.querySelectorAll('.map-headline').length,
    }));
    assert.strictEqual(mAfterChoice.snap.openPinId, null, 'Mobile choice tap should close bottom sheet');
    assert(mAfterChoice.snap.pulses.some((p) => p.u === 2 && p.v === 1), 'Mobile choice should highlight the anchor spot');
    assert.strictEqual(mAfterChoice.toastCount, 0, 'Phone must never show old .toast banners under the HUD');
    assert.strictEqual(mAfterChoice.headlineCount, 0, 'Phone must never pop up map text headlines after choices');

    // Verify off-screen bottom-left decision pins stay clear of #townDock on 390x664 phone
    const dockClearance = await mPage.evaluate(() => {
      const eng = window.__AS.engine;
      const r = window.__AS.renderer;
      window.__AS.spawnPin('solar_microgrid');
      r.zoomBy(2.2);
      r.targetX += 11;
      r.targetZ -= 11;
      return new Promise((resolve) => setTimeout(() => {
        const dock = document.getElementById('townDock')?.getBoundingClientRect();
        const pin = document.querySelector('.map-pin[data-card-id="solar_microgrid"]')?.getBoundingClientRect();
        const overlaps = Boolean(
          dock && pin &&
          !(pin.right <= dock.left + 1 || dock.right <= pin.left + 1 || pin.bottom <= dock.top + 1 || dock.bottom <= pin.top + 1)
        );
        resolve({
          overlaps,
          dock: dock ? { l: Math.round(dock.left), t: Math.round(dock.top), r: Math.round(dock.right), b: Math.round(dock.bottom) } : null,
          pin: pin ? { l: Math.round(pin.left), t: Math.round(pin.top), r: Math.round(pin.right), b: Math.round(pin.bottom) } : null,
        });
      }, 250));
    });
    assert.strictEqual(dockClearance.overlaps, false, `Off-screen phone pin must stay clear of #townDock: ${JSON.stringify(dockClearance)}`);

    // Phone resident story pin flow (390x664): trigger event -> pin appears (>= 44x44, zero prose) -> touch tap swoops into street view with "Just happened" -> pin clears -> back returns to town
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.triggerResidentEvent('dale', {
        text: 'Dale added a dawn delivery shift across Cedar River bridge.',
      });
    });
    await mPage.waitForSelector('#residentPinLayer .resident-pin[data-resident-id="dale"]', { state: 'visible', timeout: 2500 });
    await mPage.waitForTimeout(120);
    const mResPinCheck = await mPage.evaluate(() => {
      const el = document.querySelector('#residentPinLayer .resident-pin[data-resident-id="dale"]');
      const r = el.getBoundingClientRect();
      return {
        headlineCount: document.querySelectorAll('.map-headline').length,
        toastCount: document.querySelectorAll('#toastStack .toast').length,
        text: el.textContent.trim(),
        w: r.width,
        h: r.height,
        stats: window.__AS.renderStats(),
      };
    });
    assert.strictEqual(mResPinCheck.headlineCount, 0, 'Phone must show zero text headlines on resident event');
    assert.strictEqual(mResPinCheck.toastCount, 0, 'Phone must show zero .toast banners under HUD');
    assert.strictEqual(mResPinCheck.text, '', 'Phone resident story pin must have zero prose text');
    assert(mResPinCheck.w >= 44 && mResPinCheck.h >= 44, `Phone resident pin must be >= 44x44, got ${mResPinCheck.w}x${mResPinCheck.h}`);
    assert.strictEqual(mResPinCheck.stats.webglAlpha, true, 'Phone WebGL canvas must be transparent');
    assert.strictEqual(mResPinCheck.stats.clearAlpha, 0, 'Phone WebGL clearAlpha must be 0');
    await saveShot(mPage, 'v2-mobile-resident-pin.png');

    const mDalePinTarget = await mPage.evaluate(() => window.__AS.residentPins().find((p) => p.id === 'dale'));
    assert(mDalePinTarget, 'Expected Dale resident story pin on phone');
    await mPage.touchscreen.tap(mDalePinTarget.x, mDalePinTarget.y);
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning && s.kind === 'resident' && s.id === 'dale';
    }, null, { timeout: 3000 });
    const mResStreetCheck = await mPage.evaluate(() => {
      const infoEl = document.getElementById('streetInfo');
      const newestEl = document.querySelector('#streetInfo .resident-event.is-newest');
      const infoRect = infoEl ? infoEl.getBoundingClientRect() : null;
      const newestRect = newestEl ? newestEl.getBoundingClientRect() : null;
      return {
        daleNews: window.__AS.hasResidentNews('dale'),
        badge: document.querySelector('#streetInfo .resident-just-happened')?.textContent?.trim() || '',
        newestText: newestEl?.textContent?.trim() || '',
        newestVisibleInCard: Boolean(
          infoRect && newestRect && newestRect.top >= infoRect.top - 1 && newestRect.bottom <= infoRect.bottom + 1,
        ),
        pinLayerOpacity: parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity),
      };
    });
    assert.strictEqual(mResStreetCheck.daleNews, false, 'Phone tap on resident story pin must mark news read');
    assert.strictEqual(mResStreetCheck.badge, 'Just happened', 'Phone resident card must highlight newest event with "Just happened"');
    assert.strictEqual(mResStreetCheck.newestVisibleInCard, true, 'Phone resident street card must show the "Just happened" story without scrolling');
    assert(mResStreetCheck.newestText.includes('dawn delivery shift'), `Phone newest event text mismatch: "${mResStreetCheck.newestText}"`);
    assert(mResStreetCheck.pinLayerOpacity < 0.1, 'Phone resident pin layer must hide in street view');

    await mPage.locator('#streetBack').tap();
    await mPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });

    // Phone multi-resident story pin separation, role-matched icons & overlay yielding
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.spawnPin('ai_therapy_clinic');
      window.__AS.triggerResidentEvent('dale', { text: 'Dale hauled solar panels down Main Street.' });
      window.__AS.triggerResidentEvent('rosa', { text: 'Rosa expanded evening clinic hours.' });
      window.__AS.triggerResidentEvent('mei', { text: 'Mei added sourdough to her morning menu.' });
      window.__AS.triggerResidentEvent('jaylen', { text: 'Jaylen joined the high-school repair club.' });
    });
    await mPage.waitForTimeout(160);
    const mResSpreadCheck = await mPage.evaluate(() => {
      const resEls = [...document.querySelectorAll('#residentPinLayer .resident-pin:not(.resident-pin-hidden)')];
      const decEls = [...document.querySelectorAll('#pinLayer .map-pin:not(.pin-obscured)')];
      const resPts = resEls.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.dataset.residentId,
          prop: el.dataset.prop || '',
          text: el.textContent.trim(),
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
          w: r.width,
          h: r.height,
        };
      });
      const decPts = decEls.map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.dataset.pinId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      });
      let minResDist = Infinity;
      for (let i = 0; i < resPts.length; i++) {
        for (let j = i + 1; j < resPts.length; j++) {
          const d = Math.hypot(resPts[i].cx - resPts[j].cx, resPts[i].cy - resPts[j].cy);
          if (d < minResDist) minResDist = d;
        }
      }
      let minDecDist = Infinity;
      for (const rp of resPts) {
        for (const dp of decPts) {
          const d = Math.hypot(rp.cx - dp.cx, rp.cy - dp.cy);
          if (d < minDecDist) minDecDist = d;
        }
      }
      const uniqueProps = new Set(resPts.map((p) => p.prop).filter(Boolean)).size;
      return { count: resPts.length, uniqueProps, minResDist, minDecDist, resPts };
    });
    assert(mResSpreadCheck.count >= 4, `Expected >=4 visible resident story pins on phone, got ${mResSpreadCheck.count}`);
    assert(mResSpreadCheck.uniqueProps >= 4, `Expected distinct role icons across resident pins, got ${mResSpreadCheck.uniqueProps}`);
    assert(mResSpreadCheck.minResDist >= 28, `Phone resident story pins stacked too close: minResDist=${mResSpreadCheck.minResDist.toFixed(1)}px`);
    assert(mResSpreadCheck.minDecDist >= 32, `Phone resident story pin collided with decision pin: minDecDist=${mResSpreadCheck.minDecDist.toFixed(1)}px`);
    for (const rp of mResSpreadCheck.resPts) {
      assert.strictEqual(rp.text, '', `Resident story pin ${rp.id} must have zero prose text`);
      assert(rp.w >= 44 && rp.h >= 44, `Resident story pin ${rp.id} tap target must be >=44x44`);
    }

    // Opening a meter panel or decision card yields resident story pins so the map stays unobstructed
    await mPage.evaluate(() => window.__AS.openMeter('mood'));
    await mPage.waitForFunction(
      () => parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity) < 0.05,
      null,
      { timeout: 1500 },
    );
    const mYieldMeter = await mPage.evaluate(() => ({
      suppressed: document.getElementById('residentPinLayer')?.classList.contains('resident-pins-suppressed'),
      opacity: parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity),
      visiblePins: window.__AS.residentPins().length,
    }));
    assert.strictEqual(mYieldMeter.suppressed, true, 'Resident pin layer should yield when meter panel opens');
    assert(mYieldMeter.opacity < 0.1, `Resident pin layer should fade out when meter panel opens, opacity=${mYieldMeter.opacity}`);
    assert.strictEqual(mYieldMeter.visiblePins, 0, 'Resident pins should hide while meter panel is open');
    await mPage.evaluate(() => window.__AS.closeMeter());
    await mPage.waitForFunction(
      () => parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity) > 0.9,
      null,
      { timeout: 1500 },
    );
    const mRestored = await mPage.evaluate(() => ({
      suppressed: document.getElementById('residentPinLayer')?.classList.contains('resident-pins-suppressed'),
      opacity: parseFloat(getComputedStyle(document.getElementById('residentPinLayer')).opacity),
      visiblePins: window.__AS.residentPins().length,
    }));
    assert.strictEqual(mRestored.suppressed, false, 'Resident pin layer should restore after closing meter panel');
    assert(mRestored.opacity > 0.9, `Resident pin layer should reappear after closing meter panel, opacity=${mRestored.opacity}`);
    assert(mRestored.visiblePins >= 4, `Resident pins should reappear after closing meter panel, got ${mRestored.visiblePins}`);

    // Mobile pin expiry check
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.fastForward(1);
      window.__AS.fastForward(4);
    });
    const mExpired = await mPage.evaluate(() => window.__AS.snapshot());
    assert(mExpired.expiredPins >= 1 && mExpired.flags.includes('keystoneLeft'), 'Mobile ignored pin should expire and apply default');

    // Mobile clustered pins must separate cleanly (>= 44px apart) and each must be individually tappable
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.spawnPin('school_ai_tutors');
      window.__AS.spawnPin('ai_therapy_clinic');
      window.__AS.spawnPin('valley_transit_bots');
    });
    await mPage.waitForTimeout(120);
    const clusterCheck = await mPage.evaluate(() => {
      const pins = [...document.querySelectorAll('.map-pin')].map((el) => {
        const r = el.getBoundingClientRect();
        return { cardId: el.dataset.cardId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
      });
      let minDist = Infinity;
      for (let i = 0; i < pins.length; i++) {
        for (let j = i + 1; j < pins.length; j++) {
          const d = Math.hypot(pins[i].cx - pins[j].cx, pins[i].cy - pins[j].cy);
          if (d < minDist) minDist = d;
        }
      }
      const tetherCount = document.querySelectorAll('.pin-tethers .tether-line').length;
      return { count: pins.length, minDist, tetherCount };
    });
    assert.strictEqual(clusterCheck.count, 3, 'Expected 3 clustered downtown pins');
    assert(clusterCheck.minDist >= 44, `Clustered mobile pins must stay >=44px apart, got ${clusterCheck.minDist.toFixed(1)}px`);
    assert(clusterCheck.tetherCount >= 1, 'Separated clustered pins should render callout tethers to their tiles');
    await mPage.locator('.map-pin[data-card-id="school_ai_tutors"]').tap();
    await mPage.waitForSelector('.decision-card[data-card-id="school_ai_tutors"]', { state: 'visible', timeout: 3000 });
    await mPage.locator('.card-close').tap();

    // Mobile off-screen pins (when zoomed in) must dock inside the safe viewport with directional arrow and pan on tap
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      window.__AS.renderer.zoomBy(1.9, 195, 330);
      window.__AS.spawnPin('solar_microgrid');
      window.__AS.spawnPin('farmers_river_water');
    });
    await mPage.waitForTimeout(120);
    const offscreenCheck = await mPage.evaluate(() => {
      const el = document.querySelector('.map-pin[data-card-id="solar_microgrid"]');
      const r = el.getBoundingClientRect();
      return {
        offscreen: el.dataset.offscreen === 'true',
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        w: r.width,
        h: r.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    });
    assert(offscreenCheck.offscreen, 'Zoomed off-screen solar_microgrid pin should dock as an edge indicator');
    assert(
      offscreenCheck.left >= 0 && offscreenCheck.right <= offscreenCheck.vw && offscreenCheck.top >= 76 && offscreenCheck.bottom <= offscreenCheck.vh,
      `Docked off-screen pin must stay inside safe mobile viewport: ${JSON.stringify(offscreenCheck)}`
    );
    await mPage.locator('.map-pin[data-card-id="solar_microgrid"]').tap();
    await mPage.waitForSelector('.decision-card[data-card-id="solar_microgrid"]', { state: 'visible', timeout: 3000 });
    await mPage.waitForTimeout(450);
    const afterEdgeTap = await mPage.evaluate(() => {
      const el = document.querySelector('.map-pin[data-card-id="solar_microgrid"]');
      const r = el.getBoundingClientRect();
      const card = document.querySelector('.decision-card').getBoundingClientRect();
      return {
        offscreen: el.dataset.offscreen === 'true',
        pinCy: r.top + r.height / 2,
        cardTop: card.top,
      };
    });
    assert(!afterEdgeTap.offscreen, 'Tapping an edge-docked pin should pan onto its tile');
    assert(afterEdgeTap.pinCy > 48 && afterEdgeTap.pinCy < afterEdgeTap.cardTop, 'Focused edge pin should sit clearly above mobile bottom sheet');

    // Verify all 75+ cards fit cleanly on a 390x664 phone without vertical overflow
    const allCardIds = Object.keys(THRIVING_PICKS);
    assert(allCardIds.length >= 75, `Expected >=75 cards in deck, got ${allCardIds.length}`);
    const mobileCardAudit = await mPage.evaluate((ids) => {
      const eng = window.__AS.engine;
      const overflows = [];
      let checked = 0;
      for (const id of ids) {
        window.__AS.startNew(202603);
        const pin = eng.spawnCardPin(id);
        if (!pin) continue;
        eng.openPin(pin.id);
        checked++;
        const el = document.querySelector('.decision-card');
        if (el && el.scrollHeight > el.clientHeight + 4) {
          overflows.push({ id, overflow: Math.round(el.scrollHeight - el.clientHeight) });
        }
      }
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
      return { checked, overflows };
    }, allCardIds);
    assert(mobileCardAudit.checked >= 75, `Expected >=75 valid cards rendered on phone, got ${mobileCardAudit.checked}`);
    assert.strictEqual(
      mobileCardAudit.overflows.length,
      0,
      `Some cards overflowed on 390x664 phone: ${JSON.stringify(mobileCardAudit.overflows)}`
    );

    const mStartBuildings = await mPage.evaluate(() => window.__AS.snapshot().summary.activeBuildings);
    await playYears(mPage, THRIVING_PICKS, 42, { useTouch: true });
    await mPage.evaluate(() => {
      window.__AS.engine.state.nextPinMonth = window.__AS.engine.state.month + 10;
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

    // Mobile 390x664 tappable meter details panels (all 5 strip items as bottom sheets after 45 months of play)
    await mPage.evaluate(() => window.__AS.engine.setSpeed(0));
    const mobilePulseFit = await mPage.evaluate(() => {
      const stripEl = document.getElementById('pulseStrip');
      const strip = stripEl.getBoundingClientRect();
      const items = [...stripEl.querySelectorAll('.pulse-item')];
      const itemRects = items.map((el) => {
        const r = el.getBoundingClientRect();
        return { metric: el.dataset.metric, left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height };
      });
      const envItem = stripEl.querySelector('.pulse-item[data-metric="energyWater"]');
      const wealthItem = stripEl.querySelector('.pulse-item[data-metric="wealthSpread"]');
      const shortLbl = envItem?.querySelector('.short-label');
      return {
        pulseLeft: strip.left,
        pulseRight: strip.right,
        pulseWidth: strip.width,
        stripScrollW: stripEl.scrollWidth,
        stripClientW: stripEl.clientWidth,
        vw: window.innerWidth,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        metrics: items.map((el) => el.dataset.metric),
        itemRects,
        wealthText: wealthItem?.querySelector('.pulse-label')?.textContent?.trim() || '',
        envShortText: shortLbl?.textContent?.trim() || '',
        envShortVisible: shortLbl ? getComputedStyle(shortLbl).display !== 'none' : false,
      };
    });
    assert(!mobilePulseFit.overflowX && mobilePulseFit.pulseRight <= mobilePulseFit.vw, `Mobile pulse strip must fit at 390x664: ${JSON.stringify(mobilePulseFit)}`);
    assert(mobilePulseFit.stripScrollW <= mobilePulseFit.stripClientW + 1, `Mobile pulse strip must not clip/overflow horizontally: ${JSON.stringify(mobilePulseFit)}`);
    assert.deepStrictEqual(mobilePulseFit.metrics, ['mood', 'wealthSpread', 'energyWater', 'population', 'treasury'], 'Mobile strip metrics must match expected order');
    assert.strictEqual(mobilePulseFit.wealthText, 'Wealth', 'Mobile Wealth label must read "Wealth"');
    assert(mobilePulseFit.envShortVisible && mobilePulseFit.envShortText.length > 0, 'Mobile energyWater short label must be visible');
    const firstTop = mobilePulseFit.itemRects[0].top;
    for (const r of mobilePulseFit.itemRects) {
      assert(Math.abs(r.top - firstTop) <= 4, `Mobile pulse item ${r.metric} wrapped to another line: ${JSON.stringify(mobilePulseFit.itemRects)}`);
      assert(r.left >= mobilePulseFit.pulseLeft - 1 && r.right <= mobilePulseFit.pulseRight + 1, `Mobile pulse item ${r.metric} clipped outside strip: ${JSON.stringify(r)}`);
    }

    for (const m of METER_EXPECT) {
      await mPage.locator(`#pulseStrip .pulse-item[data-metric="${m.key}"]`).tap();
      await mPage.waitForSelector('#meterPanel:not(.hidden)', { state: 'visible', timeout: 2500 });
      await mPage
        .waitForFunction(() => {
          const r = document.getElementById('meterPanel')?.getBoundingClientRect();
          return r && Math.abs(r.bottom - window.innerHeight) <= 2;
        }, null, { timeout: 1500 })
        .catch(() => {});
      const mInfo = await mPage.evaluate(() => {
        const panel = document.getElementById('meterPanel');
        const card = panel.querySelector('.meter-card');
        const rect = panel.getBoundingClientRect();
        const svg = panel.querySelector('svg.meter-chart-svg');
        const paths = [...(svg?.querySelectorAll('path.chart-line') || [])].map((p) => p.getAttribute('d') || '');
        const band40 = Boolean(svg?.querySelector('[data-band="40"]'));
        const band65 = Boolean(svg?.querySelector('[data-band="65"]'));
        const band0 = Boolean(svg?.querySelector('[data-band="0"]'));
        const bandRects = svg ? svg.querySelectorAll('rect').length : 0;
        const cfRows = [...panel.querySelectorAll('[data-cashflow-row]')].map((el) => el.dataset.cashflowRow);
        const cfDrivers = [...panel.querySelectorAll('[data-cashflow-driver]')].map((el) => el.textContent.trim());
        return {
          metric: panel.dataset.metric,
          level: panel.dataset.level,
          name: panel.querySelector('.meter-name')?.textContent?.trim() || '',
          def: panel.querySelector('.meter-def')?.textContent?.trim() || '',
          bottom: rect.bottom,
          top: rect.top,
          height: rect.height,
          vw: window.innerWidth,
          vh: window.innerHeight,
          scrollOverflow: card ? Math.round(card.scrollHeight - card.clientHeight) : 0,
          hasSvg: Boolean(svg),
          pathCount: paths.filter((d) => d.length > 5).length,
          band40,
          band65,
          band0,
          bandRects,
          cfRows,
          cfDrivers,
          cf: window.__AS.cashflow(),
          monthlyNet: window.__AS.engine.state.monthlyNet,
        };
      });
      assert.strictEqual(mInfo.metric, m.key, `Mobile panel metric mismatch for ${m.key}`);
      assert.strictEqual(mInfo.name, m.name, `Mobile panel name mismatch for ${m.key}`);
      assert(mInfo.def.length > 10, `Mobile panel definition missing for ${m.key}`);
      assert(mInfo.hasSvg && mInfo.pathCount >= 1, `Mobile panel SVG chart line missing for ${m.key}`);
      assert(Math.abs(mInfo.bottom - mInfo.vh) <= 2, `Mobile meter panel must sit at viewport bottom (${mInfo.bottom} vs ${mInfo.vh})`);
      assert(mInfo.scrollOverflow <= 2, `Mobile meter panel for ${m.key} should fit at 390x664 without scrolling (overflow=${mInfo.scrollOverflow}px, height=${Math.round(mInfo.height)}px)`);
      if (m.kind === 'treasury') {
        assert(mInfo.band0, 'Mobile Funds chart must include $0 dashed line');
        assert(['income', 'upkeep', 'interest', 'net'].every((r) => mInfo.cfRows.includes(r)), 'Mobile Funds panel must show income/upkeep/interest/net rows');
        assert(mInfo.cfDrivers.length >= 1 && mInfo.cfDrivers.every((t) => /\$/.test(t)), `Mobile Funds panel must show itemized driver chips, got ${JSON.stringify(mInfo.cfDrivers)}`);
        assert.strictEqual(mInfo.cf.net, mInfo.monthlyNet, 'Mobile Funds breakdown net must equal state.monthlyNet');
        await saveShot(mPage, 'v2-mobile-meter-funds.png');
        console.log('Saved mobile Funds meter shot:', path.join(OUT_DIR, 'v2-mobile-meter-funds.png'));
      } else if (m.kind === 'population') {
        assert.strictEqual(mInfo.level, 'neutral', `Mobile Population panel must be neutral, got ${mInfo.level}`);
        assert(!mInfo.band40 && !mInfo.band65 && !mInfo.band0 && mInfo.bandRects === 0, 'Mobile Population chart must have no band lines or color bands');
      } else {
        assert(mInfo.band40 && mInfo.band65, `Mobile ${m.key} chart must include 40 and 65 band lines`);
      }
      if (m.key === 'energyWater') {
        await saveShot(mPage, 'v2-mobile-meter-env.png');
        console.log('Saved mobile Environment meter shot:', path.join(OUT_DIR, 'v2-mobile-meter-env.png'));
      }
      await mPage.locator('#meterPanel .meter-close').tap();
      await mPage.waitForSelector('#meterPanel', { state: 'hidden', timeout: 2000 });
    }

    // Check 360px narrow phone strip fit (no overflow, clipping, or wrapping)
    await mPage.setViewportSize({ width: 360, height: 640 });
    await mPage.waitForTimeout(80);
    const narrowPulseFit = await mPage.evaluate(() => {
      const stripEl = document.getElementById('pulseStrip');
      const strip = stripEl.getBoundingClientRect();
      const camEl = document.getElementById('camera');
      const camRect = camEl ? camEl.getBoundingClientRect() : null;
      const items = [...stripEl.querySelectorAll('.pulse-item')].map((el) => {
        const r = el.getBoundingClientRect();
        return { metric: el.dataset.metric, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return {
        vw: window.innerWidth,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        pulseLeft: strip.left,
        pulseRight: strip.right,
        stripScrollW: stripEl.scrollWidth,
        stripClientW: stripEl.clientWidth,
        camLeft: camRect ? camRect.left : 0,
        camRight: camRect ? camRect.right : 0,
        items,
      };
    });
    assert(!narrowPulseFit.overflowX && narrowPulseFit.pulseRight <= narrowPulseFit.vw, `360px pulse strip must fit without horizontal overflow: ${JSON.stringify(narrowPulseFit)}`);
    assert(narrowPulseFit.camLeft >= 0 && narrowPulseFit.camRight <= narrowPulseFit.vw + 0.5, `360px #camera cluster (with #rotateView) must fit inside viewport: ${JSON.stringify(narrowPulseFit)}`);
    assert(narrowPulseFit.stripScrollW <= narrowPulseFit.stripClientW + 1, `360px pulse strip must not clip: ${JSON.stringify(narrowPulseFit)}`);
    const narrowTop = narrowPulseFit.items[0].top;
    for (const r of narrowPulseFit.items) {
      assert(Math.abs(r.top - narrowTop) <= 4, `360px pulse item ${r.metric} wrapped: ${JSON.stringify(narrowPulseFit.items)}`);
    }

    // Measure average FPS over 3 s in phone emulation (390x664)
    await mPage.setViewportSize({ width: 390, height: 664 });
    await mPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });
    await mPage.waitForTimeout(200);
    const mobileFps = await mPage.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const t0 = performance.now();
          function tick() {
            frames++;
            const elapsed = performance.now() - t0;
            if (elapsed >= 3000) {
              resolve({ fps: frames / (elapsed / 1000), frames, elapsed });
            } else {
              requestAnimationFrame(tick);
            }
          }
          requestAnimationFrame(tick);
        }),
    );
    console.log(`Mobile 3s average FPS: ${mobileFps.fps.toFixed(1)} (${mobileFps.frames} frames in ${Math.round(mobileFps.elapsed)}ms)`);
    assert(mobileFps.fps >= 20, `Mobile headless WebGL FPS dropped too low: ${mobileFps.fps.toFixed(1)}`);

    // Phone portrait (390x664, touch) audio HUD, unlock, mute persistence & SFX event checks
    await verifyAudio(mPage, {
      useTouch: true,
      label: 'phone',
      hudShot: 'phone-audio-hud.png',
      mutedShot: 'phone-audio-muted.png',
    });

    // Phone portrait (390x664, touch) 360° map rotation & Street View exploration checks
    await verifyRotationAndStreetNav(mPage, { useTouch: true, label: 'phone' });

    // iOS Safari zoom prevention, #camera fit at 375/390px, and rotated/zoomed pin & tether integrity checks
    await verifyIosSafariZoomAndPinIntegrity(mPage);

    await mobileCtx.close();

    // --- 3. PHONE EMULATION (390x664, hasTouch, dpr 2): AMBIENT CAP & EARLY vs LATE-AUTOMATION 3s FPS ---
    const phoneFpsCtx = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const fPage = await phoneFpsCtx.newPage();
    fPage.on('console', (m) => {
      if (m.type() === 'error') errors.push(`phone-fps console.error: ${m.text()}`);
    });
    fPage.on('pageerror', (err) => errors.push(`phone-fps pageerror: ${err.message}`));

    await fPage.goto(url, { waitUntil: 'networkidle' });
    await fPage.evaluate(() => {
      window.__AS.startNew(202603);
      window.__AS.setDaylight(true);
      window.__AS.renderer.resetCamera();
    });
    await fPage.waitForTimeout(250);

    const measureFps3s = () =>
      fPage.evaluate(
        () =>
          new Promise((resolve) => {
            let frames = 0;
            const t0 = performance.now();
            function tick() {
              frames++;
              const elapsed = performance.now() - t0;
              if (elapsed >= 3000) {
                resolve({ fps: frames / (elapsed / 1000), frames, elapsed });
              } else {
                requestAnimationFrame(tick);
              }
            }
            requestAnimationFrame(tick);
          }),
      );

    const phoneEarlyAmbient = await fPage.evaluate(() => window.__AS.ambient());
    assert(phoneEarlyAmbient.total <= 70, `Phone early ambient agents exceeded cap 70: ${phoneEarlyAmbient.total}`);
    const phoneEarlyFps = await measureFps3s();

    // Switch to heavy late-automation state on phone and check hard cap + 3s FPS
    const phoneLateAmbient = await fPage.evaluate(() => {
      const eng = window.__AS.engine;
      Object.assign(eng.state.flags, {
        dcApproved: true,
        keystoneOnRidge: true,
        keystoneExpanded: true,
        dcGasTurbines: true,
        dcRiverCooling: true,
        dieselEmergency: true,
        robotCrewsCorp: true,
        corpWarehouses: true,
        lightsOutFactory: true,
        corpRobotaxis: true,
        corpRiverFreight: true,
        agriCorp: true,
        surveillanceDrones: true,
        insurerDrones: true,
        unionStrike: true,
        supperHalls: true,
      });
      eng.state.forces.jobs = 16;
      eng.state.forces.mood = 72;
      eng.state.forces.corporatePresence = 85;
      eng.state.population = 22000;
      eng.state.nextPinMonth = 999;
      window.__AS.fastForward(24);
      eng.state.forces.jobs = 16;
      eng.state.forces.mood = 72;
      window.__AS.syncAmbient();
      window.__AS.renderer.resetCamera();
      return window.__AS.ambient();
    });
    assert(phoneLateAmbient.total <= 70, `Phone late-automation ambient agents exceeded cap 70: ${phoneLateAmbient.total}`);
    assert(phoneLateAmbient.robots.total >= 6, `Phone late-automation should still render clear robots: ${JSON.stringify(phoneLateAmbient.robots)}`);
    await fPage.waitForTimeout(250);
    const phoneLateFps = await measureFps3s();

    const phoneStats = await fPage.evaluate(() => window.__AS.renderStats());
    console.log(
      `Phone 3s avg FPS (390x664, dpr=2, SwiftShader) — early: ${phoneEarlyFps.fps.toFixed(1)} fps (agents=${phoneEarlyAmbient.total}/${phoneEarlyAmbient.cap}), late-automation: ${phoneLateFps.fps.toFixed(1)} fps (agents=${phoneLateAmbient.total}/${phoneLateAmbient.cap}), drawCalls=${phoneStats.drawCalls}, triangles=${phoneStats.triangles}`,
    );
    assert(phoneStats.drawCalls < 250, `Phone late-automation drawCalls too high: ${phoneStats.drawCalls}`);
    assert(phoneEarlyFps.fps >= 12, `Phone early dpr=2 headless WebGL FPS dropped too low: ${phoneEarlyFps.fps.toFixed(1)}`);
    assert(phoneLateFps.fps >= 12, `Phone late-automation dpr=2 headless WebGL FPS dropped too low: ${phoneLateFps.fps.toFixed(1)}`);

    // Measure 3s FPS in street view on phone (390x664, dpr=2, SwiftShader)
    await fPage.evaluate(() => window.__AS.openStreetResident('dale'));
    await fPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return s.open && !s.transitioning;
    }, null, { timeout: 3000 });
    await fPage.waitForTimeout(150);
    const phoneStreetFps = await measureFps3s();
    const phoneStreetStats = await fPage.evaluate(() => window.__AS.renderStats());
    console.log(
      `Phone 3s avg FPS in street view (390x664, dpr=2, SwiftShader): ${phoneStreetFps.fps.toFixed(1)} fps, drawCalls=${phoneStreetStats.drawCalls}, triangles=${phoneStreetStats.triangles}`,
    );
    assert(phoneStreetStats.drawCalls < 250, `Phone street view drawCalls too high: ${phoneStreetStats.drawCalls}`);
    assert(phoneStreetFps.fps >= 12, `Phone street view dpr=2 headless WebGL FPS dropped below 12: ${phoneStreetFps.fps.toFixed(1)}`);
    await fPage.evaluate(() => window.__AS.closeStreet());
    await fPage.waitForFunction(() => {
      const s = window.__AS.streetState();
      return !s.open && !s.transitioning;
    }, null, { timeout: 2500 });

    await phoneFpsCtx.close();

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
