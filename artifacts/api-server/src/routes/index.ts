import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter, { requireAuth } from "./auth";
import webhooksRouter from "./webhooks";
import childInfoApiRouter from "./child-info-api";
import buyerFormRouter from "./buyer-form";
import mailSettingsRouter from "./mail-settings";
import seedRouter from "./seed";
import { addClient } from "../lib/sse";

const router: IRouter = Router();

router.use(healthRouter);

router.get("/events/stream", (req, res) => {
  addClient(req, res);
});

router.use(authRouter);
router.use(buyerFormRouter);
router.use(childInfoApiRouter);

router.use("/webhooks/tickets", requireAuth);
router.use("/webhooks/logs", requireAuth);
router.use("/webhooks/revoke-ticket", requireAuth);
router.use("/webhooks/clear", requireAuth);
router.use("/webhooks/hash-email", requireAuth);
router.use("/webhooks/settings", requireAuth);

router.use(webhooksRouter);
router.use(mailSettingsRouter);
router.use(seedRouter);

export default router;
