import { Router } from "express";
import { orderRouter } from "./orders/order.route.js";
import { cartRouter } from "./cart/cart.route.js";
import { checkoutRouter } from "./checkout/checkout.route.js";
import { kdsRouter } from "./kds/kds.route.js";
import { transactionRouter } from "./transactions/transaction.route.js";
import { dashboardRouter } from "./dashboard/dashboard.route.js";
import { webhookRouter } from "./webhooks/webhook.route.js";
import { waiterRouter } from "./waiter/waiter.route.js";
import { billingRouter } from "./billing/billing.route.js";

const router = Router();
router.use("/public/orders", orderRouter);
router.use("/orders", orderRouter);
router.use("/waiter", waiterRouter);
router.use("/public/cart", cartRouter);
router.use("/cart", cartRouter);
router.use("/public/checkout", checkoutRouter);
router.use("/checkout", checkoutRouter);
router.use("/kds", kdsRouter);
router.use("/admin/transactions", transactionRouter);
router.use("/transactions", transactionRouter);
router.use("/admin/dashboard", dashboardRouter);
router.use("/dashboard", dashboardRouter);
router.use("/webhooks", webhookRouter);
router.use("/billing", billingRouter);

export const orderRoutes = router;
