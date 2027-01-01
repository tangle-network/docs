import nextra from "nextra";
import bundleAnalyzer from "@next/bundle-analyzer";

const withNextra = nextra({
  theme: "nextra-theme-docs",
  themeConfig: "./theme.config.tsx",
  staticImage: true,
  search: true,
  latex: true,
});

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: "export",
  reactStrictMode: true,
  trailingSlash: false,
  staticPageGenerationTimeout: 120,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "*.github.com",
      },
    ],
  },
  distDir: "dist",
  // Fixed at build time: a page built last year must match what the browser renders.
  env: { BUILD_YEAR: String(new Date().getUTCFullYear()) },
};

export default withBundleAnalyzer(withNextra(nextConfig));
