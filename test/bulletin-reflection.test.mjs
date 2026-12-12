import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { readFileSync } from "node:fs";
const { reflectionParts, reflectionParagraphs, validReflectionNotes } = loadTsModule("../src/lib/bulletin-reflection.ts");
const { emptyBulletinContent, newBulletinRow, validBulletinContent } = loadTsModule("../src/lib/bulletin-content.ts");

test("reflection notes follow their sentence rather than a mutable position", () => {
  const points = reflectionParagraphs("1. 첫 문장\n이어지는 문장\n\n2. 둘째 문장\n3. 셋째 문장");
  assert.deepEqual(Array.from(points), ["1. 첫 문장\n이어지는 문장", "2. 둘째 문장", "3. 셋째 문장"]);
  assert.deepEqual(Array.from(reflectionParagraphs(" \n\n ")), []);
  const component = readFileSync(new URL("../src/components/bulletin-reflection.tsx", import.meta.url), "utf8");
  assert.match(component, /item.text === paragraph/);
  assert.match(component, /<details/);
  assert.match(component, /<summary aria-label/);
  assert.match(component, /note \? <details/);
  assert.ok(!component.includes("open={true}"));
});

test("optional reflection notes validate without breaking existing bulletins", () => {
  const content = emptyBulletinContent();
  const row = { ...newBulletinRow("묵상하기"), body: "1. 묵상", reflectionNotes: [{ text: "1. 묵상", note: "해설" }] };
  content.sections[2].rows.push(row);
  assert.equal(validBulletinContent(content), true);
  for (const bad of [null, {}, [null], [{text: "", note: "해설"}], [{text: "1", note: 42}], [{text: "1", note: "a"}, {text: "1", note: "b"}], [{text: "1", note: "a".repeat(10001)}]]) {
    assert.equal(validReflectionNotes(bad), false);
    row.reflectionNotes = bad;
    assert.equal(validBulletinContent(content), false);
  }
  delete row.reflectionNotes;
  assert.equal(validBulletinContent(content), true);
});

test("reflection blanks preserve plain text and support straight and curly quotes", () => {
  const result = Array.from(reflectionParts("1. 빛은 ‘가장 외면받던 자리’를 찾아갑니다.\n2. '혼자 숨어 있던 벽'을 깨뜨립니다."));
  assert.deepEqual(result.filter(part => part.answer).map(part => part.text), ["가장 외면받던 자리", "혼자 숨어 있던 벽"]);
  assert.equal(result.map(part => part.text).join(""), "1. 빛은 가장 외면받던 자리를 찾아갑니다.\n2. 혼자 숨어 있던 벽을 깨뜨립니다.");
  assert.equal(reflectionParts("따옴표 없는 글")[0].answer, false);
  assert.equal(reflectionParts("‘끝나지 않은 글")[0].answer, false);
  assert.equal(reflectionParts("'<script>alert(1)</script>'")[0].text, "<script>alert(1)</script>");
  const component = readFileSync(new URL("../src/components/bulletin-reflection.tsx", import.meta.url), "utf8");
  assert.match(component, /aria-pressed/);
  assert.match(component, /visibility: revealed.has\(index\) \? "visible" : "hidden"/);
  assert.ok(!component.includes("dangerouslySetInnerHTML"));
});

test("reflection blanks remain below seasonal foreground in both reveal states", () => {
  const css = readFileSync(new URL("../src/components/bulletin-reflection.module.css", import.meta.url), "utf8");
  const seasonal = readFileSync(new URL("../src/app/christmas-theme.css", import.meta.url), "utf8");
  assert.match(css, /\.blank\s*\{\s*position:\s*relative;\s*z-index:\s*0;/);
  assert.match(seasonal, /\.christmas-foreground\s*\{\s*z-index:\s*2;/);
  assert.ok(!/\.blank\[aria-pressed[^}]*z-index/.test(css));
});
