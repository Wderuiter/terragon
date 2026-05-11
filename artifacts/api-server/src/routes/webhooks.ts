import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { db } from "@workspace/db";
import { webhookLogsTable, buyerInfoTable, revokedTicketsTable, ticketsTable, eventsTable } from "@workspace/db/schema";
import { desc, count, eq } from "drizzle-orm";
import { resolve4 } from "node:dns/promises";
import { randomBytes, createHash } from "crypto";
import { addToMailchimpList, getSetting, sendBuyerNotificationEmail } from "./mail-settings";
import { broadcast } from "../lib/sse";

interface WebhookProduct {
  ticket_id: number | string;
  ticket_name?: string;
}

interface ProductSummaryItem {
  name: string;
  price_per_piece?: number;
}

interface PaymentWebhookBody {
  payment_id: number | string;
  amount?: number;
  payer_email?: string;
  payer_name?: string;
  event_id?: number | string;
  event_name?: string;
  products?: WebhookProduct[];
  products_summary?: ProductSummaryItem[];
}

interface TicketView {
  ticketId: string;
  ticketName: string | null;
  price: number | null;
}

interface PaymentView {
  paymentId: string;
  paymentAmount: string | null;
  receivedAt: Date;
  tickets: TicketView[];
}

interface EventView {
  eventId: string;
  eventName: string | null;
  buyers: BuyerGrouped[];
}

interface BuyerGrouped {
  buyerName: string;
  buyerEmail: string;
  payments: PaymentView[];
}

function isPaymentWebhookBody(body: unknown): body is PaymentWebhookBody {
  if (body === null || typeof body !== "object") return false;
  const b = body as PaymentWebhookBody;
  return (
    "payment_id" in b &&
    b.payment_id != null &&
    String(b.payment_id) !== "" &&
    "products" in b &&
    Array.isArray(b.products)
  );
}

function hasPayerEmail(body: unknown): body is { payer_email: string; payer_name?: string } {
  return body !== null && typeof body === "object" && "payer_email" in body;
}

const router: IRouter = Router();

let chiptaIps: string[] = [];
let lastResolved = 0;
const RESOLVE_INTERVAL = 24 * 60 * 60 * 1000;

async function resolveChiptaIps(): Promise<string[]> {
  const now = Date.now();
  if (now - lastResolved < RESOLVE_INTERVAL && chiptaIps.length > 0) {
    return chiptaIps;
  }
  try {
    chiptaIps = await resolve4("chipta.com");
    lastResolved = now;
  } catch {
  }
  return chiptaIps;
}

const LOCALHOST = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

async function webhookOriginGuard(req: Request, res: Response, next: NextFunction) {
  const sourceIp = req.ip ?? req.socket.remoteAddress ?? "";
  const cleanIp = sourceIp.replace(/^::ffff:/, "");

  if (LOCALHOST.some(l => l === sourceIp) || cleanIp === "127.0.0.1") {
    return next();
  }

  const allowed = await resolveChiptaIps();
  if (allowed.includes(cleanIp)) {
    return next();
  }

  req.log.warn({ sourceIp }, "Webhook request blocked — origin not allowed");
  res.status(403).json({ error: "Forbidden" });
}

function tryParseFormEncoded(rawStr: string): Record<string, unknown> | null {
  try {
    const params = new URLSearchParams(rawStr);
    const notifData = params.get("chipta_notification_data");
    if (notifData) {
      const obj = JSON.parse(notifData);
      if (typeof obj === "object" && obj !== null) {
        return obj;
      }
    }
  } catch {
  }
  return null;
}

function parseBody(req: Request): { parsed: Record<string, unknown> | null; raw: string | null } {
  if (req.body == null) {
    return { parsed: null, raw: null };
  }

  if (Buffer.isBuffer(req.body)) {
    const rawStr = req.body.toString("utf-8");
    if (!rawStr.length) {
      return { parsed: null, raw: null };
    }
    try {
      const obj = JSON.parse(rawStr);
      return { parsed: typeof obj === "object" && obj !== null ? obj : { _value: obj }, raw: rawStr };
    } catch {
      const formParsed = tryParseFormEncoded(rawStr);
      if (formParsed) {
        return { parsed: formParsed, raw: rawStr };
      }
      return { parsed: { _raw: rawStr }, raw: rawStr };
    }
  }

  if (typeof req.body === "object" && Object.keys(req.body).length > 0) {
    return { parsed: req.body, raw: JSON.stringify(req.body) };
  }

  if (typeof req.body === "string" && req.body.length > 0) {
    const formParsed = tryParseFormEncoded(req.body);
    if (formParsed) {
      return { parsed: formParsed, raw: req.body };
    }
    return { parsed: { _raw: req.body }, raw: req.body };
  }

  return { parsed: null, raw: null };
}

