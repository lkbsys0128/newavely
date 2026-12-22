import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { LanguageProvider, NavigationRegion, BrandLink } from "@/components/language-provider";
import { MobileMenuButton, NavigationAccount, NavigationTools } from "@/components/navigation-tools";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { parseTextSize, textSizeCookie } from "@/lib/text-size";
import { isRegisteredMember } from "@/lib/registration-access";
import { Suspense } from "react";
import { MobileAwareNav } from "@/components/mobile-aware-nav";
import { PageTransition } from "@/components/page-transition";
import { renderAccess } from "@/lib/supabase/individual-access";
import { getVisibleNavItems } from "@/lib/navigation";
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

async function getCurrentNavState(): Promise<{ role: Role | null; signedIn: boolean }> {
  const signedOut = { role: null, signedIn: false };
  if (!hasSupabaseEnv()) return signedOut;

  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return signedOut;

    const { data } = await measureServerWork("query.navigation-member", () => getRenderMemberRow(supabase, user.id));
    if (!isRegisteredMember(data)) return { role: null, signedIn: true };
    const role = data?.role;
    return { role: roles.includes(role as Role) ? (role as Role) : null, signedIn: true };
  } catch {
    return signedOut;
  }
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const authEnabled = hasSupabaseEnv();
  const [cookieStore, { role: navRole, signedIn }, seasonalSetting] = await Promise.all([
    cookies(), getCurrentNavState(), getSeasonalSetting(),
  ]);
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const textSize = parseTextSize(cookieStore.get(textSizeCookie)?.value);
  const access = navRole && navRole !== "admin" && navRole !== "owner" ? await renderAccess() : [];
  const visibleNavItems = getVisibleNavItems(navRole, access);
  if (spaceEnabled) visibleNavItems.push({href:"/community",label:"공동체"},{href:"/space",label:"나의 공간"});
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
          <NavigationRegion as="aside" className="sidebar" label="mainMenu">
            <div className="brand-header">
            <MobileMenuButton />
            <BrandLink>
              <span className="newave-logo" aria-hidden="true" />
            </BrandLink>
            <NavigationAccount signedIn={signedIn} authEnabled={authEnabled} loginPath="/#sign-in" />
            </div>

            <div className="sidebar-menu" id="navigation-panel">
              <input className="mobile-menu-control" id="mobile-menu-control" type="checkbox" tabIndex={-1} aria-hidden="true" />
              <NavigationTools initialTextSize={textSize} canManageSeasonal={navRole === "owner"} />
              <MobileAwareNav items={visibleNavItems} />
            </div>
          </NavigationRegion>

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
