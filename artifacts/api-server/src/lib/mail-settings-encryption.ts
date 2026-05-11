import { db } from "@workspace/db";
import { mailSettingsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  encryptValue,
  decryptValue,
  isEncrypted,
  getActiveKeyId,
  getPayloadKeyId,
} from "./crypto.js";

/**
 * Settings keys whose values must be encrypted at rest.
 * Adding a new sensitive key here will cause the next startup migration to
 * encrypt any existing plaintext value.
 */
export const ENCRYPTED_KEYS = new Set<string>([
  "mailchimp_api_key",
  "smtp_password",
]);

/**
 * Result of a re-encryption pass over the mail_settings table.
 * - encryptedPlaintext: rows that were stored as plaintext and have now been
 *   encrypted with the active key.
 * - rotated: rows that were already encrypted with an older key id and have
 *   been re-encrypted with the active key id.
 * - skipped: rows that already use the active key id (no change).
 * - failed: rows that could not be decrypted (missing/wrong key).
 */
export type ReencryptReport = {
  activeKeyId: string;
  scanned: number;
  encryptedPlaintext: string[];
  rotated: string[];
  skipped: string[];
  failed: Array<{ key: string; error: string }>;
};

/**
 * Re-encrypts every encrypted row in `mail_settings` so that every value uses
 * the currently active key id. Plaintext rows are encrypted; rows already on
 * the active key id are left untouched. Decrypt failures are reported in the
 * returned `failed` array rather than thrown so a single bad row does not
 * abort the whole rotation.
 */
export async function reencryptAll(): Promise<ReencryptReport> {
  const activeKeyId = getActiveKeyId();
  const report: ReencryptReport = {
    activeKeyId,
    scanned: 0,
    encryptedPlaintext: [],
    rotated: [],
    skipped: [],
    failed: [],
  };
  const rows = await db.select().from(mailSettingsTable);
  for (const row of rows) {
    if (!ENCRYPTED_KEYS.has(row.key)) continue;
    report.scanned += 1;

    if (!isEncrypted(row.value)) {
      const encrypted = encryptValue(row.value);
      await db
        .update(mailSettingsTable)
        .set({ value: encrypted, updatedAt: new Date() })
        .where(eq(mailSettingsTable.key, row.key));
      report.encryptedPlaintext.push(row.key);
      continue;
    }

    const currentKeyId = getPayloadKeyId(row.value);
    if (currentKeyId === activeKeyId) {
      report.skipped.push(row.key);
      continue;
    }

    try {
      const plaintext = decryptValue(row.value);
      const reEncrypted = encryptValue(plaintext);
      await db
        .update(mailSettingsTable)
        .set({ value: reEncrypted, updatedAt: new Date() })
        .where(eq(mailSettingsTable.key, row.key));
      report.rotated.push(row.key);
    } catch (err) {
      report.failed.push({
        key: row.key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return report;
}

let migrationPromise: Promise<ReencryptReport> | null = null;

/**
 * Idempotent helper used at server startup to ensure every encrypted row is
 * up-to-date with the active key. Subsequent calls return the same in-flight
 * promise so the migration runs at most once per process.
 */
export function ensureEncryptedAtRest(): Promise<ReencryptReport> {
  if (!migrationPromise) {
    migrationPromise = reencryptAll().catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }
  return migrationPromise;
}
