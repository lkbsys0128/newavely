import type { Metadata } from "next";
import { PrivacyPolicy } from "./privacy-policy";

export const metadata: Metadata = {
  title: "개인정보처리방침 · Newavely",
  alternates: { canonical: "https://newavely.com/privacy" },
  robots: process.env.VERCEL_ENV === "preview" ? { index: false, follow: false } : undefined,
};

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
