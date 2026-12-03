import { buildings, createWorld, units, size, add } from "./world.js";
import { byId } from "./questions.js";
import { maxHintStage } from "./visual-hints.js";
import { liveId, questionFor } from "./live-questions.js";
import {
  newLearning,
  settingsDefault,
  frequencies,
  firstRequest,
} from "./learning.js";

export const key = "kingdom-learning-game-v1";
export const fresh = () => {
  const world = createWorld();
  world.eventSeed = Math.floor(Math.random() * 2 ** 32);
  return {
    version: 3,
    savedAt: null,
    world,
    learning: newLearning(),
    settings: settingsDefault(),
    claimed: [],
    completed: [],
    checkpoint: structuredClone(world),
    eventClaims: [],
    stageRewards: [],
    migrationNotice: false,
    runHistoryStart: 0,
  };
};
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const number = (x, min = 0, max = 1e12) =>
  Number.isFinite(x) && x >= min && x <= max;
const integer = (x, min, max) => Number.isInteger(x) && number(x, min, max);
const boolean = (x) => typeof x === "boolean";
const matches = (target, defaults) =>
  object(target) &&
  Object.entries(defaults).every(([k, v]) =>
    Array.isArray(v)
      ? Array.isArray(target[k])
      : typeof v === "number"
        ? number(target[k])
        : typeof v === "boolean"
          ? boolean(target[k])
          : typeof v === "string"
            ? typeof target[k] === "string"
            : true,
  );
const qid = (id) =>
  typeof id === "string" &&
  (Object.hasOwn(byId, id) ||
    (liveId.test(id) && Number.isSafeInteger(Number(id.slice(5)))));
