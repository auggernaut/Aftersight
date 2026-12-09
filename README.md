# AfterSight v2

AfterSight v2 is a from-scratch, decision-driven living valley town sim about navigating the arrival of AI, robots, and post-labor abundance.

You are the mayor of Cedar Valley in 2026. You never drag zones or lay roads—instead, you watch the town live and respond to a stream of decisions about data centers, cooling and power, co-op compute, robot crews, schools, water, clinics, housing, and ownership. Consequences play out immediately and years later directly on the isometric valley map.

## Run, build, and test

```bash
npm install
npm run dev        # local dev server
npm run build      # static production build -> dist/
npm run test:e2e   # headless Playwright playtest (desktop + phone)
```

## Architecture

- `src/sim/` — Custom simulation engine (`state.js`, `town.js`, `agents.js`, `engine.js`, `rng.js`). Seven hidden forces (`jobs`, `wealthSpread`, `trust`, `localOwnership`, `corporatePresence`, `energyWater`, `mood`), population, delayed consequence queue, permanent town-to-city milestones, and automatic lot evolution.
- `src/data/cards.js` — Declarative decision deck (24 thematic cards with conditions, 2–3 nuanced options, immediate effects, delayed consequences, and follow-up cards).
- `src/render/` — Procedural 2.5D isometric canvas renderer (`iso.js`, `buildings.js`, `portraits.js`, `renderer.js`) with seasonal palettes, day/dusk lighting, moving cars, pedestrians, delivery bots, smoke/steam plumes, and touch pan/pinch-zoom + tap-to-inspect.
- `src/ui/` — Minimal responsive HUD (`hud.js`) and decision card overlay (`cardView.js`), designed for portrait phones (~390×664) and desktop.
