import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/*": ["./agent/newavely-bulletin/SKILL.md", "./agent/newavely-bulletin/references/december-06-reference.md"] },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    root: __dirname,
  },
};

export default withWorkflow(nextConfig);
