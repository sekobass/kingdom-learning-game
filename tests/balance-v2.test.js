import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../src/world.js";
import * as save from "../src/save.js";
import * as learn from "../src/learning.js";
import { eventDescription, resolveEvent, tickEvents } from "../src/events.js";
import { limits, moodName } from "../src/balance.js";
import { advice } from "../src/guidance.js";
import { simulate } from "./simulation.js";

const run = (s, seconds) => {
  for (let i = 0; i < seconds * 4; i++) w.tick(s, 0.25);
};
const finished = (kind, x, y, level = 1) => ({
  kind,
  x,
  y,
  level,
  remaining: 0,
  upgrading: false,
});

test("basic rates are per level and construction limits include unfinished buildings", () => {
  const s = w.createWorld();
  assert.equal(s.happy, 80);
  s.resources[0] = 120;
  assert.ok(w.build(s, "farm", 13, 9));
  assert.ok(w.build(s, "farm", 14, 9));
  assert.ok(w.build(s, "farm", 15, 9));
  assert.equal(w.build(s, "farm", 16, 9), false);
  assert.deepEqual(w.buildingCount(s, "farm"), {
    count: 3,
    building: 3,
    limit: 3,
    next: 2,
  });
  assert.match(
    w.checkAction(s, "build", { kind: "farm", x: 16, y: 9 })[0].text,
    /建設上限/,
  );
  run(s, 10);
  assert.equal(w.metrics(s).production[2], 12);
  s.stage = 10;
  s.buildings = [
    finished("wood", 13, 9, 2),
    finished("stone", 14, 9),
    finished("farm", 15, 9),
    finished("bakery", 16, 9),
    finished("market", 17, 9),
  ];
  assert.deepEqual(w.metrics(s).production, [6, 2, 10, 3]);
  for (const [kind, row] of Object.entries(limits))
    for (const [index, limit] of row.entries()) {
      assert.equal(
        w.buildingCount({ ...s, stage: index + 1 }, kind).limit,
        Math.ceil(limit*1.25),
      );
      const hypothetical = {
        ...s,
        buildings: Array.from({ length: limit }, () => finished(kind, 0, 0)),
      };
      assert.ok(
        w.buildCost(hypothetical, kind).every((amount,i) => amount >= w.buildings[kind][2][i]),
      );
    }
});

test("satisfaction reacts gradually to food, housing, population coverage, and upkeep", () => {
  const s = w.createWorld();
  assert.equal(w.coverage(s).length, 0);
  assert.ok(
    w.moodForecast(s).rows.some((r) => r.kind === "house" && r.value < 0),
  );
  s.resources[2] = 0;
  run(s, 5);
  assert.equal(s.happy, 78);
  s.stage = 9;
  s.pop = 20;
  s.buildings = [
    finished("house", 13, 9, 3),
    finished("house", 14, 9, 3),
    finished("farm", 15, 9, 3),
    finished("farm", 16, 9, 3),
    finished("well", 17, 9),
    finished("school", 18, 9, 2),
    finished("hospital", 19, 9),
  ];
  assert.deepEqual(
    w.coverage(s).map((r) => [r.kind, r.capacity]),
    [
      ["well", 10],
      ["school", 30],
      ["hospital", 24],
    ],
  );
  assert.ok(w.moodForecast(s).rows.find((r) => r.kind === "well").value < 0);
  s.serviceGrace = 10;
  assert.equal(w.moodForecast(s).rows.find((r) => r.kind === "well").value, 0);
  s.resources[2] = 60;
  s.raidIn = 1000;
  s.happy = 54;
  assert.match(advice(s)[0].text, /危機/);
  run(s, 60);
  assert.ok(s.happy >= 59);
  s.army = Array.from({ length: 12 }, () => ({
    type: "歩兵",
    x: 13,
    y: 9,
    hp: 38,
    hit: 0,
  }));
  s.resources[3] = 0;
  assert.ok(w.metrics(s).goldUpkeep > 0);
  assert.ok(
    w.moodForecast(s).rows.some((r) => r.kind === "market" && r.value < 0),
  );
});

test("50 percent remains playable, collapse freezes operations and survives loading", () => {
  const d = save.fresh(),
    s = d.world;
  s.happy = 50;
  assert.equal(moodName(s.happy), "危機");
  assert.ok(w.gather(s, 0));
  s.seconds = 60;
  const q = learn.offer(d, () => 0);
  const previous = s.happy;
  assert.equal(learn.answer(d, (q.answer + 1) % 4), "retry");
  assert.equal(s.happy, previous);
  assert.equal(learn.answer(d, q.answer), "assisted");
  assert.equal(s.happy, 51);
  s.happy = 50;
  s.resources[2] = 0;
  run(s, 5);
  assert.ok(w.collapse(s));
  assert.match(s.collapseReasons[0].label, /食料/);
  const image = JSON.stringify(s);
  run(s, 20);
  assert.equal(JSON.stringify(s), image);
  assert.equal(w.build(s, "house", 13, 9), false);
  assert.equal(w.gather(s, 0), false);
  assert.equal(learn.offer(d), null);
  const loaded = save.decode(JSON.stringify(d));
  assert.ok(w.collapse(loaded.world));
  assert.deepEqual(loaded.world.collapseReasons, s.collapseReasons);
  const restored = save.retryStage(loaded);
  assert.equal(restored.world.stage, 1);
  assert.equal(restored.learning.history.length, 1);
  assert.ok(!w.collapse(restored.world));
  assert.deepEqual(restored.claimed, loaded.claimed);
  assert.deepEqual(
    save.retryStage(restored).world.resources,
    restored.world.resources,
  );
  assert.equal(save.reset(restored, "world").learning.history.length, 1);
});

