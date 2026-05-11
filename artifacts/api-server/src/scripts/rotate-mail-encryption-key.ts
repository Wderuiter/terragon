/**
 * Mail-settings encryption key rotation script.
 *
 * Reads the current key registry from environment variables, then re-encrypts
 * every encrypted row in `mail_settings` with the active key. After the run
 * succeeds with no failures, the old key can be retired (removed from
 * MAIL_SETTINGS_ENCRYPTION_OLD_KEYS).
 *
 * See `src/lib/MAIL_KEY_ROTATION.md` for the full operator runbook.
 *
 * Usage:
 *   pnpm --filter @workspace/api-server run rotate-mail-key
 */
import { reencryptAll } from "../lib/mail-settings-encryption.js";
import { getActiveKeyId } from "../lib/crypto.js";

async function main() {
  const activeKeyId = getActiveKeyId();
  console.log(`[rotate-mail-key] active key id: ${activeKeyId}`);
  console.log("[rotate-mail-key] scanning mail_settings...");

  const report = await reencryptAll();

  console.log("[rotate-mail-key] done");
  console.log(JSON.stringify(report, null, 2));

  if (report.failed.length > 0) {
    console.error(
      `[rotate-mail-key] ${report.failed.length} row(s) failed to re-encrypt. ` +
        `Old keys may be missing from MAIL_SETTINGS_ENCRYPTION_OLD_KEYS. ` +
        `Do NOT retire the old key until this is resolved.`,
    );
    process.exit(1);
  }

  if (report.rotated.length === 0 && report.encryptedPlaintext.length === 0) {
    console.log(
      "[rotate-mail-key] nothing to do — all rows already use the active key.",
    );
  } else {
    console.log(
      `[rotate-mail-key] re-encrypted ${report.rotated.length} row(s) and ` +
        `encrypted ${report.encryptedPlaintext.length} plaintext row(s) with key id "${activeKeyId}". ` +
        `It is now safe to retire the previous key.`,
    );
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[rotate-mail-key] failed:", err);
    process.exit(1);
  });
