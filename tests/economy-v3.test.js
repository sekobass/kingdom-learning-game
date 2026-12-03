import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../src/world.js";
import { fresh, decode } from "../src/save.js";
import { advice } from "../src/guidance.js";
import { simulate } from "./simulation.js";
import * as learn from "../src/learning.js";

const finished=(kind,x=13,y=9,level=1)=>({kind,x,y,level,remaining:0,upgrading:false});
const run=(s,seconds)=>{for(let n=0;n<seconds*4;n++)w.tick(s,.25)};

test("additional houses cost more and future full occupancy creates food shortage",()=>{
  const s=w.createWorld();
  s.buildings=[finished("house"),finished("farm",14),finished("wood",15)];
  s.pop=8;
  const current=w.buildCost(s,"house")[0];
  assert.ok(current>w.buildings.house[2][0]);
  const f=w.buildingForecast(s,"house");
  assert.equal(f.futurePop,14);
  assert.equal(f.futureFood,-1);
  s.buildings.push(finished("house",16),finished("house",17));
  assert.ok(w.buildCost(s,"house")[0]>current);
  s.pop=14;
  s.resources[2]=30;
  const before=s.resources[2];
  run(s,20);
  assert.ok(s.resources[2]<before);
  assert.ok(w.metrics(s).upkeep>w.metrics(s).production[2]);
});

test("overbuilding drains wood and gold even if every facility is available",()=>{
  const s=w.createWorld();
  s.stage=10;
  s.pop=70;
  s.buildings=Object.keys(w.buildings).flatMap(k=>Array.from({length:w.buildingCount(s,k).limit},(_,i)=>finished(k,i,0)));
  s.resources=[200,200,200,200];
  s.raidIn=10000;
  const m=w.metrics(s);
  assert.ok(m.town.roads>0);
  assert.ok(m.consumption[0]>m.production[0]);
  assert.ok(m.consumption[3]>m.production[3]);
  const initial=s.happy;
  run(s,20);
  assert.ok(s.resources[0]<200);
  assert.ok(s.resources[3]<200);
  assert.ok(s.happy<initial);
  const b=s.buildings.find(b=>b.kind==="store");
  const forecast=w.buildingForecast(s,b.kind,b,true);
  assert.ok(forecast.delta[0]>0);
  assert.ok(w.demolish(s,b));
  assert.ok(!s.buildings.includes(b));
});

test("demolition is deliberate and housing reduction causes gradual relocation",()=>{
  const s=w.createWorld();
  s.buildings=[finished("house"),finished("house",14),finished("farm",15),finished("wood",16)];
  s.pop=12;s.resources=[100,100,100,100];
  const b=s.buildings[0];
  assert.ok(w.demolish(s,b));
  assert.equal(s.pop,12);
  run(s,5);
  assert.equal(s.pop,11);
  assert.equal(w.metrics(s).cap,9);
});

test("bulk delivery leaves real reserves and never exceeds remaining target",()=>{
  const s=w.createWorld();s.stage=3;
  s.buildings=[finished("store"),finished("farm",14)];
  s.resources=[100,100,220,100];
  const keep=w.deliveryReserve(s,2);
  const expected=220-keep;
  assert.equal(w.deliveryAmount(s),expected);
  assert.ok(expected>60);
  assert.equal(w.deliver(s),expected);
  assert.equal(s.resources[2],keep);
  assert.equal(w.deliver(s),0);
  s.delivery=w.publicOrder(s).target-10;
  assert.equal(w.deliver(s,"all"),10);
  assert.equal(w.deliver(s,"all"),0);
});

test("old version-three worlds keep buildings and resources and receive a grace period",()=>{
  const d=fresh();
  d.world.buildings=[finished("farm")];
  d.world.resources=[44,21,50,12];
  delete d.world.economyGrace;
  delete d.checkpoint.economyGrace;
  const restored=decode(JSON.stringify(d));
  assert.deepEqual(restored.world.buildings,d.world.buildings);
  assert.deepEqual(restored.world.resources,d.world.resources);
  assert.equal(restored.world.economyGrace,180);
  assert.equal(restored.checkpoint.economyGrace,180);
  assert.equal(restored.migrationNotice,true);
});

