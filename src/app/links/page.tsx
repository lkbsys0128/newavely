import { LocalizedText } from "@/components/language-provider";
import { TitleHelp } from "@/components/page-help-button";
import { renderAccess } from "@/lib/supabase/individual-access";
import { LinksPageContent } from "@/components/dashboard";
import { isRegisteredMember } from "@/lib/registration-access";
import type { AppUser } from "@/lib/app-page-data";
import { getPublicLinks, type PublicLink } from "@/lib/public-links";
import { getAnonymousLinks } from "@/lib/anonymous-links";
import { roles, type Role } from "@/lib/rbac";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";

export const dynamic = "force-dynamic";

export default async function LinksPage() {
  let user: Pick<AppUser, "role"> | null = null;
  let importantLinks: PublicLink[] = [];
  let failed = false;
  try {
    if (!hasSupabaseEnv()) throw new Error("setup");
    const { supabase, user: authUser } = await getRequestAuth();
    importantLinks = await (authUser ? getPublicLinks(supabase) : getAnonymousLinks());
    if (authUser) {
      const { data: member } = await getRenderMemberRow(supabase, authUser.id);
      if (member && isRegisteredMember(member) && roles.includes(member.role as Role)) {
        user = { role: member.role as Role };
      }
    }
  } catch {
    failed = true;
  }
  return <main className="main-content">
    {failed ? <section className="panel"><h1><LocalizedText id="navImportantLinks" /><TitleHelp /></h1><p role="alert" className="error-message"><LocalizedText id="noticeLinksUnavailable" /></p></section>
      : <LinksPageContent delegated={Boolean(user && (await renderAccess()).includes("linkManage"))} user={user} importantLinks={importantLinks} />}
  </main>;
}
