import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";

// Only tracked source/configuration files. Never reads .env or application data.
const files = execFileSync("git", ["ls-files", "src", "db", "scripts", "test", "docs", ".github/workflows"], { encoding: "utf8" }).trim().split("\n");
const modules = files.filter(file => /\.(tsx?|mjs)$/.test(file) && file.startsWith("src/")).map(file => {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const directives = source.statements.filter(ts.isExpressionStatement).filter(node => ts.isStringLiteral(node.expression)).map(node => node.expression.text);
  const imports = source.statements.filter(ts.isImportDeclaration).map(node => node.moduleSpecifier.text);
  const exportedFunctions = source.statements.filter(ts.isFunctionDeclaration).filter(node => node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)).map(node => node.name?.text ?? "default");
  const queries = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ["from", "rpc"].includes(node.expression.name.text) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      queries.push({ method: node.expression.name.text, target: node.arguments[0].text });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { file, directives, imports, exportedFunctions, queries };
});
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
console.log(JSON.stringify({
  commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  routes: modules.filter(m => /\/(page|route)\.tsx?$/.test(m.file)).map(m => ({ file: m.file, exports: m.exportedFunctions })),
  modules,
  migrations: files.filter(file => /^db\/.*\.sql$/.test(file)).map(file => ({ file, sha256: createHash("sha256").update(readFileSync(file)).digest("hex") })),
  workflows: files.filter(file => file.startsWith(".github/workflows/")),
  tests: files.filter(file => file.startsWith("test/")),
  scripts: pkg.scripts,
  dependencies: Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).map(([name, requested]) => ({ name, requested, locked: lock.packages[`node_modules/${name}`]?.version })),
}, null, 2));
