import * as w from "../src/world.js";
import assert from "node:assert/strict";

export function simulate() {
  const s = w.createWorld(),
    results = [];
  let last = 0,
    gathered = 0,
    firstBuild = null;
  const counts = [
    { house: 1, farm: 1, wood: 1 },
    { house: 2, well: 1, stone: 1 },
    { house: 3, store: 1, bakery: 1, farm: 2 },
    { market: 1, house: 3 },
    { school: 1, decor: 1 },
    { castle: 1, barracks: 1, farm: 3, bakery: 2 },
    { wall: 2, tower: 1 },
    { smith: 1, house: 5 },
    { hospital: 1, house: 6, bakery: 3, farm: 4 },
    { wall: 5, house: 6, bakery: 4, farm: 4 },
  ];
  const composition = [
    "騎兵",
    "弓兵",
    "歩兵",
    "槍兵",
    "騎兵",
    "弓兵",
    "歩兵",
    "槍兵",
  ];
  const coords = [];
  for (let y = 5; y < 17; y++) for (let x = 7; x < 25; x++) coords.push([x, y]);
  for (let t = 0; t < 3600 && !s.ended; t++) {
    const row = counts[s.stage - 1];
    let material = -1;
    const need = (cost) => {
      material = cost.findIndex((amount, i) => amount > s.resources[i]);
      return material === -1;
    };
    const next = Object.entries(row).find(
      ([kind, n]) => s.buildings.filter((b) => b.kind === kind).length < n,
    );
    if (next) {
      const [kind] = next;
      if (need(w.buildings[kind][2])) {
        const pos = coords.find(([x, y]) => w.canPlace(s, kind, x, y));
        assert.ok(pos && w.build(s, kind, ...pos));
        firstBuild ??= s.seconds;
      }
    } else if (s.stage === 5) {
      const unfinished = s.buildings.filter(
        (b) => b.upgrading || b.level >= 2,
      ).length;
      if (unfinished < 2) {
        const b = s.buildings.find(
          (b) =>
            ["wood", "farm"].includes(b.kind) && b.level === 1 && !b.remaining,
        );
        if (b && need(w.upgradeCost(b))) assert.ok(w.upgrade(s, b));
      }
    } else if (s.stage >= 6 && w.level(s, "barracks")) {
      const target = s.stage < 8 ? 6 : Math.min(s.pop, 10 + s.stage - 8);
      if (s.army.length + s.training.length < target) {
        const type =
            composition[
              (s.army.length + s.training.length) % composition.length
            ],
          u = w.units[type];
        if (need([0, 0, u[5], u[6]])) w.train(s, type);
      }
      if (s.warning || s.enemies.length)
        s.command = { mode: "attack", x: w.size(s).w - 4, y: 8 };
      else s.command = { mode: "defend", x: w.size(s).w - 6, y: 8 };
    }
    if (material >= 0 && t % 3 === 0 && w.gather(s, material)) gathered++;
    if (
      material < 0 &&
      s.resources[2] < w.metrics(s).upkeep * 3 &&
      t % 3 === 0 &&
      w.gather(s, 2)
    )
      gathered++;
    if (w.goals(s).every(([, v, n]) => v >= n)) {
      results.push({
        stage: s.stage,
        seconds: Math.round(s.seconds - last),
        total: Math.round(s.seconds),
        pop: s.pop,
        wins: s.wins,
        manual: gathered,
      });
      last = s.seconds;
      assert.ok(w.advance(s));
    }
    for (let i = 0; i < 4; i++) w.tick(s, 0.25);
  }
  return { s, results, gathered, firstBuild };
}
if (process.argv[1]?.endsWith("/simulation.js")) {
  const report = simulate();
  console.table(report.results);
  assert.ok(report.s.ended, "ST10 did not finish");
}
