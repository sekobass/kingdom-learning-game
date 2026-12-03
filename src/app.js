import * as world from "./world.js";
import { advice, issueAdvice, guideReference } from "./guidance.js";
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
let paused = false,
  tab = "build",
  placing = null,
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
    toast(errors.map(e => e.text).join(" "));
    render();
    return false;
  }
  const result = run();
  if (result) action(true, typeof message === "function" ? message(result) : message);
  else {
    operation = { message: "操作を完了できませんでした。もう一度選び直してください。" };
    toast(operation.message);
    render();
  }
  return result;
}
const safe = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
function guideButton(a) {
  return a ? `<button data-do="guide" data-guide="${safe(a.kind)}" data-value="${safe(a.value)}">${safe(a.label)}</button>` : "";
}
function guideNote(n) {
  return `<p>${safe(n.text)}</p>${guideButton(n.action)}`;
}
function renderGuidance(s) {
  $("guidance").hidden = modal === "request";
  if (modal === "request") return;
  const notes = advice(s);
  set("guide-next", guideNote(notes[0]));
  set("guide-more", notes.slice(1).map(guideNote).join(""));
  if (!operation) {
    set("operation-result", "<p>操作すると、結果や必要な資源がここに表示されます。</p>");
    return;
  }
  if (!operation.op) {
    set("operation-result", "<p>前回の操作：" + safe(operation.message) + "</p>");
    return;
  }
  const errors = world.checkAction(s, operation.op, operation.args);
  if (!errors.length) {
    operation = {message:"不足していた条件を満たしました。もう一度操作できます。"};
    set("operation-result","<p>" + safe(operation.message) + "</p>");
    return;
  }
  const rows = errors.filter(e => e.resource !== undefined);
  const help = issueAdvice(s, errors);
  set("operation-result", '<p class="operation-error"><strong>今は操作できません。</strong></p><ul>' +
    errors.map(e => "<li>"+safe(e.text)+"</li>").join("") + "</ul>" +
    (rows.length ? '<table class="operation-table"><thead><tr><th>資源</th><th>必要</th><th>保有</th><th>不足</th></tr></thead><tbody>' +
      rows.map(e => `<tr><th>${safe(world.goods[e.resource])}</th><td>${e.needed}</td><td>${e.held}</td><td>${e.missing}</td></tr>`).join("") + "</tbody></table>" : "") +
    (help ? guideNote(help) : ""));
}
function select(x, y) {
  const s = data.world,
    { w, h } = world.size(s);
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  selected = { x, y };
  if (order) {
    s.command = { mode: order, x, y };
    order = null;
    action(true, `部隊の目標を ${x + 1}, ${y + 1} に設定しました。`);
  } else if (placing) {
    const name = world.buildings[placing][0];
    const kind = placing;
    attempt("build", {kind, x, y}, () => {
      const ok = world.build(s, kind, x, y);
      if (ok) placing = null;
      return ok;
    }, name + "の建設を始めました。");
  } else render();
}
function report(s) {
  if (s.warning)
    return `東の境界から敵が近づいています。先頭は${s.wave % 2 ? "歩兵" : "槍兵"}、後ろに弓兵がいます。侵攻まで ${Math.ceil(s.warning)} 秒。東側に防衛位置を置いて迎えましょう。`;
  if (s.enemies.length) return "侵攻中。赤い部隊が敵です。";
  return "東からの侵攻に備え、兵士を育成できます。";
}
function render() {
  $("title-screen").hidden = !onTitle;
  $("game-main").hidden = onTitle;
  $("resources").hidden = onTitle;
  $("game-footer").hidden = onTitle;
  $("return-title").hidden = onTitle;
  $("title-continue").disabled = !data.savedAt;
  $("title-status").textContent = data.savedAt ? "前回の王国：ST" + data.world.stage + " " + world.stages[data.world.stage - 1] : "新しい王国を作りましょう。";
  if (onTitle) return;
  const s = data.world,
    m = world.metrics(s);
  const cells = [
    ["♜", "王国レベル", s.stage, "ST" + s.stage],
    [
      "♟",
      "人口",
      s.pop + " / " + m.cap,
      s.boost ? "学習で成長加速中" : "住民 / 上限",
    ],
    ...world.goods.map((g, i) => [
      resourceIcons[i],
      g,
      s.resources[i] + " / " + m.storage,
      "+" +
        Math.floor(m.production[i] * (s.boost ? 1.5 : 1)) +
        (i === 2 ? " −" + m.upkeep : "") +
        " / 5秒",
    ]),
    [
      "⚔",
      "兵士",
      s.army.length,
      s.training.length ? s.training.length + "人を育成中" : "守備隊",
    ],
    ["♥", "満足度", s.happy + "%", "住民の暮らし"],
  ];
  set(
    "resources",
    cells
      .map(
        ([icon, label, value, sub]) =>
          `<div class="resource"><span class="icon" aria-hidden="true">${icon}</span><div><small>${label}</small><b>${value}</b><small>${sub}</small></div></div>`,
      )
      .join(""),
  );
  $("stage").textContent = "ST " + String(s.stage).padStart(2, "0") + " / 10";
  $("kingdom").textContent = world.stages[s.stage - 1];
  $("pause").textContent = paused ? "▶ 再開" : "Ⅱ 一時停止";
  $("pause").setAttribute("aria-pressed", paused);
  $("request").hidden = !data.learning.active;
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
  if (orderInfo) {
    deliveryButton.disabled = false;
    const label = world.goods[orderInfo.resource] + "を納入（最大60）";
    if (deliveryButton.textContent !== label)
      deliveryButton.textContent = label;
  }
  $("advance").hidden = s.ended;
  $("advance").disabled = false;
  $("advance").textContent =
    s.stage === 10 ? "王国の繁栄を祝う" : "次のステージへ";
  if (tab === "build") {
    set(
      "actions",
      `<div class="building-list">${Object.entries(world.buildings)
        .map(
          ([kind, [name, st, cost, time, effect]]) =>
            `<button data-do="place" data-kind="${kind}" aria-pressed="${placing === kind}" title="${effect}・${time}秒" ${st > s.stage ? "disabled" : ""}><span class="item-icon" aria-hidden="true">${icons[kind]}</span><span>${name}<small>${st > s.stage ? "ST" + st + "で解放" : shorthand(cost) + " · " + time + "秒"}</small></span></button>`,
        )
        .join("")}</div>`,
    );
  } else if (tab === "trade") {
    set(
      "actions",
      world.level(s, "market")
        ? `<p>1回に${s.stage >= 8 ? 16 : 8}個。買値は1個1金貨、売値は2個1金貨です。</p>${world.goods
            .slice(0, 3)
            .map(
              (g, i) =>
                `<div class="inline"><strong>${g}</strong><button data-do="trade" data-index="${i}" data-buy="true">買う</button><button data-do="trade" data-index="${i}">売る</button>${orderInfo?.resource === 3 && orderInfo.delivered < orderInfo.target && !s.ended ? `<button data-do="trade" data-order="true" data-index="${i}">売上を事業へ</button>` : ""}</div>`,
            )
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
  <small>相性 歩兵→槍兵→騎兵→弓兵→歩兵。兵士の育成枠は人口まで。</small>`,
    );
  }
  const b = s.buildings.find((b) => b.x === selected?.x && b.y === selected?.y);
  if (b) {
    const [name, , , , effect] = world.buildings[b.kind],
      cost = world.upgradeCost(b);
    set(
      "facility",
      `<div class="detail"><strong>${name} Lv.${b.level}</strong>${effect}
  ${b.remaining ? `<p>${b.upgrading ? "強化中" : "建設中"} · あと${Math.ceil(b.remaining)}秒</p>` : b.level === 3 ? "<p>最大レベル</p>" : s.stage < 5 ? "<p>ST5から強化できます。</p>" : `<p>${costText(cost)} · ${world.buildings[b.kind][3] + b.level * 4}秒</p><button data-do="upgrade" >レベルアップ</button>`}</div>`,
    );
  } else if (placing) {
    const [name, st, cost, time, effect] = world.buildings[placing];
    set(
      "facility",
      `<div class="detail"><strong>${name}</strong><p>${effect} · ST${st} · ${Math.max(2, time - s.discount)}秒</p><p>${costText(cost)}</p><button data-do="cancel-place">配置をやめる</button></div>`,
    );
  } else set("facility", "");
  const waiting = Math.ceil(s.cooldown);
  const ready = data.learning.active && !data.learning.active.result;
  $("gather-status").textContent = waiting ? "次の調達まであと " + waiting + " 秒" + (paused ? "（一時停止中）" : "") : "調達できます";
  $("gather-study").hidden = !(waiting && ready);
  for (const button of $("gather").querySelectorAll("button"))
    button.disabled = waiting > 0 || s.resources[Number(button.dataset.index)] >= m.storage;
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
set("guide-reference", guideReference.map(([name, text]) => `<dt>${safe(name)}</dt><dd>${safe(text)}</dd>`).join(""));
function changeTab(next) {
  tab = next;
  placing = order = null;
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
}
function startGame(newGame = false) {
  if (newGame) {
    const updated = save.fresh();
    try { save.persist(updated, localStorage); }
    catch { toast("新しいゲームを保存できませんでした。以前のデータは残しています。"); return; }
    data = updated;
    loadError = "";
    dirty = false;
  }
  if ($("dialog").open) $("dialog").close();
  modal = null;
  onTitle = false;
  paused = false;
  placing = selected = order = null;
  operation = null;
  changeTab("build");
  render();
  map.home();
  previous = performance.now();
  if (newGame) open("help");
  window.scrollTo(0,0);
}
function returnTitle() {
  if (!commit()) return;
  onTitle = true;
  paused = false;
  placing = selected = order = null;
  operation = null;
  render();
  window.scrollTo(0,0);
  $("title-continue").focus();
}
function open(mode) {
  modal = mode;
  $("guidance").hidden = mode === "request";
  if (mode === "help")
    ui.dialog(
      "開拓の始め方",
      '<ol><li>建設で民家・畑・木こり小屋を選び、地図の草原に置きます。</li><li>資源が足りないときは、地図の下の「手動で集める」を10秒に1回使えます。依頼に正解すると待ち時間を最大5秒短縮できます。</li><li>目標を達成すると次のステージへ進めます。届いた依頼は好きなときに読めます。</li></ol><p>地図はドラッグで移動し、ピンチ・ホイール・＋／−で拡大縮小できます。キーボードは矢印とEnterで建設場所を選べます。</p><p><button class="primary" data-do="close">開拓を始める</button></p>',
      "スキップ",
    );
  if (mode === "request") ui.questionDialog(data);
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
      placing = selected = order = null;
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
        ui.dialog("はじめから遊ぶ", '<p>今の王国と学習記録を消去して新しく始めます。残したい場合は設定からJSONを書き出してください。</p><div class="inline"><button data-do="confirm-new-game">新しく始める</button><button data-do="close">キャンセル</button></div>');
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
      if (attempt("advance", {}, () => world.advance(s), () => s.ended
            ? "王国が繁栄しました！ 自由に開拓できます。"
            : "ST" + s.stage + " " + world.stages[s.stage - 1] + "へ！")) {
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
    case "confirm-new-game":
      startGame(true);
      break;
    case "guide": {
      const value = button.dataset.value;
      const kind = button.dataset.guide;
      let focus = null;
      if (kind === "build" && Object.hasOwn(world.buildings, value) && s.stage >= world.buildings[value][1]) {
        changeTab("build");
        placing = value;
        selected = null;
        focus = $("map");
      } else if (kind === "upgrade") {
        const [x,y] = value.split(",").map(Number);
        changeTab("build");
        selected = {x,y};
        focus = $("facility");
      } else if (kind === "tab") {
        changeTab(value);
        focus = $("actions");
      } else if (kind === "gather") {
        focus = $("gather").querySelector('[data-index="' + Number(value) + '"]');
      } else if (kind === "deliver") {
        focus = $("deliver");
      } else if (kind === "goals") {
        focus = $("advance");
      }
      render();
      if (kind === "tab") focus = $("actions").querySelector("button") || $("actions");
      if (kind === "upgrade") focus = $("facility").querySelector("button") || $("facility");
      if (focus) {
        focus.scrollIntoView({block:"nearest"});
        focus.focus({preventScroll:true});
      }
      break;
    }
    case "place":
      placing = placing === k ? null : k;
      selected = null;
      order = null;
      render();
      if (placing) $("map").focus({ preventScroll: true });
      break;
    case "cancel-place":
      placing = null;
      render();
      break;
    case "gather":
      if (attempt("gather", {i}, () => world.gather(s, i), world.goods[i] + "を集めました。")) commit();
      break;
    case "deliver":
      attempt("deliver", {}, () => world.deliver(s), amount => `開拓事業へ${amount}納入しました。`);
      break;
    case "trade": {
      const buy = button.dataset.buy === "true", toOrder = button.dataset.order === "true";
      attempt("trade", {i,buy,toOrder}, () => world.trade(s,i,buy,toOrder), "交易が成立しました。");
      break;
    }
    case "train":
      attempt("train", {type:k}, () => world.train(s,k), k + "の訓練を始めました。");
      break;
    case "command":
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
      const b = s.buildings.find((b) => b.x === selected?.x && b.y === selected?.y);
      attempt("upgrade", {b}, () => world.upgrade(s,b), "施設の強化を始めました。");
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
        if (s.cooldown < before) toast("正解！ 手動調達の待ち時間が短くなりました。");
        if (["first", "assisted"].includes(result))
          sound(data.settings.sfx, "reward");
      }
      break;
    }
    case "suggest":
      close();
      changeTab("build");
      placing = k;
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
        placing = selected = order = null;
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
    if (!paused && !modal) {
      const s = data.world;
      const wins = s.wins;
      world.tick(s, dt);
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
