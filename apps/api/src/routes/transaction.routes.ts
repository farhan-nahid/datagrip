import { Hono } from "hono";
import {
  getTransactionStatusController,
  transactionController,
} from "../controllers/transaction.controller";
import { requireSessionMiddleware } from "../middleware/auth.middleware";
import { rateLimitMiddleware } from "../middleware/rate-limit.middleware";
import type { AppEnv } from "../types";

export function createTransactionRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.use("*", requireSessionMiddleware());
  router.use(
    "*",
    rateLimitMiddleware({
      bucket: "transaction",
      maxRequests: 180,
      windowMs: 60_000,
    }),
  );

  router.post("/", transactionController);
  router.get("/:id", getTransactionStatusController);

  return router;
}
