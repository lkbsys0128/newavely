import test from "node:test";
import assert from "node:assert/strict";
import { applicationQuestions, reconcileApplications } from "../src/lib/sermon-applications.ts";

test("match bilingual prompts, not wrapped lines or stale translations", () => {
  assert.deepEqual(applicationQuestions("1. 하나\n두 줄\n\n2) 둘", "Q1. One\nQ2: Two"), [
    { question: "하나 두 줄", en: "One", answer: "" }, { question: "둘", en: "Two", answer: "" },
  ]);
  assert.equal(applicationQuestions("하나\n둘", "One")[0].en, undefined);
  assert.deepEqual(applicationQuestions(" "), []);
});

test("changed or reordered bulletin prompts never inherit a different answer", () => {
  const saved = applicationQuestions("1. A\n2. B\n3. C");
  saved[0].answer = "a";
  saved[1].answer = "b";
  assert.deepEqual(reconcileApplications(applicationQuestions("B\nD"), saved), [
    saved[1], { question: "D", answer: "" }, saved[0],
  ]);
  assert.deepEqual(reconcileApplications(undefined, saved), saved);
});
