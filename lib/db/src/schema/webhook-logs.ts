import { pgTable, serial, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const webhookLogsTable = pgTable("webhook_logs", {
  id: serial("id").primaryKey(),
  method: text("method").notNull(),
  path: text("path").notNull(),
  headers: jsonb("headers").notNull(),
  body: jsonb("body"),
  queryParams: jsonb("query_params"),
  rawBody: text("raw_body"),
  sourceIp: text("source_ip"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertWebhookLogSchema = createInsertSchema(webhookLogsTable).omit({ id: true, receivedAt: true });
export type InsertWebhookLog = z.infer<typeof insertWebhookLogSchema>;
export type WebhookLog = typeof webhookLogsTable.$inferSelect;
