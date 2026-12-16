import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; session?: string; prayer?: string }>;
}) {
  if (!spaceEnabled) notFound();
  const { kind, session, prayer } = await searchParams;
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  return (
    <SpacePage
      viewer={await spaceViewer()}
      view="community"
      kind={kind === "group" || kind === "prayer" || kind === "worship" ? kind : undefined}
      session={session && uuid.test(session) ? session : undefined}
      prayer={!session && prayer && uuid.test(prayer) ? prayer : undefined}
    />
  );
}
