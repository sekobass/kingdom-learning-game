import * as w from "./world.js";

const note = (text, action = null) => ({ text, action });
const go = (kind, value, label) => ({ kind, value, label });
const collect = (i) => go("gather", i, w.goods[i] + "を集める画面へ");
const build = (kind) => go("build", kind, w.buildings[kind][0] + "の建設へ");
const pending = (s, kind) =>
  s.buildings.filter((b) => b.kind === kind && b.remaining);
const buildable = (s, kind) => s.stage >= w.buildings[kind][1];
const productionBuildings = [
  ["wood"],
  ["stone"],
  ["farm", "bakery"],
  ["market"],
];
const firstEmpty = (s, kind) => {
  const c=w.buildingCount(s,kind);
  if(c.count>=c.limit) return false;
  const { w: width, h: height } = w.size(s);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (w.canPlace(s, kind, x, y)) return true;
  return false;
};
function need(s, cost, purpose) {
  const missing = w.shortages(s, cost);
  if (!missing.length) return null;
  const a = missing[0];
  const m = w.metrics(s);
  if (a.needed > m.storage && buildable(s, "store"))
    return facility(s, "store", "保管上限が足りません。", false);
  return note(
    purpose +
      "には" +
      missing
        .map((e) => w.goods[e.resource] + "があと" + e.missing)
        .join("、") +
      "必要です。先に資源を集めましょう。",
    collect(a.resource),
  );
}
function facility(s, kind, reason, allowUpgrade = true) {
  const name = w.buildings[kind][0];
  if (!buildable(s, kind))
    return note(
      reason + name + "はST" + w.buildings[kind][1] + "で建てられます。",
    );
  const work = pending(s, kind)[0];
  if (work)
    return note(
      reason +
        name +
        "を" +
        (work.upgrading ? "強化" : "建設") +
        "中です。あと" +
        Math.ceil(work.remaining) +
        "秒で完成します。",
    );
  const candidate =
    allowUpgrade &&
    s.stage >= 5 &&
    w.complete(s, kind).find((b) => b.level < 3 && !b.remaining);
  const canBuild = firstEmpty(s, kind);
  if (candidate && (w.canPay(s, w.upgradeCost(candidate)) || !canBuild)) {
    return (
      need(s, w.upgradeCost(candidate), name + "の強化") ||
      note(
        reason +
          name +
          "をレベル" +
          (candidate.level + 1) +
          "に強化しましょう。",
        go("upgrade", candidate.x + "," + candidate.y, name + "の強化へ"),
      )
    );
  }
  if (!canBuild) {
    const c = w.buildingCount(s, kind);
    if (c.count >= c.limit)
      return note(
        reason +
          name +
          "は建設上限です。" +
          (c.next
            ? "ST" + c.next + "で上限が増えます。"
            : "施設の強化を確認しましょう。"),
        go("goals", 0, "目標を確認"),
      );
    return note(
      reason + "草原の空き地を確認しましょう。",
      go("tab", "build", "建設画面へ"),
    );
  }
  const shortage = need(s, w.buildCost(s, kind), name + "の建設");
  if (shortage) return note(reason + shortage.text, shortage.action);
  return note(reason + name + "を建てましょう。", build(kind));
}
function resource(s, i, reason, increase = false) {
  const m = w.metrics(s);
  const kinds = productionBuildings[i].filter((k) => buildable(s, k));
  if (s.resources[i] >= m.storage && increase && m.production[i] > m.consumption[i]) {
    if (buildable(s, "store"))
      return facility(
        s,
        "store",
        reason + w.goods[i] + "の保管上限に達しています。",
      );
    return note(
      reason +
        w.goods[i] +
        "を建設や納入に使いましょう。倉庫はST3で解放されます。",
      go("tab", "build", "建設画面へ"),
    );
  }
  if (increase && kinds.length) return facility(s, kinds[0], reason);
  return note(
    reason + "地図の下の「手動で集める」で" + w.goods[i] + "を集めましょう。",
    collect(i),
  );
}
// Choose an actual improvement, not simply another building of the same type.
function removalAdvice(s, reason, resourceIndex=null) {
  const m=w.metrics(s), forecast=w.moodForecast(s,m,m.production);
  const beforeGoals=w.goals(s);
  const seen=new Set();
  const candidates=[];
  for(const b of s.buildings) {
    if(b.remaining || seen.has(b.kind+":"+b.level)) continue;
    seen.add(b.kind+":"+b.level);
    if(w.checkAction(s,"demolish",{b}).length) continue;
    if(b.kind==="house" && m.cap-b.level*5<w.stagePopulation[s.stage-1]) continue;
    const trial={...s,buildings:s.buildings.filter(v=>v!==b)};
    const afterGoals=w.goals(trial);
    if(beforeGoals.some(([label,v,n],i)=>v>=n&&afterGoals[i]?.[1]<n)) continue;
    const fm=w.metrics(trial), future=w.moodForecast(trial,fm,fm.production);
    const net=resourceIndex===null?0:fm.production[resourceIndex]-fm.consumption[resourceIndex]-m.production[resourceIndex]+m.consumption[resourceIndex];
    const gain=future.target-forecast.target;
    const score=resourceIndex===null?gain:net*3+gain;
    if(score>0&&(resourceIndex===null?gain>0:net>0)) candidates.push({b,score,net,gain});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length) return null;
  const {b,net,gain}=candidates[0],name=w.buildings[b.kind][0];
  return note(reason+name+"の取り壊しを検討しましょう。"+(resourceIndex===null?"目標満足度が"+gain+"pt改善する見込みです。":w.goods[resourceIndex]+"の収支が"+net+"改善する見込みです。"),go("upgrade",b.x+","+b.y,name+"を確認"));
}
function satisfaction(s, reason, required=65) {
  const m=w.metrics(s), forecast=w.moodForecast(s,m,m.production);
  if(forecast.target>=required && s.happy<required)
    return note(reason+"今の状態なら満足度は"+forecast.target+"%を目指します。回復を待ちましょう。",go("mood",0,"満足度の理由へ"));
  const candidates=[];
  for(const kind of ["well","school","hospital","decor","house","farm","bakery","market","wood","stone"]) {
    if(!buildable(s,kind) || pending(s,kind).length) continue;
    if(kind==="house" && m.cap>s.pop) continue;
    if(w.buildingCount(s,kind).count<w.buildingCount(s,kind).limit) {
      const f=w.buildingForecast(s,kind);
      if(f.target>forecast.target) candidates.push({kind,gain:f.target-forecast.target});
    }
    const b=s.stage>=5&&w.complete(s,kind).find(b=>b.level<3&&!b.remaining);
    if(b) {
      const f=w.buildingForecast(s,kind,b);
      if(f.target>forecast.target) candidates.push({kind,gain:f.target-forecast.target});
    }
  }
  candidates.sort((a,b)=>b.gain-a.gain);
  const removal=removalAdvice(s,reason+"現状の到達見込みは"+forecast.target+"%。");
  if(removal && (forecast.rows.some(r=>r.kind==="town"&&r.value<0)||!candidates.length)) return removal;
  if(candidates.length) return facility(s,candidates[0].kind,reason+"現状の到達見込みは"+forecast.target+"%。");
  if(removal) return removal;
  return note(reason+"現状の到達見込みは"+forecast.target+"%。満足度の理由と資源収支を見直しましょう。",go("mood",0,"満足度の理由へ"));
}
function population(s, target, m) {
  const prefix = "人口は" + s.pop + "人、目標は" + target + "人です。";
  if (m.cap < target && s.pop >= m.cap - 1)
    return facility(
      s,
      "house",
      prefix + "住宅は" + m.cap + "人までです。民家1レベルで5人分増えます。",
    );
  if (s.resources[2] <= m.upkeep * 2)
    return resource(
      s,
      2,
      prefix + "人口を増やすには食料が" + (m.upkeep * 2 + 1) + "以上必要です。",
      m.production[2] <= m.upkeep,
    );
  if (s.happy < 65)
    return satisfaction(
      s,
      prefix + "満足度が" + s.happy + "%です。65%以上にしましょう。",
    );
  if (m.cap < target)
    return facility(
      s,
      "house",
      prefix + "目標まで住宅があと" + (target - m.cap) + "人分必要です。",
    );
  return note(
    prefix +
      "住宅・食料・満足度の条件は満たしています。人口が増えるのを待ちましょう。",
  );
}
export function goalAdvice(s, [label, value, target], m = w.metrics(s)) {
  const prefix =
    label +
    "：" +
    value +
    "/" +
    target +
    "。あと" +
    (target - value) +
    "必要です。";
  if (label === "この段階の学習依頼に正解")
    return note(
      "この段階で学習依頼に1問正解しましょう。届いた依頼は地図から開けます。出題を停止中なら学習記録の設定で再開できます。",
      go("request", 0, "学習依頼を確認"),
    );
  if (label === "人口") return population(s, target, m);
  const kind = Object.keys(w.buildings).find(
    (k) => label === w.buildings[k][0] + "の合計レベル",
  );
  if (kind) return facility(s, kind, prefix);
  if (label === "食料の累計収穫") {
    if (m.production[2] > m.upkeep)
      return note(
        prefix +
          "畑が食料を作っています。収穫を待ちましょう。畑を増やすと早く達成できます。",
      );
    return facility(s, "farm", prefix);
  }
  if (label === "食料生産 / 5秒") return facility(s, "farm", prefix);
  if (label === "兵士" || label === "兵種") {
    if (!w.level(s, "barracks")) return facility(s, "barracks", prefix);
    if (label === "兵士" && s.army.length + s.training.length >= target)
      return note(prefix + "育成中の兵士が完成するのを待ちましょう。");
    const types = [...s.army, ...s.training].map((u) => u.type);
    const type =
      label === "兵種"
        ? Object.keys(w.units).find((k) => !types.includes(k))
        : "歩兵";
    if (!type) return note(prefix + "育成中の兵士が完成するのを待ちましょう。");
    if (s.army.length + s.training.length >= s.pop)
      return population(s, s.pop + 1, m);
    const u = w.units[type];
    return (
      need(s, [0, 0, u[5], u[6]], type + "の育成") ||
      note(
        prefix + type + "を育成しましょう。",
        go("tab", "army", "軍隊画面へ"),
      )
    );
  }
  if (label === "満足度") return satisfaction(s, prefix,target);
  if (label === "防御力") return facility(s, "wall", prefix);
  if (label === "この段階の侵攻撃退")
    return note(
      prefix + "兵士を育て、東側からの侵攻に備えましょう。",
      go("tab", "army", "軍隊画面へ"),
    );
  if (label === "この段階で売却した資源") {
    if (!w.level(s, "market")) return facility(s, "market", prefix);
    return note(
      prefix +
        "市場で余っている木材・石材・食料を売りましょう。金貨の保管上限にも注意しましょう。",
      go("tab", "trade", "交易画面へ"),
    );
  }
  if (label.startsWith("Lv.")) {
    const lv = Number(label[3]);
    const candidates = s.buildings.filter((b) => !b.remaining && b.level < lv);
    const b =
      candidates.find((b) => w.canPay(s, w.upgradeCost(b))) || candidates[0];
    if (!b)
      return s.buildings.some((b) => b.remaining)
        ? note(prefix + "建設や強化が完成するのを待ちましょう。")
        : facility(s, "farm", prefix, false);
    return (
      need(s, w.upgradeCost(b), w.buildings[b.kind][0] + "の強化") ||
      note(
        prefix + w.buildings[b.kind][0] + "を強化しましょう。",
        go("upgrade", b.x + "," + b.y, "強化画面へ"),
      )
    );
  }
  const reserve = w.goods.findIndex((g) => label === g + "の備蓄");
  if (reserve >= 0) {
    if (target > m.storage)
      return facility(s, "store", prefix + "保管上限は" + m.storage + "です。");
    return resource(
      s,
      reserve,
      prefix,
      m.production[reserve] <= m.consumption[reserve],
    );
  }
  const order = w.publicOrder(s);
  if (label.startsWith("開拓事業へ") && order) {
    const i = order.resource;
    if (w.deliveryAmount(s)>0)
      return note(
        prefix +
          "目標の下の納入ボタンで" +
          w.goods[i] +
          "を納入しましょう。食料は住民の分も残しましょう。",
        go("deliver", 0, "納入画面へ"),
      );
    return resource(s, i, prefix, m.production[i] <= m.consumption[i]);
  }
  return note(prefix, go("goals", 0, "目標を確認"));
}

