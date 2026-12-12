import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  agentRules: false,
  outputFileTracingIncludes: { "/*": ["./agent/newavely-bulletin/SKILL.md", "./agent/newavely-bulletin/references/december-06-reference.md"] },
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    root: __dirname,
  },
};

export default withWorkflow(nextConfig);
