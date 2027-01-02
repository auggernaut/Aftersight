# What would make a second term feel different?

Cedar Valley’s most interesting question is who gets to decide what happens when a useful technology starts costing somebody else money. That conflict can last longer than a single deal. Give the mayor a reason to revisit the contract, and let the people on the street remember it.

## What the current game does

Decisions open and close later offers. Delayed effects, expiring offers, cash flow, public trust, jobs, ownership, migration and resource pressure keep moving between cards. Starting a new valley varies the seed. Replay this valley reuses it. The deck has 127 cards, including 21 reserved for follow-ups and nine that can repeat.

A player can earn Valley City once and keep it through a long decline. Its requirements cover population, mood, wealth distribution and local ownership. Debt, jobs and environmental conditions can deteriorate even as the badge stays put. There is no terminal win or loss.

## Play the same decision two ways

Open Town Hall and buy the AI co-op exchange. The town pays $8M up front and covers $600k a month in equipment payments for two years. At normal demand, selling compute can cover costs. If orders dry up, payments continue. For a town that has taken civic action, reaching $25M in debt triggers default. Debt relief offers restructuring so play can continue.

Advance a few months, then use **Timelines → New timeline** to revisit the purchase. Lease to Cedar Cloud instead. The town gets $1.5M up front and $190k a month, giving up local control and the chance of higher returns. Both towns face the same outside events. Compare at the same month, including jobs and support. In **Residents**, look for two people who disagree. Try making a promise and see whether you can afford to keep it.

For a shorter experiment, run `node tools/blender/hall.mjs` after building the offline preview. Open `shots/blender/AfterSight-Town-Hall.html`. Each pair shares a world and lets proposals expire for nine months. Switch markets to try a second pair.

### Comparing ownership across worlds

Run `node tools/ownership-audit.mjs 60 120`. Starting in March 2026, each pair makes the two different exchange deals, then uses the same scoring rule on map offers. Different finances and flags can change later offers and choices. Neither side takes further Town Hall actions or responds to Outlook.

| Checkpoint | More cash with co-op | More cash with lease | Co-op defaults to date | Lease defaults to date |
| --- | ---: | ---: | ---: | ---: |
| Five years | 38 | 22 | 0 | 0 |
| Ten years | 40 | 20 | 1 | 0 |
| Five years with $12M starting debt | 29 | 31 | 24 | 0 |

The last row uses `node tools/ownership-audit.mjs 60 60 --stress`. The regular starting balance is $12M in reserves. These results compare town funds under a single strategy. They don’t rank the lives residents lead or predict real markets.

## The world outside Cedar Valley

Valley Outlook draws all six forces once in each cycle, in a different order for each seed. No event immediately repeats. The world determines intensity, timing and duration independently of the player. The first warning arrives three months into a new game. After each event there are three to six months before the next forecast. Every forecast lasts three months. Effects run for five to eight months. Grants and grid standards alternate on successive national policy changes.

| Outside force | What changes in town | A decision that matters |
| --- | --- | --- |
| AI breakthrough | Order desks automate, jobs and income shift | Schools and guilds can prepare workers |
| Compute prices collapse | Shops save while providers lose revenue | Fixed campus payments hold up better than profit shares |
| Recession | Payroll, population and tax receipts fall | Dividends and food programs soften the decline |
| Migration | New families bring spending and compete for rentals | A land trust or shared child care helps residents stay |
| Drought | Water and farm income fall | River cooling adds pressure while wetlands conserve water |
| National policy | Grants reward clean power, new rules raise peak costs | Locally generated power changes eligibility and exposure |

Exposure updates each month. Related civic proposals get extra weight in the general draw, preserving eligibility, queued proposals and urgent priorities. An optional intervention affects only months that have yet to settle. The forecast shows estimated monthly impulses before the normal soft limits on gains and losses. The last eight reports show actual direct changes. For each month after the response, the comparison applies the same impulse without the intervention to that month’s starting conditions. The response fee counts once. Secondary changes in tax receipts, public trust, movement and later choices belong to the full campaign. Replay the same valley to explore those.

For a quick playtest run `npm run build && node tools/blender/preview.mjs && node tools/blender/outlook.mjs` and open `shots/blender/AfterSight-Outlook.html`. The selector restarts a real campaign at the first forecast for each of six seeds. This sampler leaves saves alone.

## Responding to outside forces with resident opinions enabled

Run `node tools/replay-audit.mjs 30 240`. These runs skip Town Hall actions and promises. Each group uses seeds 202603 through 202632 and the same balanced scoring rule for map decisions. The paths can diverge as choices and resources change. Counts below are out of 30. A healthy town here means three green HUD meters and no debt at that checkpoint.

