import { Hono } from "hono";
import { discoverController } from "../controllers/discover.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createDiscoverRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "discover",
      maxRequests: 300,
      windowMs: 60_000,
    }),
  );

  router.post("/", discoverController);

  return router;
}
