import { db } from "@workspace/db";
import { webhookLogsTable, ticketsTable, eventsTable } from "@workspace/db/schema";
import { desc, eq } from "drizzle-orm";

interface WebhookProduct {
  ticket_id: number | string;
  ticket_name?: string;
}

interface ProductSummaryItem {
  name: string;
  price_per_piece?: number;
}

interface PaymentBody {
  payment_id: number | string;
  amount?: number;
  payer_email?: string;
  payer_name?: string;
  products?: WebhookProduct[];
  products_summary?: ProductSummaryItem[];
  event_id?: number | string;
  event_name?: string;
}

function isPaymentBody(body: unknown): body is PaymentBody {
  return (
    body !== null &&
    typeof body === "object" &&
    "payment_id" in body &&
    "products" in body &&
    Array.isArray((body as PaymentBody).products)
  );
}

async function run() {
  console.log("Fetching all webhook logs from database...");

  const PAGE_SIZE = 100;
  let offset = 0;
  let inserted = 0;
  let skipped = 0;
  let totalLogs = 0;

  while (true) {
    const logs = await db
      .select()
      .from(webhookLogsTable)
      .orderBy(desc(webhookLogsTable.receivedAt))
      .limit(PAGE_SIZE)
      .offset(offset);

    if (logs.length === 0) break;

    for (const log of logs) {
      const body = log.body;
      if (!isPaymentBody(body)) continue;

      totalLogs++;

      const priceMap: Record<string, number> = {};
      if (body.products_summary && Array.isArray(body.products_summary)) {
        for (const s of body.products_summary) {
          if (s.name && s.price_per_piece != null) {
            priceMap[s.name] = Number(s.price_per_piece);
          }
        }
      }

      const eventIdStr = body.event_id != null && String(body.event_id) !== "" ? String(body.event_id) : null;
      const eventNameStr = body.event_name || null;

      if (eventIdStr) {
        try {
          const existing = await db.select().from(eventsTable).where(eq(eventsTable.eventId, eventIdStr));
          if (existing.length === 0) {
            await db.insert(eventsTable).values({ eventId: eventIdStr, eventName: eventNameStr });
          } else if (eventNameStr && eventNameStr !== existing[0].eventName) {
            await db.update(eventsTable).set({ eventName: eventNameStr, updatedAt: new Date() }).where(eq(eventsTable.eventId, eventIdStr));
          }
        } catch (_e) {}
      }

      for (const product of body.products!) {
        if (!product.ticket_id || String(product.ticket_id) === "") continue;
        try {
          const result = await db
            .insert(ticketsTable)
            .values({
              ticketId: String(product.ticket_id),
              ticketName: product.ticket_name || null,
              price: priceMap[product.ticket_name ?? ""] != null ? String(priceMap[product.ticket_name!]) : null,
              buyerEmail: String(body.payer_email || "").toLowerCase().trim(),
              buyerName: body.payer_name || null,
              paymentId: String(body.payment_id),
              paymentAmount: body.amount != null ? String(body.amount) : null,
              webhookLogId: log.id,
              receivedAt: log.receivedAt,
              eventId: eventIdStr,
            })
            .onConflictDoUpdate({
              target: ticketsTable.ticketId,
              set: { eventId: eventIdStr },
            })
            .returning({ id: ticketsTable.id });

          if (result.length > 0) {
            inserted++;
          } else {
            skipped++;
          }
        } catch (e) {
          console.error(`  Error inserting ticket ${product.ticket_id}:`, e);
          skipped++;
        }
      }
    }

    offset += PAGE_SIZE;
    if (logs.length < PAGE_SIZE) break;
  }

  console.log(`Processed ${totalLogs} payment webhooks.`);
  console.log(`Done! Inserted: ${inserted}, Skipped (duplicates): ${skipped}`);
  process.exit(0);
}

run().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
