// An illustrative grid and public response experiment, separate from campaign rules.
// Money below is in thousands of dollars. Power is MW at the monthly peak.
export const months = ['July', 'August', 'September'];
const households = {
  heat: [75, 80, 74],
  mild: [61, 64, 59],
};
const orders = {
  boom: [35, 40, 36],
  bust: [26, 19, 14],
};
export const battery = { capacity: 12, fee: 260, match: 100, minSupport: 55 };
export const grid = 100;
export const open = { cut: 0, reserve: false };

export function outlook(weather, market) {
  return months.map((month, i) => ({
    month, town: households[weather][i], campus: orders[market][i],
  }));
}

const respond = (support, experience) => Math.round(support + 0.6 * (experience - support));

// Replay from the same snapshot on every edit. Only choices differ between paths.
export function run(start, forecast, plan) {
  let funds = start.funds;
  let support = start.support;
  let experience = support;
  const timeline = plan.map(({ cut, reserve }, i) => {
    const { month, town, campus } = forecast[i];
    const capacity = grid + (plan[i - 1]?.reserve ? battery.capacity : 0);
    const served = Math.round(campus * (100 - cut) / 100);
    const peak = town + served;
    const delayed = Math.max(0, peak - capacity);
    const freight = Math.round(served / 4);
    // The poll catches up to last month's lived experience. Publish the final
    // response in October, after the last decision, without a fourth power bill.
    support = respond(support, experience);
    const rentalCost = battery.fee - (support >= battery.minSupport ? battery.match : 0);
    const fee = reserve && i + 1 < forecast.length ? rentalCost : 0;
    funds += 12 * served - 40 * delayed - fee;
    experience = Math.max(0, Math.min(100, 58 + 2 * (freight - 6) + (delayed ? -3 * delayed : 10)));
    return { month, town, served, peak, capacity, delayed, freight, funds, support, experience, rentalCost };
  });
  const total = key => timeline.reduce((sum, row) => sum + row[key], 0);
  const end = {
    delayed: total('delayed'), freight: total('freight'), funds,
    support: respond(support, experience),
  };
  return { timeline, end };
}
