import { pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const buyerInfoTable = pgTable("buyer_info", {
  id: serial("id").primaryKey(),
  buyerEmail: text("buyer_email").notNull().unique(),
  buyerName: text("buyer_name"),
  nonce: text("nonce").notNull(),
  heardAboutUs: text("heard_about_us"),
  heardAboutUsOther: text("heard_about_us_other"),
  emailConsent: boolean("email_consent").default(false),
  emailConsentAt: timestamp("email_consent_at", { withTimezone: true }),
  newsletterConsent: boolean("newsletter_consent"),
  newsletterConsentAt: timestamp("newsletter_consent_at", { withTimezone: true }),
  termsAccepted: boolean("terms_accepted").default(false),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  infoConfirmed: boolean("info_confirmed").default(false),
  infoConfirmedAt: timestamp("info_confirmed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BuyerInfo = typeof buyerInfoTable.$inferSelect;
