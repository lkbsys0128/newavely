import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/christmas-theme.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
test("Christmas theme preserves semantic status colors and the original logo", () => {
  assert.doesNotMatch(css, /--danger\s*:|--accent-2\s*:|filter\s*:|animation\s*:/);
  assert.match(layout, /src="\/newave-icon.png"/);
  assert.match(layout, /className="christmas-mark" aria-hidden="true"/);
  assert.ok(layout.indexOf('import "./christmas-theme.css"') > layout.indexOf('import "./autumn-theme.css"'));
});
test("Christmas colors provide readable light and dark foregrounds", () => {
  const luminance = hex => {
    const rgb = hex.match(/\w\w/g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  for (const [fg, bg] of [["20382e", "ffffff"], ["617268", "ffffff"], ["245a3e", "deeee3"], ["eff6f1", "1d2823"], ["b5c7bc", "1d2823"], ["c0e8cd", "35503f"]]) {
    const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, `${fg} on ${bg}`);
  }
});
