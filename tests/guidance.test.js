import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../src/world.js";
import { advice, issueAdvice } from "../src/guidance.js";

const has = (errors, re) => errors.some(e => re.test(e.text));
test("construction reports terrain and all missing resources without spending", () => {
  const s = w.createWorld();
  s.stage = 2; s.resources = [3, 4, 20, 20];
  const errors = w.checkAction(s,"build",{kind:"well",x:3,y:0});
  assert.ok(has(errors,/川/));
  assert.deepEqual(errors.filter(e => e.resource !== undefined).map(e => [e.resource,e.needed,e.held,e.missing]), [[0,15,3,12],[1,12,4,8]]);
  assert.equal(w.build(s,"well",3,0),false);
  assert.deepEqual(s.resources,[3,4,20,20]);
  assert.equal(issueAdvice(s,errors).action.value,0);
  assert.ok(has(w.checkAction(s,"build",{kind:"castle",x:13,y:9}),/ST6/));
});
test("upgrade checks missing resources, locked stages, unfinished and max level", () => {
  const s=w.createWorld();
  assert.ok(w.build(s,"house",13,9));
  const b=s.buildings[0];
  assert.ok(has(w.checkAction(s,"upgrade",{b}),/ST5/));
  assert.ok(has(w.checkAction(s,"upgrade",{b}),/建設中/));
  s.stage=5; b.remaining=0; s.resources=[0,0,0,0];
  assert.ok(has(w.checkAction(s,"upgrade",{b}),/木材があと/));
  assert.ok(has(w.checkAction(s,"upgrade",{b}),/金貨があと/));
  b.level=3;
  assert.ok(has(w.checkAction(s,"upgrade",{b}),/最大レベル/));
  assert.equal(w.upgrade(s,b),false);
});
test("trade, training, delivery and stage failures are explicit", () => {
  const s=w.createWorld(); s.resources=[0,0,0,0];
  assert.ok(has(w.checkAction(s,"trade",{i:0,buy:true}),/市場/));
  assert.ok(has(w.checkAction(s,"trade",{i:0,buy:true}),/金貨/));
  assert.ok(has(w.checkAction(s,"train",{type:"歩兵"}),/兵舎/));
  assert.ok(has(w.checkAction(s,"train",{type:"歩兵"}),/食料/));
  assert.ok(has(w.checkAction(s,"train",{type:"歩兵"}),/金貨/));
  assert.ok(has(w.checkAction(s,"deliver"),/納入目標/));
  s.stage=2;
  assert.ok(has(w.checkAction(s,"deliver"),/木材/));
  assert.ok(has(w.checkAction(s,"advance"),/人口/));
  assert.ok(has(w.checkAction(s,"advance"),/井戸/));
  s.stage=4; s.resources=[120,0,0,10];
  s.buildings.push({kind:"market",x:13,y:9,level:1,remaining:0});
  assert.ok(has(w.checkAction(s,"trade",{i:0,buy:true}),/保管場所/));
  assert.equal(w.trade(s,0,true),false);
});
test("advice is state-based and actions do not change the world", () => {
  const s=w.createWorld(), before=JSON.stringify(s);
  const notes=advice(s);
  assert.equal(JSON.stringify(s),before);
  assert.ok(notes.length <= 3);
  assert.match(notes[0].text,/食料/);
  assert.equal(notes[0].action.value,"farm");
  s.resources[0]=0;
  assert.match(advice(s)[0].text,/木材があと18/);
  assert.equal(advice(s)[0].action.kind,"gather");
  s.resources[0]=80;
  assert.ok(w.build(s,"farm",13,9));
  assert.match(advice(s)[0].text,/建設中/);
  s.buildings[0].remaining=0;
  assert.ok(advice(s).some(n=>n.text.includes("民家")));
  s.stage=6; s.warning=10;
  assert.match(advice(s)[0].text,/敵が近づいています/);
  assert.equal(advice(s)[0].action.value,"army");
});
test("all ten stages provide readable advice and no locked building action", () => {
  for(let stage=1;stage<=10;stage++) {
    const s=w.createWorld(); s.stage=stage;
    for(const item of advice(s)) {
      assert.ok(item.text.length > 0);
      if(item.action?.kind==="build") assert.ok(w.buildings[item.action.value][1]<=stage);
    }
  }
});
