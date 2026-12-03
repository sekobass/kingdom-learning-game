import { moodName } from "./balance.js";
import { eventDescription, resolveEvent } from "./events.js";
import * as world from "./world.js";
import { advice, goalAdvice, issueAdvice, guideReference } from "./guidance.js";
import * as learn from "./learning.js";
import * as save from "./save.js";
import * as ui from "./ui.js";
import { mountMap, icons } from "./map.js";
import { activateAudio, music, sound } from "./audio.js";

const { $ } = ui;
let data = save.fresh(),
  loadError = "";
try {
  const raw = localStorage.getItem(save.key);
  if (raw) data = save.decode(raw);
} catch (error) {
  loadError = error.message;
}
let onTitle = true;
let lots = 1,
  collapseShown = false;
let paused = false,
  tab = "build",
  placing = null,
  expandedKind = null,
  selected = null,
  order = null,
  modal = null;
let dirty = false,
  previous = performance.now(),
  elapsed = 0,
  autosave = 0,
  toastTimer,
  armyMessage = "";
let operation = null;
const filters = {
  field: "",
  difficulty: "",
  result: "",
  date: "",
  hintOutcome: "",
};
const map = mountMap(
  $("map"),
  () => ({ world: data.world, placing, selected }),
  select,
);
const resourceIcons = ["🪵", "🪨", "🌾", "🪙"];
const costText = (cost) =>
  cost
    .map((n, i) => (n ? world.goods[i] + " " + n : ""))
    .filter(Boolean)
    .join("・");
const shorthand = (cost) =>
  cost
    .map((n, i) => (n ? resourceIcons[i] + n : ""))
    .filter(Boolean)
    .join(" ");
