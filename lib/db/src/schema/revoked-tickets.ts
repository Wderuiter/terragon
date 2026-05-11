import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const revokedTicketsTable = pgTable("revoked_tickets", {
  id: serial("id").primaryKey(),
  ticketId: text("ticket_id").notNull().unique(),
  ticketName: text("ticket_name"),
  buyerEmail: text("buyer_email").notNull(),
  reason: text("reason"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }).notNull().defaultNow(),
});

export type RevokedTicket = typeof revokedTicketsTable.$inferSelect;
