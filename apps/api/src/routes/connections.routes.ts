import { Hono } from "hono";
import {
  deleteConnectionController,
  getConnectionController,
  listConnectionsController,
  postConnectionActionController,
  updateConnectionController,
} from "../controllers/connections.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createConnectionsRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.post(
    "/",
    rateLimitMiddleware({
      bucket: "connections:write",
      maxRequests: 60,
      windowMs: 60_000,
    }),
    postConnectionActionController,
  );

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "connections:session",
      maxRequests: 120,
      windowMs: 60_000,
    }),
  );

  router.get("/", listConnectionsController);
  router.get("/:id", getConnectionController);
  router.put("/:id", updateConnectionController);
  router.patch("/:id", updateConnectionController);
  router.delete("/", deleteConnectionController);
  router.delete("/:id", deleteConnectionController);

  return router;
}