async function captureWebhook(req: Request, res: Response) {
  try {
    const headersCopy: Record<string, string | string[] | undefined> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      headersCopy[key] = value;
    }

    const { parsed, raw } = parseBody(req);

    const queryParams = req.query != null && typeof req.query === "object" && Object.keys(req.query).length > 0
      ? JSON.parse(JSON.stringify(req.query))
      : null;

    const receivedAt = new Date();
    const [insertedLog] = await db.insert(webhookLogsTable).values({
      method: req.method,
      path: req.originalUrl,
      headers: headersCopy,
      body: parsed,
      queryParams,
      rawBody: raw,
      sourceIp: req.ip ?? req.socket.remoteAddress ?? null,
      receivedAt,
    }).returning({ id: webhookLogsTable.id });

    req.log.info({ method: req.method, path: req.originalUrl }, "Webhook received and logged");

    if (isPaymentWebhookBody(parsed)) {
      const eventIdStr = parsed.event_id != null && String(parsed.event_id) !== "" ? String(parsed.event_id) : null;
      const eventNameStr = parsed.event_name || null;

      if (eventIdStr) {
        try {
          const existing = await db.select().from(eventsTable).where(eq(eventsTable.eventId, eventIdStr));
          if (existing.length === 0) {
            await db.insert(eventsTable).values({ eventId: eventIdStr, eventName: eventNameStr });
            req.log.info({ eventId: eventIdStr, eventName: eventNameStr }, "Created event");
          } else if (eventNameStr && existing[0].eventName !== eventNameStr) {
            await db.update(eventsTable).set({ eventName: eventNameStr, updatedAt: new Date() }).where(eq(eventsTable.eventId, eventIdStr));
            req.log.info({ eventId: eventIdStr, oldName: existing[0].eventName, newName: eventNameStr }, "Updated event name");
          }
        } catch (e) {
          req.log.warn({ err: e, eventId: eventIdStr }, "Failed to upsert event");
        }
      }

      const priceMap: Record<string, number> = {};
      if (parsed.products_summary && Array.isArray(parsed.products_summary)) {
        for (const s of parsed.products_summary) {
          if (s.name && s.price_per_piece != null) priceMap[s.name] = Number(s.price_per_piece);
        }
      }
      for (const product of parsed.products!) {
        if (!product.ticket_id || String(product.ticket_id) === "") continue;
        try {
          await db.insert(ticketsTable).values({
            ticketId: String(product.ticket_id),
            ticketName: product.ticket_name || null,
            price: priceMap[product.ticket_name ?? ""] != null ? String(priceMap[product.ticket_name!]) : null,
            buyerEmail: String(parsed.payer_email || "").toLowerCase().trim(),
            buyerName: parsed.payer_name || null,
            paymentId: String(parsed.payment_id),
            paymentAmount: parsed.amount != null ? String(parsed.amount) : null,
            eventId: eventIdStr,
            webhookLogId: insertedLog?.id ?? null,
            receivedAt,
          }).onConflictDoNothing({ target: ticketsTable.ticketId });
        } catch (e) {
          req.log.warn({ err: e, ticketId: product.ticket_id }, "Failed to insert ticket");
        }
      }
    }

    let buyerForNotification: { email: string; name: string; nonce: string } | null = null;

    if (hasPayerEmail(parsed)) {
      const email = String(parsed.payer_email).toLowerCase().trim();
      const payerName = String(parsed.payer_name || "").trim();
      if (email) {
        try {
          const existing = await db.select().from(buyerInfoTable).where(eq(buyerInfoTable.buyerEmail, email));
          let nonce: string;
          let resolvedName: string;
          if (existing.length === 0) {
            nonce = randomBytes(16).toString("hex");
            await db.insert(buyerInfoTable).values({ buyerEmail: email, buyerName: payerName || null, nonce });
            resolvedName = payerName;
            req.log.info({ email, name: payerName }, "Auto-created buyer info with nonce");
          } else {
            nonce = existing[0].nonce;
            resolvedName = (existing[0].buyerName || payerName || "").trim();
            const updates: Record<string, unknown> = {};
            if (payerName && !existing[0].buyerName) updates.buyerName = payerName;
            if (existing[0].infoConfirmed) {
              updates.infoConfirmed = false;
              updates.infoConfirmedAt = null;
            }
            if (Object.keys(updates).length > 0) {
              await db.update(buyerInfoTable).set(updates).where(eq(buyerInfoTable.id, existing[0].id));
              if (updates.infoConfirmed === false) {
                req.log.info({ email }, "Reset infoConfirmed due to new payment/tickets");
              }
            }
          }
          buyerForNotification = { email, name: resolvedName, nonce };
        } catch (e) {
          req.log.warn({ err: e, email }, "Failed to auto-create buyer info");
        }
      }
    }

    // Fire-and-forget: send the buyer notification email with the link to
    // their registration form. SMTP failures are logged but never block the
    // webhook acknowledgement back to chipta.
    if (buyerForNotification) {
      const { email, name, nonce } = buyerForNotification;
      const hash = computeBuyerHash(email, nonce);
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const link = `${baseUrl}/api/webhooks/buyer/${hash}`;
      sendBuyerNotificationEmail({ toEmail: email, buyerName: name, link })
        .then((result) => {
          if (result.ok) {
            req.log.info({ email, messageId: result.messageId, smtpHost: result.smtpHost }, "Sent buyer notification email");
          } else if (result.skippedReason) {
            req.log.warn({ email, reason: result.skippedReason }, "Buyer notification email skipped – check SMTP settings");
          } else {
            req.log.warn({ email, error: result.error, smtpHost: result.smtpHost }, "Buyer notification email failed");
          }
        })
        .catch((err) => req.log.warn({ err, email }, "Buyer notification email threw"));
    }
  } catch (err) {
    req.log.error({ err }, "Failed to capture webhook");
  }

  broadcast("payments");
  res.status(200).json({ status: "received" });
}

