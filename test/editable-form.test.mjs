import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
function harness() {
  let value;
  const source = ts.transpileModule(read("../src/components/editable-form.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  const jsx = (type, props) => ({ type, props });
  const context = vm.createContext({ module: loaded, exports: loaded.exports, requestAnimationFrame: fn => fn(), require: name => {
    if (name === "react") return { useState: initial => [value ?? initial, next => { value = next; }], useRef: () => ({ current: null }) };
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name === "lucide-react") return { Pencil: "Pencil" };
    if (name === "./action-tools") return { EditOptions: "EditOptions" };
    if (name === "./language-provider") return { useLanguage: () => ({ t: key => key, locale: "ko" }) };
    throw new Error(name);
  } });
  new vm.Script(source).runInContext(context);
  return props => loaded.exports.EditableForm(props);
}
const fields = tree => tree.props.children[1];
const editButton = tree => tree.props.children[0].props.children.props.children[0];

test("existing form needs explicit edit selection; opening never submits or changes children", () => {
  const render = harness(); let submissions = 0;
  const children = { original: true }, props = { children, action: () => {}, onSubmit: () => submissions++ };
  let tree = render(props);
  assert.equal(fields(tree).props.disabled, true);
  let prevented = false;
  tree.props.onSubmit({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true); assert.equal(submissions, 0);
  editButton(tree).props.onClick(); tree = render(props);
  assert.equal(fields(tree).props.disabled, false);
  assert.equal(fields(tree).props.children, children);
  assert.equal(tree.props.action, props.action);
  assert.equal(submissions, 0);
  tree.props.onSubmit({ preventDefault: () => {} });
  assert.equal(submissions, 1);
});

test("read-only and busy forms cannot submit while new forms remain immediately editable", () => {
  for (const props of [{ canEdit: false, initiallyEditing: true }, { busy: true, initiallyEditing: true }]) {
    const tree = harness()({ ...props, onSubmit: () => assert.fail("unexpected submission") });
    assert.equal(fields(tree).props.disabled, true);
    let prevented = false; tree.props.onSubmit({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    if (props.canEdit === false) assert.equal(tree.props.children[0], null);
  }
  assert.equal(fields(harness()({ initiallyEditing: true })).props.disabled, false);
});

test("shared edit menus preserve permission and dangerous-action confirmation boundaries", () => {
  const dashboard = read("../src/components/dashboard.tsx");
  const parsed = ts.createSourceFile("dashboard.tsx", dashboard, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const wrappedActions = new Set();
  function visit(node) {
    if (ts.isJsxOpeningElement(node) && node.tagName.getText(parsed) === "EditableForm") {
      const action = node.attributes.properties.find(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(parsed) === "action");
      if (action?.initializer && ts.isJsxExpression(action.initializer)) wrappedActions.add(action.initializer.expression?.getText(parsed));
    }
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  for (const action of ["updateMemberAction", "updateAction", "renameGroupAction", "updateGroupAction"]) {
    assert.ok(wrappedActions.has(action), action);
  }
  const feedback = read("../src/components/feedback-workspace.tsx");
  assert.match(feedback, /visited && <div className=\{css.detail\}>/);
  assert.match(feedback, /canReview\s*\? <FeedbackReview/);
  assert.match(feedback, /if \(!changed \|\| pending\) event.preventDefault\(\)/);
  assert.match(dashboard, /canDeleteSelectedMember && memberDeleteOpen/);
  assert.match(dashboard, /name="confirmName"/);
  assert.match(dashboard, /setGroupPendingDelete\(group\)/);
  assert.match(read("../src/components/member-detail.tsx"), /canEdit=\{canEditProfile\}/);
  assert.match(read("../src/components/action-tools.tsx"), /!action.matches\(":disabled/);
});
