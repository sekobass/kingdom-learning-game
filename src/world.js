export const goods = ["木材", "石材", "食料", "金貨"];
export const gatherAmounts = [8, 7, 10, 5];
export const gatherCooldown = 10;
export const gatherStudyBonus = 5;
// Name, stage, cost in resource order, seconds, player-facing effect.
export const buildings = {
  house: ["民家", 1, [20, 0, 0, 0], 8, "人口上限 +5"],
  farm: ["畑", 1, [18, 0, 0, 0], 10, "食料を生産"],
  wood: ["木こり小屋", 1, [12, 0, 0, 0], 8, "木材を生産"],
  well: ["井戸", 2, [15, 12, 0, 0], 10, "満足度 +8"],
  stone: ["採石場", 2, [22, 0, 0, 0], 12, "石材を生産"],
  store: ["倉庫", 3, [28, 14, 0, 0], 14, "保管上限 +100"],
  bakery: ["パン屋", 3, [25, 12, 0, 5], 14, "食料を生産"],
  market: ["市場", 4, [32, 20, 0, 0], 15, "金貨の生産・交易"],
  school: ["学校", 5, [35, 20, 0, 12], 17, "満足度 +10"],
  decor: ["花壇", 5, [12, 6, 0, 4], 8, "景観と満足度 +3"],
  castle: ["城", 6, [55, 55, 0, 25], 25, "王国の中心・満足度 +5"],
  barracks: ["兵舎", 6, [35, 25, 0, 15], 18, "兵士の育成"],
  wall: ["城壁", 7, [10, 28, 0, 0], 10, "防御力を増加"],
  tower: ["見張り塔", 7, [20, 25, 0, 8], 14, "侵攻の予告を延長"],
  smith: ["鍛冶屋", 8, [35, 30, 0, 25], 18, "兵士の攻撃力を増加"],
  hospital: ["病院", 9, [42, 35, 0, 30], 20, "満足度 +8・兵士の回復を促進"],
};
export const stages = [
  "小さな集落",
  "開拓村",
  "農業の村",
  "商業の村",
  "小さな町",
  "城下町",
  "城塞都市",
  "地方王国",
  "大王国",
  "繁栄する王国",
];
// HP, attack, armor, tiles per second, range, food, gold, training seconds.
export const units = {
  歩兵: [38, 8, 3, 1.35, 1, 12, 9, 6],
  弓兵: [26, 9, 1, 1.25, 3.3, 10, 12, 8],
  槍兵: [34, 8, 3, 1.2, 1.2, 12, 10, 7],
  騎兵: [42, 11, 2, 2, 1, 17, 17, 10],
};
export const counters = {
  歩兵: "槍兵",
  弓兵: "歩兵",
  槍兵: "騎兵",
  騎兵: "弓兵",
};
export const complete = (s, k) =>
  s.buildings.filter((b) => b.kind === k && (!b.remaining || b.upgrading));
export const level = (s, k) => complete(s, k).reduce((n, b) => n + b.level, 0);
export const size = (s) => ({ w: 25 + (s.stage - 1) * 2, h: 17 + s.stage - 1 });
export function terrain(x, y) {
  const river = 3 + Math.round(Math.sin(y * 0.35) * 1.4);
  if (x === river || x === river - 1) return y === 8 ? "road" : "water";
  if (y === 8 || (x === 12 && y >= 5 && y <= 13)) return "road";
  if ((y < 4 && x > 18) || (x > 28 && y < 7) || (x > 35 && y > 17))
    return "mountain";
  if (
    (y < 6 && x >= 5 && x <= 10) ||
    (x > 19 && y > 9 && y < 15) ||
    (x < 8 && y > 12)
  )
    return "forest";
  return "grass";
}
export function createWorld() {
  return {
    stage: 1,
    ended: false,
    pop: 4,
    happy: 75,
    resources: [66, 28, 42, 14],
    seconds: 0,
    pulse: 0,
    growth: 0,
    harvest: 0,
    shipped: 0,
    delivery: 0,
    startWins: 0,
    buildings: [],
    army: [],
    training: [],
    enemies: [],
    wave: 0,
    wins: 0,
    raidIn: 45,
    warning: 0,
    cooldown: 0,
    command: { mode: "defend", x: 13, y: 9 },
    boost: 0,
    bonus: 0,
    discount: 0,
  };
}
export function metrics(s) {
  const cap = 4 + level(s, "house") * 5;
  const storage = 120 + level(s, "store") * 100;
  const production = [
    level(s, "wood") * 8,
    level(s, "stone") * 7,
    level(s, "farm") * 10 + level(s, "bakery") * 13,
    level(s, "market") * 8,
  ];
  const upkeep = Math.ceil(s.pop / 3) + s.army.length;
  return {
    cap,
    storage,
    production,
    upkeep,
    defense: level(s, "wall") * 4 + level(s, "tower") * 2,
  };
}
export function add(s, index, amount) {
  s.resources[index] = Math.min(
    metrics(s).storage,
    Math.max(0, s.resources[index] + amount),
  );
}
export const upgradeCost = (b) =>
  buildings[b.kind][2].map(
    (n, i) =>
      Math.ceil(n * (0.65 + b.level * 0.45)) + (i === 3 ? b.level * 3 : 0),
  );
