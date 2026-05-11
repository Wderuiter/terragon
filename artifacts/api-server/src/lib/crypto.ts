import { createCipheriv, createDecipheriv, randomBytes, createHash } from "crypto";

const ENC_PREFIX = "enc:v1:";
const ALGO = "aes-256-gcm";
const KEY_ID_RE = /^[A-Za-z0-9_-]+$/;

export const DEFAULT_KEY_ID = "default";

type KeyRegistry = {
  activeKeyId: string;
  legacyKeyId: string;
  keys: Map<string, Buffer>;
};

let cachedRegistry: KeyRegistry | null = null;

function deriveKey(raw: string): Buffer {
  let key: Buffer;
  try {
    const buf = Buffer.from(raw, "base64");
    key = buf.length === 32 ? buf : createHash("sha256").update(raw).digest();
  } catch {
    key = createHash("sha256").update(raw).digest();
  }
  return key;
}

function loadRegistry(): KeyRegistry {
  if (cachedRegistry) return cachedRegistry;

  const raw = process.env.MAIL_SETTINGS_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "MAIL_SETTINGS_ENCRYPTION_KEY is not set. Cannot encrypt/decrypt mail credentials.",
    );
  }

  const activeKeyIdRaw = process.env.MAIL_SETTINGS_ENCRYPTION_KEY_ID?.trim();
  const activeKeyId = activeKeyIdRaw && activeKeyIdRaw.length > 0 ? activeKeyIdRaw : DEFAULT_KEY_ID;
  if (!KEY_ID_RE.test(activeKeyId)) {
    throw new Error(
      `MAIL_SETTINGS_ENCRYPTION_KEY_ID must match ${KEY_ID_RE} (got "${activeKeyId}").`,
    );
  }

  const keys = new Map<string, Buffer>();
  keys.set(activeKeyId, deriveKey(raw));

  const oldKeysRaw = process.env.MAIL_SETTINGS_ENCRYPTION_OLD_KEYS;
  if (oldKeysRaw && oldKeysRaw.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(oldKeysRaw);
    } catch (err) {
      throw new Error(
        "MAIL_SETTINGS_ENCRYPTION_OLD_KEYS must be a JSON object like {\"oldId\":\"keyMaterial\"}.",
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(
        "MAIL_SETTINGS_ENCRYPTION_OLD_KEYS must be a JSON object of {keyId: keyMaterial}.",
      );
    }
    for (const [id, material] of Object.entries(parsed as Record<string, unknown>)) {
      if (!KEY_ID_RE.test(id)) {
        throw new Error(
          `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS contains invalid key id "${id}". Allowed: ${KEY_ID_RE}.`,
        );
      }
      if (typeof material !== "string" || material.length === 0) {
        throw new Error(
          `MAIL_SETTINGS_ENCRYPTION_OLD_KEYS["${id}"] must be a non-empty string.`,
        );
      }
      if (!keys.has(id)) {
        keys.set(id, deriveKey(material));
      }
    }
  }

  const legacyKeyIdRaw = process.env.MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID?.trim();
  const legacyKeyId = legacyKeyIdRaw && legacyKeyIdRaw.length > 0 ? legacyKeyIdRaw : activeKeyId;
  if (!keys.has(legacyKeyId)) {
    throw new Error(
      `MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID="${legacyKeyId}" does not match the active key or any entry in MAIL_SETTINGS_ENCRYPTION_OLD_KEYS.`,
    );
  }

  cachedRegistry = { activeKeyId, legacyKeyId, keys };
  return cachedRegistry;
}

export function resetKeyRegistryForTests(): void {
  cachedRegistry = null;
}

export function getActiveKeyId(): string {
  return loadRegistry().activeKeyId;
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
}

function parsePayload(payload: string): { keyId: string; data: Buffer } {
  const registry = loadRegistry();
  const body = payload.slice(ENC_PREFIX.length);
  const colonIdx = body.indexOf(":");
  if (colonIdx > 0) {
    const candidate = body.slice(0, colonIdx);
    if (KEY_ID_RE.test(candidate)) {
      return { keyId: candidate, data: Buffer.from(body.slice(colonIdx + 1), "base64") };
    }
  }
  // Legacy payload (pre-rotation format): no key id stored.
  return { keyId: registry.legacyKeyId, data: Buffer.from(body, "base64") };
}

/**
 * Returns the key id used to encrypt the given payload, or null if the value
 * is not an encrypted payload at all. Useful for re-encryption flows that need
 * to detect stale rows.
 */
export function getPayloadKeyId(value: string | null | undefined): string | null {
  if (!isEncrypted(value)) return null;
  return parsePayload(value as string).keyId;
}

export function encryptValue(plaintext: string): string {
  const registry = loadRegistry();
  const key = registry.keys.get(registry.activeKeyId)!;
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const body = Buffer.concat([iv, tag, ct]).toString("base64");
  return `${ENC_PREFIX}${registry.activeKeyId}:${body}`;
}

export function decryptValue(payload: string): string {
  if (!isEncrypted(payload)) return payload;
  const registry = loadRegistry();
  const { keyId, data } = parsePayload(payload);
  const key = registry.keys.get(keyId);
  if (!key) {
    throw new Error(
      `No mail-settings encryption key registered for keyId "${keyId}". ` +
        `Set MAIL_SETTINGS_ENCRYPTION_OLD_KEYS to include it, or restore the matching key.`,
    );
  }
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const ct = data.subarray(28);
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString("utf8");
}
