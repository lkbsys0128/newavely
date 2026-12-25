import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";
import { spaceUuid } from "@/lib/member-space";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; session?: string; prayer?: string; attendance?: string }>;
}) {
  if (!spaceEnabled) notFound();
  const { kind, session, prayer, attendance } = await searchParams;
  return (
    <SpacePage
      viewer={await spaceViewer()}
      view="community"
      kind={kind === "group" || kind === "prayer" || kind === "worship" ? kind : undefined}
      session={typeof session === "string" && spaceUuid.test(session) ? session : undefined}
      prayer={typeof prayer === "string" && spaceUuid.test(prayer) ? prayer : undefined}
      attendance={typeof attendance === "string" && spaceUuid.test(attendance) ? attendance : undefined}
    />
  );
}
