import { RoleLabBar, type RoleLabChoice } from "./role-lab-bar";
import { getRoleLabController } from "@/lib/role-lab-server";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export async function RoleLabBanner() {
  if (process.env.ROLE_LAB_ENABLED !== "true") return null;
  let current = "", authorized = false;
  let choices: RoleLabChoice[] = [];
  try {
    const controller = await getRoleLabController();
    if (controller) {
      const { user } = await getRequestAuth();
      const identity = controller.config.identities.find(item => item.authUserId === user?.id);
      authorized = true;
      current = user ? identity?.id ?? "" : "guest";
      choices = [...controller.config.identities.map(({ id, role, groupLabel }) => ({ id, role, groupLabel })),
        { id: "guest", role: "guest", groupLabel: "" }];
    }
  } catch { /* Keep the return action available when test configuration is unavailable. */ }
  return <RoleLabBar authorized={authorized} current={current} choices={choices} />;
}
