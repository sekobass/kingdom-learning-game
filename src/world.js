import {
  baseProduction,
  productionResource,
  serviceRules,
  limitFor,
  stagePopulation,
  collectTargets,
  goldMaintenance,
  townMaintenance,
  collapse,
} from "./balance.js";
import { tickEvents } from "./events.js";
export { collapse, stagePopulation } from "./balance.js";
export const goods = ["木材", "石材", "食料", "金貨"];
export const gatherAmounts = [8, 7, 10, 5];
export const gatherCooldown = 30;
export const gatherStudyBonus = 15;
export const woodCollapseSeconds = 60;
// Name, stage, cost in resource order, seconds, player-facing effect.
export const buildings = {
  house: ["民家", 1, [20, 0, 0, 0], 8, "人口上限 +5・補修 木材1／5秒（1軒）"],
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
    happy: 80,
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
    peakPop: 4,
    losses: 0,
    foodDebt: 0,
    serviceGrace: 0,
    moodDelta: 0,
    collapseReasons: [],
    eventSeed: 0,
    eventSerial: 0,
    nextEvent: 105,
    cropTimer: 0,
    cropFactor: 1,
    merchantTimer: 0,
    activeEvent: null,
    lastBattle: null,
    battleStart: null,
    stageCorrect: false,
    economyGrace: 0,
    woodZeroSeconds: 0,
    housesLostToWood: 0,
  };
}
export function metrics(s) {
  const cap = 4 + level(s, "house") * 5;
  const storage = 120 + level(s, "store") * 100;
  const production = [0, 0, 0, 0];
  for (const [kind, rate] of Object.entries(baseProduction))
    production[productionResource[kind]] += level(s, kind) * rate;
  const upkeep = Math.ceil(s.pop / 3) + s.army.length;
  const maintenance = goldMaintenance(s, level);
  const town = townMaintenance(s, level);
  const goldUpkeep = maintenance.army + maintenance.advanced + town.gold;
  const consumption = [town.wood, town.stone, upkeep, goldUpkeep];
  return {
    cap,
    storage,
    production,
    upkeep,
    maintenance,
    goldUpkeep,
    town,
    consumption,
    defense: level(s, "wall") * 4 + level(s, "tower") * 2,
  };
}
export function buildingCount(s, kind) {
  const list = s.buildings.filter((b) => b.kind === kind);
  const limit = limitFor(s, kind);
  const next = Array.from(
    { length: 10 - s.stage },
    (_, i) => s.stage + i + 1,
  ).find((stage) => limitFor({ ...s, stage }, kind) > limit);
  return {
    count: list.length,
    building: list.filter((b) => b.remaining && !b.upgrading).length,
    limit,
    next,
  };
}
export function buildCost(s, kind) {
  const count = s.buildings.filter((b) => b.kind === kind).length;
  // A larger town must pay for infrastructure as well as construction.
  const surcharge = 0.18 * count;
  return buildings[kind][2].map((amount) => Math.ceil(amount * (1 + surcharge)));
}
export function buildingEffect(kind) {
  const service = serviceRules[kind];
  if (kind==="well") return `1レベルで${service.people}人分の水を供給。住民と農業に必要`;
  if (service)
    return `1レベルで${service.people}人に対応。充足時の目標満足度＋${service.benefit}`;
  if (baseProduction[kind])
    return `1レベルで${goods[productionResource[kind]]} +${baseProduction[kind]}／5秒${["farm","bakery"].includes(kind)?"・水需要増加":""}`;
  const effect = {
    wall: "防御力＋4／レベル",
    tower: "防御力＋2・侵攻予告＋8秒／レベル",
    decor: "人口に応じて目標満足度を最大＋4",
    castle: "王国の中心。目標満足度を最大＋2",
    smith: "兵士の攻撃力＋2／レベル",
  };
  return effect[kind] ?? buildings[kind][4];
}
export function productionNow(s, m = metrics(s)) {
  return m.production.map((p, i) =>
    Math.floor(p * (s.boost > 0 ? 2 : 1) * (i === 2 ? s.cropFactor : 1)),
  );
}
export function waterDemand(s) {
  return s.pop + Math.ceil((level(s,"farm")+level(s,"bakery"))/2);
}
export function coverage(s) {
  return Object.entries(serviceRules)
    .filter(([, rule]) => s.stage >= rule.stage)
    .map(([kind, rule]) => ({
      kind,
      ...rule,
      capacity: level(s, kind) * rule.people,
    }));
}
export function moodForecast(
  s,
  m = metrics(s),
  production = productionNow(s, m),
) {
  const rows = [];
  const row = (label, value, kind) => rows.push({ label, value, kind });
  const net = production[2] - m.upkeep;
  if (s.resources[2] <= 0) row("食料が尽きています", -42, "farm");
  else if (s.resources[2] < m.upkeep * 2)
    row("食料の備蓄が少ない", -18, "farm");
  else if (net < 0 && s.foodDebt >= 3)
    row("食料の赤字が続いています", -10, "farm");
  else row("食料の供給", 6, "farm");
  row("住宅の空き", m.cap > s.pop ? 4 : -7, "house");
  for (const rule of coverage(s)) {
    const demand = rule.kind === "well" ? waterDemand(s) : s.pop;
    const ratio = Math.min(1, rule.capacity / demand);
    const value = Math.round(
      ratio * rule.benefit - (1 - ratio) * rule.shortage,
    );
    row(
      `${buildings[rule.kind][0]}：${rule.capacity}人分／必要${demand}人分${rule.kind==="well"?"（畑・パン屋を含む）":""}`,
      s.serviceGrace > 0 ? Math.max(0, value) : value,
      rule.kind,
    );
  }
  if (s.stage >= 5)
    row(
      "花壇の整備",
      Math.min(4, Math.floor((level(s, "decor") * 20) / s.pop) * 2),
      "decor",
    );
  if (level(s, "castle"))
    row("城の整備", Math.min(2, level(s, "castle")), "castle");
  if (s.stage >= 7)
    row("守りの整備", Math.min(4, Math.floor(m.defense / 8)), "wall");
  if (s.enemies.length) row("侵攻中", -8, "army");
  const industry = level(s,"wood") + 2*level(s,"stone") + level(s,"bakery") + level(s,"market");
  const allowance = 4 + Math.ceil(s.pop/8) + 3*level(s,"decor");
  const pollution = Math.min(24, Math.max(0, industry-allowance));
  if (pollution) row("生産施設の増えすぎによる環境悪化", s.economyGrace > 0 ? -Math.min(6,pollution) : -pollution, "environment");
  const burden = Math.min(18, Math.ceil(m.town.roads/3));
  if (burden) row("大きすぎる町の道路・施設維持負担", s.economyGrace > 0 ? 0 : -burden, "town");
  for (const i of [0,1,3]) {
    const spend = m.consumption[i], net = production[i] - spend;
    if (net < 0 && s.resources[i] < spend*2)
      row(goods[i]+"で維持費を払えない", s.economyGrace > 0 ? 0 : -12, ["wood","stone","farm","market"][i]);
    else if (net < 0 && s.resources[i] < spend*5)
      row(goods[i]+"の維持費赤字", s.economyGrace > 0 ? 0 : -4, ["wood","stone","farm","market"][i]);
  }
  const target = Math.max(0, Math.min(100, 76 + rows.reduce((sum, e) => sum + e.value, 0)));
  const delta =
    s.happy > target
      ? Math.max(-2, target - s.happy)
      : Math.min(1, target - s.happy);
  return { rows, target, delta };
}
export function nextMoodChange(s, forecast = moodForecast(s)) {
  const nextTick = s.seconds + (5 - s.pulse);
  return forecast.delta > 0 && Math.floor((nextTick + 1e-8) / 5) % 2 !== 0
    ? 0
    : forecast.delta;
}
export function add(s, index, amount) {
  s.resources[index] = Math.min(
    Math.max(metrics(s).storage, s.resources[index]),
    Math.max(0, s.resources[index] + amount),
  );
  if (index === 0 && s.resources[0] > 0) s.woodZeroSeconds = 0;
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
  return cost.flatMap((needed, i) =>
    s.resources[i] < needed
      ? [
          {
            text: `${goods[i]}があと${needed - s.resources[i]}必要です。`,
            resource: i,
            needed,
            held: s.resources[i],
            missing: needed - s.resources[i],
          },
        ]
      : [],
  );
}
const issue = (text) => ({ text });
function placementIssues(s, kind, x, y) {
  if (!Object.hasOwn(buildings, kind)) return [issue("建物を選んでください。")];
  const errors = [];
  const count = buildingCount(s, kind);
  if (count.count >= count.limit && count.limit > 0)
    errors.push(
      issue(
        `${buildings[kind][0]}は建設上限（${count.count}/${count.limit}軒）です。${count.next ? `ST${count.next}で上限が増えます。` : "完成済みの施設を強化しましょう。"}`,
      ),
    );
  const { w, h } = size(s);
  if (s.stage < buildings[kind][1])
    errors.push(
      issue(`${buildings[kind][0]}はST${buildings[kind][1]}で建てられます。`),
    );
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= w ||
    y >= h
  )
    errors.push(issue("地図の中の草原を選んでください。"));
  else {
    const names = { water: "川", forest: "森", mountain: "山", road: "道路" };
    const t = terrain(x, y);
    if (t !== "grass")
      errors.push(issue(`${names[t]}には建てられません。草原を選びましょう。`));
    if (s.buildings.some((b) => b.x === x && b.y === y))
      errors.push(
        issue("ここには建物があります。空いている草原を選びましょう。"),
      );
  }
  return errors;
}
export function canPlace(s, kind, x, y) {
  return placementIssues(s, kind, x, y).length === 0;
}
export function tradeQuote(s, i, buy, toOrder = false, lots = 1) {
  const lot = (s.stage >= 8 ? 16 : 8) * lots,
    total = buy ? lot : Math.floor(lot * (s.merchantTimer > 0 ? 0.75 : 0.5)),
    to = buy ? i : 3,
    from = buy ? 3 : i,
    cost = buy ? Math.ceil(lot * (s.merchantTimer > 0 ? 0.875 : 1)) : lot;
  const order = toOrder && !buy ? publicOrder(s) : null;
  const earmarked =
    order?.resource === 3 && !s.ended
      ? Math.min(total, order.target - order.delivered)
      : 0;
  return { lot, total, to, from, cost, earmarked };
}
export function checkAction(s, op, args = {}) {
  const { kind, x, y, b, i, buy, toOrder, type, lots = 1 } = args;
  if (collapse(s))
    return [issue("王国が崩壊しました。再挑戦から開拓を再開できます。")];
  switch (op) {
    case "build":
      return [
        ...placementIssues(s, kind, x, y),
        ...(Object.hasOwn(buildings, kind)
          ? shortages(s, buildCost(s, kind))
          : []),
      ];
    case "upgrade": {
      if (!b || !s.buildings.includes(b))
        return [issue("強化する建物を地図で選びましょう。")];
      const errors = [];
      if (s.stage < 5) errors.push(issue("施設の強化はST5からできます。"));
      if (b.remaining)
        errors.push(
          issue(
            `${b.upgrading ? "強化" : "建設"}中です。完成まであと${Math.ceil(b.remaining)}秒です。`,
          ),
        );
      if (b.level >= 3) errors.push(issue("すでに最大レベルです。"));
      return [...errors, ...(b.level < 3 ? shortages(s, upgradeCost(b)) : [])];
    }
    case "demolish": {
      if (!b || !s.buildings.includes(b)) return [issue("取り壊す建物を選びましょう。")];
      if (b.kind === "house" && (!b.remaining || b.upgrading) && metrics(s).cap - b.level*5 < Math.max(4,s.army.length+s.training.length))
        return [issue("兵士を含めた最低限の住宅が必要です。この民家は今は取り壊せません。")];
      return [];
    }
    case "gather":
      if (!Number.isInteger(i) || i < 0 || i > 3)
        return [issue("集める資源を選びましょう。")];
      const errors = [];
      if (s.cooldown > 0)
        errors.push(
          issue(`次の手動調達まであと${Math.ceil(s.cooldown)}秒です。`),
        );
      if (s.resources[i] >= metrics(s).storage)
        errors.push(
          issue(
            `${goods[i]}がいっぱいです（${s.resources[i]}/${metrics(s).storage}）。資源を使うか、ST3以降なら倉庫を建てましょう。`,
          ),
        );
      return errors;
    case "trade": {
      if (!Number.isInteger(i) || i < 0 || i > 2)
        return [issue("売買する資源を選びましょう。")];
      const errors = [];
      if (!level(s, "market"))
        errors.push(
          issue(
            s.stage < 4
              ? "ST4で市場を建てると交易できます。"
              : s.buildings.some((b) => b.kind === "market")
                ? "市場が完成すると交易できます。"
                : "市場を建てると交易できます。",
          ),
        );
      if (![1, 2, 3].includes(lots))
        return [issue("数量は1〜3組から選びましょう。")];
      const q = tradeQuote(s, i, buy, toOrder, lots);
      const cost = [0, 0, 0, 0];
      cost[q.from] = q.cost;
      errors.push(...shortages(s, cost));
      const lack =
        s.resources[q.to] + q.total - q.earmarked - metrics(s).storage;
      if (lack > 0)
        errors.push(
          issue(
            `${goods[q.to]}の保有量は${s.resources[q.to]}個、保管上限は${metrics(s).storage}個です。この交易にはあと${lack}個分の空きが必要です。${goods[q.to]}を使うか倉庫を建てましょう。`,
          ),
        );
      return errors;
    }
    case "train": {
      if (!Object.hasOwn(units, type))
        return [issue("育てる兵士を選びましょう。")];
      const errors = [];
      if (!level(s, "barracks"))
        errors.push(
          issue(
            s.stage < 6
              ? "兵舎はST6で建てられます。"
              : s.buildings.some((b) => b.kind === "barracks")
                ? "兵舎が完成すると兵士を育てられます。"
                : "兵舎を建てましょう。",
          ),
        );
      if (s.army.length + s.training.length >= s.pop)
        errors.push(
          issue(
            `兵士の育成枠がいっぱいです（${s.army.length + s.training.length}/${s.pop}人）。人口を増やしましょう。`,
          ),
        );
      const u = units[type];
      return [...errors, ...shortages(s, [0, 0, u[5], u[6]])];
    }
    case "deliver": {
      const order = publicOrder(s);
      if (s.ended || !order || order.delivered >= order.target)
        return [issue("今の納入目標はありません。")];
      if (s.resources[order.resource] <= 0)
        return shortages(
          s,
          goods.map((_, i) => (i === order.resource ? 1 : 0)),
        );
      if (args.amount !== undefined && deliveryAmount(s,args.amount) <= 0)
        return [issue("備蓄を残すと納入できる余剰資源がありません。資源を確保しましょう。")];
      return [];
    }
    case "advance":
      return s.ended
        ? [issue("すべてのステージをクリアしました。")]
        : goals(s)
            .filter(([, v, n]) => v < n)
            .map(([name, v, n]) =>
              issue(`${name}：現在${v}／目標${n}（あと${n - v}）`),
            );
    default:
      return [issue("操作を選び直してください。")];
  }
}
export function build(s, kind, x, y) {
  if (checkAction(s, "build", { kind, x, y }).length) return false;
  const time = buildings[kind][3],
    cost = buildCost(s, kind);
  pay(s, cost);
  s.buildings.push({
    kind,
    x,
    y,
    level: 1,
    remaining: Math.max(2, time - s.discount),
    upgrading: false,
  });
  s.discount = 0;
  return true;
}
export function upgrade(s, b) {
  if (checkAction(s, "upgrade", { b }).length) return false;
  pay(s, upgradeCost(b));
  b.remaining = buildings[b.kind][3] + b.level * 4;
  b.upgrading = true;
  return true;
}
export function demolish(s,b) {
  if (checkAction(s,"demolish",{b}).length) return false;
  s.buildings.splice(s.buildings.indexOf(b),1);
  return true;
}
// Compare completed building / upgrade / demolition with the current town.
// No real state or resources are changed by the forecast.
export function buildingForecast(s,kind,b=null,remove=false) {
  const copy = {...s, buildings:s.buildings.map(v=>({...v}))};
  if (b) {
    const index = s.buildings.indexOf(b);
    if (index < 0) return null;
    if (remove) copy.buildings.splice(index,1);
    else { copy.buildings[index].level++; copy.buildings[index].remaining=0; copy.buildings[index].upgrading=false; }
  } else copy.buildings.push({kind,level:1,remaining:0,upgrading:false});
  const before=metrics(s), after=metrics(copy);
  const futurePop=Math.max(4,after.cap,copy.army.length+copy.training.length);
  const future={...copy,pop:futurePop,foodDebt:3,economyGrace:0,serviceGrace:0};
  const futureMetrics=metrics(future);
  return {
    net:after.production.map((v,i)=>v-after.consumption[i]),
    delta:after.production.map((v,i)=>v-after.consumption[i]-before.production[i]+before.consumption[i]),
    target:moodForecast(copy,after,after.production).target,
    currentTarget:moodForecast(s,before,before.production).target,
    futurePop,
    futureFood:futureMetrics.production[2]-futureMetrics.upkeep,
    futureMood:moodForecast(future,futureMetrics,futureMetrics.production).target,
  };
}
export function gather(s, i) {
  if (checkAction(s, "gather", { i }).length) return false;
  add(s, i, gatherAmounts[i]);
  s.cooldown = gatherCooldown;
  return true;
}
export function shortenGatherCooldown(s) {
  const before = s.cooldown;
  s.cooldown = Math.max(0, before - gatherStudyBonus);
  return before - s.cooldown;
}
export function trade(s, i, buy, toOrder = false, lots = 1) {
  if (checkAction(s, "trade", { i, buy, toOrder, lots }).length) return false;
  const { lot, total, to, from, cost, earmarked } = tradeQuote(
    s,
    i,
    buy,
    toOrder,
    lots,
  );
  add(s, from, -cost);
  add(s, to, total - earmarked);
  s.delivery += earmarked;
  if (!buy) s.shipped += lot;
  return true;
}
export function train(s, type) {
  if (checkAction(s, "train", { type }).length) return false;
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
export function enemyComposition(s) {
  if (s.enemies.length) return s.enemies.map((e) => e.type);
  const types =
    s.wave % 3 === 1
      ? ["騎兵", "弓兵", "騎兵"]
      : s.wave % 3 === 2
        ? ["歩兵", "歩兵", "槍兵"]
        : ["槍兵", "弓兵", "歩兵"];
  return Array.from(
    { length: Math.min(6, 2 + Math.floor((s.stage - 6) / 2)) },
    (_, i) => types[i % types.length],
  );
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
              (friendly
                ? 0
                : Math.min(5, m.defense / 2) +
                  (command.mode === "defend" ? 2 : 0) +
                  (s.bonus > 0 ? 1 : 0)),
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
      s.happy = Math.min(100, s.happy + 2);
      s.lastBattle = {
        result: "勝利",
        troopsLost: Math.max(
          0,
          (s.battleStart?.army ?? s.army.length) - s.army.length,
        ),
        resources: [0, 0, 0, 0],
        mode: s.command.mode,
      };
      s.battleStart = null;
      s.raidIn = 72;
      add(s, 3, 24);
    } else if (
      s.enemies.some((a) => Math.hypot(a.x - home[0], a.y - home[1]) < 0.6)
    ) {
      s.enemies = [];
      s.raidIn = 75;
      const losses = s.resources.map((n) => Math.min(10, Math.floor(n * 0.12)));
      losses.forEach((loss, i) => add(s, i, -loss));
      s.losses++;
      s.lastBattle = {
        result: "敗北",
        troopsLost: Math.max(
          0,
          (s.battleStart?.army ?? s.army.length) - s.army.length,
        ),
        resources: losses,
        mode: s.command.mode,
      };
      s.battleStart = null;
      s.happy = Math.max(0, s.happy - 3);
      if (collapse(s))
        s.collapseReasons = [
          {
            label: "防衛戦に敗北し、満足度が3ポイント低下しました",
            kind: "army",
            value: -3,
          },
          ...moodForecast(s).rows.filter((r) => r.value < 0),
        ];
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
          s.enemies = enemyComposition(s).map((type, i) =>
            fighter(type, w - 1 - i * 0.8, 8 + i * 0.5),
          );
          s.battleStart = { army: s.army.length };
          s.wave++;
        }
      } else {
        s.raidIn -= dt;
        if (s.raidIn <= 0) s.warning = 18 + level(s, "tower") * 8;
      }
    }
  }
}
// Building array order is construction order and is preserved in saves.
export function oldestHouse(s) {
  return s.buildings.find(b=>b.kind==="house"&&(!b.remaining||b.upgrading));
}
export function woodCollapseRemaining(s) {
  return s.resources[0]===0 && oldestHouse(s) ? Math.max(0,Math.ceil(woodCollapseSeconds-(s.woodZeroSeconds||0))) : null;
}
function tickWoodShortage(s,dt) {
  if(s.resources[0]>0 || !oldestHouse(s)) {
    s.woodZeroSeconds=0;
    return;
  }
  s.woodZeroSeconds=(s.woodZeroSeconds||0)+dt;
  while(s.woodZeroSeconds+1e-8>=woodCollapseSeconds) {
    const b=oldestHouse(s);
    if(!b) {s.woodZeroSeconds=0;break;}
    s.buildings.splice(s.buildings.indexOf(b),1);
    s.housesLostToWood=(s.housesLostToWood||0)+1;
    s.woodZeroSeconds=Math.max(0,s.woodZeroSeconds-woodCollapseSeconds);
  }
  if(!oldestHouse(s)) s.woodZeroSeconds=0;
}
export function tick(s, dt) {
  if (collapse(s)) return;
  tickWoodShortage(s, dt);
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
  if (collapse(s)) return;
  tickEvents(s, dt);
  s.pulse += dt;
  if (s.pulse < 5) return;
  s.pulse -= 5;
  const m = metrics(s);
  const production = productionNow(s, m);
  s.harvest += production[2];
  s.foodDebt = production[2] < m.upkeep ? s.foodDebt + 1 : 0;
  production.forEach((p, i) =>
    add(s, i, p - m.consumption[i]),
  );
  const forecast = moodForecast(s, m, production);
  s.moodDelta =
    forecast.delta < 0 || Math.floor((s.seconds + 1e-8) / 5) % 2 === 0
      ? forecast.delta
      : 0;
  s.happy += s.moodDelta;
  s.boost = Math.max(0, s.boost - 5);
  s.bonus = Math.max(0, s.bonus - 5);
  s.serviceGrace = Math.max(0, s.serviceGrace - 5);
  s.economyGrace = Math.max(0, (s.economyGrace || 0) - 5);
  const pulseReport = {
    production,
    consumption: m.consumption,
  };
  if (collapse(s)) {
    s.collapseReasons = forecast.rows.filter((r) => r.value < 0);
    return pulseReport;
  }
  if (s.pop > m.cap && s.pop > Math.max(4,s.army.length+s.training.length)) {
    // Residents without homes move out gradually, not immediately or by death.
    s.pop--;
    s.growth=0;
  } else if (s.pop < m.cap && s.resources[2] > m.upkeep * 2 && s.happy >= 65) {
    const speed = s.happy >= 90 ? 1.25 : s.happy < 75 ? 0.5 : 1;
    s.growth += (s.boost > 0 ? 8.6 : 5) * speed;
    if (s.growth >= 25) {
      s.pop++;
      s.growth -= 25;
    }
  }
  s.peakPop = Math.max(s.peakPop, s.pop);
  return pulseReport;
}
// Each stage adds a local public works order in addition to facility and population goals.
const orders = collectTargets;
export function publicOrder(s) {
  const order = orders[s.stage - 1];
  return (
    order && { resource: order[0], target: order[1], delivered: s.delivery }
  );
}
export function deliveryReserve(s,i) {
  const m=metrics(s);
  // Keep at least 30 seconds of essential food and 20 seconds of other upkeep.
  return Math.min(m.storage, Math.max(i === 2 ? m.upkeep*6 : m.consumption[i]*4, i===2 ? 30 : 40));
}
export function deliveryAmount(s, requested="surplus") {
  const order=publicOrder(s);
  if (!order || s.ended) return 0;
  const held=s.resources[order.resource];
  const max=Math.min(held,order.target-order.delivered);
  if (requested==="all") return Math.max(0, Math.floor(max));
  if (requested==="surplus") return Math.max(0,Math.floor(Math.min(max,held-deliveryReserve(s,order.resource))));
  return Number.isInteger(requested)&&requested>0 ? Math.max(0,Math.floor(Math.min(max,requested))) : 0;
}
export function deliver(s, requested="surplus") {
  const order = publicOrder(s);
  if (checkAction(s, "deliver",{amount:requested}).length) return 0;
  const { resource } = order;
  const amount = deliveryAmount(s, requested);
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
      ["食料の累計収穫", s.harvest, 170],
    ],
    [facility("well", 2), facility("stone", 2)],
    [facility("store", 2), facility("bakery", 2), food(24)],
    [facility("market", 3), sales(136), reserve(3, 65)],
    [facility("school", 2), facility("decor", 1), upgraded(2, 4)],
    [facility("castle"), facility("barracks"), troops(4), diverse(3)],
    [facility("wall", 4), facility("tower", 2), victories(3)],
    [facility("smith", 2), troops(6), diverse(4), sales(240), victories(4)],
    [
      facility("hospital", 3),
      food(55),
      upgraded(3, 4),
      reserve(2, 220),
      victories(4),
    ],
    [
      food(70),
      ["満足度", s.happy, 83],
      ["防御力", m.defense, 32],
      victories(5),
      reserve(0, 210),
      reserve(1, 170),
    ],
  ][s.stage - 1];
  milestones.push(population(stagePopulation[s.stage - 1]));
  milestones.push(["この段階の学習依頼に正解", s.stageCorrect ? 1 : 0, 1]);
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
    s.serviceGrace = 95;
    s.economyGrace = 95;
    s.stageCorrect = false;
  }
  [30, 25, 35, 20].forEach((n, i) => add(s, i, n));
  return true;
}
