import { NextResponse } from "next/server";
import { syncNewFamilyApplicantsFromSheet } from "@/lib/new-family-sync";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  let dataSynced = false;
  try {
    const supabase = createAdminClient();
    const result = await syncNewFamilyApplicantsFromSheet(supabase);
    dataSynced = true;

    const audit = await supabase.from("audit_logs").insert({
      action: "new_family.sync_google_sheet.cron",
      target_table: "new_family_applicants",
      metadata: {
        spreadsheetId: result.spreadsheetId,
        sheetName: result.sheetName,
        rowCount: result.syncedRows,
      },
    });
    if (audit.error) throw audit.error;

    return NextResponse.json({ ok: true, ...result });
  } catch {
    // Upsert and audit are separate transactions. Never claim rollback or
    // overall success when only the audit failed, and do not expose raw errors.
    return NextResponse.json({ ok: false, error: dataSynced ? "audit_write_failed" : "sync_failed", dataSynced }, { status: 503 });
  }
}
