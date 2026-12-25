import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrivacyPolicy } from "./privacy-policy";

export const metadata: Metadata = {
  title: "개인정보처리방침 · Newavely",
  robots: { index: false, follow: false },
};

export default function PrivacyPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <PrivacyPolicy />;
}
