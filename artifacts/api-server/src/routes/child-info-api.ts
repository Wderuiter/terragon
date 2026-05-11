import { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { childInfoTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { broadcast } from "../lib/sse";

const router: IRouter = Router();

router.get("/children/:buyerEmail", async (req: Request, res: Response) => {
  try {
    const email = decodeURIComponent(req.params.buyerEmail);
    const children = await db
      .select()
      .from(childInfoTable)
      .where(eq(childInfoTable.buyerEmail, email));
    res.json(children);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch children");
    res.status(500).json({ error: "Failed to fetch children" });
  }
});

router.put("/children/:ticketId", async (req: Request, res: Response) => {
  try {
    const ticketId = req.params.ticketId;
    const data = req.body;

    const requiredFields = ["name", "age", "school", "languages", "emergencyPhone"];
    const missing = requiredFields.filter(f => !data[f] || !String(data[f]).trim());
    if (missing.length > 0) {
      res.status(400).json({ error: "Required fields missing: " + missing.join(", ") });
      return;
    }

    const existing = await db
      .select()
      .from(childInfoTable)
      .where(eq(childInfoTable.ticketId, ticketId));

    if (existing.length > 0) {
      await db
        .update(childInfoTable)
        .set({
          name: data.name ?? null,
          age: data.age ?? null,
          school: data.school ?? null,
          languages: data.languages ?? null,
          emergencyPhone: data.emergencyPhone ?? null,
          medical: data.medical ?? null,
          additionalInfo: data.additionalInfo ?? null,
          updatedAt: new Date(),
        })
        .where(eq(childInfoTable.ticketId, ticketId));
    } else {
      await db.insert(childInfoTable).values({
        buyerEmail: data.buyerEmail,
        ticketId,
        name: data.name ?? null,
        age: data.age ?? null,
        school: data.school ?? null,
        languages: data.languages ?? null,
        emergencyPhone: data.emergencyPhone ?? null,
        medical: data.medical ?? null,
        additionalInfo: data.additionalInfo ?? null,
      });
    }

    broadcast("payments");
    res.json({ status: "saved" });
  } catch (err) {
    req.log.error({ err }, "Failed to save child info");
    res.status(500).json({ error: "Failed to save child info" });
  }
});

router.put("/children/:ticketId/transport", async (req: Request, res: Response) => {
  try {
    const ticketId = req.params.ticketId;
    const { transportTicketId, buyerEmail } = req.body;

    if (transportTicketId) {
      const alreadyAssigned = await db
        .select()
        .from(childInfoTable)
        .where(eq(childInfoTable.transportTicketId, transportTicketId));

      if (alreadyAssigned.length > 0 && alreadyAssigned[0].ticketId !== ticketId) {
        res.status(409).json({
          error: "Transport ticket is already assigned to another child. Remove it first.",
          assignedTo: alreadyAssigned[0].ticketId,
        });
        return;
      }
    }

    const existing = await db
      .select()
      .from(childInfoTable)
      .where(eq(childInfoTable.ticketId, ticketId));

    if (existing.length > 0) {
      await db
        .update(childInfoTable)
        .set({
          transportTicketId: transportTicketId || null,
          updatedAt: new Date(),
        })
        .where(eq(childInfoTable.ticketId, ticketId));
    } else {
      await db.insert(childInfoTable).values({
        buyerEmail,
        ticketId,
        transportTicketId: transportTicketId || null,
      });
    }

    broadcast("payments");
    res.json({ status: "saved" });
  } catch (err) {
    req.log.error({ err }, "Failed to assign transport");
    res.status(500).json({ error: "Failed to assign transport" });
  }
});

router.delete("/children/:ticketId/transport", async (req: Request, res: Response) => {
  try {
    const ticketId = req.params.ticketId;

    await db
      .update(childInfoTable)
      .set({ transportTicketId: null, updatedAt: new Date() })
      .where(eq(childInfoTable.ticketId, ticketId));

    broadcast("payments");
    res.json({ status: "removed" });
  } catch (err) {
    req.log.error({ err }, "Failed to remove transport");
    res.status(500).json({ error: "Failed to remove transport" });
  }
});

export default router;
