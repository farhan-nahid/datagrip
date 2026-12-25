import { Hono } from "hono";
import {
  createOrRotateSessionController,
  getSessionStatusController,
  revokeSessionController,
} from "../controllers/auth.controller";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createAuthRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "auth",
      maxRequests: 60,
      windowMs: 60_000,
    }),
  );

  router.get("/session", getSessionStatusController);
  router.post("/session", createOrRotateSessionController);
  router.delete("/session", revokeSessionController);

  return router;
}
