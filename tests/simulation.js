import * as w from "../src/world.js";
import * as learning from "../src/learning.js";
import { fresh } from "../src/save.js";
import assert from "node:assert/strict";

const population = [8, 27, 51, 80, 116, 152, 200, 248, 308, 380];
const special = [
  {},
  { well: 2, stone: 2 },
  { store: 3, bakery: 3 },
  { market: 4 },
  { school: 3, decor: 2 },
  { castle: 1, barracks: 3 },
  { wall: 8, tower: 3 },
  { smith: 3 },
  { hospital: 4 },
  { wall: 20, tower: 3 },
];
const sales = [0, 0, 0, 448, 0, 0, 0, 1120, 0, 0];
const composition = ["騎兵", "弓兵", "歩兵", "槍兵"];
const coords = [];
for (let y = 0; y < 26; y++) for (let x = 0; x < 43; x++) coords.push([x, y]);
coords.sort(
  ([x, y], [a, b]) =>
    Math.abs(x - 13) + Math.abs(y - 9) - Math.abs(a - 13) - Math.abs(b - 9),
);

export function simulate({ study = false, readSeconds = 20 } = {}) {
  const d = fresh(),
    s = d.world,
    results = [];
  let last = 0,
    gathered = 0,
    firstBuild = null,
    requests = 0,
    firstCorrect = 0;
  let studyTime = 0,
    lastStudy = 0,
    maxDifficulty = 1;
  let seed = 501;
  const rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const buildingCount = (kind) =>
    s.buildings.filter((b) => b.kind === kind).length;
  const available = (cost) => w.canPay(s, cost);
  const launch = (kind) => {
    const pos = coords.find(([x, y]) => w.canPlace(s, kind, x, y));
    assert.ok(pos, `No plot available for ${kind}`);
    if (!w.build(s, kind, ...pos)) return false;
    firstBuild ??= s.seconds;
    return true;
  };
  for (let t = 0; t < 18000 && !s.ended; t++) {
    const index = s.stage - 1;
    const offered = learning.offer(d, rng);
    if (study && offered) {
      requests++;
      d.learning.active.seconds = readSeconds;
      studyTime += readSeconds;
      if (requests % 5 !== 0) {
        assert.equal(learning.answer(d, offered.answer), "first");
        firstCorrect++;
      } else
        for (const choice of offered.options.keys()) {
          if (choice !== offered.answer) learning.answer(d, choice);
        }
      learning.dismiss(d);
      maxDifficulty = Math.max(maxDifficulty, learning.difficulty(d));
    }
    if (w.goals(s).every(([, v, n]) => v >= n)) {
      const play = Math.round(s.seconds - last);
      results.push({
        stage: s.stage,
        seconds: play + studyTime - lastStudy,
        play,
        study: studyTime - lastStudy,
        total: Math.round(s.seconds) + studyTime,
        pop: s.pop,
        wins: s.wins,
        manual: gathered,
      });
      last = s.seconds;
      lastStudy = studyTime;
      assert.ok(w.advance(s));
    }
    if (s.ended) break;

    const plannedPopulation = population[s.stage - 1];
    const houses = Math.ceil((plannedPopulation - 4) / 5);
    const order = w.publicOrder(s);
    const targetArmy = s.stage < 6 ? 0 : s.stage < 8 ? 18 : 24;
    const farmCount =
      s.stage === 1
        ? 1
        : Math.ceil((Math.ceil(plannedPopulation / 3) + targetArmy) / 10) + 2;
    const needs = {
      house: houses,
      farm: Math.max(farmCount, s.stage === 3 ? 5 : 0),
      wood: Math.min(5, s.stage),
      ...special[s.stage - 1],
    };
    if (s.stage >= 2) needs.stone = Math.min(5, s.stage);
    if (s.stage >= 3)
      needs.store = Math.max(needs.store || 0, s.stage >= 9 ? 6 : 3);
    if (s.stage >= 4)
      needs.market = Math.max(needs.market || 0, s.stage >= 8 ? 6 : 4);
    if (s.stage >= 6)
      needs.bakery = Math.max(needs.bakery || 0, [4, 5, 6, 8, 10][s.stage - 6]);
    const queued = Object.entries(needs).filter(
      ([kind, n]) => buildingCount(kind) < n,
    );
    const urgentFood =
      w.metrics(s).production[2] <
      w.metrics(s).upkeep + (s.stage === 1 ? 1 : 8);
    const choice =
      urgentFood && queued.some(([kind]) => kind === "farm")
        ? "farm"
        : queued[0]?.[0];
    let spend = choice ? w.buildings[choice][2] : null;
    if (choice && available(spend)) launch(choice);
    else if (!choice && s.stage >= 5) {
      const upgrades = s.buildings.filter(
        (b) => b.upgrading || b.level >= 2,
      ).length;
      const tier3 = s.buildings.filter(
        (b) => b.level === 3 || (b.level === 2 && b.upgrading),
      ).length;
      const candidate =
        upgrades < 15
          ? s.buildings.find(
              (b) =>
                !b.remaining &&
                b.level === 1 &&
                ["farm", "wood", "stone", "market"].includes(b.kind),
            )
          : s.stage >= 9 && tier3 < 12
            ? s.buildings.find((b) => !b.remaining && b.level === 2)
            : null;
      if (candidate) {
        spend = w.upgradeCost(candidate);
        if (available(spend)) w.upgrade(s, candidate);
      }
    }

    if (s.stage >= 6 && w.level(s, "barracks")) {
      if (s.army.length + s.training.length < targetArmy) {
        const type = composition[(s.army.length + s.training.length) % 4];
        w.train(s, type);
      }
      if (s.warning || s.enemies.length) {
        s.command = { mode: "attack", x: w.size(s).w - 4, y: 8 };
      } else s.command = { mode: "defend", x: w.size(s).w - 6, y: 8 };
    }
    if (w.level(s, "market") && s.shipped < sales[s.stage - 1] && t % 4 === 0) {
      const stock = s.resources[0] > s.resources[1] ? 0 : 1;
      if (s.resources[stock] >= 42) w.trade(s, stock, false, true);
    }
    if (
      order &&
      order.delivered < order.target &&
      t % 4 === 1 &&
      s.shipped >= sales[s.stage - 1]
    ) {
      const floor = order.resource === 2 ? w.metrics(s).upkeep * 3 + 60 : 55;
      if (s.resources[order.resource] >= floor + 60) w.deliver(s);
    }
    if (t % 3 === 0) {
      const material =
        spend?.findIndex((cost, i) => cost > s.resources[i]) ?? -1;
      if (material >= 0 && w.gather(s, material)) gathered++;
      else if (s.resources[2] < w.metrics(s).upkeep * 3 && w.gather(s, 2))
        gathered++;
    }
    for (let i = 0; i < 4; i++) w.tick(s, 0.25);
  }
  const remaining = s.ended ? [] : w.goals(s).filter(([, v, n]) => v < n);
  return {
    s,
    results,
    gathered,
    firstBuild,
    requests,
    firstCorrect,
    studyTime,
    maxDifficulty,
    remaining,
  };
}
if (process.argv[1]?.endsWith("/simulation.js")) {
  const baseline = simulate();
  const study = simulate({ study: true });
  console.table(
    baseline.results.map((r, i) => ({
      stage: r.stage,
      noStudy: r.seconds,
      withStudy: study.results[i]?.seconds,
      reading: study.results[i]?.study,
    })),
  );
  console.log({
    baseline: baseline.results.at(-1)?.total,
    study: study.results.at(-1)?.total,
    answers: study.requests,
    firstCorrect: study.firstCorrect,
    reading: study.studyTime,
    maxDifficulty: study.maxDifficulty,
    baselineRemaining: baseline.remaining,
    studyRemaining: study.remaining,
  });
  assert.ok(baseline.s.ended && study.s.ended, "ST10 did not finish");
}
