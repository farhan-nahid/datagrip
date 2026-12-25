export const SUPPORTED_DEPLOYMENT_TOPOLOGY = "distributed" as const;

const SUPPORTED_MODES = new Set([
  "single",
  "single-instance",
  "distributed",
  "multi-instance",
]);

export function getDeploymentMode(
  rawMode: string | undefined = process.env.DATAGRIP_DEPLOYMENT_MODE,
): string {
  return (rawMode ?? "single-instance").trim().toLowerCase();
}

export function isDistributedMode(
  rawMode: string | undefined = process.env.DATAGRIP_DEPLOYMENT_MODE,
): boolean {
  const mode = getDeploymentMode(rawMode);
  return mode === "distributed" || mode === "multi-instance";
}

export function assertSupportedDeploymentTopology(
  rawMode: string | undefined = process.env.DATAGRIP_DEPLOYMENT_MODE,
  redisUrl: string | undefined = process.env.REDIS_URL,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  const mode = getDeploymentMode(rawMode);
  if (!SUPPORTED_MODES.has(mode)) {
    throw new Error(
      `Unsupported deployment topology "${mode}". Supported modes are "single-instance" (dev/test) and "distributed" / "multi-instance" (with Redis).`,
    );
  }
  if (
    (mode === "distributed" || mode === "multi-instance" || nodeEnv === "production") &&
    !redisUrl?.trim()
  ) {
    throw new Error(
      `Unsupported deployment topology: REDIS_URL is required in ${nodeEnv === "production" ? "production" : mode} mode.`,
    );
  }
}
