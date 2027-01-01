import { LocalizedText } from "@/components/language-provider";
import { TitleHelp } from "./page-help-button";
export function SetupPanel() {
  return (
    <main className="main-content">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow"><LocalizedText id="uiSetup" /></p>
            <h1><LocalizedText id="uiVariables" /><TitleHelp /></h1>
          </div>
          <span>Vercel Project Settings</span>
        </div>
        <div className="care-list">
          <article className="care-item">
            <div className="person-block">
              <strong>NEXT_PUBLIC_SUPABASE_URL</strong>
              <span><LocalizedText id="uiSettings" /></span>
            </div>
          </article>
          <article className="care-item">
            <div className="person-block">
              <strong>NEXT_PUBLIC_SUPABASE_ANON_KEY</strong>
              <span>Supabase anon public key</span>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
