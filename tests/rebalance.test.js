import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as l from "../src/learning.js";
import { byId, questions } from "../src/questions.js";
import { questionFor, requestPools } from "../src/live-questions.js";
import { decode, fresh } from "../src/save.js";
import * as w from "../src/world.js";
import { simulate } from "./simulation.js";

// Independent answer key. For numerical items, use the quantities as read
// from the published story and apply the operation the question asks for.
const semanticAnswers = [
  [
    (nums) => nums[0] * nums[2] - nums[3],
    ["北門", "南門", "東門", "西門"],
    ["屋根直し", "橋の点検", "畑の柵作り", "倉の扉直し"],
    ["水門を開けた", "ぬれた薪を使った", "道の石をふやした", "倉の窓を閉めた"],
    "川辺の店",
  ],
  [
    ["飲み水の運搬", "雨よけの修理", "食料倉の修理", "冬の薪の配達"],
    (nums) => Math.ceil(nums[0] / nums[2]),
    ["草原", "丘", "川辺", "林の入口"],
    (nums) => nums[0] + nums[1] + nums[2],
    (nums) => nums[0] - nums[1] - nums[2],
  ],
  [
    (nums) => Math.floor(nums[2] / (nums[4] - nums[1])) + 1,
    ["板の枚数", "井戸の深さ", "橋の幅", "倉の空き"],
    [
      "受付票ありの薬",
      "受付票ありの飲み水",
      "受付票ありの種",
      "受付票ありのランプ油",
    ],
    3,
    (nums) => nums[0] + 1,
  ],
  [
    "乾かす→切る→組む→ぬる",
    "網の葉を取る",
    (nums) => nums[0] + Math.max(nums[2], nums[3]) + nums[4],
    "苗がぬれなかった",
    (nums) => nums.reduce((a, b) => a + b, 0),
  ],
  [
    "北道",
    ["北門", "東門", "南門", "西門"],
    (nums) => nums[0] - nums[1] - nums[2],
    ["荷物の数", "集まる時刻", "渡す場所", "必要な車の数"],
    (nums) => nums[0] + nums[1],
  ],
  [
    (nums) => nums[0] - nums[1] * nums[2] - nums[3],
    "小に小麦、大に豆",
    (nums) => Math.floor((nums[0] + nums[1] * nums[3]) / nums[5]),
    "3袋",
    (nums) => nums[0] - nums[1] + nums[2] - nums[3],
  ],
  [
    "丙",
    ["ミナとユイ", "ユイとノア", "レンとエマ", "エマとミナ"],
    "丙",
    "丁",
    (nums) =>
      `${nums[0] - 1}時受付・${nums[0] + 1}時受取・${nums[0] + 2}時飾り`,
  ],
  [
    "北",
    ["牛", "羊", "馬", "やぎ"].map((x) => x + "は外に出なかった"),
    "印だけでは分からない",
    (nums) => nums[2] - (nums[0] - nums[1]),
    ["川辺", "広場", "南の畑", "丘"],
  ],
  [
    3,
    "午後1時",
    [
      "午前ノア・午後ユイ",
      "午前ミナ・午後レン",
      "午前ユイ・午後ノア",
      "午前レン・午後ミナ",
    ],
    ["倉", "橋", "広場", "井戸"],
    "修理が必要な車は少なくとも3台",
  ],
  [
    (nums, n) => `朝Aへ${8 + n}箱、午後Bへ${10 + n}箱`,
    "午前に届け、昼に2箱買う",
    "板切りと塗料を同時に始め、板切りの後に仕上げる",
    "乙",
    "予約を渡し、雨の場合だけ昼に2箱買う",
  ],
];

