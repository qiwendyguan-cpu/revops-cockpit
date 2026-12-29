import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The dataset is read from disk at render time; make sure it ships with every route.
  outputFileTracingIncludes: {
    "/*": ["./data/revops_dataset.xlsx"],
  },
  // The Analysis hub went from seven pages to four; old links land where the content moved.
  async redirects() {
    return [
      { source: "/analysis/pipeline-health", destination: "/pipeline", permanent: false },
      { source: "/analysis/efficiency", destination: "/analysis/reps", permanent: false },
      { source: "/analysis/activity", destination: "/analysis/reps", permanent: false },
      { source: "/analysis/segmentation", destination: "/analysis/retention", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