test("indiscriminate max-building is materially worse than planned economy",()=>{
  const planned=simulate({study:true});
  const maximal=simulate({style:"max"});
  assert.ok(planned.s.ended);
  assert.ok(!maximal.s.ended);
  assert.ok(maximal.lowest<planned.lowest);
  assert.ok(maximal.s.resources[0]<40 || maximal.s.resources[3]<40);
});

test("each completed house consumes one wood per five seconds from ST1",()=>{
  const s=w.createWorld();
  s.buildings=[finished("house"),finished("house",14),finished("farm",15),finished("wood",16)];
  s.pop=6;
  s.resources=[2,20,40,14];
  assert.equal(w.metrics(s).consumption[0],2);
  assert.equal(w.metrics(s).consumption[1],0);
  run(s,5);
  assert.equal(s.resources[0],3);
  run(s,5);
  assert.equal(s.resources[0],4);
  const third={...finished("house",17),remaining:5};
  s.buildings.push(third);
  assert.equal(w.metrics(s).consumption[0],2);
  run(s,5);
  assert.equal(w.metrics(s).consumption[0],3);
  const before=s.resources[0];
  run(s,5);
  assert.equal(s.resources[0],before);
  s.stage=5;
  third.level=2;
  assert.equal(w.metrics(s).town.housingWood,3);
  assert.ok(w.demolish(s,third));
  assert.equal(w.metrics(s).town.housingWood,2);
  s.boost=30;
  assert.equal(w.productionNow(s)[0],6);
  assert.equal(w.metrics(s).town.housingWood,2);
});

test("wood at zero for 60 consecutive seconds destroys oldest completed house only",()=>{
  const s=w.createWorld();
  const old=finished("house",13), next=finished("house",14), newest=finished("house",15);
  s.buildings=[old,next,newest,finished("farm",16,9,3)];
  s.pop=16;s.resources=[0,100,120,100];
  s.nextEvent=1e6;
  run(s,59);
  assert.equal(s.resources[0],0);
  assert.equal(s.housesLostToWood,0);
  assert.equal(w.woodCollapseRemaining(s),1);
  run(s,1);
  assert.equal(s.housesLostToWood,1);
  assert.deepEqual(s.buildings.filter(b=>b.kind==="house"),[next,newest]);
  assert.equal(w.woodCollapseRemaining(s),60);
  run(s,60);
  assert.equal(s.housesLostToWood,2);
  assert.ok(!s.buildings.includes(next));
  assert.ok(s.resources[0]>=0);
});
test("any replenishment resets countdown, saves preserve progress and old saves start clean",()=>{
  const d=fresh(),s=d.world;
  s.buildings=[finished("house",13),finished("farm",14,9,3)];
  s.resources=[0,100,120,100];s.nextEvent=1e6;
  run(s,40);
  assert.equal(s.woodZeroSeconds,40);
  const restored=decode(JSON.stringify(d));
  assert.equal(restored.world.woodZeroSeconds,40);
  assert.ok(w.gather(restored.world,0));
  assert.equal(restored.world.woodZeroSeconds,0);
  w.add(restored.world,0,-100);
  assert.equal(restored.world.resources[0],0);
  run(restored.world,59);
  assert.equal(restored.world.housesLostToWood,0);
  run(restored.world,1);
  assert.equal(restored.world.housesLostToWood,1);
  delete d.world.woodZeroSeconds;delete d.world.housesLostToWood;
  d.world.boost=135;
  const legacy=decode(JSON.stringify(d));
  assert.equal(legacy.world.woodZeroSeconds,0);
  assert.equal(legacy.world.boost,60);
});
test("first correct answer grants 60 seconds and assisted answer 42 seconds",()=>{
  for(const assisted of [false,true]){
    const d=fresh();d.world.seconds=60;
    const q=learn.offer(d,()=>0);
    if(assisted)learn.hint(d);
    assert.equal(learn.answer(d,q.answer),assisted?"assisted":"first");
    assert.equal(d.world.boost,assisted?42:60);
  }
});
