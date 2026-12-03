import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../src/world.js";
import * as l from "../src/learning.js";
import { fresh, decode } from "../src/save.js";

test("all manual gathering shares a thirty second cooldown, including after reload", () => {
  const d=fresh();
  assert.ok(w.gather(d.world,0));
  assert.equal(d.world.cooldown,30);
  for(let i=0;i<4;i++) assert.equal(w.gather(d.world,i),false);
  const restored=decode(JSON.stringify(d));
  assert.equal(restored.world.cooldown,30);
  w.tick(restored.world,29);
  assert.equal(w.gather(restored.world,1),false);
  w.tick(restored.world,1);
  assert.ok(w.gather(restored.world,1));
});
test("correct new request shortens current cooldown once, never below zero", () => {
  const d=fresh();
  d.world.seconds=60;
  const q=l.offer(d,()=>0);
  assert.ok(w.gather(d.world,0));
  assert.equal(l.answer(d,q.answer),"first");
  assert.equal(d.world.cooldown,15);
  assert.equal(l.answer(d,q.answer),null);
  assert.equal(d.world.cooldown,15);
  assert.equal(w.gather(d.world,1),false);
  w.tick(d.world,15);
  assert.ok(w.gather(d.world,1));
  const e=fresh(); e.world.seconds=60;
  const other=l.offer(e,()=>0);
  e.world.cooldown=2;
  l.hint(e);
  assert.equal(l.answer(e,other.answer),"assisted");
  assert.equal(e.world.cooldown,0);
});
test("incorrect answers and already rewarded questions do not shorten cooldown",()=>{
  const d=fresh(); d.world.seconds=60; const q=l.offer(d,()=>0);
  d.world.cooldown=30;
  const wrong=(q.answer+1)%q.options.length;
  l.answer(d,wrong); l.answer(d,wrong); l.answer(d,wrong);
  assert.equal(d.world.cooldown,30);
  const e=fresh(); e.world.seconds=60; const old=l.offer(e,()=>0);
  e.claimed.push(old.id); e.completed.push(old.id); e.world.cooldown=30;
  l.answer(e,old.answer);
  assert.equal(e.world.cooldown,30);
});
test("full storage does not waste gathering cooldown and trade reports actual capacity",()=>{
  const s=w.createWorld(); s.stage=4;
  s.resources=[120,120,120,120];
  assert.equal(w.gather(s,1),false);
  assert.equal(s.cooldown,0);
  s.buildings.push({kind:"market",x:13,y:9,level:1,remaining:0,upgrading:false});
  const errors=w.checkAction(s,"trade",{i:1,buy:true});
  assert.ok(errors.some(e=>e.text.includes("石材の保有量は120個、保管上限は120個")&&e.text.includes("8個分")));
});
