import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("framework tooling does not rewrite project agent guidance", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /agentRules: false/);
  assert.match(config, /agentUpgrade: false/);
  const guide = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  assert.doesNotMatch(guide, /BEGIN:nextjs-agent-(rules|upgrade)/);
});
