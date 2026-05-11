import { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { mailSettingsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { terragonLogoDataUri } from "@workspace/brand-assets";
import { encryptValue, decryptValue, isEncrypted } from "../lib/crypto";
import { ENCRYPTED_KEYS, ensureEncryptedAtRest } from "../lib/mail-settings-encryption";

const router: IRouter = Router();

ensureEncryptedAtRest().catch((err) => {
  console.error("[mail-settings] encryption migration failed:", err);
});

function mailchimpBasicAuth(apiKey: string): string {
  return "Basic " + Buffer.from("anystring:" + apiKey).toString("base64");
}

function extractDc(apiKey: string): string | undefined {
  const parts = apiKey.split("-");
  return parts.length >= 2 ? parts[parts.length - 1] : undefined;
}

async function getSetting(key: string): Promise<string | null> {
  await ensureEncryptedAtRest().catch(() => {});
  const rows = await db.select().from(mailSettingsTable).where(eq(mailSettingsTable.key, key));
  if (rows.length === 0) return null;
  const raw = rows[0].value;
  if (ENCRYPTED_KEYS.has(key) && isEncrypted(raw)) {
    try {
      return decryptValue(raw);
    } catch (err) {
      console.error(`[mail-settings] failed to decrypt ${key}:`, err);
      return null;
    }
  }
  return raw;
}

async function setSetting(key: string, value: string) {
  const stored = ENCRYPTED_KEYS.has(key) ? encryptValue(value) : value;
  const existing = await db.select().from(mailSettingsTable).where(eq(mailSettingsTable.key, key));
  if (existing.length > 0) {
    await db.update(mailSettingsTable).set({ value: stored, updatedAt: new Date() }).where(eq(mailSettingsTable.key, key));
  } else {
    await db.insert(mailSettingsTable).values({ key, value: stored });
  }
}

router.get("/webhooks/settings/mail", async (_req: Request, res: Response) => {
  try {
    const apiKey = await getSetting("mailchimp_api_key");
    const serviceListId = await getSetting("mailchimp_service_list_id");
    const newsletterListId = await getSetting("mailchimp_newsletter_list_id");
    res.json({
      hasApiKey: !!apiKey,
      apiKeyMasked: apiKey ? apiKey.slice(0, 4) + "..." + apiKey.slice(-4) : null,
      serviceListId: serviceListId || "",
      newsletterListId: newsletterListId || "",
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load settings" });
  }
});

router.put("/webhooks/settings/mail", async (req: Request, res: Response) => {
  try {
    const { apiKey, serviceListId, newsletterListId } = req.body;
    if (apiKey !== undefined && apiKey !== "") {
      if (!apiKey.includes("-") || !extractDc(apiKey)) {
        res.status(400).json({ error: "Invalid API key format. Expected format: key-dc (e.g. abc123-us21)" });
        return;
      }
      await setSetting("mailchimp_api_key", apiKey);
    }
    if (serviceListId !== undefined) {
      await setSetting("mailchimp_service_list_id", serviceListId);
    }
    if (newsletterListId !== undefined) {
      await setSetting("mailchimp_newsletter_list_id", newsletterListId);
    }
    res.json({ status: "saved" });
  } catch (err) {
    res.status(500).json({ error: "Failed to save settings" });
  }
});

router.delete("/webhooks/settings/mail/api-key", async (_req: Request, res: Response) => {
  try {
    await db.delete(mailSettingsTable).where(eq(mailSettingsTable.key, "mailchimp_api_key"));
    await db.delete(mailSettingsTable).where(eq(mailSettingsTable.key, "mailchimp_service_list_id"));
    await db.delete(mailSettingsTable).where(eq(mailSettingsTable.key, "mailchimp_newsletter_list_id"));
    res.json({ status: "removed" });
  } catch (err) {
    res.status(500).json({ error: "Failed to remove API key" });
  }
});

router.get("/webhooks/settings/mail/lists", async (_req: Request, res: Response) => {
  try {
    const apiKey = await getSetting("mailchimp_api_key");
    if (!apiKey) {
      res.status(400).json({ error: "No API key configured" });
      return;
    }
    const dc = extractDc(apiKey);
    if (!dc) {
      res.status(400).json({ error: "Invalid API key format" });
      return;
    }
    const resp = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists?count=100`, {
      headers: { Authorization: mailchimpBasicAuth(apiKey) },
    });
    if (!resp.ok) {
      const err = await resp.text();
      res.status(resp.status).json({ error: "Mailchimp API error", details: err });
      return;
    }
    const data = await resp.json() as { lists: Array<{ id: string; name: string; stats: { member_count: number } }> };
    const lists = data.lists.map((l) => ({
      id: l.id,
      name: l.name,
      memberCount: l.stats.member_count,
    }));
    res.json({ lists });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch Mailchimp lists" });
  }
});

export async function addToMailchimpList(
  listId: string,
  email: string,
  firstName?: string,
  lastName?: string
): Promise<{ ok: boolean; status: number; detail?: string }> {
  const apiKey = await getSetting("mailchimp_api_key");
  if (!apiKey || !listId) return { ok: false, status: 0, detail: "No API key or list ID" };
  const dc = extractDc(apiKey);
  if (!dc) return { ok: false, status: 0, detail: "Invalid API key format" };
  const resp = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${listId}/members`, {
    method: "POST",
    headers: {
      Authorization: mailchimpBasicAuth(apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email_address: email,
      status: "subscribed",
      merge_fields: {
        ...(firstName ? { FNAME: firstName } : {}),
        ...(lastName ? { LNAME: lastName } : {}),
      },
    }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    return { ok: false, status: resp.status, detail };
  }
  return { ok: true, status: resp.status };
}

export type SmtpEncryption = "none" | "starttls" | "ssl";

const VALID_ENCRYPTIONS: ReadonlySet<SmtpEncryption> = new Set(["none", "starttls", "ssl"]);

export function encryptionToTransportOptions(
  enc: SmtpEncryption,
): { secure: boolean; requireTLS?: boolean; ignoreTLS?: boolean } {
  if (enc === "ssl") return { secure: true };
  if (enc === "starttls") return { secure: false, requireTLS: true };
  return { secure: false, ignoreTLS: true };
}

function deriveEncryptionFromLegacy(
  legacySecure: string | null,
  port: string | null,
): SmtpEncryption {
  if (legacySecure === "true") return "ssl";
  const portNum = port ? Number(port) : NaN;
  if (Number.isInteger(portNum) && portNum === 465) return "ssl";
  return "starttls";
}

let encryptionMigrationPromise: Promise<void> | null = null;

async function ensureEncryptionMigrated(): Promise<void> {
  if (encryptionMigrationPromise) return encryptionMigrationPromise;
  encryptionMigrationPromise = (async () => {
    try {
      const existing = await db
        .select()
        .from(mailSettingsTable)
        .where(eq(mailSettingsTable.key, "smtp_encryption"));
      if (existing.length > 0) return;

      const legacyRows = await db
        .select()
        .from(mailSettingsTable)
        .where(eq(mailSettingsTable.key, "smtp_secure"));
      const portRows = await db
        .select()
        .from(mailSettingsTable)
        .where(eq(mailSettingsTable.key, "smtp_port"));

      if (legacyRows.length === 0 && portRows.length === 0) return;

      const legacySecure = legacyRows.length > 0 ? legacyRows[0].value : null;
      const port = portRows.length > 0 ? portRows[0].value : null;
      const encryption = deriveEncryptionFromLegacy(legacySecure, port);
      await db.insert(mailSettingsTable).values({ key: "smtp_encryption", value: encryption });
      console.log(
        `[mail-settings] migrated smtp_secure=${legacySecure} (port=${port}) -> smtp_encryption=${encryption}`,
      );
    } catch (err) {
      console.error("[mail-settings] encryption migration failed:", err);
      encryptionMigrationPromise = null;
    }
  })();
  return encryptionMigrationPromise;
}

ensureEncryptionMigrated().catch(() => {});

router.get("/webhooks/settings/smtp", async (_req: Request, res: Response) => {
  try {
    await ensureEncryptionMigrated().catch(() => {});
    const host = await getSetting("smtp_host");
    const port = await getSetting("smtp_port");
    const user = await getSetting("smtp_user");
    const password = await getSetting("smtp_password");
    const fromEmail = await getSetting("smtp_from_email");
    const fromName = await getSetting("smtp_from_name");
    const storedEncryption = await getSetting("smtp_encryption");
    const legacySecure = await getSetting("smtp_secure");
    const encryption: SmtpEncryption =
      storedEncryption && VALID_ENCRYPTIONS.has(storedEncryption as SmtpEncryption)
        ? (storedEncryption as SmtpEncryption)
        : deriveEncryptionFromLegacy(legacySecure, port);
    res.json({
      host: host || "",
      port: port || "587",
      user: user || "",
      hasPassword: !!password,
      fromEmail: fromEmail || "",
      fromName: fromName || "",
      encryption,
      secure: encryption === "ssl",
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load SMTP settings" });
  }
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseFromHeader(from: string): { email: string; name?: string } | null {
  const trimmed = from.trim();
  const m = trimmed.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (m) {
    const name = m[1].trim();
    const email = m[2].trim();
    if (!EMAIL_RE.test(email)) return null;
    return { email, name: name || undefined };
  }
  if (EMAIL_RE.test(trimmed)) return { email: trimmed };
  return null;
}

router.put("/webhooks/settings/smtp", async (req: Request, res: Response) => {
  try {
    const { host, port, user, password, fromEmail, fromName, from, secure, encryption } = req.body;

    let encryptionToStore: SmtpEncryption | undefined;
    if (encryption !== undefined) {
      const e = String(encryption).trim().toLowerCase();
      if (!VALID_ENCRYPTIONS.has(e as SmtpEncryption)) {
        res.status(400).json({
          error: "Encryption must be one of: starttls, ssl, none.",
          field: "encryption",
          code: "SMTP_ENCRYPTION_INVALID",
        });
        return;
      }
      encryptionToStore = e as SmtpEncryption;
    } else if (secure !== undefined) {
      encryptionToStore = secure ? "ssl" : "starttls";
    }

    if (host !== undefined) {
      const h = String(host).trim();
      if (h === "") {
        res.status(400).json({ error: "SMTP host is required.", field: "host", code: "SMTP_HOST_REQUIRED" });
        return;
      }
    }

    let portNum: number | undefined;
    if (port !== undefined && port !== "") {
      const raw = typeof port === "number" ? port : String(port).trim();
      portNum = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        res.status(400).json({ error: "Port must be a whole number between 1 and 65535.", field: "port", code: "SMTP_PORT_INVALID" });
        return;
      }
    }

    if (fromEmail !== undefined && String(fromEmail).trim() !== "") {
      if (!EMAIL_RE.test(String(fromEmail).trim())) {
        res.status(400).json({ error: "From email must be a valid email address (e.g. noreply@example.com).", field: "fromEmail", code: "SMTP_FROM_EMAIL_INVALID" });
        return;
      }
    }

    if (from !== undefined && String(from).trim() !== "") {
      if (!parseFromHeader(String(from))) {
        res.status(400).json({ error: 'From must be an email address or "Name <email@example.com>".', field: "from", code: "SMTP_FROM_INVALID" });
        return;
      }
    }

    if (host !== undefined) await setSetting("smtp_host", String(host).trim());
    if (port !== undefined) await setSetting("smtp_port", portNum !== undefined ? String(portNum) : String(port));
    if (user !== undefined) await setSetting("smtp_user", String(user));
    if (password !== undefined && password !== "") await setSetting("smtp_password", String(password));
    if (fromEmail !== undefined) await setSetting("smtp_from_email", String(fromEmail).trim());
    if (fromName !== undefined) await setSetting("smtp_from_name", String(fromName));
    if (encryptionToStore !== undefined) {
      await setSetting("smtp_encryption", encryptionToStore);
      await setSetting("smtp_secure", encryptionToStore === "ssl" ? "true" : "false");
    }
    res.json({ status: "saved" });
  } catch (err) {
    res.status(500).json({ error: "Failed to save SMTP settings" });
  }
});

router.delete("/webhooks/settings/smtp", async (_req: Request, res: Response) => {
  try {
    const keys = ["smtp_host", "smtp_port", "smtp_user", "smtp_password", "smtp_from_email", "smtp_from_name", "smtp_secure", "smtp_encryption"];
    for (const k of keys) {
      await db.delete(mailSettingsTable).where(eq(mailSettingsTable.key, k));
    }
    res.json({ status: "removed" });
  } catch (err) {
    res.status(500).json({ error: "Failed to remove SMTP settings" });
  }
});

export function mapSmtpError(err: any): { status: number; code: string; error: string } {
  const code = typeof err?.code === "string" ? err.code : "";
  const responseCode = typeof err?.responseCode === "number" ? err.responseCode : undefined;

  if (code === "EDNS" || code === "ENOTFOUND") {
    return { status: 502, code: "SMTP_HOST_NOT_FOUND", error: "Could not find the mail server. Please check the host name." };
  }
  if (code === "ECONNREFUSED") {
    return { status: 502, code: "SMTP_CONNECTION_REFUSED", error: "The mail server refused the connection. Please check the host and port." };
  }
  if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET") {
    return { status: 504, code: "SMTP_CONNECTION_FAILED", error: "Could not connect to the mail server. Please check the host, port, and SSL setting." };
  }
  if (code === "EAUTH" || responseCode === 535 || responseCode === 530) {
    return { status: 401, code: "SMTP_AUTH_FAILED", error: "Authentication failed. Please check the username and password." };
  }
  if (code === "EENVELOPE" || responseCode === 550 || responseCode === 553 || responseCode === 554) {
    return { status: 400, code: "SMTP_RECIPIENT_REJECTED", error: "The mail server rejected the sender or recipient address." };
  }
  if (code === "EMESSAGE") {
    return { status: 400, code: "SMTP_MESSAGE_REJECTED", error: "The mail server rejected the message." };
  }
  return { status: 502, code: "SMTP_UNKNOWN_ERROR", error: "The mail server returned an error. Please check your settings and try again." };
}

router.post("/webhooks/settings/smtp/test", async (req: Request, res: Response) => {
  try {
    const { to } = req.body;
    if (!to || typeof to !== "string" || !EMAIL_RE.test(to.trim())) {
      res.status(400).json({ error: "Please enter a valid recipient email address.", code: "INVALID_RECIPIENT" });
      return;
    }
    const host = await getSetting("smtp_host");
    const port = await getSetting("smtp_port");
    const user = await getSetting("smtp_user");
    const password = await getSetting("smtp_password");
    const fromEmail = await getSetting("smtp_from_email");
    const fromName = await getSetting("smtp_from_name");
    const storedEncryption = await getSetting("smtp_encryption");
    const legacySecure = await getSetting("smtp_secure");
    const encryption: SmtpEncryption =
      storedEncryption && VALID_ENCRYPTIONS.has(storedEncryption as SmtpEncryption)
        ? (storedEncryption as SmtpEncryption)
        : deriveEncryptionFromLegacy(legacySecure, port);

    if (!host || !port || !fromEmail) {
      res.status(400).json({ error: "SMTP host, port and from email are required. Save settings first.", code: "SMTP_NOT_CONFIGURED" });
      return;
    }

    const portNum = parseInt(port, 10);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      res.status(400).json({ error: "Saved SMTP port is invalid. Please update settings.", code: "SMTP_INVALID_PORT" });
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port: portNum,
      ...encryptionToTransportOptions(encryption),
      auth: user && password ? { user, pass: password } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });

    try {
      await transporter.verify();
    } catch (err: any) {
      console.error("[smtp/test] verify failed:", { message: err?.message, code: err?.code, command: err?.command, responseCode: err?.responseCode, response: err?.response });
      const mapped = mapSmtpError(err);
      res.status(mapped.status).json({ error: mapped.error, code: mapped.code });
      return;
    }

    let info;
    try {
      info = await transporter.sendMail({
        from: fromName ? `"${fromName}" <${fromEmail}>` : fromEmail,
        to: to.trim(),
        subject: "SMTP Test — Payment Capture",
        text: "This is a test email sent from the Payment Capture admin panel to verify your SMTP configuration. If you received this, your SMTP settings are working correctly.",
        html: "<p>This is a test email sent from the <strong>Payment Capture</strong> admin panel to verify your SMTP configuration.</p><p>If you received this, your SMTP settings are working correctly.</p>",
      });
    } catch (err: any) {
      console.error("[smtp/test] send failed:", { message: err?.message, code: err?.code, command: err?.command, responseCode: err?.responseCode, response: err?.response });
      const mapped = mapSmtpError(err);
      res.status(mapped.status).json({ error: mapped.error, code: mapped.code });
      return;
    }

    res.json({ status: "sent", messageId: info.messageId, accepted: info.accepted, rejected: info.rejected });
  } catch (err: any) {
    console.error("[smtp/test] unexpected error:", err);
    res.status(500).json({ error: "Unexpected error while sending test email.", code: "SMTP_UNEXPECTED" });
  }
});

// ----------------------------------------------------------------------
// Buyer notification mail template
// ----------------------------------------------------------------------

const BUYER_MAIL_DEFAULT_SUBJECT = "Complete your camp booking";
const BUYER_MAIL_DEFAULT_BODY =
  "Hi {{name}},\n\n" +
  "Thank you for your purchase! To finish your booking, please register " +
  "your child(ren) and confirm a few details using the button below.\n";
const BUYER_MAIL_BUTTON_LABEL = "Complete your booking";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function applyTemplate(template: string, vars: { name: string }): string {
  return template.replace(/\{\{\s*name\s*\}\}/g, vars.name || "there");
}

function buildBuyerEmailHtml(bodyText: string, link: string, logoSrc: string): string {
  const safeBody = escapeHtml(bodyText).replace(/\n/g, "<br>");
  const safeHref = escapeHtml(link);
  return (
    '<div style="margin:0;padding:0;background:#f4f6f8;">' +
    '<div style="max-width:640px;margin:0 auto;padding:24px 16px;">' +
    '<div style="background:#ffffff;border:1px solid #e6e8eb;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.08);">' +
    '<div style="padding:22px 28px;background:linear-gradient(135deg,#0f766e 0%,#049C84 100%);color:#ffffff;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr>' +
    (logoSrc
      ? `<td style="width:52px;vertical-align:middle;padding-right:14px;"><img src="${escapeHtml(logoSrc)}" alt="Terragon" width="44" height="44" style="display:block;border-radius:10px;background:#ffffff;padding:4px;"></td>`
      : "") +
    '<td style="vertical-align:middle;">' +
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;opacity:0.9;">Terragon</div>' +
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;line-height:1.2;margin-top:4px;">Complete your booking</div>' +
    '</td></tr></table></div>' +
    '<div style="padding:30px 28px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#334155;">' +
    safeBody +
    '</div>' +
    '<div style="padding:0 28px 30px;text-align:center;">' +
    `<a href="${safeHref}" style="display:inline-block;background:#049C84;color:#ffffff;` +
    "text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.08em;" +
    'padding:14px 28px;border-radius:999px;text-transform:uppercase;box-shadow:0 8px 18px rgba(4,156,132,0.25);">' +
    BUYER_MAIL_BUTTON_LABEL +
    '</a>' +
    '</div>' +
    '<div style="padding:0 28px 26px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#64748b;text-align:center;">' +
    'If the button does not work, copy and paste this link into your browser:<br>' +
    `<a href="${safeHref}" style="color:#049C84;word-break:break-all;">${safeHref}</a>` +
    '</div>' +
    '</div></div></div>'
  );
}

function buildBuyerEmailText(bodyText: string, link: string): string {
  return `${bodyText}\n\n${BUYER_MAIL_BUTTON_LABEL}: ${link}\n`;
}

router.get("/webhooks/settings/buyer-mail", async (_req: Request, res: Response) => {
  try {
    const subject = await getSetting("buyer_mail_subject");
    const body = await getSetting("buyer_mail_body");
    res.json({
      subject: subject ?? BUYER_MAIL_DEFAULT_SUBJECT,
      body: body ?? BUYER_MAIL_DEFAULT_BODY,
      buttonLabel: BUYER_MAIL_BUTTON_LABEL,
      defaults: {
        subject: BUYER_MAIL_DEFAULT_SUBJECT,
        body: BUYER_MAIL_DEFAULT_BODY,
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to load buyer mail template" });
  }
});

router.put("/webhooks/settings/buyer-mail", async (req: Request, res: Response) => {
  try {
    const { subject, body } = req.body as { subject?: string; body?: string };
    if (subject !== undefined) {
      const s = String(subject).trim();
      if (s === "") {
        res.status(400).json({ error: "Subject cannot be empty.", field: "subject" });
        return;
      }
      if (s.length > 200) {
        res.status(400).json({ error: "Subject must be 200 characters or fewer.", field: "subject" });
        return;
      }
      await setSetting("buyer_mail_subject", s);
    }
    if (body !== undefined) {
      const b = String(body);
      if (b.length > 10000) {
        res.status(400).json({ error: "Body must be 10000 characters or fewer.", field: "body" });
        return;
      }
      await setSetting("buyer_mail_body", b);
    }
    res.json({ status: "saved" });
  } catch (err) {
    res.status(500).json({ error: "Failed to save buyer mail template" });
  }
});

export interface BuyerMailSendResult {
  ok: boolean;
  skippedReason?: string;
  error?: string;
  messageId?: string;
  smtpHost?: string;
}

/**
 * Send the buyer-notification email using the saved template + SMTP settings.
 * Resolves with { ok: true } on success, { ok: false, skippedReason } when the
 * SMTP config is incomplete (treated as a no-op), or { ok: false, error } on
 * a delivery failure. Never throws.
 */
export async function sendBuyerNotificationEmail(args: {
  toEmail: string;
  buyerName: string;
  link: string;
}): Promise<BuyerMailSendResult> {
  const { toEmail, buyerName, link } = args;
  if (!toEmail || !EMAIL_RE.test(toEmail)) {
    return { ok: false, skippedReason: "Invalid recipient email" };
  }
  try {
    const host = await getSetting("smtp_host");
    const port = await getSetting("smtp_port");
    const user = await getSetting("smtp_user");
    const password = await getSetting("smtp_password");
    const fromEmail = await getSetting("smtp_from_email");
    const fromName = await getSetting("smtp_from_name");
    const storedEncryption = await getSetting("smtp_encryption");
    const legacySecure = await getSetting("smtp_secure");

    if (!host || !port || !fromEmail) {
      return { ok: false, skippedReason: "SMTP not configured" };
    }
    const portNum = parseInt(port, 10);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, skippedReason: "Invalid SMTP port" };
    }
    const encryption: SmtpEncryption =
      storedEncryption && VALID_ENCRYPTIONS.has(storedEncryption as SmtpEncryption)
        ? (storedEncryption as SmtpEncryption)
        : deriveEncryptionFromLegacy(legacySecure, port);

    const subjectTpl = (await getSetting("buyer_mail_subject")) ?? BUYER_MAIL_DEFAULT_SUBJECT;
    const bodyTpl = (await getSetting("buyer_mail_body")) ?? BUYER_MAIL_DEFAULT_BODY;
    const subject = applyTemplate(subjectTpl, { name: buyerName });
    const renderedBody = applyTemplate(bodyTpl, { name: buyerName });

    // Extract logo as a proper inline CID attachment — embedding base64 data URIs
    // directly in HTML triggers spam/security filters on most providers.
    const logoCid = "terragon-logo@booking-notification";
    const logoBase64 = terragonLogoDataUri
      ? terragonLogoDataUri.replace(/^data:[^;]+;base64,/, "")
      : null;
    const attachments = logoBase64
      ? [{ filename: "terragon-logo.png", content: Buffer.from(logoBase64, "base64"), cid: logoCid, contentType: "image/png" }]
      : [];
    const logoSrc = logoBase64 ? `cid:${logoCid}` : "";

    const transporter = nodemailer.createTransport({
      host,
      port: portNum,
      ...encryptionToTransportOptions(encryption),
      auth: user && password ? { user, pass: password } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });

    const info = await transporter.sendMail({
      from: fromName ? `"${fromName}" <${fromEmail}>` : fromEmail,
      to: toEmail,
      subject,
      text: buildBuyerEmailText(renderedBody, link),
      html: buildBuyerEmailHtml(renderedBody, link, logoSrc),
      attachments,
    });
    return { ok: true, messageId: info.messageId, smtpHost: host };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err), smtpHost: host };
  }
}

export { getSetting };

export default router;
