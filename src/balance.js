export const baseProduction = {
  wood: 3,
  stone: 2,
  farm: 4,
  bakery: 6,
  market: 3,
};
export const productionResource = {
  wood: 0,
  stone: 1,
  farm: 2,
  bakery: 2,
  market: 3,
};
export const serviceRules = {
  well: { stage: 2, people: 10, benefit: 5, shortage: 9 },
  school: { stage: 5, people: 15, benefit: 5, shortage: 8 },
  hospital: { stage: 9, people: 24, benefit: 5, shortage: 8 },
};
export const limits = {
  house: [2, 6, 11, 17, 20, 23, 25, 28, 32, 36],
  farm: [2, 4, 6, 10, 11, 12, 13, 14, 15, 16],
  wood: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  stone: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  bakery: [0, 0, 3, 4, 5, 6, 7, 8, 9, 10],
  market: [0, 0, 0, 4, 5, 6, 7, 8, 9, 10],
  well: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  store: [0, 0, 2, 3, 3, 4, 4, 5, 5, 6],
  school: [0, 0, 0, 0, 3, 4, 5, 6, 7, 8],
  decor: [0, 0, 0, 0, 3, 4, 4, 5, 5, 6],
  castle: [0, 0, 0, 0, 0, 1, 1, 2, 2, 3],
  barracks: [0, 0, 0, 0, 0, 2, 3, 3, 4, 5],
  wall: [0, 0, 0, 0, 0, 0, 5, 6, 7, 8],
  tower: [0, 0, 0, 0, 0, 0, 2, 3, 4, 5],
  smith: [0, 0, 0, 0, 0, 0, 0, 2, 3, 4],
  hospital: [0, 0, 0, 0, 0, 0, 0, 0, 4, 5],
};
export const limitFor = (s, kind) =>
  s.ended ? limits[kind][9] + 24 : Math.ceil(limits[kind][s.stage - 1] * 1.25);
export const stagePopulation = [8, 16, 23, 30, 36, 43, 49, 56, 63, 70];
export const collectTargets = [
  null,
  [0, 330],
  [2, 1240],
  [3, 1100],
  [0, 1575],
  [2, 2100],
  [1, 2550],
  [3, 2200],
  [2, 3450],
  [2, 4400],
];
export const goldMaintenance = (s, level) => ({
  army: s.stage >= 6 ? Math.ceil(s.army.length / 3) : 0,
  advanced:
    s.stage >= 8
      ? Math.ceil(
          (level(s, "castle") + level(s, "smith") + level(s, "hospital")) / 2,
        )
      : 0,
});
export const collapse = (s) => s.happy < 50;
export function moodName(happy) {
  if (happy < 50) return "王国崩壊";
  if (happy < 55) return "危機";
  if (happy < 65) return "警戒";
  if (happy < 75) return "不満";
  if (happy < 90) return "安定";
  return "非常に満足";
}

// Costs per five seconds are aggregated before rounding. All completed facility
// levels contribute, including the existing level while an upgrade is underway.
export function townMaintenance(s, level) {
  const l = k => level(s,k);
  const total = Object.keys(limits).reduce((n,k)=>n+l(k),0);
  const extra = Math.max(0,total - (12 + s.stage * 8));
  const roads = Math.floor(extra * extra / 160);
  // Every completed house requires one wood per five seconds, even at ST1.
  // Its upkeep continues during an upgrade; an unfinished new house is exempt.
  const housingWood = s.buildings.filter(b=>b.kind==="house"&&(!b.remaining||b.upgrading)).length;
  const woodUnits = l("stone")+l("store")+l("market")+l("school")+l("hospital")+2*l("castle")+l("bakery")+l("tower");
  const wood = housingWood + (s.stage === 1 ? 0 : (s.stage === 2 ? Math.floor(woodUnits/8) : Math.ceil(woodUnits/4)) + roads);
  const stoneUnits = l("well")+l("store")+l("wall")+l("hospital")+2*l("castle");
  const stone = s.stage === 1 ? 0 : (s.stage === 2 ? Math.floor(stoneUnits/6) : Math.ceil(stoneUnits/6))+Math.floor(roads/2);
  const gold = s.stage >= 4 ? Math.ceil((l("wood")+l("stone")+2*l("bakery")+l("store")+2*l("school")+3*l("hospital")+2*l("castle")+l("smith")+l("well"))/6)+roads : 0;
  return {wood,stone,gold,roads,total,housingWood};
}
