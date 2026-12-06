import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { readFileSync } from "node:fs";
const { reflectionParts } = loadTsModule("../src/lib/bulletin-reflection.ts");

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
  assert.match(seasonal, /\.christmas-foreground\s*\{\s*z-index:\s*1;/);
  assert.ok(!/\.blank\[aria-pressed[^}]*z-index/.test(css));
});
