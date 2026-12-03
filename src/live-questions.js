import { baseProduction } from "./balance.js";
import { buildCost, enemyComposition, metrics } from "./world.js";
import { byId, questions, reward } from "./questions.js";
import {
  bars,
  groups,
  quantity,
  table,
  flow,
  math,
  reason,
} from "./hint-plans.js";

export const liveId = /^live-[1-9]\d*$/;
const liveKinds = ["wood", "housing", "food", "plans", "defense"];
const quantities = [
  "wood",
  "pop",
  "cap",
  "food",
  "income",
  "upkeep",
  "army",
  "ready",
  "threat",
];
export function validSnapshot(state) {
  return (
    state &&
    liveKinds.includes(state.kind) &&
    Number.isInteger(state.stage) &&
    state.stage >= 1 &&
    state.stage <= 10 &&
    Number.isInteger(state.level) &&
    state.level >= 1 &&
    state.level <= 10 &&
    Number.isInteger(state.variant) &&
    state.variant >= 0 &&
    state.variant < 10 &&
    quantities.every(
      (k) => Number.isSafeInteger(state[k]) && state[k] >= 0 && state[k] <= 1e9,
    ) &&
    Array.isArray(state.costs) &&
    state.costs.length === 3 &&
    state.costs.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 10000) &&
    (state.farmYield === undefined ||
      (Number.isInteger(state.farmYield) &&
        state.farmYield > 0 &&
        state.farmYield <= 100)) &&
    (state.kind !== "defense" || (state.stage >= 6 && state.threat > 0))
  );
}

export function snapshot(world, level, slot) {
  const m = metrics(world);
  const threat =
    world.enemies.length ||
    (world.warning > 0 ? enemyComposition(world).length : 0);
  const available =
    threat && world.stage >= 6 ? liveKinds : liveKinds.slice(0, 4);
  let kind = available[(slot - 1) % available.length];
  // Keep the early difficulty focused on short, two-condition problems.
  if (level <= 2 && kind === "plans") kind = "wood";
  return {
    kind,
    stage: world.stage,
    level,
    variant: slot - 1,
    costs: ["house", "farm", "wood"].map((kind) => buildCost(world, kind)[0]),
    farmYield: baseProduction.farm,
    wood: Math.floor(world.resources[0]),
    pop: world.pop,
    cap: m.cap,
    food: Math.floor(world.resources[2]),
    income: m.production[2],
    upkeep: m.upkeep,
    army: world.army.length,
    ready: world.army.filter((u) => u.hp > 15).length,
    threat,
  };
}

