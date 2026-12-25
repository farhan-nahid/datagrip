/**
 * DataGrip-style server state (session connection configs, pooled connections,
 * active query handles, and managed transactions) lives in process memory.
 * It is intentionally single-process only.
 *
 * Horizontal scaling / multiple API instances is not supported because a
 * request routed to a different instance cannot see or cancel another
 * instance's connections, queries, or transactions. Deploy with exactly one
 * application instance. Setting DATAGRIP_DEPLOYMENT_MODE to a value other than
 * "single" / "single-instance" fails closed at the API boundary.
 */
export const SUPPORTED_DEPLOYMENT_TOPOLOGY = "single-instance" as const;

export function getDeploymentMode(
  rawMode: string | undefined = process.env.DATAGRIP_DEPLOYMENT_MODE,
): string {
  return (rawMode ?? "single-instance").trim().toLowerCase();
}

export function assertSupportedDeploymentTopology(
  rawMode: string | undefined = process.env.DATAGRIP_DEPLOYMENT_MODE,
): void {
  const mode = getDeploymentMode(rawMode);
  if (mode !== "single" && mode !== "single-instance") {
    throw new Error(
      `Unsupported deployment topology "${mode}". This build keeps database sessions, active queries, and transactions in process memory and supports only a single application instance.`,
    );
  }
}
