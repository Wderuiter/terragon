import { pgTable, serial, text, numeric, integer, timestamp } from "drizzle-orm/pg-core";

export const ticketsTable = pgTable("tickets", {
  id: serial("id").primaryKey(),
  ticketId: text("ticket_id").notNull().unique(),
  ticketName: text("ticket_name"),
  price: numeric("price", { precision: 10, scale: 2 }),
  buyerEmail: text("buyer_email").notNull(),
  buyerName: text("buyer_name"),
  paymentId: text("payment_id").notNull(),
  paymentAmount: numeric("payment_amount", { precision: 10, scale: 2 }),
  eventId: text("event_id"),
  webhookLogId: integer("webhook_log_id"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Ticket = typeof ticketsTable.$inferSelect;