test("all 200 published questions match the independent key and have one explained answer", () => {
  assert.equal(questions.length, 200);
  assert.equal(new Set(questions.map((q) => q.id)).size, 200);
  for (let level = 1; level <= 10; level++) {
    const list = questions.filter((q) => q.difficulty === level);
    assert.equal(list.length, 20);
    assert.equal(new Set(list.map((q) => q.pattern)).size, 5);
    for (const p of new Set(list.map((q) => q.pattern)))
      assert.equal(list.filter((q) => q.pattern === p).length, 4);
  }
  assert.deepEqual(
    [...new Set(questions.slice(0, 20).map((q) => q.field))],
    ["文章と計算", "条件整理", "優先順位", "原因と結果", "情報比較"],
  );
  for (const q of questions) {
    const [, level, pattern, variant] = q.id.split("-").map(Number);
    const choices = q.options;
    const [story] = q.body.split("\n").slice(1);
    const nums = (story.match(/\d+/g) || []).map(Number);
    const key = semanticAnswers[level - 1][pattern - 1];
    const expected =
      typeof key === "function"
        ? key(nums, variant - 1)
        : Array.isArray(key)
          ? key[variant - 1]
          : key;
    assert.equal(choices[q.answer], String(expected), q.id);
    assert.equal(choices.filter((x) => x === String(expected)).length, 1, q.id);
    assert.equal(new Set(choices).size, 4, q.id);
    assert.equal(q.cases.filter(([, x]) => x).length, 1, q.id);
    assert.ok(
      q.cases.every(
        ([text, , reason], i) => text === choices[i] && reason.length > 0,
      ),
      q.id,
    );
    assert.ok(q.explanation.startsWith(`「${expected}」です。`), q.id);
    assert.ok(q.explanation.endsWith(q.cases[q.answer][2]), q.id);
    assert.ok(
      q.hint1 &&
        q.hint2 &&
        q.body.startsWith("もし") &&
        q.condition.hypothetical,
      q.id,
    );
  }
});