export const canPay = (s, cost) => cost.every((n, i) => s.resources[i] >= n);
function pay(s, cost) {
  cost.forEach((n, i) => (s.resources[i] -= n));
}
// Operation checks are shared by the simulation, UI and persistent guidance.
export function shortages(s, cost) {
  return cost.flatMap((needed, i) => s.resources[i] < needed
    ? [{ text: `${goods[i]}があと${needed - s.resources[i]}必要です。`, resource: i, needed, held: s.resources[i], missing: needed - s.resources[i] }]
    : []);
}
const issue = (text) => ({ text });
function placementIssues(s, kind, x, y) {
  if (!Object.hasOwn(buildings, kind)) return [issue("建物を選んでください。")];
  const errors = [];
  const { w, h } = size(s);
  if (s.stage < buildings[kind][1]) errors.push(issue(`${buildings[kind][0]}はST${buildings[kind][1]}で建てられます。`));
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= w || y >= h)
    errors.push(issue("地図の中の草原を選んでください。"));
  else {
    const names = { water: "川", forest: "森", mountain: "山", road: "道路" };
    const t = terrain(x, y);
    if (t !== "grass") errors.push(issue(`${names[t]}には建てられません。草原を選びましょう。`));
    if (s.buildings.some((b) => b.x === x && b.y === y)) errors.push(issue("ここには建物があります。空いている草原を選びましょう。"));
  }
  return errors;
}
export function canPlace(s, kind, x, y) {
  return placementIssues(s, kind, x, y).length === 0;
}
export function tradeQuote(s, i, buy, toOrder = false) {
  const lot = s.stage >= 8 ? 16 : 8,
    total = buy ? lot : lot / 2,
    to = buy ? i : 3,
    from = buy ? 3 : i,
    cost = buy ? total : lot;
  const order = toOrder && !buy ? publicOrder(s) : null;
  const earmarked = order?.resource === 3 && !s.ended
    ? Math.min(total, order.target - order.delivered) : 0;
  return { lot, total, to, from, cost, earmarked };
}
export function checkAction(s, op, args = {}) {
  const { kind, x, y, b, i, buy, toOrder, type } = args;
  switch (op) {
    case "build":
      return [...placementIssues(s, kind, x, y),
        ...(Object.hasOwn(buildings, kind) ? shortages(s, buildings[kind][2]) : [])];
    case "upgrade": {
      if (!b || !s.buildings.includes(b)) return [issue("強化する建物を地図で選びましょう。")];
      const errors = [];
      if (s.stage < 5) errors.push(issue("施設の強化はST5からできます。"));
      if (b.remaining) errors.push(issue(`${b.upgrading ? "強化" : "建設"}中です。完成まであと${Math.ceil(b.remaining)}秒です。`));
      if (b.level >= 3) errors.push(issue("すでに最大レベルです。"));
      return [...errors, ...(b.level < 3 ? shortages(s, upgradeCost(b)) : [])];
    }
    case "gather":
      if (!Number.isInteger(i) || i < 0 || i > 3) return [issue("集める資源を選びましょう。")];
      const errors = [];
      if (s.cooldown > 0) errors.push(issue(`次の手動調達まであと${Math.ceil(s.cooldown)}秒です。`));
      if (s.resources[i] >= metrics(s).storage) errors.push(issue(`${goods[i]}がいっぱいです（${s.resources[i]}/${metrics(s).storage}）。資源を使うか、ST3以降なら倉庫を建てましょう。`));
      return errors;
    case "trade": {
      if (!Number.isInteger(i) || i < 0 || i > 2) return [issue("売買する資源を選びましょう。")];
      const errors = [];
      if (!level(s, "market")) errors.push(issue(s.stage < 4 ? "ST4で市場を建てると交易できます。" : s.buildings.some(b => b.kind === "market") ? "市場が完成すると交易できます。" : "市場を建てると交易できます。"));
      const q = tradeQuote(s, i, buy, toOrder);
      const cost = [0, 0, 0, 0]; cost[q.from] = q.cost;
      errors.push(...shortages(s, cost));
      const lack = s.resources[q.to] + q.total - q.earmarked - metrics(s).storage;
      if (lack > 0) errors.push(issue(`${goods[q.to]}の保有量は${s.resources[q.to]}個、保管上限は${metrics(s).storage}個です。この交易にはあと${lack}個分の空きが必要です。${goods[q.to]}を使うか倉庫を建てましょう。`));
      return errors;
    }
    case "train": {
      if (!Object.hasOwn(units, type)) return [issue("育てる兵士を選びましょう。")];
      const errors = [];
      if (!level(s, "barracks")) errors.push(issue(s.stage < 6 ? "兵舎はST6で建てられます。" : s.buildings.some(b => b.kind === "barracks") ? "兵舎が完成すると兵士を育てられます。" : "兵舎を建てましょう。"));
      if (s.army.length + s.training.length >= s.pop) errors.push(issue(`兵士の育成枠がいっぱいです（${s.army.length + s.training.length}/${s.pop}人）。人口を増やしましょう。`));
      const u = units[type];
      return [...errors, ...shortages(s, [0, 0, u[5], u[6]])];
    }
    case "deliver": {
      const order = publicOrder(s);
      if (s.ended || !order || order.delivered >= order.target) return [issue("今の納入目標はありません。")];
      if (s.resources[order.resource] <= 0) return shortages(s, goods.map((_, i) => i === order.resource ? 1 : 0));
      return [];
    }
    case "advance":
      return s.ended ? [issue("すべてのステージをクリアしました。")] :
        goals(s).filter(([, v, n]) => v < n).map(([name, v, n]) => issue(`${name}：現在${v}／目標${n}（あと${n - v}）`));
    default: return [issue("操作を選び直してください。")];
  }
}
export function build(s, kind, x, y) {
  if (checkAction(s, "build", {kind, x, y}).length) return false;
  const [, , cost, time] = buildings[kind];
  pay(s, cost);
  s.buildings.push({
    kind, x, y, level: 1, remaining: Math.max(2, time - s.discount), upgrading: false,
  });
  s.discount = 0;
  return true;
}
export function upgrade(s, b) {
  if (checkAction(s, "upgrade", {b}).length) return false;
  pay(s, upgradeCost(b));
  b.remaining = buildings[b.kind][3] + b.level * 4;
  b.upgrading = true;
  return true;
}
export function gather(s, i) {
  if (checkAction(s, "gather", {i}).length) return false;
  add(s, i, gatherAmounts[i]);
  s.cooldown = gatherCooldown;
  return true;
}
export function shortenGatherCooldown(s) {
  const before = s.cooldown;
  s.cooldown = Math.max(0, before - gatherStudyBonus);
  return before - s.cooldown;
}
export function trade(s, i, buy, toOrder = false) {
  if (checkAction(s, "trade", {i, buy, toOrder}).length) return false;
  const { lot, total, to, from, cost, earmarked } = tradeQuote(s, i, buy, toOrder);
  add(s, from, -cost);
  add(s, to, total - earmarked);
  s.delivery += earmarked;
  if (!buy) s.shipped += lot;
  return true;
}
export function train(s, type) {
  if (checkAction(s, "train", {type}).length) return false;
  const u = units[type];
  pay(s, [0, 0, u[5], u[6]]);
  s.training.push({ type, remaining: u[7] });
  return true;
}
function fighter(type, x, y) {
  return { type, x, y, hp: units[type][0], hit: 0 };
}
function move(a, x, y, max) {
  const d = Math.hypot(x - a.x, y - a.y);
  if (d > 0) {
    const t = Math.min(max / d, 1);
    a.x += (x - a.x) * t;
    a.y += (y - a.y) * t;
  }
}
function fight(s, dt) {
  const home = [13, 9];
  const command = s.command;
  const m = metrics(s);
  for (const [allies, opponents, friendly] of [
    [s.army, s.enemies, true],
    [s.enemies, s.army, false],
  ]) {
    for (const a of allies) {
      if (a.hp <= 0) continue;
      const [, power, , speed, range] = units[a.type];
      a.hit = Math.max(0, a.hit - dt);
      const nearest = opponents
        .filter((b) => b.hp > 0)
        .reduce(
          (best, b) =>
            !best ||
            Math.hypot(a.x - b.x, a.y - b.y) <
              Math.hypot(a.x - best.x, a.y - best.y)
              ? b
              : best,
          null,
        );
      const point = friendly ? [command.x, command.y] : home;
      const dist = nearest
        ? Math.hypot(a.x - nearest.x, a.y - nearest.y)
        : Infinity;
      if (friendly && command.mode === "retreat") {
        move(a, ...home, dt * speed);
        continue;
      }
      if (nearest && dist <= range) {
        if (a.hit === 0) {
          const attack =
            power +
            (friendly ? level(s, "smith") * 2 : 0) +
            (counters[a.type] === nearest.type ? 4 : 0);
          nearest.hp -= Math.max(
            1,
            attack -
              units[nearest.type][2] -
              (friendly ? 0 : Math.min(5, m.defense / 2)),
          );
          a.hit = 0.9;
        }
      } else if (
        nearest &&
        (!friendly ||
          command.mode === "attack" ||
          (command.mode === "defend" &&
            (dist < 3.5 ||
              (Math.hypot(a.x - point[0], a.y - point[1]) < 1 &&
                Math.hypot(nearest.x - point[0], nearest.y - point[1]) < 4))))
      ) {
        move(a, nearest.x, nearest.y, dt * speed);
      } else move(a, ...point, dt * speed);
    }
  }
  s.army = s.army.filter((a) => a.hp > 0);
  if (s.enemies.length) {
    s.enemies = s.enemies.filter((a) => a.hp > 0);
    if (!s.enemies.length) {
      s.wins++;
      s.raidIn = 72;
      add(s, 3, 24);
    } else if (
      s.enemies.some((a) => Math.hypot(a.x - home[0], a.y - home[1]) < 0.6)
    ) {
      s.enemies = [];
      s.raidIn = 75;
      s.resources.forEach((n, i) =>
        add(s, i, -Math.min(10, Math.floor(n * 0.12))),
      );
      s.happy = Math.max(20, s.happy - 8);
    }
  } else {
    for (const a of s.army)
      a.hp = Math.min(
        units[a.type][0],
        a.hp + dt * (0.55 + level(s, "hospital")),
      );
    if (s.stage >= 6) {
      if (s.warning > 0) {
        s.warning = Math.max(0, s.warning - dt);
        if (s.warning === 0) {
          const { w } = size(s);
          const count = Math.min(6, 2 + Math.floor((s.stage - 6) / 2));
          s.enemies = Array.from({ length: count }, (_, i) =>
            fighter(
              (s.wave % 2
                ? ["歩兵", "弓兵", "騎兵"]
                : ["槍兵", "弓兵", "歩兵"])[i % 3],
              w - 1 - i * 0.8,
              8 + i * 0.5,
            ),
          );
          s.wave++;
        }
      } else {
        s.raidIn -= dt;
        if (s.raidIn <= 0) s.warning = 18 + level(s, "tower") * 8;
      }
    }
  }
}
export function tick(s, dt) {
  s.seconds += dt;
  s.cooldown = Math.max(0, s.cooldown - dt);
  for (const b of s.buildings) {
    if (!b.remaining) continue;
    b.remaining = Math.max(0, b.remaining - dt);
    if (!b.remaining && b.upgrading) {
      b.level++;
      b.upgrading = false;
    }
  }
  for (const t of s.training) {
    t.remaining -= dt;
    if (t.remaining <= 0) s.army.push(fighter(t.type, 13, 9));
  }
  s.training = s.training.filter((t) => t.remaining > 0);
  fight(s, dt);
  s.pulse += dt;
  if (s.pulse < 5) return;
  s.pulse -= 5;
  const m = metrics(s);
  const multiplier = s.boost > 0 ? 1.5 : 1;
  s.harvest += Math.floor(m.production[2] * multiplier);
  m.production.forEach((p, i) =>
    add(s, i, Math.floor(p * multiplier) - (i === 2 ? m.upkeep : 0)),
  );
  s.boost = Math.max(0, s.boost - 5);
  s.bonus = Math.max(0, s.bonus - 5);
  s.happy = Math.min(
    100,
    Math.max(
      15,
      65 +
        (s.resources[2] > m.upkeep * 2 ? 12 : -24) +
        (m.cap > s.pop ? 5 : -5) +
        level(s, "well") * 8 +
        level(s, "school") * 10 +
        level(s, "hospital") * 8 +
        level(s, "decor") * 3 +
        level(s, "castle") * 5 +
        Math.min(8, m.defense) +
        (s.enemies.length ? -12 : 0) +
        (s.bonus ? 8 : 0),
    ),
  );
  if (s.pop < m.cap && s.resources[2] > m.upkeep * 2 && s.happy >= 55) {
    s.growth += s.boost > 0 ? 8.6 : 5;
    if (s.growth >= 25) {
      s.pop++;
      s.growth -= 25;
    }
  }
}
// Each stage adds a local public works order in addition to facility and population goals.
const orders = [
  null,
  [0, 220],
  [2, 900],
  [3, 380],
  [1, 920],
  [2, 1300],
  [1, 1700],
  [3, 1400],
  [2, 2800],
  [2, 4300],
];
export function publicOrder(s) {
  const order = orders[s.stage - 1];
  return (
    order && { resource: order[0], target: order[1], delivered: s.delivery }
  );
}
export function deliver(s) {
  const order = publicOrder(s);
  if (checkAction(s, "deliver").length) return 0;
  const { resource, target, delivered } = order;
  const amount = Math.min(60, s.resources[resource], target - delivered);
  if (amount <= 0) return 0;
  s.resources[resource] -= amount;
  s.delivery += amount;
  return amount;
}
export function goals(s) {
  const m = metrics(s);
  const facility = (key, n = 1) => [
    buildings[key][0] + "の合計レベル",
    level(s, key),
    n,
  ];
  const population = (n) => ["人口", s.pop, n];
  const food = (n) => ["食料生産 / 5秒", m.production[2], n];
  const troops = (n) => ["兵士", s.army.length, n];
  const victories = (n) => [
    "この段階の侵攻撃退",
    Math.max(0, s.wins - s.startWins),
    n,
  ];
  const diverse = (n) => ["兵種", new Set(s.army.map((a) => a.type)).size, n];
  const upgraded = (lv, n) => [
    `Lv.${lv}以上の施設`,
    s.buildings.filter((b) => b.level >= lv).length,
    n,
  ];
  const sales = (n) => ["この段階で売却した資源", s.shipped, n];
  const reserve = (i, n) => [goods[i] + "の備蓄", s.resources[i], n];
  const milestones = [
    [
      facility("house"),
      facility("farm"),
      facility("wood"),
      population(8),
      ["食料の累計収穫", s.harvest, 580],
    ],
    [population(27), facility("well", 2), facility("stone", 2)],
    [population(51), facility("store", 3), facility("bakery", 3), food(85)],
    [population(80), facility("market", 4), sales(448), reserve(3, 140)],
    [
      population(116),
      facility("school", 3),
      facility("decor", 2),
      upgraded(2, 15),
    ],
    [
      population(152),
      facility("castle"),
      facility("barracks", 3),
      troops(16),
      diverse(4),
    ],
    [population(200), facility("wall", 8), facility("tower", 3), victories(6)],
    [
      population(248),
      facility("smith", 3),
      troops(24),
      diverse(4),
      sales(1120),
      victories(7),
    ],
    [
      population(308),
      facility("hospital", 4),
      food(250),
      upgraded(3, 12),
      reserve(2, 500),
      victories(8),
    ],
    [
      population(380),
      food(350),
      ["満足度", s.happy, 95],
      ["防御力", m.defense, 85],
      victories(10),
      reserve(0, 620),
      reserve(1, 620),
    ],
  ][s.stage - 1];
  const order = publicOrder(s);
  if (order)
    milestones.push([
      `開拓事業へ${goods[order.resource]}を納入`,
      order.delivered,
      order.target,
    ]);
  return milestones;
}
export function advance(s) {
  if (checkAction(s, "advance").length) return false;
  if (s.stage === 10) s.ended = true;
  else {
    s.stage++;
    s.delivery = 0;
    s.shipped = 0;
    s.startWins = s.wins;
  }
  [30, 25, 35, 20].forEach((n, i) => add(s, i, n));
  return true;
}
