import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

// A static initialization block in Next's bootstrap stops hydration on Chrome 91.
// Check emitted code, including dependencies, and ignore matches in strings.
function hasStaticBlock(node) {
  return ts.isClassStaticBlockDeclaration(node) || ts.forEachChild(node, hasStaticBlock);
}

const directory = ".next/static/chunks";
const chunks = readdirSync(directory, { recursive: true }).filter(file => file.endsWith(".js"));
assert.ok(chunks.length, "Build the app before checking client bundles");
const incompatible = chunks.filter(file => {
  const source = readFileSync(join(directory, file), "utf8");
  if (!/\bstatic\s*\{/.test(source)) return false;
  return hasStaticBlock(ts.createSourceFile(file, source, ts.ScriptTarget.Latest));
});
assert.deepEqual(incompatible, [], "Client bundles with class static blocks fail to load in Chrome 91");
console.log(`Checked ${chunks.length} client bundles for class static blocks.`);
