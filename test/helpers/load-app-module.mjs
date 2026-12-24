import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
export function appModuleLoader({ mocks = {}, globals = {}, read = (file) => readFileSync(file, "utf8") } = {}) {
  const modules = new Map();
  function load(file) {
    file = resolve(file);
    if (modules.has(file)) return modules.get(file);
    const loadedModule = { exports: {} };
    modules.set(file, loadedModule.exports);
    const compiled = ts.transpileModule(read(file), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(compiled, { module: loadedModule, exports: loadedModule.exports, Date, Intl, URL, URLSearchParams, Response, AbortSignal, console, performance, process,
      ...globals,
      require: (name) => {
        if (Object.hasOwn(mocks, name)) return mocks[name];
        if (name.endsWith(".module.css")) return { default: new Proxy({}, { get: (_, key) => String(key) }) };
        if (name === "@/lib/supabase/individual-access") return { renderAccess: async () => [] };
        if (name === "server-only" || (name.startsWith("@/lib/supabase/") && name !== "@/lib/supabase/current-member-row")) return {};
        if (name.startsWith("@/") || name.startsWith(".")) {
          const base = name.startsWith("@/") ? `src/${name.slice(2)}` : resolve(dirname(file), name);
          return load(existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`);
        }
        return require(name);
      },
    }, { filename: file });
    return loadedModule.exports;
  }
  return load;
}