router.all("/webhooks/payment-notification", webhookOriginGuard, captureWebhook);

router.get("/webhooks/tickets", async (req: Request, res: Response) => {
  try {
    const [tickets, events] = await Promise.all([
      db.select().from(ticketsTable).orderBy(desc(ticketsTable.receivedAt)),
      db.select().from(eventsTable),
    ]);

    const eventNameMap: Record<string, string> = {};
    for (const e of events) {
      eventNameMap[e.eventId] = e.eventName || "";
    }

    const eventGroups: Record<string, Record<string, { buyerName: string; buyerEmail: string; payments: Record<string, PaymentView> }>> = {};

    for (const t of tickets) {
      const evKey = t.eventId || "__no_event__";
      if (!eventGroups[evKey]) eventGroups[evKey] = {};

      const buyerKey = t.buyerEmail.toLowerCase();
      if (!eventGroups[evKey][buyerKey]) {
        eventGroups[evKey][buyerKey] = { buyerName: t.buyerName || "", buyerEmail: t.buyerEmail, payments: {} };
      }
      if (!eventGroups[evKey][buyerKey].payments[t.paymentId]) {
        eventGroups[evKey][buyerKey].payments[t.paymentId] = { paymentId: t.paymentId, paymentAmount: t.paymentAmount, receivedAt: t.receivedAt, tickets: [] };
      }
      eventGroups[evKey][buyerKey].payments[t.paymentId].tickets.push({
        ticketId: t.ticketId,
        ticketName: t.ticketName,
        price: t.price != null ? Number(t.price) : null,
      });
    }

    const result: EventView[] = Object.entries(eventGroups).map(([evKey, buyerMap]) => ({
      eventId: evKey === "__no_event__" ? "" : evKey,
      eventName: evKey === "__no_event__" ? null : (eventNameMap[evKey] || null),
      buyers: Object.values(buyerMap).map(b => ({
        buyerName: b.buyerName,
        buyerEmail: b.buyerEmail,
        payments: Object.values(b.payments).sort((a, c) => new Date(c.receivedAt).getTime() - new Date(a.receivedAt).getTime()),
      })),
    }));

    res.json({ events: result, totalTickets: tickets.length });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch tickets");
    res.status(500).json({ error: "Failed to fetch tickets" });
  }
});

