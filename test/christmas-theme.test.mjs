import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/christmas-theme.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
test("Christmas theme preserves semantic status colors and the original logo", () => {
  assert.doesNotMatch(css, /--danger\s*:|--accent-2\s*:|filter\s*:/);
  assert.match(layout, /src="\/newave-icon.png"/);
  assert.match(layout, /className="christmas-mark" aria-hidden="true"/);
  assert.match(layout, /<Snowflake /);
  assert.doesNotMatch(layout, /Merry Christmas|<TreePine/);
  assert.ok(layout.indexOf('import "./christmas-theme.css"') > layout.indexOf('import "./autumn-theme.css"'));
});

test("snow remains decorative, lightweight and respects reduced motion", () => {
  const snow = readFileSync(new URL("../src/components/seasonal-snow.tsx", import.meta.url), "utf8");
  assert.match(snow, /aria-hidden="true"/);
  assert.match(snow, /length: 28/);
  assert.doesNotMatch(snow, /useEffect|setInterval|Math.random/);
  assert.match(css, /pointer-events: none; z-index: -1/);
  assert.match(css, /nth-child\(n \+ 13\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.seasonal-snow i \{ animation: none; \}/);
});
test("Christmas colors provide readable light and dark foregrounds", () => {
  const luminance = hex => {
    const rgb = hex.match(/\w\w/g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  for (const [fg, bg] of [["29333b", "ffffff"], ["64717b", "ffffff"], ["34596e", "e1edf3"], ["f0f4f7", "202428"], ["b8c2ca", "202428"], ["d2e5ee", "374650"]]) {
    const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, `${fg} on ${bg}`);
  }
});
