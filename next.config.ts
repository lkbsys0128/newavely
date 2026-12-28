import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const sermonSkills = ["./agent/newavely-english-sermon/SKILL.md", "./agent/newavely-group-sharing/SKILL.md"];

const nextConfig: NextConfig = {
  agentRules: false,
  outputFileTracingIncludes: {
    "/worship": ["./agent/newavely-worship-host/SKILL.md"],
    "/sermons": sermonSkills,
    "/bulletin": sermonSkills,
    "/api/bulletin-generation/prepare": sermonSkills,
    "/*": ["./agent/newavely-bulletin/SKILL.md", "./agent/newavely-bulletin/references/december-06-reference.md"],
  },
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    root: __dirname,
  },
};

export default withWorkflow(nextConfig);
