import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

const require = createRequire(import.meta.url);
const helpers = loadTsModule("../src/lib/tab-transition.ts");

function fixture() {
  const refs = [];
  const animations = [];
  const changes = [];
  const listeners = new Set();
  let cursor = 0, effect, cleanup, dependencies, tree, clock = 0, selection = "";
  class Element {
    clientWidth = 200;
    scrollWidth = 200;
    overflowX = "visible";
    blocked = false;
    parentElement = null;
    closest(selector) { return selector === "[data-tab-transition]" ? this.scope : this.blocked ? this : null; }
    matches() { return this.blocked; }
  }
  const root = new Element();
  root.dataset = {};
  root.firstElementChild = { animate(frames, options) {
    const animation = { frames, options, cancelled: false, cancel() { this.cancelled = true; } };
    animations.push(animation);
    return animation;
  } };
  const target = new Element(); target.parentElement = root; target.scope = root;
  const media = { matches: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const document = { activeElement: null };
  const source = readFileSync(new URL("../src/components/tab-transition.tsx", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loadedModule = { exports: {} };
  vm.runInNewContext(compiled, {
    module: loadedModule, exports: loadedModule.exports, Element, document,
    window: { innerWidth: 390, matchMedia: () => media, getSelection: () => ({ toString: () => selection }) },
    performance: { now: () => clock }, getComputedStyle: node => ({ overflowX: node.overflowX }),
    require: name => name === "react" ? {
      useRef: value => refs[cursor++] ?? (refs[cursor - 1] = { current: value }),
      useLayoutEffect: (fn, deps) => { if (!dependencies || deps.some((value, i) => value !== dependencies[i])) { dependencies = deps; effect = fn; } },
    } : name === "@/lib/tab-transition" ? helpers : name.endsWith(".css") ? { default: {} } : require(name),
  });
  function render(active = "first", disabled = false) {
    cursor = 0;
    tree = loadedModule.exports.TabTransition({ active, ids: ["first", "middle", "last"], onChange: id => changes.push(id), disabled, children: "content" });
    tree.props.ref.current = root;
    if (effect) { cleanup?.(); cleanup = effect(); effect = undefined; }
    return tree;
  }
  function event(x, y, count = 1, ended = false) {
    const touch = { clientX: x, clientY: y, identifier: 1 };
    return { target, currentTarget: root, touches: ended ? [] : Array(count).fill(touch), changedTouches: [touch] };
  }
  render();
  return {
    render, root, target, media, animations, changes, document, listeners,
    start: (x = 250, y = 100, count = 1) => tree.props.onTouchStart(event(x, y, count)),
    move: (x, y, count = 1) => tree.props.onTouchMove(event(x, y, count)),
    end: (x = 120, y = 100) => { clock += 200; tree.props.onTouchEnd(event(x, y, 1, true)); },
    cancel: () => tree.props.onTouchCancel(),
    select: value => { selection = value; },
    cleanup: () => cleanup?.(),
  };
}

test("actual tab handlers accept a deliberate swipe and ignore vertical, cancelled and multi-touch gestures", () => {
  const f = fixture();
  f.start(); f.end(); assert.deepEqual(f.changes, ["middle"]);
  f.changes.length = 0;
  f.start(); f.move(245, 130); f.end();
  f.start(); f.cancel(); f.end();
  f.start(250, 100, 2); f.end();
  f.start(); f.move(220, 100, 2); f.end();
  assert.deepEqual(f.changes, []);
});

test("actual tab handlers protect fields, horizontal scrollers, nested tabs and browser edge navigation", () => {
  const f = fixture();
  f.target.blocked = true; f.start(); f.end(); f.target.blocked = false;
  f.target.scrollWidth = 400; f.target.overflowX = "auto"; f.start(); f.end(); f.target.scrollWidth = 200;
  const root = f.target.scope; f.target.scope = {}; f.start(); f.end(); f.target.scope = root;
  f.start(10); f.end(); f.start(380); f.end();
  f.document.activeElement = { matches: () => true }; f.start(); f.end(); f.document.activeElement = null;
  f.select("selected text"); f.start(); f.end();
  assert.deepEqual(f.changes, []);
});

test("pending states and changed active tabs cancel in-flight gestures", () => {
  const f = fixture();
  f.render("first", true); f.start(); f.end();
  f.render(); f.start(); f.render("middle"); f.end();
  assert.deepEqual(f.changes, []);
  f.cleanup();
});

test("actual transition skips initial render, uses direction, cleans up and honors reduced motion", () => {
  const f = fixture();
  assert.equal(f.animations.length, 0);
  f.render("middle");
  assert.equal(f.animations[0].frames[0].transform, "translateX(16px)");
  assert.equal(f.animations[0].options.duration, 180);
  assert.equal(f.root.dataset.animating, "true");
  f.render("first");
  assert.equal(f.animations[0].cancelled, true);
  assert.equal(f.animations[1].frames[0].transform, "translateX(-16px)");
  f.animations[1].onfinish();
  assert.equal(f.root.dataset.animating, undefined);
  f.media.matches = true; for (const listener of f.listeners) listener();
  assert.equal(f.animations[1].cancelled, true);
  f.render("last"); assert.equal(f.animations.length, 2);
  f.cleanup(); assert.equal(f.listeners.size, 0);
});
