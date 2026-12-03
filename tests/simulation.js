import * as w from "../src/world.js";
import * as learning from "../src/learning.js";
import { fresh, checkpoint } from "../src/save.js";
import { eventDescription, resolveEvent } from "../src/events.js";
import { advice } from "../src/guidance.js";
import { serviceRules } from "../src/balance.js";
import assert from "node:assert/strict";

const coordinates = [];
for (let y = 0; y < 26; y++)
  for (let x = 0; x < 43; x++) coordinates.push([x, y]);
coordinates.sort(
  ([x, y], [a, b]) =>
    Math.abs(x - 13) + Math.abs(y - 9) - Math.abs(a - 13) - Math.abs(b - 9),
);
const special = [
  {},
  { well: 2, stone: 2 },
  { store: 2, bakery: 2 },
  { market: 3 },
  { school: 2, decor: 1 },
  { castle: 1, barracks: 1 },
  { wall: 4, tower: 2 },
  { smith: 2 },
  { hospital: 3 },
  { wall: 7, tower: 2 },
];
const sales = [0, 0, 0, 136, 0, 0, 0, 240, 0, 0];
const armyTargets = [0, 0, 0, 0, 0, 5, 6, 8, 8, 9];
const types = ["槍兵", "弓兵", "歩兵", "騎兵"];
const indexNames = ["wood", "stone", "farm", "market"];
const format = (n) =>
  `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;

export function simulate({
  study = false,
  readSeconds = 20,
  style = "planned",
  seed = 501,
  enforceStudy = study,
} = {}) {
  const d = fresh(),
    s = d.world,
    results = [],
    trajectory = [];
  s.eventSeed = seed;
  let firstBuild = null,
    gathered = 0,
    requests = 0,
    firstCorrect = 0,
    studyTime = 0,
    last = 0,
    lastStudy = 0,
    maxDifficulty = 1;
  let lowest = 80,
    highest = 80,
    shortcomings = 0,
    steps = 0;
  const produced = [0, 0, 0, 0],
    consumed = [0, 0, 0, 0],
    full = [0, 0, 0, 0];
  const rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const count = (k) => s.buildings.filter((b) => b.kind === k).length;
  let lastMaterials = [];
  function recordCost(cost) {
    cost.forEach((n, i) => (consumed[i] += n));
  }
  function tryBuild(kind) {
    const coord = coordinates.find(([x, y]) => w.canPlace(s, kind, x, y));
    if (!coord) return false;
    const cost = w.buildCost(s, kind);
    if (!w.canPay(s, cost)) {
      lastMaterials = w.shortages(s, cost);
      return false;
    }
    assert.ok(w.build(s, kind, ...coord));
    recordCost(cost);
    firstBuild ??= s.seconds;
    return true;
  }
  function tryUpgrade(b) {
    const cost = w.upgradeCost(b);
    if (!w.canPay(s, cost)) {
      lastMaterials = w.shortages(s, cost);
      return false;
    }
    if (w.upgrade(s, b)) {
      recordCost(cost);
      return true;
    }
    return false;
  }
  if (style === "recovery") {
    s.happy = 54;
    s.resources[2] = 0;
    trajectory.push({ t: 0, happy: 54, stage: 1 });
  }
  for (let t = 0; t < 24000 && !s.ended && !w.collapse(s); t++) {
    steps++;
    const stage = s.stage,
      idx = stage - 1;
    if (
      style !== "manual" &&
      style !== "random" &&
      (study || !d.learning.active)
    ) {
      const q = learning.offer(d, rng);
      if (q && study) {
        requests++;
        studyTime += readSeconds;
        if (requests % 5 !== 0) {
          learning.answer(d, q.answer);
          firstCorrect++;
        } else {
          for (const option of q.options.keys())
            if (option !== q.answer) learning.answer(d, option);
          if (!d.learning.active.result)
            learning.answer(d, (q.answer + 1) % q.options.length);
        }
        learning.dismiss(d);
        maxDifficulty = Math.max(maxDifficulty, learning.difficulty(d));
      }
    }
    // The no-study economy benchmark isolates resource management from the shipping learning gate.
    if (!enforceStudy) s.stageCorrect = true;
    if (!w.checkAction(s, "advance").length) {
      const play = Math.round(s.seconds - last);
      results.push({
        stage,
        seconds: play + studyTime - lastStudy,
        play,
        study: studyTime - lastStudy,
        total: Math.round(s.seconds) + studyTime,
        pop: s.pop,
        wins: s.wins,
        manual: gathered,
        happy: s.happy,
      });
      last = s.seconds;
      lastStudy = studyTime;
      assert.ok(w.advance(s));
      checkpoint(d);
      if (s.ended) break;
    }
    const current = s.stage,
      i = current - 1,
      m = w.metrics(s),
      target = w.stagePopulation[i];
    const objective =
      s.happy < 58 && style === "recovery"
        ? Math.max(s.pop + 1, target)
        : target;
    const targetArmy =
      style === "army" && current >= 6 ? Math.max(16, s.pop) : armyTargets[i];
    const order = w.publicOrder(s);
    lastMaterials = [];
    if (s.activeEvent) {
      const event = eventDescription(s),
        k = s.activeEvent.kind;
      const wants = style === "planned" || style === "recovery";
      if (event && wants && !["merchant", "migration"].includes(k)) {
        const accept =
          w.canPay(s, event[2][1]) &&
          (k !== "festival" || s.happy < 80) &&
          (k !== "repair" || s.happy < 83);
        if (accept || k === "harvest" || s.happy > 72) {
          if (!resolveEvent(s, accept, d.eventClaims, m.cap) && accept)
            recordCost(event[2][1]);
        }
      } else if (wants && k === "merchant" && m.production[3] > 0)
        resolveEvent(s, true, d.eventClaims, m.cap);
      else resolveEvent(s, false, d.eventClaims, m.cap);
    }
    const goals = special[i];
    const targetFood =
      Math.ceil((objective + 2) / 3) +
      armyTargets[i] +
      (order?.resource === 2 ? 10 : 4);
    const buildJobs = [];
    const wants = (kind, n) => {
      if (count(kind) < Math.min(n, w.buildingCount(s, kind).limit))
        buildJobs.push(kind);
    };
    if (style === "max") {
      for(const k of Object.keys(w.buildings)) if(w.buildings[k][1]<=current) wants(k,99);
    } else if (style === "random") {
      wants("wood", 99);
      wants("house", 99);
      wants("farm", 99);
      wants("stone", 2);
      wants("market", 2);
    } else {
      const manual = style === "manual";
      const emergency =
        m.production[2] < m.upkeep || s.resources[2] < m.upkeep * 2;
      if (emergency)
        wants(
          "farm",
          Math.min(current >= 3 ? 3 : 2, Math.ceil((m.upkeep + 2) / 4)),
        );
      const planned = {...s, buildings:s.buildings.map(b=>({...b,remaining:0,level:b.level+(b.upgrading?1:0),upgrading:false}))};
      const p = w.metrics(planned);
      const reserveMargin = [order?.resource===0?6:3,order?.resource===1?6:2,0,order?.resource===3?7:3];
      for (const [kind,ri,minimum] of [["wood",0,current===1?2:1],["stone",1,2],["market",3,Math.max(goals.market||0,1)]]) {
        if (current < w.buildings[kind][1]) continue;
        wants(kind,minimum);
        if (!manual && p.production[ri] < p.consumption[ri]+reserveMargin[ri])
          wants(kind,count(kind)+1);
      }
      if (style !== "army" || current < 6) {
        for (const [kind, r] of Object.entries(serviceRules))
          if (current >= r.stage)
            wants(kind, Math.ceil((Math.max(objective+4,s.pop)+(kind==="well"?Math.ceil((w.level(planned,"farm")+w.level(planned,"bakery"))/2):0)) / r.people));
        if(current>=5) {
          const industry=w.level(planned,"wood")+2*w.level(planned,"stone")+w.level(planned,"bakery")+w.level(planned,"market");
          wants("decor", Math.max(1,Math.ceil(Math.max(0,industry-4-Math.ceil(Math.max(objective,s.pop)/8))/3)));
        }
      }
      const anticipatedFood = count("farm") * 4 + count("bakery") * 6;
      if (anticipatedFood < targetFood || m.production[2] < m.upkeep) {
        if (current >= 3)
          wants("bakery", Math.min(manual ? 2 : 7, Math.ceil(targetFood / 8)));
        wants(
          "farm",
          Math.max(2, Math.ceil((targetFood - count("bakery") * 6) / 4)),
        );
      }
      if (m.cap < objective + 1)
        wants("house", Math.ceil((objective + 1 - 4) / 5));
      for (const [kind, n] of Object.entries(goals)) wants(kind, n);
      if (current >= 9) {
        wants("bakery", 6);
        wants("farm", current === 10 ? 9 : 7);
      }
    }
    if (t % 3 === 0) {
      const first = buildJobs.find((k) => w.canPay(s, w.buildCost(s, k)));
      if (first) tryBuild(first);
      else if (buildJobs.length)
        lastMaterials = w.shortages(s, w.buildCost(s, buildJobs[0]));
      if (current >= 5 && style !== "random") {
        const minimum = current >= 9 ? 3 : 2;
        const finished = s.buildings.filter(
          (b) => b.level >= minimum || (b.upgrading && b.level + 1 >= minimum),
        ).length;
        if (finished < 4) {
          const candidate = s.buildings.find(
            (b) =>
              !b.remaining &&
              b.level < minimum &&
              ["farm", "wood", "stone", "market", "bakery"].includes(b.kind) &&
              w.canPay(s, w.upgradeCost(b)),
          );
          if (candidate) tryUpgrade(candidate);
        }
      }
    }
    if (current >= 6 && w.level(s, "barracks")) {
      if (s.army.length + s.training.length < targetArmy && t % 3 === 1) {
        const type = types[(s.army.length + s.training.length) % 4];
        if (style === "army" || s.resources[2] >= m.upkeep * 3 + 16) {
          if (w.train(s, type))
            recordCost([0, 0, w.units[type][5], w.units[type][6]]);
        }
      }
      if (s.warning || s.enemies.length)
        s.command = { mode: "attack", x: w.size(s).w - 6, y: 8 };
      else s.command = { mode: "defend", x: w.size(s).w - 6, y: 8 };
    }
    if (w.level(s, "market") && s.shipped < sales[i] && t % 6 === 3) {
      const kind = s.resources[0] > s.resources[1] ? 0 : 1;
      if (s.resources[kind] > 52) {
        const lots = s.resources[kind] > 95 ? 2 : 1;
        if (w.trade(s, kind, false, true, lots))
          consumed[kind] += w.tradeQuote(s, kind, false, true, lots).lot;
      }
    }
    if (
      order &&
      order.delivered < order.target &&
      t % 5 === 1 &&
      s.shipped >= sales[i]
    ) {
      const floor =
        order.resource === 2
          ? m.upkeep * 3 + 30
          : order.resource === 3
            ? 65
            : 40;
      if (s.resources[order.resource] >= floor + 35)
        consumed[order.resource] += w.deliver(s);
    }
    if (lastMaterials.length) shortcomings++;
    if (style === "recovery" && !s.cooldown && s.resources[2] === 0) {
      const recovery = advice(s).find((note) => note.action?.kind === "gather");
      if (recovery && w.gather(s, recovery.action.value)) gathered++;
    }
    if (!s.cooldown) {
      const [r] = lastMaterials;
      const emergency = s.resources[2] < m.upkeep * 2 + 2;
      const chosen = emergency
        ? 2
        : (r?.resource ??
          (style === "manual"
            ? [0, 1, 2, 3][Math.floor(t / 10) % 4]
            : undefined));
      if (
        chosen !== undefined &&
        (style === "manual" || emergency || m.production[chosen] < 3) &&
        w.gather(s, chosen)
      )
        gathered++;
    }
    full.forEach((_, j) => {
      if (s.resources[j] >= m.storage) full[j]++;
    });
    for (let n = 0; n < 4; n++) {
      const pulse = w.tick(s, 0.25);
      if (pulse) {
        pulse.production.forEach((amount, j) => (produced[j] += amount));
        recordCost(pulse.consumption);
      }
    }
    lowest = Math.min(lowest, s.happy);
    highest = Math.max(highest, s.happy);
    if (t % 30 === 0 || w.collapse(s))
      trajectory.push({
        t: Math.round(s.seconds),
        happy: s.happy,
        stage: s.stage,
      });
    if (style === "recovery" && s.happy >= 75) break;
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
    lowest,
    highest,
    trajectory,
    produced,
    consumed,
    shortcomings,
    full: full.map((n) => n / steps),
    cause: w.collapse(s)
      ? w.moodForecast(s).rows.filter((r) => r.value < 0)
      : [],
  };
}
if (process.argv[1]?.endsWith("/simulation.js")) {
  const cases = [
    ["A", {}],
    ["A実機", { enforceStudy: true }],
    ["B20", { study: true }],
    ["B30", { study: true, readSeconds: 30 }],
    ["B60", { study: true, readSeconds: 60 }],
    ["C", { style: "manual" }],
    ["D", { style: "random" }],
    ["E", { style: "army" }],
    ["F", { style: "recovery" }],
  ];
  const output = cases.flatMap(([name, options]) =>
    [501, 1709].map((seed) => ({
      name,
      seed,
      ...simulate({ ...options, seed }),
    })),
  );
  if (process.argv.includes("--json"))
    console.log(JSON.stringify(output, null, 2));
  else
    console.table(
      output.map((r) => ({
        case: r.name,
        seed: r.seed,
        stages: r.results.length,
        time: format(Math.round(r.s.seconds + r.studyTime)),
        buildings: r.s.buildings.length,
        gather: r.gathered,
        mood: `${r.lowest}–${r.highest}`,
        wins: r.s.wins,
        losses: r.s.losses,
        answered: r.requests,
        first: r.firstCorrect,
        collapse: w.collapse(r.s),
        missing: r.remaining[0]?.[0],
      })),
    );
}