test("merchant lots have explicit size and no buy-sell arbitrage, even on special prices", () => {
  const s = w.createWorld();
  s.stage = 4;
  s.resources = [20, 20, 20, 80];
  s.buildings = [finished("market", 13, 9)];
  for (const timer of [0, 60])
    for (const lots of [1, 2, 3]) {
      s.merchantTimer = timer;
      const gold = s.resources[3],
        wood = s.resources[0];
      assert.ok(w.trade(s, 0, true, false, lots));
      assert.ok(w.trade(s, 0, false, false, lots));
      assert.equal(s.resources[0], wood);
      assert.ok(s.resources[3] < gold);
      s.resources[3] = 80;
    }
});

test("event rewards are single-use and negative events cannot immediately recur", () => {
  const d = save.fresh(),
    s = d.world;
  s.activeEvent = { kind: "festival", id: "event-1" };
  assert.equal(eventDescription(s)[0], "村のお祭り");
  const initial = s.happy;
  assert.equal(resolveEvent(s, true, d.eventClaims, 4), null);
  assert.equal(s.happy, initial + 3);
  s.activeEvent = { kind: "festival", id: "event-1" };
  resolveEvent(s, true, d.eventClaims, 4);
  assert.equal(s.happy, initial + 3);
  s.activeEvent = { kind: "drought", id: "event-2" };
  assert.equal(resolveEvent(s, false, d.eventClaims, 4), null);
  assert.equal(s.cropFactor, 0.75);
  s.seconds += 45;
  tickEvents(s, 45);
  assert.equal(s.cropFactor, 1);
  assert.equal(s.activeEvent, null);
  assert.ok(s.nextEvent > s.seconds);
});

test("manual, unplanned, army-first and recovery benchmarks expose distinct outcomes", () => {
  const planned = simulate();
  const manual = simulate({ style: "manual" }),
    unplanned = simulate({ style: "random" }),
    military = simulate({ style: "army" }),
    recovery = simulate({ style: "recovery" });
  assert.ok(manual.gathered > planned.gathered + 30);
  assert.ok(!manual.s.ended || manual.s.seconds > planned.s.seconds);
  assert.ok(!unplanned.s.ended && unplanned.lowest < planned.lowest);
  assert.ok(w.collapse(military.s) && military.cause.length);
  assert.ok(
    !w.collapse(recovery.s) && recovery.lowest <= 54 && recovery.s.happy >= 75,
  );
});

test("combat applies the actual type advantage and defensive command", () => {
  const attack = (type, mode) => {
    const s = w.createWorld();
    s.stage = 7;
    s.command = { mode, x: 15, y: 9 };
    s.army = [{ type, x: 15, y: 9, hp: w.units[type][0], hit: 0 }];
    s.enemies = [{ type: "騎兵", x: 15, y: 9, hp: 42, hit: 0 }];
    w.tick(s, 0.25);
    return {
      dealt: 42 - s.enemies[0].hp,
      lost: w.units[type][0] - s.army[0].hp,
    };
  };
  assert.equal(
    attack("槍兵", "attack").dealt - attack("歩兵", "attack").dealt,
    4,
  );
  assert.ok(attack("槍兵", "defend").lost < attack("槍兵", "attack").lost);
  assert.equal(attack("槍兵", "retreat").dealt, 0);
});

test("the normal campaign needs at least one newly rewarded correct answer in every stage", () => {
  const d = save.fresh(),
    s = d.world;
  s.buildings = [
    finished("house", 13, 9),
    finished("farm", 14, 9),
    finished("wood", 15, 9),
  ];
  s.harvest = 170;
  s.pop = 8;
  s.seconds = 60;
  assert.equal(w.advance(s), false);
  assert.equal(w.checkAction(s, "advance").length, 1);
  const q = learn.offer(d, () => 0);
  learn.answer(d, q.answer);
  assert.ok(w.advance(s));
  assert.equal(s.stage, 2);
  assert.equal(s.stageCorrect, false);
});

test("version two saves keep over-limit buildings, resources and the existing question answer", () => {
  const previous = save.fresh(),
    s = previous.world;
  previous.version = 2;
  s.happy = 43;
  s.pop = 15;
  s.resources = [120, 22, 120, 4];
  s.buildings = [
    finished("house", 13, 9),
    finished("house", 14, 9),
    finished("house", 15, 9),
  ];
  previous.learning.sinceLive = 2;
  s.happy = 75;
  s.seconds = 60;
  s.resources[0] = 12;
  const q = learn.offer(previous, () => 0);
  delete previous.learning.active.snapshot.farmYield;
  s.happy = 43;
  const loaded = save.decode(JSON.stringify(previous));
  assert.deepEqual(loaded.world.buildings, s.buildings);
  assert.deepEqual(loaded.world.resources, s.resources);
  assert.equal(loaded.world.pop, 15);
  assert.equal(loaded.world.serviceGrace, 180);
  assert.ok(!w.collapse(loaded.world));
  loaded.world.resources[0]=120;
  assert.equal(w.build(loaded.world, "house", 16, 9), false);
  assert.equal(learn.answer(loaded, q.answer), "first");
});
