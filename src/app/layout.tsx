import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { LanguageProvider } from "@/components/language-provider";
import { NavigationMenu } from "@/components/navigation-tools";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { parseTextSize, textSizeCookie } from "@/lib/text-size";
import { isRegisteredMember } from "@/lib/registration-access";
import { Suspense } from "react";
import { PageTransition } from "@/components/page-transition";
import { renderAccess } from "@/lib/supabase/individual-access";
import { getVisibleNavItems } from "@/lib/navigation";
import { readWorshipTeamAssignments } from "@/lib/supabase/worship-team-access";
import { roles, type Role } from "@/lib/rbac";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { measureServerWork } from "@/lib/server-performance";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { BottomNav } from "@/components/member-space/navigation";
import { spaceEnabled } from "@/lib/supabase/member-space";
import "./globals.css";
import "./editorial.css";
import "./autumn-theme.css";
import "./christmas-theme.css";
import "./editor-design.css";
import "./quiet-wave.css";
import "./profile-ui.css";
import "./member-space.css";
import "./mobile-first.css";
import "./mobile-menu.css";
import { SeasonalTheme } from "@/components/seasonal-theme";
import { seasonalBootstrapScript } from "@/lib/seasonal-theme";
import { getSeasonalSetting } from "@/lib/supabase/seasonal-setting";
import { SeasonalSettingProvider } from "@/components/seasonal-setting-provider";
import { RoleLabBanner } from "@/components/role-lab-banner";

export const metadata: Metadata = {
  title: "Newavely · 뉴웨이브 공동체",
  description: "시애틀 형제교회 뉴웨이브 공동체의 주보와 소식, 함께하는 신앙생활",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

async function getCurrentNavState(): Promise<{ role: Role | null; signedIn: boolean; inboxMember?: string }> {
  const signedOut = { role: null, signedIn: false };
  if (!hasSupabaseEnv()) return signedOut;

  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return signedOut;

    const { data } = await measureServerWork("query.navigation-member", () => getRenderMemberRow(supabase, user.id));
    if (!isRegisteredMember(data)) return { role: null, signedIn: true };
    const role = data?.role;
    return { role: roles.includes(role as Role) ? (role as Role) : null, signedIn: true, inboxMember: data?.id };
  } catch {
    return signedOut;
  }
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const authEnabled = hasSupabaseEnv();
  const [cookieStore, { role: navRole, signedIn, inboxMember }, seasonalSetting] = await Promise.all([
    cookies(), getCurrentNavState(), getSeasonalSetting(),
  ]);
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const textSize = parseTextSize(cookieStore.get(textSizeCookie)?.value);
  const baseNavItems = getVisibleNavItems(navRole, [], spaceEnabled);
  const [access, teams] = await Promise.all([
    navRole && navRole !== "admin" && navRole !== "owner" ? renderAccess() : [],
    navRole && !baseNavItems.some(item => item.href === "/worship") ? readWorshipTeamAssignments() : null,
  ]);
  const visibleNavItems = access.length ? getVisibleNavItems(navRole, access, spaceEnabled) : baseNavItems;
  if (teams?.length && !visibleNavItems.some(item => item.href === "/worship")) {
    visibleNavItems.push({ href: "/worship", label: "이번 주 예배", section: "worship", worshipTeams: teams });
  }
  const themeScript = `
    (() => {
      try {
        const savedTheme = localStorage.getItem("newavely-theme");
        const theme = savedTheme === "light" || savedTheme === "dark"
          ? savedTheme
          : "dark";
        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme;
      } catch {
        document.documentElement.dataset.theme = "dark";
        document.documentElement.style.colorScheme = "dark";
      }
    })();
  `;

  return (
    <html lang="ko" data-text-size={textSize} suppressHydrationWarning>
      <body data-role-lab={process.env.ROLE_LAB_ENABLED === "true" ? "true" : undefined}>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: seasonalBootstrapScript(seasonalSetting.preference) }} />
        <LanguageProvider initialLocale={locale}>
        <RoleLabBanner />
        <SeasonalSettingProvider initial={seasonalSetting}>
        <SeasonalTheme signedIn={signedIn} />
        <div className="app-shell editorial-shell">
          <NavigationMenu items={visibleNavItems} signedIn={signedIn} authEnabled={authEnabled}
            inboxMember={navRole ? inboxMember : undefined}
            initialTextSize={textSize} canManageSeasonal={navRole === "owner"} />

          <Suspense fallback={null}>
            <PageTransition>{children}</PageTransition>
          </Suspense>
        </div>
        {spaceEnabled && <BottomNav/>}
        </SeasonalSettingProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