test("every stage and difficulty offers at least 30 percent live candidates", () => {
  for (let stage = 1; stage <= 10; stage++)
    for (let difficulty = 1; difficulty <= 10; difficulty++) {
      const d = fresh();
      d.world.stage = stage;
      d.settings.auto = false;
      d.settings.fixed = difficulty;
      for (const warning of stage >= 6 ? [0, 12] : [0]) {
        d.world.warning = warning;
        const { authored, live } = requestPools(d);
        assert.ok(live.length / (authored.length + live.length) >= 0.3);
        assert.equal(
          new Set(live.map((s) => JSON.stringify(s))).size,
          live.length,
        );
        for (const [i, snapshot] of live.entries()) {
          const q = questionFor({ id: `live-${i + 1}`, snapshot });
          assert.ok(q && q.answer >= 0, q?.id);
          assert.equal(new Set(q.options).size, 4, q.id);
          assert.ok(q.suggestion && !q.condition.hypothetical);
          assert.ok(q.body.includes("依頼が届いた時点"));
          if (snapshot.kind === "wood") {
            const [stock, , , houses, reserve] = q.body
              .match(/\d+/g)
              .map(Number);
            assert.equal(
              Number(q.options[q.answer]),
              Math.max(0, houses * snapshot.costs[0] + reserve - stock),
            );
          } else if (snapshot.kind === "housing") {
            const [pop, cap, extra] = q.body.match(/\d+/g).map(Number);
            assert.equal(
              Number(q.options[q.answer]),
              Math.ceil(Math.max(0, pop + extra - cap) / 5),
            );
          } else if (snapshot.kind === "food") {
            const farms = Number(q.options[q.answer]);
            const [stored, , base, upkeep, , , , horizon, target] = q.body
              .match(/\d+/g)
              .map(Number);
            const net = (farms) =>
              stored + (base + farms * snapshot.farmYield - upkeep) * horizon;
            assert.ok(net(farms) >= target && net(farms - 1) < target);
          } else if (snapshot.kind === "defense") {
            assert.equal(
              q.options[q.answer],
              snapshot.ready >= snapshot.threat ? "東に集合" : "本陣へ退却",
            );
          }
        }
      }
    }
});
test("live answer and recommendation survive defer, changing resources, loading and replay", () => {
  const d = fresh();
  d.learning.sinceLive = 2;
  d.world.seconds = 60;
  d.world.resources[0] = 12;
  const q = l.offer(d, () => 0);
  assert.equal(q.options[q.answer], "28");
  l.defer(d);
  w.add(d.world, 0, 90);
  const restored = decode(JSON.stringify(d));
  assert.deepEqual(questionFor(restored.learning.active), q);
  assert.equal(restored.learning.active.deferred, 1);
  assert.equal(l.answer(restored, q.answer), "first");
  assert.deepEqual(questionFor(restored.learning.history[0]), q);
  assert.equal(l.answer(restored, q.answer), null);
  const tampered = structuredClone(d);
  tampered.learning.active.snapshot.costs[0] = "20";
  assert.throws(() => decode(JSON.stringify(tampered)));
});
test("first request is after 60 seconds; delays and outstanding requests follow settings", () => {
  for (const interval of l.frequencies) {
    const d = fresh();
    assert.equal(d.settings.frequency, 120);
    l.setFrequency(d, interval);
    d.world.seconds = 59.99;
    assert.equal(l.offer(d), null);
    d.world.seconds = 60;
    const q = l.offer(d, () => 0);
    if (!interval) {
      d.world.seconds = 600;
      assert.equal(l.offer(d), null);
      continue;
    }
    assert.ok(q);
    d.world.seconds = 90;
    l.defer(d);
    assert.equal(l.offer(d), null);
    l.answer(d, q.answer);
    l.dismiss(d);
    assert.equal(d.learning.next, 90 + interval);
    d.world.seconds = d.learning.next - 0.01;
    assert.equal(l.offer(d), null);
    d.world.seconds = d.learning.next;
    assert.ok(l.offer(d));
  }
});
test("version one game, learned answers, active question and interval are preserved", () => {
  const fixture = readFileSync(
    new URL("./fixtures/legacy-v1.json", import.meta.url),
    "utf8",
  );
  const before = JSON.parse(fixture),
    after = decode(fixture);
  assert.equal(after.version, 3);
  assert.equal(after.world.stage, before.world.stage);
  assert.equal(after.world.startWins, before.world.wins);
  assert.deepEqual(after.world.buildings, before.world.buildings);
  assert.deepEqual(after.world.resources, before.world.resources);
  assert.deepEqual(after.learning.history, before.learning.history);
  assert.deepEqual(after.learning.active, before.learning.active);
  assert.equal(after.settings.frequency, 480);
  assert.deepEqual(after.claimed, before.claimed);
  assert.match(questionFor(after.learning.history[0]).body, /畑を1つ/);
  const active = byId[after.learning.active.id];
  assert.equal(l.answer(after, active.answer), "assisted");
  assert.deepEqual(decode(JSON.stringify(after)), after);
});
test("deliveries and earmarked market sales spend actual resources and count toward orders", () => {
  const s = w.createWorld();
  assert.equal(w.deliver(s), 0);
  s.stage = 4;
  assert.ok(w.build(s, "market", 13, 9));
  for (let i = 0; i < 80; i++) w.tick(s, 0.25);
  const gold = w.metrics(s).storage;
  s.resources = [100, 100, 100, gold];
  assert.equal(w.trade(s, 0, false), false);
  assert.ok(w.trade(s, 0, false, true));
  assert.deepEqual(
    [s.resources[0], s.resources[3], s.shipped, s.delivery],
    [92, gold, 8, 4],
  );
  assert.equal(w.deliver(s,60), 60);
  assert.deepEqual([s.resources[3], s.delivery], [gold - 60, 64]);
});
test("ten stages are playable under both planned operation benchmarks", () => {
  for (const seed of [501, 1709]) {
    const baseline = simulate({ seed });
    assert.equal(baseline.results.length, 10);
    assert.ok(baseline.s.ended && baseline.lowest >= 65);
    assert.ok(baseline.gathered <= 10);
    for (const readSeconds of [20, 30, 60]) {
      const studied = simulate({ seed, study: true, readSeconds });
      assert.ok(studied.s.ended && studied.lowest >= 65);
      const ratio =
        studied.results.at(-1).total / baseline.results.at(-1).total;
      assert.ok(ratio < 1, `seed ${seed}, ${readSeconds}s: ${ratio}`);
      if (readSeconds <= 30)
        // Fixed house repairs make the same production bonus more valuable.
        // Allow up to 45% shorter play time, while still testing both complete campaigns.
        assert.ok(ratio >= 0.55 && ratio <= 0.82, `ratio ${ratio}`);
      assert.equal(studied.studyTime, studied.requests * readSeconds);
      assert.equal(
        studied.firstCorrect,
        studied.requests - Math.floor(studied.requests / 5),
      );
      assert.ok(studied.maxDifficulty >= 3);
    }
  }
});
