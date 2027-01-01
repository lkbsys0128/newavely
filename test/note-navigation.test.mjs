import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

// Exercise the editor's real blur and document handlers with a manually completed save.
function editor(answer = "") {
  const events = {}, writes = [], visits = [];
  const listeners = { addEventListener: (name, fn) => { events[name] = fn; } };
  const location = { origin: "https://app.invalid", assign: url => visits.push(url) };
  class Element {
    closest() { return { origin: location.origin, href: "/space/notes?kind=sermon" }; }
  }
  const { NoteEditor } = appModuleLoader({
    globals: { document: listeners, window: listeners, location, Element },
    read(file) {
      return readFileSync(file, "utf8") + (file.endsWith("notes.tsx") ? "\nexport { NoteEditor };" : "");
    },
    mocks: {
      react: {
        useState: initial => [typeof initial === "function" ? initial() : initial, () => {}],
        useEffect: fn => fn(), useRef: current => ({ current }), useCallback: fn => fn,
      },
      "../pwa-update": { usePwaUpdateBlocker() {} },
      "../language-provider": { useLanguage: () => ({ t: key => key }) },
      "../collection-heading": {}, "./history-month-picker": {}, "./group-prayers": {},
      "./common": {
        errorKey: () => "mxFailure",
        invoke(_actor, op, payload) {
          const request = Promise.withResolvers();
          writes.push({ op, payload, ...request });
          return request.promise;
        },
      },
    },
  })("src/components/member-space/notes.tsx");
  const view = NoteEditor({
    actor: { account: "a", member: "m" }, active: true,
    note: { body: "", edition: "e", revision: answer ? "saved" : null, applications: [{ question: "Q", answer }] },
  });
  function textarea(node) {
    if (Array.isArray(node)) return node.map(textarea).find(Boolean);
    if (node?.type === "textarea") return node.props;
    if (node?.props) return textarea(node.props.children);
  }
  const field = textarea(view);
  return {
    writes, visits, blur: field.onBlur, change: value => field.onChange({ target: { value } }),
    blocked(event = "click") {
      let prevented = false;
      events[event]({ target: new Element(), preventDefault() { prevented = true; }, stopPropagation() {} });
      return prevented;
    },
  };
}

test("clearing a new answer or entering only whitespace releases navigation without a write", () => {
  const note = editor();
  note.change("first answer");
  for (const blank of ["", "  \n "]) {
    note.change(blank);
    note.blur();
    assert.equal(note.blocked(), false);
    assert.equal(note.blocked("beforeunload"), false);
  }
  assert.equal(note.writes.length, 0);
});

test("emptying a saved answer requires explicit deletion", async () => {
  const note = editor("stored");
  note.change("");
  note.blur();
  assert.equal(note.blocked(), true);
  await tick();
  assert.equal(note.blocked("beforeunload"), true);
  assert.equal(note.writes.length, 0);
  assert.deepEqual(note.visits, []);
});

test("an archive click waits for the blur save and all queued edits without duplicate writes or redirects", async () => {
  const note = editor();
  note.change("first");
  note.blur();
  assert.equal(note.blocked(), true);
  assert.equal(note.blocked(), true);
  note.change("updated");
  await tick();
  assert.equal(note.writes.length, 1);
  assert.equal(note.writes[0].op, "save");
  note.writes[0].resolve({ revision: "r1" });
  await tick();
  assert.deepEqual(note.visits, []);
  assert.equal(note.writes.length, 2);
  assert.equal(note.writes[1].payload.revision, "r1");
  assert.equal(note.writes[1].payload.applications[0].answer, "updated");
  note.writes[1].resolve({ revision: "r2" });
  await tick();
  assert.deepEqual(note.visits, ["/space/notes?kind=sermon"]);
  assert.equal(note.blocked("beforeunload"), false);
});

test("failed blur save keeps the draft open and blocks navigation", async () => {
  const note = editor();
  note.change("unsaved");
  note.blur();
  assert.equal(note.blocked(), true);
  note.writes[0].reject(new Error("offline"));
  await tick();
  assert.deepEqual(note.visits, []);
  assert.equal(note.blocked("beforeunload"), true);
  assert.equal(note.writes.length, 1);
});
