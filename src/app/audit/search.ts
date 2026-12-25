"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { isRegisteredMember } from "@/lib/registration-access";
import { hasPermission } from "@/lib/rbac";
import { getAuditLogs } from "@/lib/supabase/data";
import { validAuditFilters, type AuditFilters } from "@/lib/audit-search";

export async function searchAuditLogs(filters: AuditFilters, page: number) {
  if (!validAuditFilters(filters) || !Number.isSafeInteger(page) || page < 1 || page > 2147483647) return null;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await readCurrentMemberRow(supabase, user.id);
    if (error || !data || !isRegisteredMember(data) || !hasPermission(data.role, "roles:manage")) return null;
    return await getAuditLogs(supabase, filters, page);
  } catch {
    return null;
  }
}
