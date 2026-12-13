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
  const effects = [];
  const nativeListeners = new Map();
  const frames = new Map();
  let cursor = 0, effectCursor = 0, tree, clock = 0, selection = "", frameId = 0;
  class Element {
    clientWidth = 200;
    scrollWidth = 200;
    overflowX = "visible";
    blocked = false;
    allowSwipe = false;
    protectedScope = false;
    parentElement = null;
    closest(selector) {
      if (selector === "[data-tab-transition]") return this.scope;
      if (selector === "[data-no-tab-swipe],[role=dialog],[draggable=true]") return this.protectedScope ? this : null;
      return this.blocked ? this : null;
    }
    matches(selector) { return selector === "button[data-tab-swipe]" ? this.allowSwipe : this.blocked; }
  }
  const root = new Element();
  root.clientWidth = 390;
  root.dataset = {};
  root.addEventListener = (name, callback, options) => nativeListeners.set(name, { callback, options });
  root.removeEventListener = name => nativeListeners.delete(name);
  root.firstElementChild = { style: {}, animate(frames, options) {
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
    window: { innerWidth: 390, matchMedia: () => media, getSelection: () => ({ toString: () => selection, containsNode: () => true }) },
    performance: { now: () => clock }, getComputedStyle: node => ({ overflowX: node.overflowX }),
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    require: name => name === "react" ? {
      useRef: value => refs[cursor++] ?? (refs[cursor - 1] = { current: value }),
      useLayoutEffect: (fn, deps) => {
        const index = effectCursor++;
        const previous = effects[index];
        const changed = !previous || !deps || deps.some((value, i) => value !== previous.deps?.[i]);
        effects[index] = { deps, cleanup: previous?.cleanup, pending: changed ? fn : undefined };
      },
    } : name === "@/lib/tab-transition" ? helpers : name.endsWith(".css") ? { default: {} } : require(name),
  });
  function render(active = "first", disabled = false) {
    cursor = 0; effectCursor = 0;
    tree = loadedModule.exports.TabTransition({ active, ids: ["first", "middle", "last"], onChange: id => changes.push(id), disabled, children: "content" });
    tree.props.ref.current = root;
    for (const effect of effects) if (effect.pending) { effect.cleanup?.(); effect.cleanup = effect.pending(); effect.pending = undefined; }
    return tree;
  }
  function event(x, y, count = 1, ended = false) {
    const touch = { clientX: x, clientY: y, identifier: 1 };
    return { target, currentTarget: root, touches: ended ? [] : Array(count).fill(touch), changedTouches: [touch], cancelable: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  }
  function dispatch(name, value) { nativeListeners.get(name)?.callback(value); return value; }
  render();
  return {
    render, root, target, media, animations, changes, document, listeners, nativeListeners, frames,
    start: (x = 250, y = 100, count = 1) => dispatch("touchstart", event(x, y, count)),
    move: (x, y, count = 1, cancelable = true) => dispatch("touchmove", { ...event(x, y, count), cancelable }),
    end: (x = 120, y = 100, elapsed = 200) => { clock += elapsed; return dispatch("touchend", event(x, y, 1, true)); },
    cancel: () => dispatch("touchcancel", {}),
    click: (detail = 1) => dispatch("click", { detail, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }),
    flush: () => { const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(); },
    select: value => { selection = value; },
    cleanup: () => { for (const effect of effects) effect.cleanup?.(); },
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
  f.select("selected text"); f.start(); f.end();
  assert.deepEqual(f.changes, []);
});

test("calendar cells allow dragging but suppress only the resulting click, never a subsequent tap", () => {
  const f = fixture(); f.target.blocked = true; f.target.allowSwipe = true;
  f.start(); f.move(120, 115); f.flush(); f.end(120, 115); f.render("middle");
  assert.deepEqual(f.changes, ["middle"]);
  assert.equal(f.click().prevented, true);
  f.start(); f.end(250, 100); assert.equal(f.click().prevented, false);
  f.start(); f.move(120, 100); f.end();
  assert.equal(f.click(0).prevented, false);
});

