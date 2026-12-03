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
  s.ended ? limits[kind][9] + 24 : limits[kind][s.stage - 1];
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
