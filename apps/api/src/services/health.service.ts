import { queryRequestSchema } from "@datagrip/contracts";
import mysql from "mysql2/promise";
import { Pool as PgPool } from "pg";
import {
  assertSupportedDeploymentTopology,
  getDeploymentMode,
  SUPPORTED_DEPLOYMENT_TOPOLOGY,
} from "../config/deployment";
import { validateEnv } from "../config/env";
import {
  getRuntimeMemorySummary,
  type RuntimeMemorySummary,
} from "../repositories/health.repository";
import { checkRedisHealth } from "./redis.service";
import {
  getSessionCleanupHealth,
  type SessionCleanupHealth,
} from "./session-cleanup.service";

export interface LivenessPayload {
  ok: true;
  status: "ok";
  service: "@datagrip/api";
  runtime: "bun" | "node";
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessCheck {
  ok: boolean;
  detail: string;
}

export interface ReadinessPayload {
  ok: boolean;
  status: "ready" | "not_ready";
  service: "@datagrip/api";
  deploymentMode: string;
  supportedTopology: typeof SUPPORTED_DEPLOYMENT_TOPOLOGY;
  checks: {
    environment: ReadinessCheck;
    topology: ReadinessCheck;
    drivers: ReadinessCheck;
    contracts: ReadinessCheck;
    redis: ReadinessCheck;
  };
  memoryStore: RuntimeMemorySummary;
  sessionCleanup: SessionCleanupHealth | null;
  timestamp: string;
}

export function getLivenessStatus(): LivenessPayload {
  return {
    ok: true,
    status: "ok",
    service: "@datagrip/api",
    runtime: typeof Bun !== "undefined" ? "bun" : "node",
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function getReadinessStatus(): Promise<ReadinessPayload> {
  let envCheck: ReadinessCheck = { ok: true, detail: "validated" };
  try {
    validateEnv();
  } catch {
    envCheck = { ok: false, detail: "environment validation failed" };
  }

  let topologyCheck: ReadinessCheck = { ok: true, detail: SUPPORTED_DEPLOYMENT_TOPOLOGY };
  try {
    assertSupportedDeploymentTopology();
  } catch {
    topologyCheck = { ok: false, detail: "unsupported deployment topology" };
  }

  const driversOk =
    typeof PgPool === "function" && typeof mysql?.createPool === "function";
  const driversCheck: ReadinessCheck = {
    ok: driversOk,
    detail: driversOk ? "pg and mysql2 available" : "database drivers unavailable",
  };

  const contractsOk = typeof queryRequestSchema?.safeParse === "function";
  const contractsCheck: ReadinessCheck = {
    ok: contractsOk,
    detail: contractsOk ? "@datagrip/contracts loaded" : "contracts unavailable",
  };

  const redisHealth = await checkRedisHealth();
  const redisCheck: ReadinessCheck = {
    ok: redisHealth.ok,
    detail: redisHealth.detail,
  };

  const allOk =
    envCheck.ok &&
    topologyCheck.ok &&
    driversCheck.ok &&
    contractsCheck.ok &&
    redisCheck.ok;

  return {
    ok: allOk,
    status: allOk ? "ready" : "not_ready",
    service: "@datagrip/api",
    deploymentMode: getDeploymentMode(),
    supportedTopology: SUPPORTED_DEPLOYMENT_TOPOLOGY,
    checks: {
      environment: envCheck,
      topology: topologyCheck,
      drivers: driversCheck,
      contracts: contractsCheck,
      redis: redisCheck,
    },
    memoryStore: getRuntimeMemorySummary(),
    sessionCleanup: getSessionCleanupHealth(),
    timestamp: new Date().toISOString(),
  };
}