function migrate(d) {
  if (!object(d.world) || !object(d.learning) || !object(d.settings))
    throw Error("セーブデータの内容を確認できません。");
  const { world, learning, settings } = d;
  return {
    ...d,
    version: 2,
    world: { ...world, shipped: 0, delivery: 0, startWins: world.wins },
    learning: { ...learning, serial: 0, sinceLive: 0 },
    // Eight minutes was available in version 1. Keep it for existing saves.
    settings,
  };
}
function entryValid(e, history = false) {
  const q = object(e) && qid(e.id) ? questionFor(e) : null;
  if (
    !q ||
    typeof e.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(e.date) ||
    !number(e.seconds) ||
    !integer(e.hints, 0, maxHintStage) ||
    !integer(e.wrong, 0, 3) ||
    !number(e.deferred) ||
    !Array.isArray(e.picks) ||
    !e.picks.every((i) => integer(i, 0, q.options.length - 1))
  )
    return false;
  return (
    (!history && !e.result) ||
    (["first", "assisted", "explained"].includes(e.result) &&
      e.difficulty === q.difficulty &&
      e.field === q.field &&
      boolean(e.firstSeen) &&
      number(e.reward) &&
      (e.bonus === undefined || number(e.bonus, 0, 3600)) &&
      (e.rewardResource === undefined || integer(e.rewardResource, 0, 3)) &&
      (e.moodReward === undefined || number(e.moodReward, 0, 2)))
  );
}
function validWorldData(w) {
  return (
    matches(w, { ...createWorld(), raidIn: 0, moodDelta: null }) &&
    integer(w.stage, 1, 10) &&
    integer(w.pop, 1, 10000) &&
    number(w.happy, 0, 100) &&
    number(w.woodZeroSeconds,0,60) &&
    integer(w.housesLostToWood,0,1e12) &&
    number(w.raidIn, -1) &&
    number(w.moodDelta, -2, 1) &&
    w.collapseReasons.every(
      (r) =>
        object(r) &&
        typeof r.label === "string" &&
        r.label.length <= 150 &&
        typeof r.kind === "string" &&
        number(r.value, -100, 0),
    ) &&
    [0.75, 1, 1.5].includes(w.cropFactor) &&
    (w.activeEvent === null ||
      (object(w.activeEvent) &&
        /^event-\d+$/.test(w.activeEvent.id) &&
        [
          "harvest",
          "drought",
          "merchant",
          "migration",
          "repair",
          "festival",
        ].includes(w.activeEvent.kind))) &&
    w.resources.length === 4 &&
    w.resources.every((n) => number(n)) &&
    w.buildings.every(
      (b) =>
        object(b) &&
        Object.hasOwn(buildings, b.kind) &&
        integer(b.x, 0, size(w).w - 1) &&
        integer(b.y, 0, size(w).h - 1) &&
        integer(b.level, 1, 3) &&
        number(b.remaining) &&
        boolean(b.upgrading),
    ) &&
    [w.army, w.enemies].every((a) =>
      a.every(
        (u) =>
          object(u) &&
          Object.hasOwn(units, u.type) &&
          number(u.x, -5) &&
          number(u.y, -5) &&
          number(u.hp) &&
          number(u.hit),
      ),
    ) &&
    w.training.every(
      (u) => object(u) && Object.hasOwn(units, u.type) && number(u.remaining),
    ) &&
    object(w.command) &&
    ["defend", "move", "attack", "retreat"].includes(w.command.mode) &&
    number(w.command.x) &&
    number(w.command.y)
  );
}
export function decode(raw) {
  let d = JSON.parse(raw);
  if (!object(d) || ![1, 2, 3].includes(d.version))
    throw Error("このバージョンのセーブには対応していません。");
  if (d.version === 1) d = migrate(d);
  if (d.version === 2 && object(d.world)) {
    const world = {
      ...createWorld(),
      ...d.world,
      peakPop: d.world.pop,
      serviceGrace: 180,
      economyGrace:180,
      happy: Math.max(70, d.world.happy),
      nextEvent: d.world.seconds + 180,
    };
    d = {
      ...d,
      version: 3,
      world,
      checkpoint: structuredClone(world),
      eventClaims: [],
      stageRewards: [],
      migrationNotice: true,
      runHistoryStart: 0,
    };
  }
  // Older version-three saves lack economyGrace; preserve the complete town.
  if (object(d.world) && d.world.economyGrace === undefined) {
    d.world.economyGrace = 180;
    d.world.serviceGrace = Math.max(d.world.serviceGrace || 0,180);
    if (object(d.checkpoint)) {
      d.checkpoint.economyGrace=180;
      d.checkpoint.serviceGrace=Math.max(d.checkpoint.serviceGrace || 0,180);
    }
    d.migrationNotice=true;
  }
  // Preserve existing towns and historical learning records. Old saves start
  // the new shortage countdown at zero, and active boosts cannot exceed 60s.
  for(const town of [d.world,d.checkpoint]) if(object(town)) {
    if(town.woodZeroSeconds===undefined) town.woodZeroSeconds=0;
    if(town.housesLostToWood===undefined) town.housesLostToWood=0;
    if(number(town.boost)) town.boost=Math.min(60,town.boost);
    if(Array.isArray(town.resources)&&town.resources[0]>0) town.woodZeroSeconds=0;
  }
  const { world: w, learning: l, settings: s } = d;
  const validWorld = validWorldData(w);
  const validLearning =
    matches(l, newLearning()) &&
    integer(l.difficulty, 1, 10) &&
    integer(l.serial, 0, Number.MAX_SAFE_INTEGER - 1) &&
    integer(l.sinceLive, 0, 2) &&
    [l.shown, l.evaluated].every((list) => list.every(qid)) &&
    l.history.every((e) => entryValid(e, true)) &&
    (l.active === null || entryValid(l.active)) &&
    object(l.days) &&
    Object.values(l.days).every(
      (r) => object(r) && number(r.seconds) && number(r.shown),
    );
  const validSettings =
    matches(s, settingsDefault()) &&
    integer(s.fixed, 1, 10) &&
    integer(s.max, 1, 10) &&
    [...frequencies, 480].includes(s.frequency) &&
    /^\d{0,8}$/.test(s.pin);
  if (
    !validWorld ||
    !validWorldData(d.checkpoint) ||
    !Array.isArray(d.eventClaims) ||
    !d.eventClaims.every(
      (id) => typeof id === "string" && /^event-\d+$/.test(id),
    ) ||
    !Array.isArray(d.stageRewards) ||
    !d.stageRewards.every(
      (r) =>
        object(r) &&
        integer(r.resource, 0, 3) &&
        number(r.amount) &&
        number(r.happy),
    ) ||
    !boolean(d.migrationNotice) ||
    !integer(d.runHistoryStart, 0, l?.history?.length ?? -1) ||
    !validLearning ||
    !validSettings ||
    !Array.isArray(d.claimed) ||
    !d.claimed.every(qid) ||
    !Array.isArray(d.completed) ||
    !d.completed.every(qid) ||
    !(
      d.savedAt === null ||
      (typeof d.savedAt === "string" && Number.isFinite(Date.parse(d.savedAt)))
    )
  )
    throw Error("セーブデータの内容を確認できません。");
  return d;
}
export function persist(d, storage) {
  const savedAt = new Date().toISOString();
  storage.setItem(key, JSON.stringify({ ...d, savedAt }));
  d.savedAt = savedAt;
}
export function importSave(current, raw, storage) {
  const d = decode(raw);
  d.claimed = [...new Set([...current.claimed, ...d.claimed])];
  d.completed = [...new Set([...current.completed, ...d.completed])];
  d.eventClaims = [...new Set([...current.eventClaims, ...d.eventClaims])];
  persist(d, storage);
  return d;
}
export function reset(d, mode) {
  if (mode === "all") return fresh();
  if (mode === "world")
    return {
      ...d,
      world: {
        ...createWorld(),
        eventSerial: d.world.eventSerial,
        eventSeed: d.world.eventSeed,
      },
      checkpoint: {
        ...createWorld(),
        eventSerial: d.world.eventSerial,
        eventSeed: d.world.eventSeed,
      },
      stageRewards: [],
      migrationNotice: false,
      runHistoryStart: d.learning.history.length,
      learning: { ...d.learning, active: null, next: firstRequest },
    };
  return {
    ...d,
    completed: [],
    runHistoryStart: 0,
    learning: {
      ...newLearning(),
      serial: d.learning.serial,
      next: d.world.seconds + firstRequest,
    },
  };
}
export function checkpoint(d) {
  d.checkpoint = structuredClone(d.world);
  d.stageRewards = [];
}
export function retryStage(d) {
  const world = structuredClone(d.checkpoint);
  const result = {
    ...d,
    world,
    learning: {
      ...d.learning,
      active: null,
      next: world.seconds + firstRequest,
    },
  };
  for (const r of d.stageRewards) {
    add(world, r.resource, r.amount);
    world.happy = Math.min(100, world.happy + r.happy);
  }
  world.stageCorrect = d.world.stageCorrect;
  if (world.activeEvent && result.eventClaims.includes(world.activeEvent.id))
    world.activeEvent = null;
  return result;
}
export function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((value) => '"' + String(value ?? "").replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n")
  );
}
