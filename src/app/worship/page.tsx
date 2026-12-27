import { WorshipWorkspace, type WorshipParams } from "./worship-workspace";

export const maxDuration = 180;
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<WorshipParams> }) {
  return <WorshipWorkspace params={await searchParams} />;
}
