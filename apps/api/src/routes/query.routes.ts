import { Hono } from "hono";
import {
  cancelQueryController,
  executeQueryController,
} from "../controllers/query.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createQueryRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "query",
      maxRequests: 240,
      windowMs: 60_000,
    }),
  );

  router.post("/", executeQueryController);
  router.post("/cancel", cancelQueryController);

  return router;
}
