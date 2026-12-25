import { Hono } from "hono";
import { getHealth, getReadiness } from "../controllers/health.controller";
import type { AppEnv } from "../types";

export function createHealthRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get("/", getHealth);
  router.get("/ready", getReadiness);
  return router;
}
