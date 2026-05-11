import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const childInfoTable = pgTable("child_info", {
  id: serial("id").primaryKey(),
  buyerEmail: text("buyer_email").notNull(),
  ticketId: text("ticket_id").notNull().unique(),
  name: text("name"),
  age: text("age"),
  school: text("school"),
  languages: text("languages"),
  emergencyPhone: text("emergency_phone"),
  medical: text("medical"),
  additionalInfo: text("additional_info"),
  transportTicketId: text("transport_ticket_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertChildInfoSchema = createInsertSchema(childInfoTable).omit({ id: true, updatedAt: true });
export type InsertChildInfo = z.infer<typeof insertChildInfoSchema>;
export type ChildInfo = typeof childInfoTable.$inferSelect;