test("rapid consecutive swipes interrupt settling without a cooldown or stale focused-field block", () => {
  const f = fixture(); f.document.activeElement = { matches: () => true };
  f.start(); f.move(120, 105); f.end(); f.render("middle");
  f.start(); f.move(120, 105); f.end(); f.render("last");
  assert.deepEqual(f.changes, ["middle", "last"]);
  assert.equal(f.animations[0].cancelled, true);
});

test("calendar opt-in never overrides an enclosing dialog, drag surface or explicit swipe exclusion", () => {
  const f = fixture(); f.target.blocked = true; f.target.allowSwipe = true; f.target.protectedScope = true;
  f.start(); f.move(120, 100); f.end();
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
  assert.equal(f.root.dataset.animating, undefined);
  f.render("last"); assert.equal(f.animations.length, 2);
  f.cleanup(); assert.equal(f.listeners.size, 0); assert.equal(f.nativeListeners.size, 0);
});

test("drag follows the latest finger position once per animation frame without React rerenders", () => {
  const f = fixture();
  f.start();
  const horizontal = f.move(210, 102);
  f.move(170, 104);
  assert.equal(horizontal.defaultPrevented, true);
  assert.equal(f.nativeListeners.get("touchmove").options.passive, false);
  assert.equal(f.frames.size, 1);
  f.flush();
  assert.equal(f.root.firstElementChild.style.transform, "translateX(-80px)");
  assert.equal(f.root.dataset.dragging, "true");
  assert.deepEqual(f.changes, []);
  f.move(130, 104); f.flush();
  assert.equal(f.root.firstElementChild.style.transform, "translateX(-120px)");
  f.end(130, 104, 1800);
  assert.deepEqual(f.changes, ["middle"]);
  f.render("middle");
  assert.equal(f.animations.at(-1).frames[0].transform, "translateX(270px)");
  assert.equal(f.animations.at(-1).frames[0].opacity, 1);
});

test("short drags spring back and edge tabs resist pulling past their boundary", () => {
  const f = fixture();
  f.start(); f.move(220, 100); f.flush(); f.end(220, 100);
  assert.deepEqual(f.changes, []);
  assert.equal(f.animations.at(-1).frames[0].transform, "translateX(-30px)");
  assert.equal(f.animations.at(-1).options.duration, 160);
  f.start(150); f.move(350, 100); f.flush();
  assert.equal(f.root.firstElementChild.style.transform, "translateX(36px)");
  f.end(350, 100); assert.deepEqual(f.changes, []);
});

test("vertical scrolling is native and cancellation clears queued frames and drag transforms", () => {
  const f = fixture();
  f.start(); const vertical = f.move(249, 145); f.flush();
  assert.equal(vertical.defaultPrevented, false);
  assert.equal(f.root.dataset.dragging, undefined);
  f.start(); f.move(130, 100); assert.equal(f.frames.size, 1);
  f.cancel(); assert.equal(f.frames.size, 0);
  f.flush(); assert.equal(f.root.firstElementChild.style.transform, "");
  f.start(); f.move(130, 100); f.flush(); f.start(130, 100, 2);
  assert.equal(f.root.dataset.dragging, undefined);
  f.end(); assert.deepEqual(f.changes, []);
  f.start(); f.move(130, 100); f.flush(); f.move(100, 100, 1, false);
  assert.equal(f.root.dataset.dragging, undefined);
  f.start(); f.move(130, 100); f.cleanup();
  assert.equal(f.frames.size, 0); assert.equal(f.nativeListeners.size, 0);
});

test("reduced motion keeps swipe navigation but skips live movement and settling", () => {
  const f = fixture(); f.media.matches = true;
  f.start(); f.move(130, 100); f.flush();
  assert.equal(f.root.firstElementChild.style.transform, "");
  assert.equal(f.root.dataset.dragging, undefined);
  f.end(); f.render("middle");
  assert.deepEqual(f.changes, ["middle"]); assert.equal(f.animations.length, 0);
});
