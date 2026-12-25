import { Hono } from "hono";
import { gridEditController } from "../controllers/grid-edit.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createGridEditRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "grid-edit",
      maxRequests: 180,
      windowMs: 60_000,
    }),
  );

  router.post("/", gridEditController);

  return router;
}
