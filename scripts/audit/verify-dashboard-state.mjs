import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const source = readFileSync("src/components/dashboard.tsx", "utf8");
function between(start, end) {
  const index = source.indexOf(start);
  const last = source.indexOf(end, index);
  assert.ok(index >= 0 && last > index);
  return source.slice(index, last);
}
// Exercise the production hook and exact derived-state blocks using synthetic data.
const status = between("  const statusDraftSource =", "  const statusCounts =");
const exportState = between("  const showSheetLinkModal =", "  function updateFilters(");
const bundle = await build({ write: false, bundle: true, platform: "browser", format: "iife", stdin: {
  resolveDir: process.cwd(), loader: "tsx", contents: `
    import React, { useState, useTransition, useEffect, useRef } from 'react';
    import { createRoot } from 'react-dom/client';
    import { useAttendanceReadState } from './src/components/use-attendance-read-state';
    function Fixture() {
      const [props, setProps] = useState({ user: 'a', selected: null, events: [
        { id: 'w', eventDate: '2026-12-06' }, { id: 'g', eventDate: '2026-12-06' }
      ] });
      const ids = useAttendanceReadState(props.user, props.events, props.selected);
      const [selectedApplicant, setApplicant] = useState(null);
      const [statusDraft, setStatusDraft] = useState({source:'',value:'new'});
      ${status}
      const [exportMembersState, setExport] = useState({ok:false});
      const [dismissedExportState, setDismissedExportState] = useState(null);
      const exportedSheetUrl = exportMembersState.data?.spreadsheetUrl || '';
      ${exportState}
      const attendanceLocks = useRef(new Set());
      const [pendingAttendanceSnapshot, setPendingAttendanceMembers] = useState(new Set());
      const [isPending, startTransition] = useTransition();
      ${between("  const pendingAttendanceMembers =", "  const canManageAttendance =")}
      ${between("  useEffect(() => {\n    if (!isPending)", "  useEffect(() => {\n    if (deleteEventState.ok)")}
      const jobs = useRef({});
      function toggle(id) {
        if (attendanceLocks.current.has(id)) return false;
        attendanceLocks.current.add(id);
        setPendingAttendanceMembers(new Set(attendanceLocks.current));
        startTransition(async () => { await new Promise(resolve => {jobs.current[id] = resolve;}); });
        return true;
      }
      window.fixture = { setProps, setApplicant, setExport, closeSheetLinkModal,
        editStatus: value => setStatusDraft({source: statusDraftSource, value}),
        toggle, finish: id => jobs.current[id](),
        snapshot: {ids:[...ids], status:selectedStatusDraft, modal:!!showSheetLinkModal, pending:[...pendingAttendanceMembers], isPending}
      };
      return <pre id="state">{JSON.stringify(window.fixture.snapshot)}</pre>;
    }
    const root = createRoot(document.getElementById('root'));
    root.render(<React.StrictMode><Fixture /></React.StrictMode>);
    window.unmountFixture = () => root.unmount();
  `,
} });
const server = createServer((request, response) => {
  response.setHeader("Content-Type", request.url === "/fixture.js" ? "text/javascript" : "text/html");
  response.end(request.url === "/fixture.js" ? bundle.outputFiles[0].text : '<div id="root"></div><script src="/fixture.js"></script>');
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
  const context = await browser.newContext();
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin);
  const expectState = async expected => {
    await page.waitForFunction(expected => Object.entries(expected).every(([key, value]) => JSON.stringify(window.fixture?.snapshot[key]) === JSON.stringify(value)), expected);
  };
  await expectState({ids:["w", "g"]});
  await page.evaluate(() => window.fixture.setProps(p => ({...p, events:[...p.events,{id:"new",eventDate:"2026-12-13"}]})));
  await expectState({ids:["w", "g"]});
  const other = await context.newPage();
  await other.goto(origin);
  await other.evaluate(() => localStorage.setItem("newavely:read-attendance-events:a", '["other"]'));
  await expectState({ids:["other"]});
  await page.evaluate(() => window.fixture.setProps(p => ({...p, selected:"g"})));
  await expectState({ids:["other", "w", "g"]});
  await page.evaluate(() => { localStorage.setItem("newavely:read-attendance-events:b", "[]"); window.fixture.setProps(p => ({...p,user:"b",selected:null})); });
  await expectState({ids:[]});
  await page.evaluate(() => window.fixture.setApplicant({id:"a",status:"new"}));
  await expectState({status:"new"});
  await page.evaluate(() => window.fixture.editStatus("settling"));
  await expectState({status:"settling"});
  await page.evaluate(() => window.fixture.setApplicant({id:"a",status:"new"}));
  await expectState({status:"settling"});
  await page.evaluate(() => window.fixture.setApplicant({id:"b",status:"completed"}));
  await expectState({status:"completed"});
  await page.evaluate(() => window.fixture.setApplicant({id:"a",status:"new"}));
  await expectState({status:"new"});
  await page.evaluate(() => window.fixture.setApplicant({id:"a",status:"completed"}));
  await expectState({status:"completed"});
  await page.evaluate(() => window.fixture.setApplicant(null));
  await expectState({status:"new"});
  const exported = {ok:true,data:{spreadsheetUrl:"https://example.test/sheet"}};
  await page.evaluate(value => window.fixture.setExport(value), exported);
  await expectState({modal:true});
  await page.evaluate(() => window.fixture.closeSheetLinkModal());
  await expectState({modal:false});
  await page.evaluate(value => window.fixture.setExport(value), exported);
  await expectState({modal:true});
  await page.evaluate(() => window.fixture.setExport({ok:false}));
  await expectState({modal:false});
  assert.deepEqual(await page.evaluate(() => [window.fixture.toggle("a"), window.fixture.toggle("a"), window.fixture.toggle("b")]), [true,false,true]);
  await expectState({pending:["a","b"],isPending:true});
  await page.evaluate(() => window.fixture.finish("b"));
  await expectState({pending:["a","b"],isPending:true});
  await page.evaluate(() => window.fixture.finish("a"));
  await expectState({pending:[],isPending:false});
  assert.equal(await page.evaluate(() => window.fixture.toggle("a")), true);
  await expectState({pending:["a"],isPending:true});
  await page.evaluate(() => window.fixture.finish("a"));
  await expectState({pending:[],isPending:false});
  await page.evaluate(() => window.unmountFixture());
  await other.evaluate(() => localStorage.clear());
  assert.deepEqual(errors, []);
  const denied = await browser.newContext();
  await denied.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const deniedPage = await denied.newPage();
  deniedPage.on("pageerror", error => errors.push(error.message));
  await deniedPage.addInitScript(() => Object.defineProperty(window, "localStorage", {get() {throw new Error("denied");}}));
  await deniedPage.goto(origin);
  await deniedPage.waitForFunction(() => window.fixture?.snapshot.ids.length === 2);
  assert.deepEqual(errors, []);
  console.log("PASS: real React StrictMode/storage hook, cross-tab merge, account switch, denied storage, status drafts, repeat exports, concurrent transition locks, unmount.");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
