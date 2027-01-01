import type { NextConfig } from "next";

function validateProductionApiUrl(): void {
  if (process.env.NODE_ENV !== "production") {
    return;
  }
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) {
    throw new Error(
      "NEXT_PUBLIC_API_URL is required for production builds/startups (set an http(s) URL or '/' for same-origin proxy).",
    );
  }
  if (raw === "/" || raw.toLowerCase() === "same-origin") {
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_API_URL "${raw}". Must be an http(s) URL, "/", or "same-origin".`,
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid NEXT_PUBLIC_API_URL protocol "${parsed.protocol}". Must be http: or https:.`,
    );
  }
}

validateProductionApiUrl();

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
