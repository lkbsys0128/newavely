// Run only against a disposable production build with the loopback fixture (see docs).
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const origin = "http://" + host + ":47874";
const api = "http://" + host + ":47875";
const pages = ["/", "/prayer", "/bulletin", "/links", "/guide", "/api/seasonal-setting"];

function stats(values) {
  const sorted = values.slice().sort((a,b) => a-b);
  const percentile = p => sorted[Math.ceil(p * values.length) - 1];
  return [values.reduce((a,b) => a+b, 0) / values.length, percentile(.5), percentile(.95)]
    .map(n => Number(n.toFixed(2)));
}

async function run() {
  assert(!readdirSync(".").some(f => /^\.env(\.|$)/.test(f) && f !== ".env.example"), "Use a clean checkout");
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
  let calls = 0;
  const fixture = createServer((req, res) => {
    calls++;
    res.setHeader("Content-Type", "application/json");
    res.end(req.url.startsWith("/rest/v1/rpc/get_seasonal_setting") ?
      JSON.stringify({ preference: "on", version: 1 }) : "[]");
  });
  fixture.listen(47875, host);
  await once(fixture, "listening");
  const child = fork(fileURLToPath(import.meta.url), ["--local-child"], {
    env: { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", MEMBER_EXPERIENCE_ENABLED: "true",
      NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-test" },
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  child.on("exit", () => child.emit("error", new Error("Local Next server exited")));
  async function cpu() {
    const result = once(child,"message");
    child.send("sample");
    const [usage] = await result;
    return (usage.user + usage.system) / 1000;
  }
  let browser;
  try {
    await once(child,"message");
    for (const path of pages) {
      const times = [], costs = [], sizes = [];
      let first;
      const initial = calls;
      for (let i = 0; i <= 20; i++) {
        const start = await cpu();
        const before = performance.now();
        const res = await fetch(origin + path, {redirect:"error"});
        assert.equal(res.status,200,path);
        const bytes = (await res.arrayBuffer()).byteLength;
        const wall = performance.now() - before;
        const cost = (await cpu()) - start;
        if (!i) first = [Math.round(cost), Math.round(wall), calls-initial];
        else { times.push(wall); costs.push(cost); sizes.push(bytes); }
      }
      console.log(path, JSON.stringify({first, cpu:stats(costs), wall:stats(times), bytes:stats(sizes)[0], calls:calls-initial}));
    }
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
    for (const width of [390, 1440]) {
      const costs = [], transitions = [], hits = [], outgoing = [];
      for (let i=0; i<5; i++) {
        const page = await browser.newPage({viewport:{width,height:844}});
        await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        const paths = [];
        page.on("request", req => {
          const url = new URL(req.url());
          if (url.origin === origin && (req.resourceType() === "document" || req.headers().rsc || url.searchParams.has("_rsc"))) {
            paths.push([...pages,"/space","/community"].includes(url.pathname) ? url.pathname : "other");
          }
        });
        const initial = calls;
        const start = await cpu();
        await page.goto(origin);
        const prayer = page.locator('.mx-guest-shortcuts a[href="/prayer"]:visible').first();
        await prayer.waitFor({timeout:5000});
        await page.waitForTimeout(1400);
        const landing = paths.slice();
        const menu = page.locator("#header-menu-button:visible").first();
        if (await menu.isVisible()) {
          await menu.click();
          await page.waitForTimeout(700);
          await page.keyboard.press("Escape");
        }
        const opened = paths.slice(landing.length);
        const before = performance.now();
        await prayer.click({timeout:4000});
        await page.waitForURL(origin + "/prayer", {timeout:5000});
        transitions.push(performance.now()-before);
        await page.waitForTimeout(1000);
        costs.push((await cpu())-start);
        hits.push(paths.length);
        outgoing.push(calls-initial);
        if (!i) console.log(width, {landing,opened,click:paths.slice(landing.length+opened.length)});
        await page.close();
      }
      console.log(width, JSON.stringify({cpu:stats(costs), navigation:stats(transitions), hits, outgoing}));
    }
  } finally {
    child.removeAllListeners("exit");
    child.kill("SIGKILL");
    fixture.close();
    await browser?.close();
  }
}

if (process.argv.includes("--local-child")) {
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
  const { startServer } = await import("next/dist/server/lib/start-server.js");
  await startServer({dir:process.cwd(), isDev:false, hostname:host, port:47874});
  process.on("message", () => process.send(process.cpuUsage()));
  process.send("ready");
} else {
  await run();
}