| Response rule | Valley City by year 10 | Healthy at year 5 | Healthy at year 10 | Healthy at year 20 |
| --- | ---: | ---: | ---: | ---: |
| Wait throughout (`thoughtful`) | 17 | 8 | 5 | 1 |
| Always take the no-fee response (`noFee`) | 22 | 10 | 12 | 6 |
| Fund the response when reserves cover it, otherwise take the no-fee one (`prepared`) | 26 | 13 | 11 | 7 |

In eight worlds the no-fee rule left the town healthy at year ten when the funded rule did not. In seven others the funded rule succeeded where the no-fee rule did not. The funded rule earned the most badges, yet 13 of its 26 badge holders had a red meter by year twenty. A badge alone misses that decline. These are tests of fictional rules. They tell us neither how likely a future is nor whether players will enjoy exploring it.

## Before outside forces, build 669e143

The earlier audit used `node tools/replay-audit.mjs 30 240` on the 127-card build before Valley Outlook. The audit uses the real monthly engine, seeds 202603 through 202632 and a fixed schedule for handling available pins. The balanced rule prioritizes staying solvent and scores immediate changes across several measures. It has no knowledge of future events. The table counts runs out of 30 under that rule.

| Checkpoint | Valley City earned | Badge holders with a red meter | All three meters green and no debt | Median distinct cards offered |
| --- | ---: | ---: | ---: | ---: |
| Year 5 | 18 | 0 | 20 | 26 |
| Year 10 | 26 | 1 | 12 | 47 |
| Year 20 | 26 | 13 | 2 | 87 |

Always taking the first affordable offer earned the badge four times by year ten. Maximizing only the immediate gains on the three visible meters earned it once in this sample. The balanced rule saw a different order of offers in every run. Across every pair of those runs the median overlap of distinct cards rose from 35.2% in year ten to 69.2% in year twenty. Overlap is the number seen by both divided by the number seen by either. It measures exposure. The decisions and the lives that followed can differ even with identical offers.

These runs identify a strategy that often earns the badge and a long-term resource problem. They cannot establish what people enjoy or whether these outcomes are likely in real towns. The engine assumes automation erodes jobs as years pass. Several ownership policies directly lift wealth distribution. Trust and mood feed each other. Those are hypotheses a player should be able to question.

## Try one alternative

Run `node tools/future-lab/build.mjs`, then open `shots/blender/AfterSight-Future-Lab.html`. Run `node --test tools/future-lab/model.test.mjs` to check the scenario math. The lab starts with a July 2026 snapshot from the game after accepting Keystone’s first offer. The three summer months have separate illustrative rules. Nothing is saved.

Try a 30% limit in July, 20% in August and no limit in September. Reserve a battery in each of the first two months. Switch the weather and AI orders after the October poll to replay the very same policy. Compared with giving the campus full power each month, the results change as follows.

| Outside conditions | Clinic delays avoided | Freight trips lost | Change in reserves |
| --- | ---: | ---: | ---: |
| Heat wave and order boom | 40 | 5 | +$964,000 |
| Mild summer and slowdown | 0 | 3 | −$564,000 |

Rosa and Dale can reasonably disagree. Public support lags lived effects by a month. A favorable poll makes the next battery cheaper when the power co-op shares the bill. The lab exposes its assumptions under **Behind the model**. Its numbers illustrate a design idea and have no predictive calibration.

## What to test in the campaign

1. **Test whether players recognize the same world.** Replay the valley, change one early investment and ask how the next forecast differs. Try a persistent path for compute demand and grid conditions. Give clues in the order book and utility forecast. A heat wave should hit harder if the town signed away peak capacity.
2. **Make a promise the player can revisit.** Let the mayor reserve capacity, cap peak usage or renegotiate a contract at Town Hall. Show the cost and lead time. A protected clinic slot and a canceled freight shift should be visible at their actual buildings.
3. **Let people remember different things.** Track what the town promised each affected group and what actually arrived. Rosa may care about canceled rounds while Dale remembers a pay cut. A local hearing could correct a mistaken impression, but keeping the promise should matter more. Let that history affect who will back the next deal.
4. **Test a future that challenges the premise.** Give locally owned compute a debt payment even if demand collapses. Let a corporate lease with a guaranteed minimum payment outperform it in a downturn. In a boom, give the co-op the upside. Then let the player compare the same town five years after either choice.

For a first playtest, give people two summers with different outside conditions and no instructions about which policy is best. Ask what they expect before August, whose life changed, and what they would try again. Watch whether players voluntarily replay, change their plan for a reason and can trace an unexpected outcome back to a decision. If they simply hunt the greenest option, the trade-off still needs work.
