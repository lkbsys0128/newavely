import test from "node:test";
import assert from "node:assert/strict";
import { rankDesigns, nextDesign } from "./design-match.ts";
const rank=(label,templateNumber,text="주일 예배 후 모임 안내",recent=[])=>rankDesigns({label,templateNumber,text},recent);
test("dedicated art and weak matches never get arbitrary backgrounds",()=>{
  for(const title of ["예배 환영","Welcome to Newave","특별 공지","가나다"]) assert.deepEqual(rank(title,1),[]);
  assert.equal(rank("생일 축하",14)[0].page,39);
  assert.equal(rank("생일 축하",39)[0].page,14);
  assert.equal(rank("새가족 만찬",26)[0].page,49);
  assert.equal(rank("수요 기도회",41)[0].tone,"quiet");
  assert.equal(rank("뉴웨이브 MT",5)[0].page,40);
});
test("long copy, prior use, and sibling illustrations affect ranking",()=>{
  assert.deepEqual(rank("생일 축하",39,"가".repeat(120)),[]);
  assert.equal(rank("새가족 안내",43).some(x=>x.page===2),false);
  const first=rank("새가족 등록",8)[0];
  assert.equal(first.page,2);
  const next=rank("새가족 등록",8,"안내",[43]);
  assert.notEqual(next[0].page,2);
  assert.equal(next.find(x=>x.page===2).seen,true);
  assert.equal(nextDesign([first],[43],8),undefined);
  assert.equal(nextDesign([first],[3],43),undefined);
  assert.equal(nextDesign(rank("뉴웨이브 MT",5),[1,40,3],5),undefined);
});