router.get("/webhooks/logs", async (req: Request, res: Response) => {
  try {
    const rawLimit = Number(req.query.limit) || 50;
    const rawOffset = Number(req.query.offset) || 0;
    const limit = Math.max(1, Math.min(rawLimit, 200));
    const offset = Math.max(0, rawOffset);

    const logs = await db
      .select()
      .from(webhookLogsTable)
      .orderBy(desc(webhookLogsTable.receivedAt))
      .limit(limit)
      .offset(offset);

    const [countResult] = await db
      .select({ total: count() })
      .from(webhookLogsTable);

    res.json({
      logs,
      total: countResult?.total ?? 0,
      limit,
      offset,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch webhook logs");
    res.status(500).json({ error: "Failed to fetch webhook logs" });
  }
});

router.get("/webhooks/buyer-survey/:hash", async (req: Request, res: Response) => {
  try {
    const hash = req.params.hash;
    const rows = await db.select().from(buyerInfoTable);
    const buyer = rows.find(r => {
      const h = createHash("sha256").update(r.buyerEmail.toLowerCase().trim() + ":" + r.nonce).digest("hex").slice(0, 16);
      return h === hash;
    });
    if (!buyer) { res.status(404).json({ error: "Buyer not found" }); return; }
    res.json({
      heardAboutUs: buyer.heardAboutUs || "",
      heardAboutUsOther: buyer.heardAboutUsOther || "",
      emailConsent: !!buyer.emailConsent,
      newsletterConsent: buyer.newsletterConsent,
      termsAccepted: !!buyer.termsAccepted,
      infoConfirmed: !!buyer.infoConfirmed,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch buyer survey");
    res.status(500).json({ error: "Failed to fetch buyer survey" });
  }
});

router.put("/webhooks/buyer-survey/:hash", async (req: Request, res: Response) => {
  try {
    const hash = req.params.hash;
    const { heardAboutUs, heardAboutUsOther, emailConsent, newsletterConsent, termsAccepted, infoConfirmed } = req.body;
    const rows = await db.select().from(buyerInfoTable);
    const buyer = rows.find(r => {
      const h = createHash("sha256").update(r.buyerEmail.toLowerCase().trim() + ":" + r.nonce).digest("hex").slice(0, 16);
      return h === hash;
    });
    if (!buyer) { res.status(404).json({ error: "Buyer not found" }); return; }
    const updateData: Record<string, unknown> = {
      heardAboutUs: heardAboutUs || null,
      heardAboutUsOther: heardAboutUs === "Other" ? (heardAboutUsOther || null) : null,
    };
    if (emailConsent === true) {
      updateData.emailConsent = true;
      updateData.emailConsentAt = new Date();
    }
    if (newsletterConsent === true || newsletterConsent === false) {
      updateData.newsletterConsent = newsletterConsent;
      updateData.newsletterConsentAt = new Date();
    }
    if (termsAccepted === true && !buyer.termsAccepted) {
      updateData.termsAccepted = true;
      updateData.termsAcceptedAt = new Date();
    }
    if (infoConfirmed === true && !buyer.infoConfirmed) {
      updateData.infoConfirmed = true;
      updateData.infoConfirmedAt = new Date();
    }
    await db.update(buyerInfoTable).set(updateData).where(eq(buyerInfoTable.id, buyer.id));

    try {
      const nameParts = (buyer.buyerName || "").split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      if (emailConsent === true && !buyer.emailConsent) {
        const serviceListId = await getSetting("mailchimp_service_list_id");
        if (serviceListId) {
          const result = await addToMailchimpList(serviceListId, buyer.buyerEmail, firstName, lastName);
          if (result.ok) {
            req.log.info({ email: buyer.buyerEmail, list: serviceListId }, "Added to Mailchimp service list");
          } else {
            req.log.warn({ email: buyer.buyerEmail, list: serviceListId, status: result.status, detail: result.detail }, "Mailchimp service list subscription failed");
          }
        }
      }
      if (newsletterConsent === true && buyer.newsletterConsent !== true) {
        const newsletterListId = await getSetting("mailchimp_newsletter_list_id");
        if (newsletterListId) {
          const result = await addToMailchimpList(newsletterListId, buyer.buyerEmail, firstName, lastName);
          if (result.ok) {
            req.log.info({ email: buyer.buyerEmail, list: newsletterListId }, "Added to Mailchimp newsletter list");
          } else {
            req.log.warn({ email: buyer.buyerEmail, list: newsletterListId, status: result.status, detail: result.detail }, "Mailchimp newsletter list subscription failed");
          }
        }
      }
    } catch (mcErr) {
      req.log.error({ err: mcErr }, "Mailchimp subscription failed (non-blocking)");
    }

    broadcast("payments");
    res.json({ status: "saved" });
  } catch (err) {
    req.log.error({ err }, "Failed to save buyer survey");
    res.status(500).json({ error: "Failed to save buyer survey" });
  }
});

router.post("/webhooks/revoke-ticket", async (req: Request, res: Response) => {
  try {
    const { ticketId, ticketName, buyerEmail } = req.body;
    if (!ticketId || !buyerEmail) {
      res.status(400).json({ error: "ticketId and buyerEmail are required" });
      return;
    }
    const existing = await db.select().from(revokedTicketsTable).where(eq(revokedTicketsTable.ticketId, String(ticketId)));
    if (existing.length > 0) {
      res.status(409).json({ error: "Ticket already revoked" });
      return;
    }
    await db.insert(revokedTicketsTable).values({
      ticketId: String(ticketId),
      ticketName: ticketName || null,
      buyerEmail: buyerEmail.toLowerCase().trim(),
    });
    req.log.info({ ticketId, buyerEmail }, "Ticket revoked");
    broadcast("payments");
    res.json({ status: "revoked", ticketId });
  } catch (err) {
    req.log.error({ err }, "Failed to revoke ticket");
    res.status(500).json({ error: "Failed to revoke ticket" });
  }
});

router.get("/webhooks/revoked-tickets", async (_req: Request, res: Response) => {
  try {
    const rows = await db.select().from(revokedTicketsTable);
    const map: Record<string, string> = {};
    rows.forEach(r => { map[r.ticketId] = r.revokedAt?.toISOString() || ""; });
    res.json(map);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch revoked tickets" });
  }
});

router.delete("/webhooks/revoke-ticket/:ticketId", async (req: Request, res: Response) => {
  try {
    const ticketId = req.params.ticketId;
    const result = await db.delete(revokedTicketsTable).where(eq(revokedTicketsTable.ticketId, ticketId));
    req.log.info({ ticketId }, "Ticket reactivated");
    broadcast("payments");
    res.json({ status: "reactivated", ticketId });
  } catch (err) {
    req.log.error({ err }, "Failed to reactivate ticket");
    res.status(500).json({ error: "Failed to reactivate ticket" });
  }
});

router.delete("/webhooks/clear", async (req: Request, res: Response) => {
  try {
    const { childInfoTable } = await import("@workspace/db/schema");
    await db.delete(childInfoTable);
    await db.delete(ticketsTable);
    await db.delete(eventsTable);
    await db.delete(webhookLogsTable);
    await db.delete(buyerInfoTable);
    await db.delete(revokedTicketsTable);
    req.log.info("All data cleared (webhook logs, tickets, events, child info, buyer info, revoked tickets)");
    broadcast("payments");
    res.json({ status: "cleared" });
  } catch (err) {
    req.log.error({ err }, "Failed to clear webhook logs");
    res.status(500).json({ error: "Failed to clear webhook logs" });
  }
});

function computeBuyerHash(email: string, nonce: string): string {
  return createHash("sha256").update(email.toLowerCase().trim() + ":" + nonce).digest("hex").slice(0, 16);
}

router.get("/webhooks/hash-email/:email", async (req: Request, res: Response) => {
  try {
    const email = decodeURIComponent(req.params.email).toLowerCase().trim();
    let rows = await db.select().from(buyerInfoTable).where(eq(buyerInfoTable.buyerEmail, email));
    if (rows.length === 0) {
      const nonce = randomBytes(16).toString("hex");
      await db.insert(buyerInfoTable).values({ buyerEmail: email, nonce });
      rows = await db.select().from(buyerInfoTable).where(eq(buyerInfoTable.buyerEmail, email));
    }
    const buyer = rows[0];
    res.json({ hash: computeBuyerHash(buyer.buyerEmail, buyer.nonce) });
  } catch (err) {
    req.log.error({ err }, "Failed to hash email");
    res.status(500).json({ error: "Failed to hash email" });
  }
});

function categorizeTicket(name: string | null | undefined): "week" | "day" | "transport" | "other" {
  if (!name) return "other";
  const lower = name.toLowerCase();
  if (lower.startsWith("week")) return "week";
  if (lower.startsWith("day")) return "day";
  if (lower.startsWith("transport")) return "transport";
  return "other";
}

interface BuyerEventGroup {
  eventId: string;
  eventName: string | null;
  tickets: Array<{
    ticketId: string;
    ticketName: string | null;
    category: "week" | "day" | "transport" | "other";
  }>;
}

interface BuyerTicketsResponse {
  email: string;
  events: BuyerEventGroup[];
  unassignedTickets: BuyerEventGroup["tickets"];
}

router.get("/webhooks/buyer/:buyerHash/tickets", async (req: Request, res: Response) => {
  try {
    const targetHash = req.params.buyerHash;
    const allBuyers = await db.select().from(buyerInfoTable);
    let email: string | null = null;
    for (const buyer of allBuyers) {
      if (computeBuyerHash(buyer.buyerEmail, buyer.nonce) === targetHash) {
        email = buyer.buyerEmail;
        break;
      }
    }
    if (!email) {
      res.status(404).json({ error: "Buyer not found" });
      return;
    }

    const rows = await db
      .select({
        ticketId: ticketsTable.ticketId,
        ticketName: ticketsTable.ticketName,
        ticketEventId: ticketsTable.eventId,
        eventRowEventId: eventsTable.eventId,
        eventName: eventsTable.eventName,
      })
      .from(ticketsTable)
      .leftJoin(eventsTable, eq(ticketsTable.eventId, eventsTable.eventId))
      .where(eq(ticketsTable.buyerEmail, email));

    const revokedRows = await db.select().from(revokedTicketsTable);
    const revoked = new Set(revokedRows.map(r => r.ticketId));

    // Deduplicate tickets by ticketId (a buyer may have repeat webhook rows)
    const seen = new Set<string>();
    const grouped = new Map<string, BuyerEventGroup>();
    const unassigned: BuyerEventGroup["tickets"] = [];

    for (const row of rows) {
      const ticketId = String(row.ticketId);
      if (seen.has(ticketId)) continue;
      if (revoked.has(ticketId)) continue;
      seen.add(ticketId);

      const ticketEntry = {
        ticketId,
        ticketName: row.ticketName,
        category: categorizeTicket(row.ticketName),
      };

      // Only group under an event if we found a matching events row.
      // Tickets whose event_id is null OR doesn't match a known event row
      // fall into the unassigned bucket so they're never silently dropped.
      if (row.eventRowEventId) {
        const key = String(row.eventRowEventId);
        if (!grouped.has(key)) {
          grouped.set(key, {
            eventId: key,
            eventName: row.eventName ?? null,
            tickets: [],
          });
        }
        grouped.get(key)!.tickets.push(ticketEntry);
      } else {
        unassigned.push(ticketEntry);
      }
    }

    const catOrder = { week: 0, day: 1, transport: 2, other: 3 } as const;
    const sortTickets = (a: BuyerEventGroup["tickets"][number], b: BuyerEventGroup["tickets"][number]) => {
      const oa = catOrder[a.category];
      const ob = catOrder[b.category];
      if (oa !== ob) return oa - ob;
      return (a.ticketName || "").localeCompare(b.ticketName || "");
    };

    const events: BuyerEventGroup[] = Array.from(grouped.values())
      .map(g => ({ ...g, tickets: g.tickets.slice().sort(sortTickets) }))
      .sort((a, b) => (a.eventName || "").localeCompare(b.eventName || "") || a.eventId.localeCompare(b.eventId));

    unassigned.sort(sortTickets);

    const response: BuyerTicketsResponse = {
      email,
      events,
      unassignedTickets: unassigned,
    };
    res.json(response);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch buyer tickets");
    res.status(500).json({ error: "Failed to fetch buyer tickets" });
  }
});

router.get("/webhooks/resolve-hash/:hash", async (req: Request, res: Response) => {
  try {
    const targetHash = req.params.hash;
    const allBuyers = await db.select().from(buyerInfoTable);
    for (const buyer of allBuyers) {
      if (computeBuyerHash(buyer.buyerEmail, buyer.nonce) === targetHash) {
        res.json({ email: buyer.buyerEmail });
        return;
      }
    }
    res.status(404).json({ error: "Buyer not found" });
  } catch (err) {
    req.log.error({ err }, "Failed to resolve hash");
    res.status(500).json({ error: "Failed to resolve hash" });
  }
});

export default router;
