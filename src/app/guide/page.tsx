import type { Metadata } from "next";
import { FirstVisitGuide } from "./first-visit-guide";

export const metadata: Metadata = {
  title: "처음 이용 안내 · Newavely",
};

export default function GuidePage() {
  return <FirstVisitGuide />;
}
