"use client";

import { PageShare } from "@/components/prayer-share";

export function ResourceCopy({ title, url }: { title: string; url: string }) {
  return <PageShare title={title} buildLink={()=>url} className="resource-copy" />;
}
