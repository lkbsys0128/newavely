import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));

test("direct dependencies use exact versions matching the lockfile", () => {
  for (const section of ["dependencies", "devDependencies"]) {
    assert.deepEqual(manifest[section], lock.packages[""][section]);
    for (const [name, version] of Object.entries(manifest[section])) {
      assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/, name);
      assert.equal(version, lock.packages[`node_modules/${name}`]?.version, name);
    }
  }
});

test("React and Next lint tooling stay on matching release versions", () => {
  assert.equal(manifest.dependencies.react, manifest.dependencies["react-dom"]);
  assert.equal(manifest.dependencies.next, manifest.devDependencies["eslint-config-next"]);
});

test("new dependencies are saved exactly and clean installs use the lockfile", () => {
  const npmrc = readFileSync(new URL("../.npmrc", import.meta.url), "utf8");
  assert.match(npmrc, /^save-exact=true$/m);
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /의존성 설치:\s+```bash\nnpm ci\n```/);
});
