import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const root = "public/newave/clay/items-v2";
const manifest = JSON.parse(readFileSync(root + "/manifest.json", "utf8"));
const load = appModuleLoader();
const { gifts } = load("src/components/clay/catalog.ts");
const { Figure } = load("src/components/clay/art.tsx");
const { itemResolution } = load("src/components/clay/item-resolution.ts");

test("all 150 individual transparent WebP assets retain canonical aspect and genuine detail", async () => {
  const { default: sharp } = await import("sharp");
  assert.equal(manifest.length, gifts.length);
  let total = 0;
  for (const {id, box: [, , w, h]} of gifts) {
    const m = manifest[id];
    assert.equal(m.id, id);
    assert.equal(m.redrawn, true);
    assert.equal(m.originalLong, Math.max(w, h));
    assert.ok(m.nativeLong > m.originalLong * 1.1);
    assert.ok(Math.max(m.width, m.height) <= m.nativeLong);
    assert.ok(Math.max(m.width, m.height) > m.originalLong);
    assert.ok(Math.abs(m.width * h - m.height * w) <= Math.max(w,h));
    const check = async (file, dimensions) => {
      const info = await sharp(file).metadata();
      assert.equal(info.format, "webp");
      assert.equal(info.hasAlpha, true);
      assert.equal(info.width, dimensions.width);
      assert.equal(info.height, dimensions.height);
      assert.equal(statSync(file).size, dimensions.bytes);
    };
    await check(root + "/" + id + ".webp", m);
    if (m.compact) {
      await check(root + "/" + id + "-small.webp", m.compact);
      assert.ok(m.compact.width < m.width && m.compact.bytes < m.bytes);
    }
    assert.deepEqual(Array.from(itemResolution[id]), [m.width, m.compact?.width ?? 0]);
    total += m.bytes + (m.compact?.bytes ?? 0);
  }
  assert.ok(total < 6_000_000);

});

test("placed and enlarged art uses individual responsive assets; inventory selects responsive lazy images", () => {
  for (const {id} of gifts) {
    for (const props of [{placed:true}, {detail:true}]) {
      const img = html(renderToStaticMarkup(createElement(Figure, {id, ...props})))("img");
      assert.equal(img.attr("src"), "/newave/clay/items-v2/" + id + ".webp");
      assert.equal(img.attr("decoding"), "async");
      assert.equal(img.attr("draggable"), "false");
      if (manifest[id].compact) {
        assert.ok(img.attr("srcset").includes(id + "-small.webp"));
        assert.ok(img.attr("sizes"));
      }
    }
    const markup = renderToStaticMarkup(createElement(Figure,{id}));
    const thumb = html(markup)("img");
    assert.equal(thumb.attr("src"), "/newave/clay/items-v2/" + id + ".webp");
    assert.equal(thumb.attr("loading"), "lazy");
  }
});
