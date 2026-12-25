import type { Context } from "hono";
import { getLivenessStatus, getReadinessStatus } from "../services/health.service";
import type { AppEnv } from "../types";

export function getHealth(c: Context<AppEnv>): Response {
  const payload = getLivenessStatus();
  return c.json(payload, 200);
}

export async function getReadiness(c: Context<AppEnv>): Promise<Response> {
  const payload = await getReadinessStatus();
  return c.json(payload, payload.ok ? 200 : 503);
}
