# What would make a second term feel different?

Cedar Valley’s most interesting question is who gets to decide what happens when a useful technology starts costing somebody else money. That conflict can last longer than a single deal. Give the mayor a reason to revisit the contract, and let the people on the street remember it.

## What the current game does

Decisions open and close later offers. Delayed effects, expiring offers, cash flow, public trust, jobs, ownership, migration and resource pressure keep moving between cards. The opening from the title uses seed 202603 every time. The in-game reset varies the seed. The deck has 127 cards, including 21 reserved for follow-ups and nine that can repeat.

A player can earn Valley City once and keep it through a long decline. Its requirements cover population, mood, wealth distribution and local ownership. Debt, jobs and environmental conditions can deteriorate even as the badge stays put. There is no terminal win or loss.

## What happened over 20 years

Run `node tools/replay-audit.mjs 30 240` from the project root. The audit uses the real monthly engine, seeds 202603 through 202632 and a fixed schedule for handling available pins. The balanced rule prioritizes staying solvent and scores immediate changes across several measures. It has no knowledge of future events. The table counts runs out of 30 under that rule.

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

1. **Vary the world before varying the deck.** Offer a fresh valley and a way to replay the same one. Draw a persistent path for compute demand and grid conditions. Give clues in the order book and utility forecast. A heat wave should hit harder if the town signed away peak capacity.
2. **Make a promise the player can revisit.** Let the mayor reserve capacity, cap peak usage or renegotiate a contract at Town Hall. Show the cost and lead time. A protected clinic slot and a canceled freight shift should be visible at their actual buildings.
3. **Let people remember different things.** Track what the town promised each affected group and what actually arrived. Rosa may care about canceled rounds while Dale remembers a pay cut. A local hearing could correct a mistaken impression, but keeping the promise should matter more. Let that history affect who will back the next deal.
4. **Test a future that challenges the premise.** Give locally owned compute a debt payment even if demand collapses. Let a corporate lease with a guaranteed minimum payment outperform it in a downturn. In a boom, give the co-op the upside. Then let the player compare the same town five years after either choice.

For a first playtest, give people two summers with different outside conditions and no instructions about which policy is best. Ask what they expect before August, whose life changed, and what they would try again. Watch whether players voluntarily replay, change their plan for a reason and can trace an unexpected outcome back to a decision. If they simply hunt the greenest option, the trade-off still needs work.