function arithmetic(
  body,
  prompt,
  answer,
  wrong,
  reason,
  hint,
  suggestion,
  visual,
) {
  const answers = [
    ...new Set(
      [answer, ...wrong].filter((x) => Number.isSafeInteger(x) && x >= 0),
    ),
  ];
  for (let offset = 1; answers.length < 4; offset++)
    if (!answers.includes(answer + offset)) answers.push(answer + offset);
  return {
    body,
    prompt,
    solution: answer,
    choices: answers.slice(0, 4).map(String),
    reason,
    hint,
    suggestion,
    visual,
  };
}
const rest = (stock, cost) => Math.max(0, cost - stock);
function readSnapshot(s) {
  const [cost, farmCost, woodCost] = s.costs;
  const more = Math.floor((s.level - 1) / 2);
  if (s.kind === "wood") {
    const houses = more + 2 + (s.variant % 3),
      reserve = more >= 2 ? more * 5 : 0;
    const needed = houses * cost + reserve;
    const missing = rest(s.wood, needed);
    return arithmetic(
      `王国に木材が${s.wood}あります。民家は1軒につき木材${cost}です。${houses}軒建てる計画で、工事後に木材${reserve}を残します。${s.farmYield === undefined ? "" : "計画は次の1軒と同じ単価で見積もります。"}`,
      "追加で集める木材は最少でいくつ？",
      missing,
      [needed, s.wood, rest(s.wood, houses * cost), missing + cost],
      `必要な木材は${houses}×${cost}＋${reserve}＝${needed}。手持ちと比べると不足は${missing}です。`,
      "建設費と残す分を合わせ、今ある木材を差し引こう。",
      "house",
      math(
        [
          ["今の木材", s.wood],
          ["民家の数", houses + "軒"],
          ["民家1軒の木材", cost],
          ["工事後に残す木材", reserve],
        ],
        groups(houses, cost, ""),
        [
          "民家の費用と、工事後に残す分を合わせます。",
          `${houses} × ${cost} ＋ ${reserve} ＝ □`,
        ],
        [
          "手持ちの木材を引きます。手持ちで足りる場合、追加はありません。",
          `□ − ${s.wood} ＝ □`,
        ],
      ),
    );
  }
  if (s.kind === "housing") {
    const arrival = 7 + more * 5 + (s.variant % 3);
    const target = s.pop + arrival;
    const gap = rest(s.cap, target);
    const houses = Math.ceil(gap / 5);
    return arithmetic(
      `王国の人口は${s.pop}人で、今の住宅には${s.cap}人まで住めます。今後${arrival}人を受け入れる計画です。民家を1軒建てると5人分の住宅が増えます。`,
      "必要な民家は最少で何軒？",
      houses,
      [Math.floor(gap / 5), houses + 1, arrival, gap],
      `受け入れ後は${target}人。今の上限との差は${gap}人分で、5人ずつ増やすと${houses}軒必要です。`,
      "今の空きも使い、5人未満の不足にも1軒を数えよう。",
      "house",
      math(
        quantity(
          "人",
          ["今の人口", s.pop],
          ["いま住める上限", s.cap],
          ["受け入れる人数", arrival],
          ["1軒で増える人数", 5],
        ),
        flow(
          `今 ${s.pop}人`,
          `${arrival}人が加わる`,
          "受け入れ後 □人",
          `上限 ${s.cap}人と比べる`,
        ),
        [
          "いま住める人数を引いて、不足を求めます。足りていれば不足はありません。",
          `${s.pop} ＋ ${arrival} − ${s.cap} ＝ □（人）`,
        ],
        [
          "1軒の人数でグループにします。余りの人数がいればもう1軒に数えます。",
          `□ ÷ 5 ＝ □ あまり □`,
        ],
      ),
    );
  }
  if (s.kind === "food") {
    const pulses = 2 + more + (s.variant % 3);
    const surplus = s.income - s.upkeep;
    const target = s.food + Math.max(surplus, 0) * pulses + 1;
    const minimum = Math.ceil((target - s.food) / pulses) - surplus;
    const yieldPerFarm = s.farmYield ?? 10;
    const farms = Math.ceil(minimum / yieldPerFarm);
    return arithmetic(
      `食料は今${s.food}。5秒ごとに基本生産${s.income}、消費${s.upkeep}です。畑1つは5秒に${yieldPerFarm}を生産します。畑を完成させてから${pulses}回の生産で、食料は${target}以上必要です。倉の上限と学習ボーナスを考えない場合を計算しましょう。`,
      "少なくとも畑をいくつ増やす？",
      farms,
      [farms + 1, Math.max(0, farms - 1), pulses + farms, minimum],
      `今の差は1回に${surplus}。1回分の生産を少なくとも${minimum}増やす必要があるので、畑は${farms}つです。`,
      "生産と消費の差を出してから、必要な増加量を5秒ごとに考えよう。",
      "farm",
      math(
        [
          ["今の食料", s.food],
          ["5秒ごとの基本生産", s.income],
          ["5秒ごとの消費", s.upkeep],
          ["畑1つの生産", `5秒に${yieldPerFarm}`],
          ["生産の回数", pulses + "回"],
          ["目標の食料", target],
        ],
        bars("", [
          ["現在", s.food],
          ["目標", target],
          ["1回の基本生産", s.income],
          ["1回の消費", s.upkeep],
        ]),
        ["現在の食料と目標の差を調べます。", `${target} − ${s.food} ＝ □`],
        [
          "目標までの差を生産回数で考えます。割り切れなければ1回分を切り上げます。",
          `□ ÷ ${pulses} ＝ □ あまり □`,
        ],
        [
          "基本生産と消費を考えた後、畑1つ分の生産を使って必要な畑の数を考えます。",
          `□ − （${s.income} − ${s.upkeep}） ＝ □、□ ÷ ${yieldPerFarm} ＝ □ あまり □`,
        ],
      ),
    );
  }
  if (s.kind === "defense") {
    const hold = s.ready >= s.threat;
    return {
      body: `見張りからの報告です。敵${s.threat}人が東から接近中です。友軍は${s.army}人で、すぐに動ける体力の兵士は${s.ready}人います。守備隊の決まりは、すぐ動ける兵士が敵以上なら接近方向に集合し、少なければ本陣へ退くことです。`,
      prompt: "この決まりで今選ぶ指示は？",
      solution: hold ? "東に集合" : "本陣へ退却",
      choices: ["東に集合", "本陣へ退却", "西に集合", "南に集合"],
      reason: hold
        ? `${s.ready}人は${s.threat}人以上で、接近方向は東です。`
        : `${s.ready}人は敵の${s.threat}人より少ないので本陣へ退きます。`,
      hint: "動ける人数と敵の人数を先に比べましょう。",
      suggestion: hold ? "east" : "retreat",
      visual: reason(
        quantity(
          "人",
          ["友軍全体", s.army],
          ["すぐ動ける友軍", s.ready],
          ["東から接近する敵", s.threat],
        ),
        { type: "direction", ready: s.ready, threat: s.threat },
        "友軍全体ではなく、すぐ動ける人を数えます。",
        "敵以上なら接近方向へ集合、少なければ本陣に退く決まりを使います。",
        "東西南北を確かめ、選択肢から指示を選びます。",
      ),
    };
  }
  const units = 2 + more + (s.variant % 3);
  const plans = [
    ["民家", "house", units * cost],
    ["畑", "farm", (units + 1) * farmCost],
    ["木こり小屋", "wood", (units + 3) * woodCost],
  ];
  while (plans.slice(0, 2).some((plan) => plan[2] === plans[2][2]))
    plans[2][2] += woodCost;
  const closest = [...plans].sort(
    (a, b) => Math.abs(a[2] - s.wood) - Math.abs(b[2] - s.wood) || a[2] - b[2],
  )[0];
  const choice = closest[0] + "の計画";
  return {
    body: `王国の木材は${s.wood}です。計画の木材総額は、民家${plans[0][2]}、畑${plans[1][2]}、木こり小屋${plans[2][2]}です。不足と余りを同じ「差」として、その差が最小の計画を先に検討します。同じ差なら総額が小さい方です。${s.farmYield === undefined ? "" : "各計画は次の1軒と同じ単価で見積もります。"}`,
    prompt: "先に検討する計画は？",
    solution: choice,
    choices: [...plans.map(([name]) => name + "の計画"), "どれも検討しない"],
    reason: `在庫との差は${plans.map(([name, , total]) => `${name}${Math.abs(total - s.wood)}`).join("、")}です。決まりに沿うと${choice}です。`,
    hint: "足りない場合も余る場合も、在庫と総額の差を数字で比べよう。",
    suggestion: closest[1],
    visual: math(
      [
        ["木材の在庫", s.wood],
        ...plans.map(([name, , total]) => [name + "の総額", total]),
      ],
      bars("", [
        ["在庫", s.wood],
        ...plans.map(([name, , total]) => [name, total]),
      ]),
      ...plans.map(([name, , total]) => [
        name + "と在庫の差。多い方から少ない方を引きます。",
        `差（${s.wood}、${total}） ＝ □`,
      ]),
      ["差が一番小さい計画を探し、同じ差なら総額を比べます。"],
    ),
  };
}

