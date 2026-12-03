import { requestPools, questionFor } from "./live-questions.js";

export const firstRequest = 60;
export const defaultFrequency = 120;
export const frequencies = [0, 60, 120, 180, 240, 300];
import { collapse, add, shortenGatherCooldown, metrics } from "./world.js";
import { maxHintStage } from "./visual-hints.js";

export const settingsDefault = () => ({
  auto: true,
  fixed: 1,
  max: 10,
  frequency: defaultFrequency,
  pin: "",
  bgm: false,
  sfx: true,
});
export const newLearning = () => ({
  difficulty: 1,
  history: [],
  evaluated: [],
  shown: [],
  active: null,
  next: firstRequest,
  serial: 0,
  sinceLive: 0,
  days: {},
  guided: false,
});
export const difficulty = (d) =>
  Math.min(
    d.settings.max,
    d.settings.auto ? d.learning.difficulty : d.settings.fixed,
  );
export const day = () => new Date().toLocaleDateString("sv-SE");
export function daily(d) {
  const key = day();
  return (d.learning.days[key] ??= { seconds: 0, shown: 0 });
}
export function offer(d, rng = Math.random) {
  const l = d.learning;
  if (
    collapse(d.world) ||
    l.active ||
    !d.settings.frequency ||
    d.world.seconds < l.next
  )
    return null;
  const { authored, live } = requestPools(d);
  const isLive = l.sinceLive >= 2 || !authored.length;
  let q, entry;
  if (isLive) {
    do {
      l.serial++;
    } while (
      d.completed.includes(`live-${l.serial}`) ||
      l.shown.includes(`live-${l.serial}`) ||
      d.claimed.includes(`live-${l.serial}`)
    );
    const recent = new Set(
      l.history
        .filter((item) => item.snapshot)
        .slice(-4)
        .map((item) => JSON.stringify(item.snapshot)),
    );
    const candidates = live.filter(
      (state) => !recent.has(JSON.stringify(state)),
    );
    entry = {
      id: `live-${l.serial}`,
      snapshot: candidates[Math.floor(rng() * candidates.length)],
    };
    q = questionFor(entry);
    l.sinceLive = 0;
  } else {
    q = authored[Math.floor(rng() * authored.length)];
    entry = { id: q.id };
    l.sinceLive++;
  }
  l.shown.push(q.id);
  l.active = {
    ...entry,
    date: day(),
    seconds: 0,
    hints: 0,
    wrong: 0,
    deferred: 0,
    picks: [],
  };
  daily(d).shown++;
  return q;
}
export function setFrequency(d, value) {
  if (
    !frequencies.includes(value) &&
    !(value === 480 && d.settings.frequency === 480)
  )
    return;
  d.settings.frequency = value;
  if (!value || d.learning.active) return;
  d.learning.next = d.learning.shown.length
    ? d.world.seconds + value
    : Math.max(d.world.seconds, firstRequest);
}
export function hint(d) {
  const entry = d.learning.active;
  if (entry && !entry.result)
    entry.hints = Math.min(maxHintStage, entry.hints + 1);
}
export function defer(d) {
  const entry = d.learning.active;
  if (entry && !entry.result) entry.deferred++;
}
function evaluate(d, q) {
  const l = d.learning;
  if (!d.settings.auto) return;
  const pending = l.history
    .filter(
      (e) =>
        e.difficulty === q.difficulty &&
        e.firstSeen &&
        !l.evaluated.includes(e.id),
    )
    .slice(0, 10);
  if (pending.length !== 10) return;
  const score = pending.filter((e) => e.result === "first").length;
  l.evaluated.push(...pending.map((e) => e.id));
  const direction = score >= 8 ? 1 : score < 5 ? -1 : 0;
  l.difficulty = Math.max(
    1,
    Math.min(d.settings.max, q.difficulty + direction),
  );
  if (q.difficulty === 1) l.guided = score < 5;
}
export function answer(d, index) {
  const l = d.learning,
    entry = l.active;
  if (collapse(d.world) || !entry || entry.result) return null;
  const q = questionFor(entry);
  if (!Number.isInteger(index) || index < 0 || index >= q.options.length)
    return null;
  entry.picks.push(index);
  if (index !== q.answer) {
    entry.wrong++;
    if (entry.wrong < 3) return "retry";
  }
  entry.result =
    index === q.answer
      ? entry.wrong || entry.hints
        ? "assisted"
        : "first"
      : "explained";
  entry.difficulty = q.difficulty;
  entry.field = q.field;
  entry.firstSeen = !d.completed.includes(entry.id);
  if (entry.firstSeen) d.completed.push(entry.id);
  entry.reward = 0;
  if (
    entry.result !== "explained" &&
    entry.firstSeen &&
    !d.claimed.includes(q.id)
  ) {
    const ratio = entry.result === "first" ? 1 : 0.7;
    const r = q.reward;
    const amount = Math.floor(r.amount * ratio);
    const stock = d.world.resources,
      cap = metrics(d.world).storage;
    const best = stock.indexOf(Math.min(...stock));
    const resource =
      cap - stock[r.resource] < amount / 2 &&
      cap - stock[best] > cap - stock[r.resource]
        ? best
        : r.resource;
    const previous = stock[resource];
    add(d.world, resource, amount);
    entry.reward = stock[resource] - previous;
    entry.rewardResource = resource;
    d.world.discount = Math.max(
      d.world.discount,
      Math.floor(r.discount * ratio),
    );
    entry.bonus = Math.floor(r.boost * ratio);
    d.world.boost = Math.max(d.world.boost, entry.bonus);
    const happy = entry.result === "first" ? 2 : 1;
    const before = d.world.happy;
    d.world.happy = Math.min(100, d.world.happy + happy);
    entry.moodReward = d.world.happy - before;
    if (d.world.stage >= 4)
      d.world.merchantTimer = Math.max(d.world.merchantTimer, 25);
    d.world.stageCorrect = true;
    d.world.bonus = Math.max(d.world.bonus, 45);
    d.stageRewards.push({
      resource,
      amount: entry.reward,
      happy: entry.moodReward,
    });
    shortenGatherCooldown(d.world);
    d.claimed.push(q.id);
  }
  l.history.push({ ...entry, picks: [...entry.picks] });
  evaluate(d, q);
  return entry.result;
}
export function dismiss(d) {
  if (!d.learning.active?.result) return false;
  d.learning.active = null;
  d.learning.next =
    d.world.seconds + (d.settings.frequency || defaultFrequency);
  return true;
}
