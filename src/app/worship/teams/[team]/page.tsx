import { notFound } from "next/navigation";
import { parseWorshipTeam } from "@/lib/worship-workspaces";
import { WorshipWorkspace, type WorshipParams } from "../../worship-workspace";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function TeamPage({ params, searchParams }: {
  params: Promise<{ team: string }>;
  searchParams: Promise<WorshipParams>;
}) {
  const team = parseWorshipTeam((await params).team);
  if (!team) notFound();
  return <WorshipWorkspace team={team} params={await searchParams} />;
}
