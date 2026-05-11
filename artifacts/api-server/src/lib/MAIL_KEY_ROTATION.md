# Rotating the mail-settings encryption key

Mail credentials (Mailchimp API key, SMTP password) in the `mail_settings`
table are encrypted with AES-256-GCM. The key material lives entirely in
environment variables, and every encrypted row is tagged with the id of the
key that produced it. This lets us swap keys without permanently locking
ourselves out of existing rows.

## Payload format

Every encrypted value stored in the database looks like:

```
enc:v1:<keyId>:<base64(iv||tag||ciphertext)>
```

Older rows written before key-id support may use the legacy form
`enc:v1:<base64(...)>` — these are decrypted with whichever key id is
configured as the legacy key (see `MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID`
below) and are upgraded to the tagged format on the next rotation pass.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `MAIL_SETTINGS_ENCRYPTION_KEY` | yes | The active key material (used to encrypt every new write). 32 raw bytes base64-encoded is preferred; any other string is hashed with SHA-256. |
| `MAIL_SETTINGS_ENCRYPTION_KEY_ID` | no (default: `default`) | Short id of the active key. Allowed chars: `A-Za-z0-9_-`. Stored alongside every payload encrypted by this key. |
| `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS` | no | JSON object mapping `{"oldId": "oldKeyMaterial", ...}`. These keys are loaded for **decrypt only** so existing rows keep working until they are re-encrypted. |
| `MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID` | no (default: active key id) | Which registered key to use for old `enc:v1:<base64>` payloads that pre-date key-id support. Must match either the active key id or one of the ids in `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS`. |

## Rotation runbook

Assume the current active key is `default` and you want to roll to a new
key `2026q2`.

1. **Generate the new key** (32 random bytes, base64-encoded):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

2. **Stage both keys**, with the new one as active and the previous one
   moved into `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS` so existing rows stay
   readable:

   ```bash
   # before:
   # MAIL_SETTINGS_ENCRYPTION_KEY=<old-key-base64>
   # MAIL_SETTINGS_ENCRYPTION_KEY_ID=default

   # after:
   MAIL_SETTINGS_ENCRYPTION_KEY=<new-key-base64>
   MAIL_SETTINGS_ENCRYPTION_KEY_ID=2026q2
   MAIL_SETTINGS_ENCRYPTION_OLD_KEYS='{"default":"<old-key-base64>"}'
   MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID=default   # only needed if any pre-keyId payloads still exist
   ```

   Deploy this configuration. The app will start, decrypt existing rows
   using the `default` entry from `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS`, and
   begin writing all new values with key id `2026q2`. The startup migration
   (`ensureEncryptedAtRest` → `reencryptAll`) will also opportunistically
   re-encrypt every existing row to the new key.

3. **Run the rotation script** to confirm the migration completed and to
   re-run it on demand:

   ```bash
   pnpm --filter @workspace/api-server run rotate-mail-key
   ```

   The script builds the bundled artifact (`dist/scripts/rotate-mail-encryption-key.mjs`)
   and runs it with the same Node runtime as the server.

   The script prints a JSON report:

   ```json
   {
     "activeKeyId": "2026q2",
     "scanned": 2,
     "encryptedPlaintext": [],
     "rotated": ["mailchimp_api_key", "smtp_password"],
     "skipped": [],
     "failed": []
   }
   ```

   `failed` MUST be empty before continuing. A non-empty `failed` list means
   one or more rows were encrypted with a key id that is not in the current
   registry — restore that key into `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS` and
   re-run.

4. **Retire the old key.** Once the report shows `failed: []` and the
   `rotated` list (combined across runs) covers every previously-encrypted
   row, you can remove the old key from the environment:

   ```bash
   # remove `default` from MAIL_SETTINGS_ENCRYPTION_OLD_KEYS
   MAIL_SETTINGS_ENCRYPTION_OLD_KEYS='{}'
   # MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID is no longer needed; unset it.
   ```

   Deploy again. Re-run the script — it should report
   `rotated: [], encryptedPlaintext: [], failed: []` and a non-empty
   `skipped`. At this point the previous key material can be deleted from
   your secret store.

## Recovery

- If you accidentally remove the old key before rotation completes, restore
  it into `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS` and re-run the script.
- If you lose all copies of a key, the rows it encrypted are unrecoverable
  by design. The Mailchimp/SMTP settings will need to be re-entered through
  the admin panel.