export function questionFor(entry) {
  if (!liveId.test(entry.id)) return byId[entry.id];
  const s = entry.snapshot;
  if (!validSnapshot(s)) return undefined;
  const q = readSnapshot(s);
  const offset = Number(entry.id.split("-")[1]) % q.choices.length;
  const options = q.choices.slice(offset).concat(q.choices.slice(0, offset));
  return {
    id: entry.id,
    difficulty: s.level,
    person: "王国の記録係",
    field: "王国経営",
    pattern: s.kind,
    condition: { hypothetical: false, stage: s.stage },
    body: "依頼が届いた時点の王国の記録です。\n" + q.body,
    prompt: q.prompt,
    options,
    answer: options.indexOf(String(q.solution)),
    explanation: q.reason,
    hint1: q.hint,
    hint2: q.hint + " 記録の数値と条件を一つずつ確かめよう。",
    suggestion: q.suggestion,
    visual: q.visual,
    reward: {
      ...reward,
      resource: s.kind === "food" ? 2 : s.kind === "defense" ? 3 : 0,
    },
  };
}

// The live slots are regenerated from current state. Every stage/level has
// 10 candidate slots against at most 20 unseen authored requests.
export function requestPools(d) {
  const level = Math.min(
    d.settings.max,
    d.settings.auto ? d.learning.difficulty : d.settings.fixed,
  );
  const authored = questions.filter(
    (q) => q.difficulty === level && !d.learning.shown.includes(q.id),
  );
  return {
    authored,
    live: Array.from({ length: 10 }, (_, i) => snapshot(d.world, level, i + 1)),
  };
}
