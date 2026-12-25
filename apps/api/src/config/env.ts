import { z } from "zod";

const positiveIntFromEnv = z
  .string()
  .trim()
  .regex(/^\d+$/, "Must be a positive integer")
  .transform((val) => Number(val))
  .refine((val) => Number.isSafeInteger(val) && val >= 1, "Must be >= 1");

export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATAGRIP_DEPLOYMENT_MODE: z
    .string()
    .trim()
    .default("single-instance")
    .refine(
      (val) => {
        const normalized = val.toLowerCase();
        return normalized === "single" || normalized === "single-instance";
      },
      {
        message:
          'DATAGRIP_DEPLOYMENT_MODE must be "single" or "single-instance" (in-memory state does not support multi-instance deployment).',
      },
    ),
  DATAGRIP_CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://127.0.0.1:3000"),
  DATAGRIP_POOL_MAX: positiveIntFromEnv.optional(),
  DATAGRIP_QUERY_RESULT_LIMIT: positiveIntFromEnv.optional(),
  DATAGRIP_QUERY_RESULT_LIMIT_MAX: positiveIntFromEnv.optional(),
  DATAGRIP_BLOCK_PRIVATE_NETWORKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((val) => val === "true"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type ApiEnv = z.infer<typeof apiEnvSchema> & {
  corsOrigins: string[];
};

let cachedEnv: ApiEnv | null = null;

export function validateEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): ApiEnv {
  const normalizedInput: Record<string, string | undefined> = {
    NODE_ENV: rawEnv.NODE_ENV,
    HOST: rawEnv.API_HOST ?? rawEnv.HOST,
    PORT: rawEnv.API_PORT ?? rawEnv.PORT,
    DATAGRIP_DEPLOYMENT_MODE: rawEnv.DATAGRIP_DEPLOYMENT_MODE,
    DATAGRIP_CORS_ORIGINS: rawEnv.DATAGRIP_CORS_ORIGINS,
    DATAGRIP_POOL_MAX: rawEnv.DATAGRIP_POOL_MAX?.trim() || undefined,
    DATAGRIP_QUERY_RESULT_LIMIT: rawEnv.DATAGRIP_QUERY_RESULT_LIMIT?.trim() || undefined,
    DATAGRIP_QUERY_RESULT_LIMIT_MAX:
      rawEnv.DATAGRIP_QUERY_RESULT_LIMIT_MAX?.trim() || undefined,
    DATAGRIP_BLOCK_PRIVATE_NETWORKS: rawEnv.DATAGRIP_BLOCK_PRIVATE_NETWORKS,
    LOG_LEVEL: rawEnv.LOG_LEVEL,
  };

  const parsed = apiEnvSchema.parse(normalizedInput);
  const corsOrigins = parsed.DATAGRIP_CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    ...parsed,
    corsOrigins,
  };
}

export function getEnv(): ApiEnv {
  if (!cachedEnv) {
    cachedEnv = validateEnv();
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