function set(id, html) {
  const element = $(id);
  if (element._html !== html) {
    element.innerHTML = html;
    element._html = html;
  }
}
function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3300);
}
function commit(notice = false) {
  try {
    save.persist(data, localStorage);
    dirty = false;
    if (notice) toast("セーブしました。");
    return true;
  } catch {
    toast("保存できませんでした。設定からJSONを書き出して保管できます。");
    return false;
  }
}
function action(ok, message) {
  if (!ok) return;
  operation = { message };
  dirty = true;
  toast(message);
  sound(data.settings.sfx, "action");
  render();
}
function attempt(op, args, run, message) {
  const errors = world.checkAction(data.world, op, args);
  if (errors.length) {
    operation = { op, args, message };
    toast(errors.map((e) => e.text).join(" "));
    render();
    return false;
  }
  const result = run();
  if (result)
    action(true, typeof message === "function" ? message(result) : message);
  else {
    operation = {
      message: "操作を完了できませんでした。もう一度選び直してください。",
    };
    toast(operation.message);
    render();
  }
  return result;
}
const safe = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function guideButton(a) {
  return a
    ? `<button data-do="guide" data-guide="${safe(a.kind)}" data-value="${safe(a.value)}">${safe(a.label)}</button>`
    : "";
}
function guideNote(n) {
  return `<p>${safe(n.text)}</p>${guideButton(n.action)}`;
}
function goalNotes(s) {
  return world
    .goals(s)
    .filter(([, current, target]) => current < target)
    .map((goal) => guideNote(goalAdvice(s, goal)))
    .join("");
}
function renderGuidance(s) {
  $("guidance").hidden = modal === "request";
  if (modal === "request") return;
  const notes = advice(s);
  set("guide-next", guideNote(notes[0]));
  set("guide-more", notes.slice(1).map(guideNote).join(""));
  if (!operation) {
    set(
      "operation-result",
      "<p>操作すると、結果や必要な資源がここに表示されます。</p>",
    );
    return;
  }
  if (!operation.op) {
    set(
      "operation-result",
      "<p>前回の操作：" + safe(operation.message) + "</p>",
    );
    return;
  }
  const errors = world.checkAction(s, operation.op, operation.args);
  if (!errors.length) {
    operation = {
      message: "不足していた条件を満たしました。もう一度操作できます。",
    };
    set("operation-result", "<p>" + safe(operation.message) + "</p>");
    return;
  }
  const rows = errors.filter((e) => e.resource !== undefined);
  const help = issueAdvice(s, errors);
  set(
    "operation-result",
    '<p class="operation-error"><strong>今は操作できません。</strong></p><ul>' +
      errors.map((e) => "<li>" + safe(e.text) + "</li>").join("") +
      "</ul>" +
      (rows.length
        ? '<table class="operation-table"><thead><tr><th>資源</th><th>必要</th><th>保有</th><th>不足</th></tr></thead><tbody>' +
          rows
            .map(
              (e) =>
                `<tr><th>${safe(world.goods[e.resource])}</th><td>${e.needed}</td><td>${e.held}</td><td>${e.missing}</td></tr>`,
            )
            .join("") +
          "</tbody></table>"
        : "") +
      (help ? guideNote(help) : "") +
      (operation.op === "advance" ? goalNotes(s) : ""),
  );
}
function select(x, y) {
  const s = data.world,
    { w, h } = world.size(s);
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  if (world.collapse(s)) return;
  selected = { x, y };
  if (order) {
    s.command = { mode: order, x, y };
    order = null;
    action(true, `部隊の目標を ${x + 1}, ${y + 1} に設定しました。`);
  } else if (placing) {
    const name = world.buildings[placing][0];
    const kind = placing;
    attempt(
      "build",
      { kind, x, y },
      () => {
        const ok = world.build(s, kind, x, y);
        if (ok) placing = null;
        return ok;
      },
      name + "の建設を始めました。",
    );
  } else {
    const b=s.buildings.find(b=>b.x===x&&b.y===y);
    if(b) {
      changeTab("build");
      selected={x,y};
      expandedKind=b.kind;
      render();
      $("facility")?.scrollIntoView({block:"nearest"});
    } else {
      expandedKind=null;
      render();
    }
  }
}
function report(s) {
  const composition = world.enemyComposition(s);
  if (s.warning || s.enemies.length) {
    const counts = Object.keys(world.units)
      .map((type) => [type, composition.filter((e) => e === type).length])
      .filter(([, n]) => n);
    const dominant = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const counter = Object.keys(world.counters).find(
      (type) => world.counters[type] === dominant,
    );
    return `${s.warning ? `東から接近中。侵攻まで${Math.ceil(s.warning)}秒。` : "東から侵攻中。"} ${counts.map(([type, n]) => type + n + "人").join("・")}。${counter ?? "兵士"}が相性で有利です。`;
  }
  if (s.lastBattle) {
    const b = s.lastBattle;
    const commandName = {
      attack: "攻撃",
      defend: "防衛",
      retreat: "退却",
      move: "移動",
    }[b.mode];
    return `前回は${b.result}（最後の指示：${commandName}）。損失：兵士${b.troopsLost}人。${b.resources
      .map((n, i) => (n ? world.goods[i] + n : ""))
      .filter(Boolean)
      .join(
        "・",
      )} ${b.result === "勝利" ? "敵を撃退しました。" : "敵が本陣に到達しました。"}`;
  }
  return "東からの侵攻に備え、兵士を育成できます。";
}
const signed = (n) => (n > 0 ? "＋" + n : n < 0 ? "−" + -n : "±0");
function moodDialog(s) {
  const m = world.metrics(s),
    forecast = world.moodForecast(s, m);
  ui.dialog(
    "住民満足度",
    `<p><strong>${s.happy}%・${moodName(s.happy)}</strong>　50%未満で王国崩壊</p>
    <p>現在の状態で目指す満足度 ${forecast.target}%／次回の見込み ${signed(world.nextMoodChange(s, forecast))}（回復は10秒ごと）</p>
    <table class="operation-table"><thead><tr><th>理由</th><th>目標値への影響</th></tr></thead><tbody>${forecast.rows.map((row) => `<tr><td>${safe(row.label)}</td><td>${signed(row.value)}</td></tr>`).join("")}</tbody></table>
    ${s.economyGrace>0?`<p>新ルールへの準備期間：あと${Math.ceil(s.economyGrace)}秒。維持費は発生しますが、一部の不満が緩和されます。</p>`:""}<p>木材・石材の維持費／5秒：木材 ${m.town.wood}、石材 ${m.town.stone}（民家補修 ${m.town.housingWood}、道路負担 ${m.town.roads}）</p><p>金貨／5秒　収入 ${world.productionNow(s, m)[3]}、支出 ${m.goldUpkeep}、収支 ${signed(world.productionNow(s, m)[3] - m.goldUpkeep)}。兵士 ${m.maintenance.army}、高度施設 ${m.maintenance.advanced}、町の維持費 ${m.town.gold}。</p>`,
  );
}
function goldDialog(s) {
  const m = world.metrics(s),
    income = world.productionNow(s, m)[3];
  ui.dialog(
    "金貨の収支",
    `<p>保有 ${s.resources[3]}／${m.storage}</p><p>5秒ごと：収入 ${income}、支出 ${m.goldUpkeep}、収支 ${signed(income - m.goldUpkeep)}</p><ul><li>兵士：${m.maintenance.army}</li><li>高度な施設：${m.maintenance.advanced}</li><li>町の維持費：${m.town.gold}</li></ul><p>足りない場合はST4以降、市場で資源を売るか市場を強化できます。</p>`,
  );
}
function eventDialog(s) {
  const event = eventDescription(s);
  if (!event) {
    close();
    return;
  }
  const [title, reason, [label, cost, effect], decline] = event;
  ui.dialog(
    title,
    `<p>${reason}</p><p>備蓄 ${costText(s.resources)}</p><div class="feedback"><strong>${label}</strong><p>必要資源 ${costText(cost) || "なし"}</p><p>${effect}</p></div>
    <div class="inline"><button data-do="event-choice" data-value="yes">${label}</button><button data-do="event-choice">見送る</button>${data.learning.active ? '<button data-do="event-study">住民の依頼も読む</button>' : ""}</div>
    ${decline ? `<p>見送った場合：${decline}</p>` : ""}<p id="event-result" role="status"></p>`,
    "後で見る",
  );
}
function gameoverDialog(s) {
  const entries = data.learning.history.slice(data.runHistoryStart);
  const first = entries.filter((e) => e.result === "first").length;
  const drivers = s.collapseReasons.slice(0, 3);
  ui.dialog(
    "王国が崩壊しました",
    `<p>満足度が50%を下回りました。ゲームは停止しています。</p>
    <dl><dt>到達</dt><dd>ST${s.stage}・${world.stages[s.stage - 1]}</dd><dt>プレイ時間</dt><dd>${ui.duration(s.seconds)}</dd><dt>最大人口・建設数</dt><dd>${s.peakPop}人・${s.buildings.length}軒</dd><dt>最終満足度</dt><dd>${s.happy}%</dd><dt>今回の学習回答数・初回正答率</dt><dd>${entries.length}件・${entries.length ? Math.round((first / entries.length) * 100) + "%" : "—"}</dd></dl>
    <h3>次の開拓に向けて</h3><ul>${drivers.map((r) => `<li>${safe(r.label)}。${world.buildings[r.kind] ? safe(world.buildings[r.kind][0]) + "を整備しましょう。" : r.kind === "repair" ? "次は補修に備えて木材と石材を確保しましょう。" : "次は兵士と防衛施設を整えましょう。"}</li>`).join("") || "<li>資源や生活施設を見直しましょう。</li>"}</ul>
    <div class="inline"><button data-do="retry-stage">このステージの最初からやり直す</button><button data-do="confirm-new-game">最初からやり直す</button><button data-do="gameover-title">タイトルへ戻る</button><button data-do="gameover-records">学習記録を確認する</button></div>`,
  );
}
function forecastHtml(f) {
  if (!f) return "";
  return `<div class="economy-preview"><strong>完成後の資源収支（5秒ごと）</strong><table class="operation-table"><thead><tr><th>資源</th><th>収支</th><th>変化</th></tr></thead><tbody>${world.goods.map((g,i)=>`<tr><th>${g}</th><td>${signed(f.net[i])}</td><td>${signed(f.delta[i])}</td></tr>`).join("")}</tbody></table>
  <p>満足度の目標：${f.currentTarget}% → ${f.target}%</p>
  <p>住宅が埋まった場合：人口${f.futurePop}人・食料収支${signed(f.futureFood)}・満足度の見込み${f.futureMood}%</p>
  ${f.futureFood<0||f.net.some(x=>x<0)?'<p class="feedback">注意：このままでは資源が減ります。建設前に供給を確認しましょう。</p>':""}</div>`;
}
function deliveryDialog(s) {
  const o=world.publicOrder(s);
  if (!o || s.ended || o.delivered>=o.target) {close();return;}
  const g=world.goods[o.resource], held=s.resources[o.resource], reserve=world.deliveryReserve(s,o.resource);
  const choices=["surplus",100,300,"all"];
  ui.dialog("開拓事業へ"+g+"を納入",`<p>納入実績 ${o.delivered}／${o.target}・あと${o.target-o.delivered}</p><p>保有量 ${held}・推奨備蓄 ${reserve}</p><div class="delivery-options">${choices.map(v=>{
    const amount=world.deliveryAmount(s,v);
    const label=v==="surplus"?"余剰を一括納入":v==="all"?"納入できる全量":v+"まで納入";
    return `<button data-do="deliver-quantity" data-value="${v}" ${amount<=0?"disabled":""}><strong>${label}：${amount}</strong><small>納入後 ${held-amount} 残る${held-amount<reserve?"（備蓄不足に注意）":""}</small></button>`;
  }).join("")}</div>`);
}
// Only one category is expanded. The details are rendered in its own row
// so the list never requires a trip to the bottom to manage a building.
function renderBuildingMenu(s) {
  const entries=Object.entries(world.buildings);
  const available=entries.filter(([, [,st]])=>st<=s.stage);
  const locked=entries.filter(([, [,st]])=>st>s.stage);
  const row=([kind,[name,st]],isLocked=false)=>{
    const c=world.buildingCount(s,kind), open=expandedKind===kind;
    return `<div class="facility-entry${open?" expanded":""}" data-facility="${kind}">
      <button class="${isLocked?"locked-building building-row is-locked":"building-row"+(c.count>=c.limit?" is-capped":"")}" data-do="facility-toggle" data-kind="${kind}" aria-expanded="${open}" ${open?'aria-controls="facility"':""}>
        <span class="item-icon" aria-hidden="true">${icons[kind]}</span>
        <strong class="facility-name">${safe(name)}</strong>
        <span class="building-count">${isLocked?"ST"+st+"で解放":c.count+"/"+c.limit+"軒"}</span>
        <span class="facility-chevron" aria-hidden="true">${open?"▴":"▾"}</span>
      </button>
      ${open?'<div id="facility" class="facility-panel"></div>':""}
    </div>`;
  };
  return `<div class="build-list-heading"><strong>施設一覧</strong><small>解放済み ${available.length}/${entries.length}種類</small></div>
    <div class="building-catalog">${available.map(e=>row(e)).join("")}</div>
    ${locked.length?`<div id="locked-buildings"><small>これから解放される施設</small>${locked.map(e=>row(e,true)).join("")}</div>`:""}`;
}
function renderFacility(s,kind) {
  const [name,st,,time]=world.buildings[kind];
  const c=world.buildingCount(s,kind), cost=world.buildCost(s,kind);
  const list=s.buildings.filter(b=>b.kind===kind);
  const b=list.find(b=>b.x===selected?.x&&b.y===selected?.y);
  const effect=world.buildingEffect(kind);
  if(s.stage<st) return `<p>${safe(effect)}</p><p>ST${st}で建設できるようになります。</p>`;
  const construction=`<p>${safe(effect)}</p><p class="facility-cost">建設費：${safe(costText(cost))} · ${Math.max(2,time-s.discount)}秒</p>
    ${c.count>=c.limit?`<p class="building-status">建設上限に到達${c.next?"・ST"+c.next+"で増加":""}</p>`:""}
    ${c.building?`<p>建設中：${c.building}軒</p>`:""}
    <div class="facility-buttons">${placing===kind?'<button data-do="cancel-place">配置をやめる</button><button data-do="go-map">地図へ</button>':`<button data-do="place" data-kind="${kind}" ${c.count>=c.limit?"disabled":""}>建設する</button>`}</div>`;
  const choice=list.length?`<label class="facility-selector">既存の施設を選択<select id="facility-instance"><option value="" ${!b?"selected":""}>施設を選ぶ</option>${list.map((v,i)=>`<option value="${v.x},${v.y}" ${v===b?"selected":""}>${i+1}号 Lv.${v.level}（${v.x+1},${v.y+1}）${v.remaining?v.upgrading?" 強化中":" 建設中":""}</option>`).join("")}</select></label>`:"";
  const management=b&&placing!==kind?`<div class="facility-management"><strong>${safe(name)} Lv.${b.level}（${b.x+1},${b.y+1}）</strong>
    ${b.remaining?`<p>${b.upgrading?"強化中":"建設中"} · あと${Math.ceil(b.remaining)}秒</p>`:b.level===3?"<p>最大レベル</p>":s.stage<5?"<p>ST5から強化できます。</p>":`<p>強化費：${safe(costText(world.upgradeCost(b)))} · ${time+b.level*4}秒</p>`}
    <div class="facility-buttons">${!b.remaining&&b.level<3&&s.stage>=5?'<button data-do="upgrade">レベルアップ</button>':""}<button data-do="demolish-preview">取り壊す</button></div>
    ${!b.remaining&&b.level<3&&s.stage>=5?forecastHtml(world.buildingForecast(s,kind,b)):""}
  </div>`:"";
  const preview=(placing===kind||!b)&&c.count<c.limit?forecastHtml(world.buildingForecast(s,kind)):"";
  return construction+choice+management+preview;
}
function render() {
  $("title-screen").hidden = !onTitle;
  $("game-main").hidden = onTitle;
  $("resources").hidden = onTitle;
  $("game-footer").hidden = onTitle;
  $("return-title").hidden = onTitle;
  $("title-continue").disabled = !data.savedAt;
  $("title-status").textContent = data.savedAt
    ? "前回の王国：ST" +
      data.world.stage +
      " " +
      world.stages[data.world.stage - 1]
    : "新しい王国を作りましょう。";
  if (onTitle) return;
  const s = data.world,
    m = world.metrics(s);
  const production = world.productionNow(s, m),
    forecast = world.moodForecast(s, m, production);
  const cells = [
    ["♜", "王国レベル", s.stage, "ST" + s.stage],
    [
      "♟",
      "人口",
      s.pop + " / " + m.cap,
      s.boost ? "学習で生産2倍・成長加速 あと"+Math.ceil(s.boost)+"秒" : "住民 / 上限",
    ],
    ...world.goods.map((g, i) => [
      resourceIcons[i],
      g,
      s.resources[i] + " / " + m.storage,
      "+" +
        production[i] +
        (m.consumption[i] ? " −" + m.consumption[i] : "") +
        " / 5秒" + (i===0 && world.woodCollapseRemaining(s)!==null ? "・民家倒壊まで"+world.woodCollapseRemaining(s)+"秒" : ""),
    ]),
    [
      "⚔",
      "兵士",
      s.army.length,
      s.training.length ? s.training.length + "人を育成中" : "守備隊",
    ],
    [
      "♥",
      "満足度",
      s.happy + "%",
      moodName(s.happy) +
        " " +
        (s.moodDelta < 0 ? "低下" : s.moodDelta > 0 ? "上昇" : "横ばい") +
        " " +
        signed(world.nextMoodChange(s, forecast)) +
        "見込み・目標" + forecast.target + "%",
    ],
  ];
  set(
    "resources",
    cells
      .map(([icon, label, value, sub]) =>
        label === "満足度"
          ? `<button id="mood" class="resource mood-status" data-warning="${s.happy < 55 ? "danger" : s.happy < 65 ? "warning" : s.happy < 75 ? "notice" : "ok"}"><span class="icon" aria-hidden="true">♥</span><div><small>満足度</small><b>${value}</b><small>${sub}・崩壊まで${Math.max(0, s.happy - 49)}pt</small></div></button>`
          : label === "金貨"
            ? `<button id="gold-status" class="resource mood-status"><span class="icon" aria-hidden="true">${icon}</span><div><small>金貨</small><b>${value}</b><small>${sub}</small></div></button>`
            : `<div class="resource"><span class="icon" aria-hidden="true">${icon}</span><div><small>${label}</small><b>${value}</b><small>${sub}</small></div></div>`,
      )
      .join(""),
  );
  $("stage").textContent = "ST " + String(s.stage).padStart(2, "0") + " / 10";
  $("kingdom").textContent = world.stages[s.stage - 1];
  $("pause").textContent = paused ? "▶ 再開" : "Ⅱ 一時停止";
  $("pause").setAttribute("aria-pressed", paused);
  $("request").hidden = !data.learning.active || world.collapse(s);
  $("events").hidden = !s.activeEvent || world.collapse(s);
  $("gameover").hidden = !world.collapse(s);
  $("map-hint").textContent = placing
    ? world.buildings[placing][0] + "を建てる草原を選択"
    : order
      ? "部隊の目標を地図で選択"
      : "地図をドラッグして移動";
  $("saved").textContent = data.savedAt
    ? "前回の保存 " + new Date(data.savedAt).toLocaleString("ja-JP")
    : "セーブ前";
  const targets = world.goals(s);
  const orderInfo = world.publicOrder(s);
  set(
    "goals",
    s.ended
      ? "<p>王国が繁栄しました。自由に開拓を続けましょう。</p>"
      : targets
          .map(
            ([label, value, goal]) =>
              `<div class="goal-row"><span>${label}</span><span>${value >= goal ? "✓ " : ""}${value} / ${goal}</span><progress aria-label="${label}" max="${goal}" value="${Math.min(value, goal)}"></progress></div>`,
          )
          .join(""),
  );
  const deliveryButton = $("deliver");
  deliveryButton.hidden =
    s.ended || !orderInfo || orderInfo.delivered >= orderInfo.target;
  const surplusButton=$("deliver-surplus");
  surplusButton.hidden=deliveryButton.hidden;
  if(orderInfo) {
    deliveryButton.disabled=false;
    surplusButton.disabled=world.deliveryAmount(s)===0;
    const label=world.goods[orderInfo.resource]+"を余剰分一括納入（"+world.deliveryAmount(s)+"）";
    if(surplusButton.textContent!==label) surplusButton.textContent=label;
  }
  $("advance").hidden = s.ended;
  $("advance").disabled = false;
  $("advance").textContent =
    s.stage === 10 ? "王国の繁栄を祝う" : "次のステージへ";
  if (tab === "build") {
    set(
      "actions",
      renderBuildingMenu(s),
    );
  } else if (tab === "trade") {
    set(
      "actions",
      world.level(s, "market")
        ? `<label>数量 <select id="trade-lots">${[1, 2, 3].map((n) => `<option value="${n}" ${n === lots ? "selected" : ""}>${n}組</option>`).join("")}</select></label>
          <p>金貨 ${s.resources[3]}／${m.storage}。取引後の数字が上限を超える場合は購入できません。${s.merchantTimer ? "商人の特別価格です。" : ""}</p>
          ${world.goods
            .slice(0, 3)
            .map((g, i) => {
              const buy = world.tradeQuote(s, i, true, false, lots),
                sell = world.tradeQuote(s, i, false, false, lots);
              return `<div class="trade-row"><strong>${g} ${s.resources[i]}／${m.storage}</strong>
            <small>買う：${buy.lot}個／金貨${buy.cost} → ${g}${s.resources[i] + buy.total}、金貨${s.resources[3] - buy.cost}</small>
            <small>売る：${sell.lot}個／金貨＋${sell.total} → ${g}${s.resources[i] - sell.lot}、金貨${s.resources[3] + sell.total}</small>
            <div class="inline"><button data-do="trade" data-index="${i}" data-buy="true">買う</button><button data-do="trade" data-index="${i}">売る</button>${orderInfo?.resource === 3 && orderInfo.delivered < orderInfo.target && !s.ended ? `<button data-do="trade" data-order="true" data-index="${i}">売上を事業へ</button>` : ""}</div></div>`;
            })
            .join("")}`
        : "<p>ST4で市場を建てると交易できます。</p>",
    );
  } else {
    set(
      "actions",
      s.stage < 6
        ? "<p>ST6で兵舎と部隊が解放されます。</p>"
        : `<p class="detail" id="raid-report">${report(s)}</p>${
            world.level(s, "barracks")
              ? `<div class="building-list">${Object.entries(world.units)
                  .map(
                    ([type, u]) =>
                      `<button data-do="train" data-kind="${type}" title="HP ${u[0]} ／ 攻撃 ${u[1]} ／ 防御 ${u[2]} ／ 移動 ${u[3]} ／ 射程 ${u[4]}"><span>${type}<small>🌾${u[5]} 🪙${u[6]} · ${u[7]}秒</small></span></button>`,
                  )
                  .join("")}</div>`
              : "<p>まず兵舎を建てましょう。</p>"
          }
  <div class="inline"><button data-do="command" data-mode="defend">防衛位置</button><button data-do="command" data-mode="move">移動</button><button data-do="command" data-mode="attack">攻撃</button><button data-do="command" data-mode="retreat">退却</button></div>
  <small>相性 歩兵→槍兵→騎兵→弓兵→歩兵。兵士の育成枠は人口まで。</small>
  <small>防衛は指定位置を守り被害を抑えます。攻撃は敵を追います。退却は本陣へ移動し攻撃を中止します。城壁は防御力、塔は防御力と予告時間を増やします。</small>
  ${world.productionNow(s, m)[2] <= m.upkeep + s.training.length || world.productionNow(s, m)[3] <= m.goldUpkeep ? '<p class="feedback">注意：兵士を増やすと食料や金貨の支出が増えます。備蓄と収支を確認しましょう。</p>' : ""}`,
    );
  }
  if(tab==="build" && expandedKind && $("facility"))
    set("facility",renderFacility(s,expandedKind));
  const waiting = Math.ceil(s.cooldown);
  const ready = data.learning.active && !data.learning.active.result;
  $("gather-status").textContent = waiting
    ? "次の調達まであと " + waiting + " 秒" + (paused ? "（一時停止中）" : "")
    : "調達できます";
  $("gather-study").hidden = !(waiting && ready);
  for (const button of $("gather").querySelectorAll("button"))
    button.disabled =
      waiting > 0 || s.resources[Number(button.dataset.index)] >= m.storage;
  renderGuidance(s);
}
set(
  "gather",
  world.goods
    .map(
      (name, i) =>
        `<button data-do="gather" data-index="${i}">${resourceIcons[i]} ${name} +${world.gatherAmounts[i]}</button>`,
    )
    .join(""),
);
set(
  "guide-reference",
  guideReference
    .map(([name, text]) => `<dt>${safe(name)}</dt><dd>${safe(text)}</dd>`)
    .join(""),
);
function changeTab(next) {
  tab = next;
  placing = order = selected = expandedKind = null;
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
}
function startGame(newGame = false) {
  if (newGame) {
    const updated = save.reset(data, "world");
    try {
      save.persist(updated, localStorage);
    } catch {
      toast("新しいゲームを保存できませんでした。以前のデータは残しています。");
      return;
    }
    data = updated;
    loadError = "";
    dirty = false;
  }
  if ($("dialog").open) $("dialog").close();
  modal = null;
  collapseShown = false;
  onTitle = false;
  paused = false;
  placing = selected = order = expandedKind = null;
  operation = null;
  changeTab("build");
  render();
  map.home();
  previous = performance.now();
  if (newGame) open("help");
  else if (world.collapse(data.world)) open("gameover");
  else if (data.migrationNotice) {
    data.migrationNotice = false;
    commit();
    modal = "migration";
    ui.dialog(
      "新しい王国経営ルール",
      "<p>施設と資源、学習記録を引き継ぎました。既存の施設は保持されます。施設維持費・環境負担への準備期間は180秒です。不要な施設は取り壊せます。満足度の詳細と発展アドバイスを確認しましょう。</p>",
    );
  }
  window.scrollTo(0, 0);
}
function returnTitle() {
  if (!commit()) return;
  onTitle = true;
  paused = false;
  placing = selected = order = expandedKind = null;
  operation = null;
  render();
  window.scrollTo(0, 0);
  $("title-continue").focus();
}
function open(mode) {
  modal = mode;
  $("guidance").hidden = mode === "request";
  if (mode === "help")
    ui.dialog(
      "開拓の始め方",
      '<ol><li>建設で民家・畑・木こり小屋を選び、地図の草原に置きます。</li><li>資源が足りないときは、地図の下の「手動で集める」を30秒に1回使えます。依頼に正解すると待ち時間を最大15秒短縮できます。</li><li>満足度を50%以上に保ちましょう。目標を達成し、この段階で依頼に1問正解すると次へ進めます。</li></ol><p>地図はドラッグで移動し、ピンチ・ホイール・＋／−で拡大縮小できます。キーボードは矢印とEnterで建設場所を選べます。</p><p><button class="primary" data-do="close">開拓を始める</button></p>',
      "スキップ",
    );
  if (mode === "request") ui.questionDialog(data);
  if (mode === "mood") moodDialog(data.world);
  if (mode === "gold") goldDialog(data.world);
  if (mode === "event") eventDialog(data.world);
  if (mode === "gameover") {
    collapseShown = true;
    gameoverDialog(data.world);
  }
  if (mode === "settings") ui.settingsDialog(data);
  if (mode === "records") ui.recordsDialog(data, filters);
  if (mode === "pin")
    ui.dialog(
      "学習記録を開く",
      '<form id="pin-form"><label>簡易PIN <input name="pin" type="password" inputmode="numeric" required></label><button class="primary">開く</button><p id="pin-error" role="alert"></p></form>',
    );
}
function close() {
  if (modal === "request") {
    if (!learn.dismiss(data)) learn.defer(data);
    commit();
  }
  modal = null;
  $("dialog").close();
  render();
}
$("dialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  close();
});
$("dialog").addEventListener("submit", (event) => {
  if (event.target.id !== "pin-form") return;
  event.preventDefault();
  if (new FormData(event.target).get("pin") === data.settings.pin)
    open("records");
  else $("pin-error").textContent = "PINをもう一度確認してください。";
});
$("dialog").addEventListener("change", async (event) => {
  const input = event.target,
    setting = input.dataset.setting,
    filter = input.dataset.filter;
  if (setting) {
    if (setting === "frequency") learn.setFrequency(data, Number(input.value));
    else
      data.settings[setting] =
        input.type === "checkbox" ? input.checked : Number(input.value);
    commit();
    if (modal === "records") ui.recordsDialog(data, filters);
  }
  if (filter) {
    filters[filter] = input.value;
    ui.recordsDialog(data, filters);
  }
  if (input.id === "import-file" && input.files[0]) {
    try {
      data = save.importSave(data, await input.files[0].text(), localStorage);
      placing = selected = order = expandedKind = null;
      operation = null;
      paused = false;
      map.home();
      open("settings");
      render();
      toast("セーブを読み込みました。");
    } catch (error) {
      toast("読み込めませんでした。" + error.message);
    }
    input.value = "";
  }
});
document.addEventListener("change", (event) => {
  if (event.target.id === "facility-instance") {
    const value=event.target.value;
    placing=order=null;
    if(value) {
      const [x,y]=value.split(",").map(Number);
      selected={x,y};
    } else selected=null;
    render();
    $("facility-instance")?.focus({preventScroll:true});
  }
  if (event.target.id === "trade-lots") {
    lots = Number(event.target.value);
    render();
  }
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  activateAudio();
  const s = data.world,
    k = button.dataset.kind,
    i = Number(button.dataset.index),
    mode = button.dataset.mode;
  switch (button.id) {
    case "title-new":
      if (data.savedAt || loadError) {
        modal = "new-game";
        ui.dialog(
          "はじめから遊ぶ",
          '<p>王国を最初から作り直します。学習記録は引き継ぎます。学習記録の削除は設定から行えます。</p><div class="inline"><button data-do="confirm-new-game">新しく始める</button><button data-do="close">キャンセル</button></div>',
        );
      } else startGame(true);
      return;
    case "title-continue":
      if (data.savedAt) startGame(false);
      return;
    case "return-title":
      returnTitle();
      return;
    case "title-help":
    case "help":
      open("help");
      return;
    case "title-settings":
    case "settings":
      open("settings");
      return;
    case "title-records":
    case "records":
      open(data.settings.pin ? "pin" : "records");
      return;
    case "gather-study":
    case "request":
      if (data.learning.active) open("request");
      return;
    case "mood":
      open("mood");
      return;
    case "gold-status":
      open("gold");
      return;
    case "events":
      open("event");
      return;
    case "gameover":
      open("gameover");
      return;
    case "home":
      map.home();
      return;
    case "zoom-out":
      map.zoom(1 / 1.2);
      return;
    case "zoom-in":
      map.zoom(1.2);
      return;
    case "pause":
      paused = !paused;
      render();
      return;
    case "advance":
      if (
        attempt(
          "advance",
          {},
          () => world.advance(s),
          () =>
            s.ended
              ? "王国が繁栄しました！ 自由に開拓できます。"
              : "ST" + s.stage + " " + world.stages[s.stage - 1] + "へ！",
        )
      ) {
        save.checkpoint(data);
        commit();
        sound(data.settings.sfx, "reward");
      }
      return;
  }
  if (button.dataset.tab) {
    changeTab(button.dataset.tab);
    render();
    return;
  }
  switch (button.dataset.do) {
    case "retry-stage":
      data = save.retryStage(data);
      commit();
      startGame();
      break;
    case "gameover-title":
      close();
      returnTitle();
      break;
    case "gameover-records":
      open(data.settings.pin ? "pin" : "records");
      break;
    case "event-study":
      open("request");
      break;
    case "event-choice": {
      const error = resolveEvent(
        s,
        button.dataset.value === "yes",
        data.eventClaims,
        world.metrics(s).cap,
      );
      if (error) {
        $("event-result").textContent = error;
        toast(error);
      } else {
        close();
        action(true, "王国イベントに対応しました。");
        commit();
      }
      break;
    }
    case "confirm-new-game":
      startGame(true);
      break;
    case "guide": {
      const value = button.dataset.value;
      const kind = button.dataset.guide;
      let focus = null;
      if (kind === "request") {
        if (data.learning.active) open("request");
        else {
          focus = $("map");
          toast(
            data.settings.frequency
              ? "住民の依頼が届くと地図で確認できます。"
              : "学習記録の設定で出題間隔を選びましょう。",
          );
        }
      }
      if (kind === "mood") {
        open("mood");
        break;
      }
      if (kind === "gameover") {
        open("gameover");
        break;
      }
      if (
        kind === "build" &&
        Object.hasOwn(world.buildings, value) &&
        s.stage >= world.buildings[value][1]
      ) {
        changeTab("build");
        placing = expandedKind = value;
        selected = null;
        focus = $("map");
      } else if (kind === "upgrade") {
        const [x, y] = value.split(",").map(Number);
        changeTab("build");
        selected = { x, y };
        expandedKind=s.buildings.find(b=>b.x===x&&b.y===y)?.kind??null;
      } else if (kind === "tab") {
        changeTab(value);
        focus = $("actions");
      } else if (kind === "gather") {
        focus = $("gather").querySelector(
          '[data-index="' + Number(value) + '"]',
        );
      } else if (kind === "deliver") {
        focus = $("deliver-surplus").disabled ? $("deliver") : $("deliver-surplus");
      } else if (kind === "goals") {
        focus = $("advance");
      }
      render();
      if (kind === "tab")
        focus = $("actions").querySelector("button") || $("actions");
      if (kind === "upgrade")
        focus = $("facility")?.querySelector("button") || $("facility");
      if (focus) {
        focus.scrollIntoView({ block: "nearest" });
        focus.focus({ preventScroll: true });
      }
      break;
    }
    case "facility-toggle": {
      const wasOpen=expandedKind===k;
      placing=order=null;
      expandedKind=wasOpen?null:k;
      const first=wasOpen?null:s.buildings.find(b=>b.kind===k);
      selected=first?{x:first.x,y:first.y}:null;
      render();
      $("actions").querySelector('[data-do="facility-toggle"][data-kind="'+k+'"]')?.focus({preventScroll:true});
      break;
    }
    case "place":
      expandedKind=placing=k;
      selected=order=null;
      render();
      $("map").scrollIntoView({block:"nearest"});
      $("map").focus({preventScroll:true});
      break;
    case "go-map":
      $("map").scrollIntoView({block:"nearest"});
      $("map").focus({preventScroll:true});
      break;
    case "cancel-place":
      placing = null;
      render();
      break;
    case "gather":
      if (
        attempt(
          "gather",
          { i },
          () => world.gather(s, i),
          world.goods[i] + "を集めました。",
        )
      )
        commit();
      break;
    case "deliver-surplus":
      if(attempt("deliver",{amount:"surplus"},()=>world.deliver(s,"surplus"),n=>`開拓事業へ${n}納入しました。`)) commit();
      break;
    case "deliver":
      modal = "delivery";
      deliveryDialog(s);
      break;
    case "deliver-quantity": {
      const value=button.dataset.value;
      const amount=["surplus","all"].includes(value)?value:Number(value);
      if (attempt("deliver",{amount},()=>world.deliver(s,amount),n=>`開拓事業へ${n}納入しました。`)) {
        commit();
        close();
      }
      break;
    }
    case "demolish-preview": {
      const b=s.buildings.find(b=>b.x===selected?.x&&b.y===selected?.y);
      if (!b) break;
      const errors=world.checkAction(s,"demolish",{b});
      if (errors.length) {attempt("demolish",{b},()=>false,"");break;}
      modal="demolish";
      ui.dialog(world.buildings[b.kind][0]+"を取り壊す",`<p>建設費は戻りません。${b.kind==="house"?"住宅が足りなくなると住民が少しずつ町を離れます。":""}</p>${forecastHtml(world.buildingForecast(s,b.kind,b,true))}<div class="inline"><button data-do="demolish-confirm">取り壊す</button><button data-do="close">キャンセル</button></div>`);
      break;
    }
    case "demolish-confirm": {
      const b=s.buildings.find(b=>b.x===selected?.x&&b.y===selected?.y);
      if (attempt("demolish",{b},()=>world.demolish(s,b),"施設を取り壊しました。")) {
        selected=null;
        commit();
        close();
      }
      break;
    }
    case "trade": {
      const buy = button.dataset.buy === "true",
        toOrder = button.dataset.order === "true";
      attempt(
        "trade",
        { i, buy, toOrder, lots },
        () => world.trade(s, i, buy, toOrder, lots),
        "交易が成立しました。",
      );
      break;
    }
    case "train":
      attempt(
        "train",
        { type: k },
        () => world.train(s, k),
        k + "の訓練を始めました。",
      );
      break;
    case "command":
      if (world.collapse(s)) break;
      if (mode === "attack" || mode === "retreat") {
        s.command = { ...s.command, mode };
        order = null;
        action(
          true,
          mode === "attack" ? "攻撃を指示しました。" : "本陣へ退却します。",
        );
      } else {
        order = mode;
        placing = null;
        render();
        $("map").focus({ preventScroll: true });
      }
      break;
    case "upgrade": {
      const b = s.buildings.find(
        (b) => b.x === selected?.x && b.y === selected?.y,
      );
      attempt(
        "upgrade",
        { b },
        () => world.upgrade(s, b),
        "施設の強化を始めました。",
      );
      break;
    }
    case "close":
      close();
      break;
    case "hint": {
      const stage = Number(button.dataset.stage);
      const scroll = $("dialog").scrollTop;
      if (stage > data.learning.active.hints) {
        learn.hint(data);
        commit();
      }
      ui.questionDialog(data, stage);
      $("dialog").scrollTop = scroll;
      $("dialog")
        .querySelector(`[data-stage="${stage || 1}"]`)
        ?.focus({ preventScroll: true });
      break;
    }
    case "jump-question": {
      const target = $(button.dataset.target);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
      break;
    }
    case "answer": {
      const stage = Number(
        $("dialog").querySelector("[data-stage][aria-pressed=true]")?.dataset
          .stage ?? 0,
      );
      const before = s.cooldown;
      const result = learn.answer(data, i);
      if (result) {
        commit();
        ui.questionDialog(data, stage);
        if (s.cooldown < before)
          toast("正解！ 手動調達の待ち時間が短くなりました。");
        if (["first", "assisted"].includes(result))
          sound(data.settings.sfx, "reward");
      }
      break;
    }
    case "suggest":
      close();
      changeTab("build");
      placing = expandedKind = k;
      render();
      $("map").focus();
      break;
    case "practice-retreat":
      close();
      changeTab("army");
      if (s.stage >= 6) {
        s.command = { ...s.command, mode: "retreat" };
        action(true, "本陣へ退却します。");
      }
      break;
    case "practice-defense":
      close();
      changeTab("army");
      order = "defend";
      map.east();
      render();
      $("map").focus();
      break;
    case "save":
      commit(true);
      render();
      break;
    case "export":
      commit();
      ui.download(
        "kingdom-save.json",
        JSON.stringify(data, null, 2),
        "application/json",
      );
      break;
    case "import":
      $("import-file").click();
      break;
    case "reset":
      ui.dialog(
        "リセットの確認",
        `<p>${{ world: "王国の進行", learning: "学習記録", all: "すべてのデータ" }[mode]}を消去します。</p><div class="inline"><button data-do="confirm-reset" data-mode="${mode}">リセットする</button><button data-do="cancel-reset">キャンセル</button></div>`,
      );
      break;
    case "cancel-reset":
      open("settings");
      break;
    case "confirm-reset": {
      const updated = save.reset(data, mode);
      try {
        save.persist(updated, localStorage);
        data = updated;
        placing = selected = order = expandedKind = null;
        operation = null;
        paused = false;
        map.home();
        open("settings");
        render();
        toast("リセットしました。");
      } catch {
        toast("保存できなかったため、リセットを中止しました。");
      }
      break;
    }
    case "csv":
      ui.recordsCsv(data, filters);
      break;
    case "pin-save": {
      const pin = $("new-pin").value;
      if (!/^\d{0,8}$/.test(pin)) {
        toast("PINは半角数字8桁以内です。");
        break;
      }
      data.settings.pin = pin;
      commit(true);
      break;
    }
  }
});
document.addEventListener("visibilitychange", () => {
  previous = performance.now();
  if (document.hidden && dirty) commit();
});
window.addEventListener("pagehide", () => {
  if (dirty) commit();
});
function frame(now) {
  const dt = Math.min(0.2, Math.max(0, (now - previous) / 1000));
  previous = now;
  if (!document.hidden && !onTitle) {
    if (modal === "request" && !data.learning.active.result) {
      data.learning.active.seconds += dt;
      dirty = true;
    }
    if (!paused && (!modal || modal === "request")) {
      learn.daily(data).seconds += dt;
      dirty = true;
    }
    if (!paused && !modal && !world.collapse(data.world)) {
      const s = data.world;
      const wins = s.wins;
      const housesLost=s.housesLostToWood;
      world.tick(s, dt);
      if(s.housesLostToWood>housesLost) {
        toast("木材不足が60秒続き、最も古い民家が倒壊しました。");
        commit();
      }
      if (world.collapse(s)) {
        commit();
        open("gameover");
      }
      if (s.wins > wins) {
        toast("侵攻を撃退しました。金貨を獲得！");
        sound(data.settings.sfx, "reward");
      }
      music(s.seconds, data.settings.bgm);
      const q = learn.offer(data);
      if (q) {
        toast("新しい依頼が届きました。");
        commit();
      }
      const status = s.warning ? "warning" : s.enemies.length ? "attack" : "";
      if (status !== armyMessage) {
        armyMessage = status;
        if (status === "warning")
          toast("見張りから報告。東側から敵が近づいています。");
      }
    }
    if (world.collapse(data.world) && !collapseShown && !modal)
      open("gameover");
    elapsed += dt;
    autosave += dt;
    if (autosave >= 10) {
      autosave = 0;
      if (dirty) commit();
    }
    if (elapsed >= 0.18) {
      elapsed = 0;
      render();
    }
    const p = map.draw();
    $("coords").textContent = `${p.x + 1}, ${p.y + 1}`;
  }
  requestAnimationFrame(frame);
}
render();
if (loadError) toast("以前のセーブを開けませんでした。" + loadError);

requestAnimationFrame(frame);
