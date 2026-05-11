import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const mailSettingsTable = pgTable("mail_settings", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type MailSetting = typeof mailSettingsTable.$inferSelect;
