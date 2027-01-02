import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const bulletinSkills = [
  "./agent/newavely-bulletin-announcements/SKILL.md",
  "./agent/newavely-english-sermon/SKILL.md",
  "./agent/newavely-group-sharing/SKILL.md",
];

const nextConfig: NextConfig = {
  agentRules: false,
  outputFileTracingIncludes: {
    "/worship": ["./agent/newavely-worship-host/SKILL.md"],
    "/sermons": bulletinSkills,
    "/bulletin": bulletinSkills,
    "/api/bulletin-generation/prepare": bulletinSkills,
  },
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    root: __dirname,
  },
};

export default withWorkflow(nextConfig);
