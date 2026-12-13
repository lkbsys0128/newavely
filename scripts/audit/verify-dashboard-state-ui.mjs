import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.UI_URL || "http://127.0.0.1:3188";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const output = "output/dashboard-state";
mkdirSync(output, {recursive:true});
const browser = await chromium.launch({headless:true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
const results = [];
try {
  for (const width of [320,390,1440]) for (const theme of ["light","dark"]) for (const locale of ["ko","en"]) {
    const context = await browser.newContext({viewport:{width,height:844}, reducedMotion:"reduce"});
    await context.route("**/*", route => new URL(route.request().url()).origin === origin && ["GET","HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
    await context.addCookies([{name:"newavely-locale",value:locale,url:origin}]);
    await context.addInitScript(theme => {
      localStorage.setItem("newavely-theme",theme);
      localStorage.setItem("newavely-seasonal-personal-v1","off");
    },theme);
    const page = await context.newPage();
    for (const view of ["attendance","members","groups","new-family"]) {
      const errors = [];
      const listener = error => errors.push(error.message);
      const consoleListener = message => { if (message.type() === "error") errors.push(message.text()); };
      page.on("pageerror",listener);
      page.on("console",consoleListener);
      const response = await page.goto(`${origin}/design-preview?view=${view}`);
      await page.locator(".main-content h1").waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.equal(await page.locator("a.brand").getAttribute("aria-label"), locale === "en" ? "Go to dashboard" : "대시보드로 이동");
      await page.screenshot({path:`${output}/${view}-${width}-${theme}-${locale}.png`,fullPage:true,caret:"initial"});
      assert.equal(response.status(),200);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,`${view} overflow`);
      assert.deepEqual(errors,[]);
      results.push({view,width,theme,locale,status:200,overflow:false,pageErrors:0});
      page.off("pageerror",listener);
      page.off("console",consoleListener);
    }
    await context.close();
  }
  writeFileSync(`${output}/report.json`,JSON.stringify({environment:"Local synthetic read-only previews; writes/external network blocked",results},null,2)+"\n");
  console.log(`PASS: ${results.length} local preview screenshots; no horizontal overflow or page errors.`);
} finally { await browser.close(); }
