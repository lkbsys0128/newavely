// The loading shell also has a main, and some previews mount their content only on the client.
const content = new Map([
  ["year-practice", '[data-view="groups"] button'],
  ["member-rates", ".member-rate-table tbody tr"],
  ["prayer-generation", "#prayer-generation-title"],
]);

export async function waitForPreviewContent(page, path) {
  const url = new URL(path, page.url());
  const view = url.searchParams.get("view");
  const main = page.locator("main:not(.page-loading):visible").filter({ hasText: /\S/ }).first();
  await main.waitFor();
  const target = content.get(view);
  if (target) await main.locator(target).filter({ visible: true }).first().waitFor();

  // TitleHelp is disabled on the server. An early click on a form or summary can be lost.
  const help = main.locator(':is(h1 button, h1 + button)[aria-controls="page-help"]');
  if (view === "feedback" || url.pathname === "/worship/preview/bulletin-sync" || await help.count()) {
    await help.and(page.locator(":enabled")).first().waitFor({ state: "attached" });
  } else {
    await page.waitForLoadState("load");
  }
  await page.evaluate(() => document.fonts.ready);
}