export function advice(s) {
  const m = w.metrics(s),
    notes = [];
  const push = (a) => {
    if (
      a &&
      !notes.some(
        (n) =>
          n.text === a.text ||
          (a.action &&
            n.action &&
            a.action.kind === n.action.kind &&
            a.action.value === n.action.value),
      )
    )
      notes.push(a);
  };
  if (w.collapse(s))
    return [
      note(
        "満足度が50%を下回り、王国が崩壊しました。再挑戦で開拓を再開できます。",
        go("gameover", 0, "結果を確認"),
      ),
    ];
  const woodTime=w.woodCollapseRemaining(s);
  if(woodTime!==null)
    push(note("木材が0です。あと"+woodTime+"秒で最も古い民家が倒壊します。木材を確保しましょう。",collect(0)));
  if (s.happy < 55)
    push(
      note(
        "危機：" + s.happy + "%。満足度が50%を下回ると王国が崩壊します。",
        go("mood", 0, "満足度の理由へ"),
      ),
    );
  if (s.warning || s.enemies.length)
    push(
      note(
        s.warning
          ? "東から敵が近づいています。軍隊画面で兵士を確認し、防衛位置を選びましょう。"
          : "敵が侵攻中です。軍隊画面で兵士と防衛位置を確認しましょう。",
        go("tab", "army", "軍隊画面へ"),
      ),
    );
  const production = w.productionNow(s, m);
  const food = production[2];
  for (const i of [0,1,3]) {
    if(m.consumption[i] <= m.production[i]) continue;
    const reason=`${w.goods[i]}は通常5秒ごとに${m.production[i]}生産、維持費${m.consumption[i]}。赤字${m.consumption[i]-m.production[i]}です。`;
    const k=productionBuildings[i][0];
    const canImprove=buildable(s,k)&&(w.buildingCount(s,k).count<w.buildingCount(s,k).limit || (s.stage>=5&&w.complete(s,k).some(b=>b.level<3)));
    push((m.town.roads>0 || !canImprove ? removalAdvice(s,reason,i):null) || resource(s,i,reason,true));
  }
  if (s.resources[2] === 0)
    push(
      resource(
        s,
        2,
        "食料が尽きました。今すぐ調達してから、生産を整えましょう。",
      ),
    );
  if (food < m.upkeep)
    push(
      resource(
        s,
        2,
        "食料は5秒ごとに" +
          food +
          "増え、" +
          m.upkeep +
          "消費します。差は－" +
          (m.upkeep - food) +
          "です。",
        true,
      ),
    );
  else if (s.resources[2] <= m.upkeep * 2)
    push(resource(s, 2, "食料が少なくなっています。", false));
  if (s.happy < 75 || w.moodForecast(s, m, production).delta < 0)
    for (const row of w
      .moodForecast(s, m, production)
      .rows.filter((r) => r.value < 0)) {
      if (row.kind==="environment" || row.kind==="town") {
        push(removalAdvice(s,row.label+"。") || satisfaction(s,row.label+"。",Math.max(75,s.happy)));
      } else if (row.kind==="house" && s.pop>=w.stagePopulation[s.stage-1] && m.cap>=s.pop) {
        push(note("住宅に空きがありません。人口目標は達成済みです。食料・生活施設を先に整えましょう。",go("mood",0,"満足度の理由へ")));
      } else if (w.buildings[row.kind]) push(facility(s, row.kind, row.label + "。"));

    }
  if (!s.ended) {
    const goals = w.goals(s).filter(([, v, n]) => v < n);
    if (!goals.length)
      push(
        note(
          "すべての目標を達成しました。次のステージへ進めます。",
          go("goals", 0, "目標を確認"),
        ),
      );
    for (const g of goals) push(goalAdvice(s, g, m));
  }
  if (s.pop >= m.cap && s.pop < w.stagePopulation[s.stage-1])
    push(
      facility(
        s,
        "house",
        "人口は" + s.pop + "人、住宅は" + m.cap + "人までです。",
      ),
    );
  if (s.happy < 65) push(satisfaction(s, "満足度が" + s.happy + "%です。"));
  for (const i of [0, 1, 3]) {
    if (
      m.production[i] === 0 &&
      productionBuildings[i].some((k) => buildable(s, k))
    )
      push(
        resource(s, i, w.goods[i] + "を自動で生産する施設がありません。", true),
      );
  }
  if (!notes.length)
    push(note("王国は順調に発展しています。自由に開拓を続けましょう。"));
  // An actionable construction/collection goal takes precedence over just waiting.
  const urgent =
    s.happy < 55 ||
    s.warning ||
    s.enemies.length ||
    food < m.upkeep ||
    m.consumption.some((v,i)=>v>m.production[i]&&s.resources[i]<v*4) ||
    s.resources[2] <= m.upkeep * 2;
  if (!urgent && !notes[0].action) {
    const index = notes.findIndex((n) => n.action);
    if (index > 0) notes.unshift(...notes.splice(index, 1));
  }
  return notes.slice(0, 3);
}

export function issueAdvice(s, errors) {
  const first = errors.find((e) => e.resource !== undefined);
  return first
    ? resource(
        s,
        first.resource,
        "不足している" + w.goods[first.resource] + "を確保しましょう。",
        false,
      )
    : null;
}

export const guideReference = [
  ["人口", "民家を建て、食料と満足度を確保する"],
  ["木材", "手動収集・木こり小屋"],
  ["石材", "手動収集・採石場（ST2）"],
  ["食料", "手動収集・畑・パン屋（ST3）"],
  ["金貨", "手動収集・市場と交易（ST4）"],
  ["保管上限", "倉庫（ST3）"],
  ["満足度", "食料、住宅の空き、井戸（ST2）や学校（ST5）など"],
  ["兵士", "兵舎（ST6）で育成"],
  ["攻撃力", "兵士の編成・鍛冶屋（ST8）"],
  ["防御力", "城壁・見張り塔（ST7）"],
  ["施設の強化", "ST5から、地図で建物を選択"],
];
