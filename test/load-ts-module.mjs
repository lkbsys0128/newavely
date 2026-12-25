import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import * as entities from "entities";
import { webcrypto } from "node:crypto";

const require = createRequire(import.meta.url);

export function loadTsModule(path) {
  const sourceUrl = new URL(path, import.meta.url);
  const source = readFileSync(sourceUrl, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const loadedModule = { exports: {} };
  const context = vm.createContext({
    exports: loadedModule.exports,
    module: loadedModule,
    require: (specifier) => {
      if (specifier === "entities") return entities;
      if (specifier.startsWith(".")) {
        const dependency = new URL(`${specifier}.ts`, sourceUrl);
        if (existsSync(dependency)) return loadTsModule(dependency.href);
      }
      return require(specifier);
    },
    URL, URLSearchParams, AbortSignal, fetch, crypto: webcrypto, structuredClone,
    process: { env: {} },
  });

  new vm.Script(compiled, { filename: path }).runInContext(context);
  return loadedModule.exports;
}
