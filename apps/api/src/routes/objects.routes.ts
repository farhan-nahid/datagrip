import { Hono } from "hono";
import { objectsController } from "../controllers/objects.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createObjectsRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "objects",
      maxRequests: 120,
      windowMs: 60_000,
    }),
  );

  router.post("/", objectsController);

  return router;
}
