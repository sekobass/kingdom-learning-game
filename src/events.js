const clampMood = (s, delta) =>
  (s.happy = Math.max(0, Math.min(100, s.happy + delta)));
const types = [
  "harvest",
  "drought",
  "merchant",
  "migration",
  "repair",
  "festival",
];
const random = (s) =>
  (s.eventSeed = (Math.imul(s.eventSeed, 1664525) + 1013904223) >>> 0) /
  2 ** 32;
export function tickEvents(s, dt) {
  s.cropTimer = Math.max(0, s.cropTimer - dt);
  if (!s.cropTimer) s.cropFactor = 1;
  s.merchantTimer = Math.max(0, s.merchantTimer - dt);
  if (s.activeEvent || s.seconds < s.nextEvent) return;
  const eligible = types.filter(
    (kind) =>
      (kind !== "merchant" || s.stage >= 4) &&
      (kind !== "drought" || (s.stage >= 3 && !s.cropTimer)) &&
      (kind !== "festival" || s.stage >= 4),
  );
  const kind = eligible[Math.floor(random(s) * eligible.length)];
  s.activeEvent = { id: `event-${++s.eventSerial}`, kind };
}
export function eventDescription(s) {
  const kind = s.activeEvent?.kind;
  switch (kind) {
    case "harvest":
      return [
        "豊作",
        "天候に恵まれ、収穫を増やせる見込みです。",
        ["収穫する", [0, 0, 0, 0], "45秒間、食料生産が1.5倍になります。"],
      ];
    case "drought":
      return [
        "不作の予報",
        "畑に雨が少なく、次の収穫が心配です。",
        ["水路を補修する", [8, 4, 0, 0], "食料生産の低下を防ぎます。"],
        "45秒間、食料生産が25%減ります。",
      ];
    case "merchant":
      return [
        "旅の商人",
        "街道が開き、市場に旅の商人が来ました。",
        ["商人を迎える", [0, 0, 0, 0], "60秒間、購入と売却が有利になります。"],
      ];
    case "migration":
      return [
        "移住希望の家族",
        "街道を通って、新しく暮らしたい家族が到着しました。",
        [
          "2人を迎える",
          [0, 0, 8, 0],
          "住宅に2人分の空きがあれば人口が2人増えます。",
        ],
      ];
    case "repair":
      return [
        "道路の補修",
        "雨で道路の一部が傷み、住民が修理を頼んでいます。",
        ["補修する", [8, 4, 0, 0], "満足度が2ポイント上がります。"],
        "満足度が1ポイント下がります。",
      ];
    case "festival":
      return [
        "村のお祭り",
        "住民から、広場でお祭りを開きたいと相談がありました。",
        ["お祭りを開く", [0, 0, 12, 8], "満足度が3ポイント上がります。"],
      ];
    default:
      return null;
  }
}
export function resolveEvent(s, accept, ledger, capacity) {
  const event = s.activeEvent,
    description = eventDescription(s);
  if (!event || !description || s.happy < 50)
    return "今は対応できるイベントがありません。";
  if (ledger.includes(event.id)) {
    s.activeEvent = null;
    s.nextEvent = s.seconds + 140;
    return null;
  }
  const cost = description[2][1];
  if (accept) {
    const shortages = cost.flatMap((amount, i) =>
      amount > s.resources[i]
        ? [
            ["木材", "石材", "食料", "金貨"][i] +
              `があと${amount - s.resources[i]}必要です。`,
          ]
        : [],
    );
    if (event.kind === "migration" && s.pop + 2 > capacity)
      shortages.push("住宅に2人分の空きが必要です。");
    if (shortages.length) return shortages.join(" ");
    cost.forEach((amount, i) => (s.resources[i] -= amount));
    switch (event.kind) {
      case "harvest":
        s.cropTimer = 45;
        s.cropFactor = 1.5;
        break;
      case "merchant":
        s.merchantTimer = 60;
        break;
      case "migration":
        s.pop += 2;
        s.peakPop = Math.max(s.peakPop, s.pop);
        break;
      case "repair":
        clampMood(s, 2);
        break;
      case "festival":
        clampMood(s, 3);
        break;
    }
  } else if (event.kind === "drought") {
    s.cropTimer = 45;
    s.cropFactor = 0.75;
  } else if (event.kind === "repair") {
    clampMood(s, -1);
    if (s.happy < 50)
      s.collapseReasons = [
        {
          label: "道路の補修を見送り、満足度が1ポイント低下しました",
          kind: "repair",
          value: -1,
        },
      ];
  }
  ledger.push(event.id);
  s.activeEvent = null;
  s.nextEvent = s.seconds + 130 + Math.floor(random(s) * 50);
  return null;
}
