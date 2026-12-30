import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { cookies } from "next/headers";
import { beginRoleLab } from "./actions";
import { readRoleLabConfig, roleLabReturnUrl } from "@/lib/role-lab-config";
import { getRoleLabController } from "@/lib/role-lab-server";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { isRegisteredMember } from "@/lib/registration-access";
import { translate, parseLocale, localeCookie } from "@/lib/i18n";
import styles from "@/components/role-lab.module.css";

export const dynamic = "force-dynamic";
export default async function RoleLabPage() {
  const locale = parseLocale((await cookies()).get(localeCookie)?.value);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  let configured = false, authorized = false, canBegin = false;
  try {
    configured = Boolean(readRoleLabConfig(process.env));
    if (configured) {
      authorized = Boolean(await getRoleLabController());
      const { supabase, user } = await getRequestAuth();
      if (user && user.app_metadata.newavely_role_lab !== true) {
        const { data } = await readCurrentMemberRow(supabase, user.id);
        canBegin = data?.role === "owner" && isRegisteredMember(data);
      }
    }
  } catch { configured = false; }
  return <main className={`main-content ${styles.page}`} lang={locale}>
    <h1>{t("roleLabTitle")}<TitleHelp /></h1><p>{t("roleLabNotice")}</p><p>{t("roleLabExternal")}</p>
    {!configured ? <p role="status">{t("roleLabSetup")}</p> : authorized ? <p>{t("roleLabChoose")}</p> : canBegin
      ? <form action={beginRoleLab}><button className="primary-button" type="submit">{t("roleLabBegin")}</button></form>
      : <><p>{t("roleLabOwnerLogin")}</p><Link href="/#sign-in">{t("signIn")}</Link></>}
    <p><a href={roleLabReturnUrl}>{t("roleLabReturn")}</a></p>
  </main>;
}
