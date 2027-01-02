import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { MemberCardHost } from "@/components/member-card";
import { LanguageProvider } from "@/components/language-provider";
import { PageHelpProvider } from "@/components/page-help-button";
import { NavigationMenu } from "@/components/navigation-tools";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { parseTextSize, textSizeCookie } from "@/lib/text-size";
import { Suspense } from "react";
import { PageTransition } from "@/components/page-transition";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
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
import "./collections.css";
import "./p1-ui.css";
import "./p2-ui.css";
import { SeasonalTheme } from "@/components/seasonal-theme";
import { draftNavigationBootstrapScript } from "@/lib/draft-navigation-bootstrap";
import { themeBootstrapScript } from "@/lib/theme-preference";
import { seasonalBootstrapScript } from "@/lib/seasonal-theme";
import { getSeasonalSetting } from "@/lib/supabase/seasonal-setting";
import { SeasonalSettingProvider } from "@/components/seasonal-setting-provider";
import { PwaUpdate } from "@/components/pwa-update";
import { KeyboardViewport } from "@/components/keyboard-viewport";
import { RoleLabBanner } from "@/components/role-lab-banner";

export const metadata: Metadata = {
  title: "Newavely",
  description: "시애틀 형제교회 뉴웨이브 공동체의 주보와 소식, 함께하는 신앙생활",
  applicationName: "Newavely",
  icons: {
    icon: { url: "/pwa/favicon.svg", sizes: "any", type: "image/svg+xml" },
    apple: { url: "/pwa/newavely-v2-apple-180.png", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: { capable: true, title: "Newavely", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const authEnabled = hasSupabaseEnv();
  const [cookieStore, { role: navRole, signedIn, inboxMember, items: visibleNavItems }, seasonalSetting] = await Promise.all([
    cookies(), getRenderNavigation(), getSeasonalSetting(),
  ]);
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const textSize = parseTextSize(cookieStore.get(textSizeCookie)?.value);

  return (
    <html lang={locale} data-text-size={textSize} suppressHydrationWarning
      data-season-preview={process.env.VERCEL_ENV === "preview" ? "true" : undefined}>
      <body data-role-lab={process.env.ROLE_LAB_ENABLED === "true" ? "true" : undefined}>
        <script dangerouslySetInnerHTML={{ __html: seasonalBootstrapScript(seasonalSetting.preference) }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript() }} />
        <script dangerouslySetInnerHTML={{ __html: draftNavigationBootstrapScript }} />
        <LanguageProvider initialLocale={locale}>
        <PwaUpdate revision={process.env.VERCEL_GIT_COMMIT_SHA} />
        <KeyboardViewport />
        <MemberCardHost />
        <RoleLabBanner />
        <SeasonalSettingProvider initial={seasonalSetting}>
        <SeasonalTheme signedIn={signedIn} />
        <div className="app-shell editorial-shell">
          <PageHelpProvider>
            <NavigationMenu items={visibleNavItems} signedIn={signedIn} authEnabled={authEnabled}
              role={navRole} inboxMember={navRole ? inboxMember : undefined}
              initialTextSize={textSize} canManageSeasonal={navRole === "owner"} />

            <Suspense fallback={null}>
              <PageTransition>{children}</PageTransition>
            </Suspense>
          </PageHelpProvider>
        </div>
        {spaceEnabled && <BottomNav/>}
        </SeasonalSettingProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
