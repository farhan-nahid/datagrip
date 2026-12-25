import { z } from "zod";
import { isValidTrustedProxyList } from "../utils/proxy-trust";

const positiveIntFromEnv = z
  .string()
  .trim()
  .regex(/^\d+$/, "Must be a positive integer")
  .transform((val) => Number(val))
  .refine((val) => Number.isSafeInteger(val) && val >= 1, "Must be >= 1");

const deploymentModes = new Set([
  "single",
  "single-instance",
  "distributed",
  "multi-instance",
]);

export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATAGRIP_DEPLOYMENT_MODE: z
      .string()
      .trim()
      .default("single-instance")
      .refine((val) => deploymentModes.has(val.toLowerCase()), {
        message:
          'DATAGRIP_DEPLOYMENT_MODE must be "single", "single-instance", "distributed", or "multi-instance".',
      }),
    REDIS_URL: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => {
          if (!val) return true;
          try {
            const parsed = new URL(val);
            return parsed.protocol === "redis:" || parsed.protocol === "rediss:";
          } catch {
            return false;
          }
        },
        { message: "REDIS_URL must be a valid redis:// or rediss:// URL." },
      ),
    DATAGRIP_CORS_ORIGINS: z
      .string()
      .default("http://localhost:3000,http://127.0.0.1:3000"),
    DATAGRIP_SESSION_TTL_MS: positiveIntFromEnv.optional(),
    DATAGRIP_TRUST_PROXY: z
      .enum(["true", "false"])
      .default("false")
      .transform((val) => val === "true"),
    DATAGRIP_TRUSTED_PROXIES: z
      .string()
      .default("127.0.0.1,::1")
      .refine((val) => isValidTrustedProxyList(val), {
        message:
          "DATAGRIP_TRUSTED_PROXIES must be a comma-separated list of valid IPv4/IPv6 addresses or CIDR ranges.",
      }),
    DATAGRIP_COOKIE_DOMAIN: z.string().trim().optional(),
    DATAGRIP_COOKIE_SAME_SITE: z.enum(["Strict", "Lax", "None"]).default("Strict"),
    DATAGRIP_POOL_MAX: positiveIntFromEnv.optional(),
    DATAGRIP_QUERY_RESULT_LIMIT: positiveIntFromEnv.optional(),
    DATAGRIP_QUERY_RESULT_LIMIT_MAX: positiveIntFromEnv.optional(),
    DATAGRIP_BLOCK_PRIVATE_NETWORKS: z
      .enum(["true", "false"])
      .default("false")
      .transform((val) => val === "true"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  })
  .superRefine((data, ctx) => {
    const mode = data.DATAGRIP_DEPLOYMENT_MODE.toLowerCase();
    if ((mode === "distributed" || mode === "multi-instance") && !data.REDIS_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REDIS_URL"],
        message: `REDIS_URL is required when DATAGRIP_DEPLOYMENT_MODE="${data.DATAGRIP_DEPLOYMENT_MODE}".`,
      });
    }
    if (data.NODE_ENV === "production" && !data.REDIS_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REDIS_URL"],
        message:
          "REDIS_URL is required in production (NODE_ENV=production) for distributed session and rate-limit state.",
      });
    }
    const origins = data.DATAGRIP_CORS_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean);
    if (origins.includes("*")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATAGRIP_CORS_ORIGINS"],
        message:
          'Wildcard "*" is not permitted in DATAGRIP_CORS_ORIGINS when credentialed cookies are enabled.',
      });
    }
    if (data.NODE_ENV === "production" && origins.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATAGRIP_CORS_ORIGINS"],
        message:
          "DATAGRIP_CORS_ORIGINS must specify at least one explicit origin in production.",
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema> & {
  corsOrigins: string[];
  trustedProxies: string[];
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
    REDIS_URL: rawEnv.REDIS_URL?.trim() || undefined,
    DATAGRIP_CORS_ORIGINS: rawEnv.DATAGRIP_CORS_ORIGINS,
    DATAGRIP_SESSION_TTL_MS: rawEnv.DATAGRIP_SESSION_TTL_MS?.trim() || undefined,
    DATAGRIP_TRUST_PROXY: rawEnv.DATAGRIP_TRUST_PROXY,
    DATAGRIP_TRUSTED_PROXIES: rawEnv.DATAGRIP_TRUSTED_PROXIES,
    DATAGRIP_COOKIE_DOMAIN: rawEnv.DATAGRIP_COOKIE_DOMAIN?.trim() || undefined,
    DATAGRIP_COOKIE_SAME_SITE: rawEnv.DATAGRIP_COOKIE_SAME_SITE,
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
  const trustedProxies = parsed.DATAGRIP_TRUSTED_PROXIES.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);

  return {
    ...parsed,
    corsOrigins,
    trustedProxies,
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
