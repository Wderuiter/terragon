import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  encryptValue,
  decryptValue,
  isEncrypted,
  getActiveKeyId,
  getPayloadKeyId,
  resetKeyRegistryForTests,
} from "./crypto.js";

const KEY_A = Buffer.alloc(32, 1).toString("base64");
const KEY_B = Buffer.alloc(32, 2).toString("base64");

function setEnv(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetKeyRegistryForTests();
}

const ENV_KEYS = [
  "MAIL_SETTINGS_ENCRYPTION_KEY",
  "MAIL_SETTINGS_ENCRYPTION_KEY_ID",
  "MAIL_SETTINGS_ENCRYPTION_OLD_KEYS",
  "MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID",
];

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) saved[k] = process.env[k];
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  resetKeyRegistryForTests();
});

describe("crypto key registry", () => {
  it("encrypts with the active key id and round-trips", () => {
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "v1a",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    const ct = encryptValue("hello world");
    expect(isEncrypted(ct)).toBe(true);
    expect(ct.startsWith("enc:v1:v1a:")).toBe(true);
    expect(getActiveKeyId()).toBe("v1a");
    expect(getPayloadKeyId(ct)).toBe("v1a");
    expect(decryptValue(ct)).toBe("hello world");
  });

  it("decrypts payloads written by an old key still listed in OLD_KEYS", () => {
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "old",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    const ctOld = encryptValue("secret-token");

    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_B,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "new",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: JSON.stringify({ old: KEY_A }),
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    expect(getActiveKeyId()).toBe("new");
    expect(getPayloadKeyId(ctOld)).toBe("old");
    expect(decryptValue(ctOld)).toBe("secret-token");

    const ctNew = encryptValue("secret-token");
    expect(ctNew.startsWith("enc:v1:new:")).toBe(true);
    expect(decryptValue(ctNew)).toBe("secret-token");
  });

  it("decrypts legacy enc:v1:<base64> payloads using the configured legacy key id", () => {
    // Build a legacy payload manually using the v1 format without a key id.
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "old",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    const tagged = encryptValue("legacy-value");
    // Strip the key id segment to reproduce the pre-rotation payload shape.
    const legacyBody = tagged.slice("enc:v1:old:".length);
    const legacyPayload = `enc:v1:${legacyBody}`;

    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_B,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "new",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: JSON.stringify({ old: KEY_A }),
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: "old",
    });
    expect(getPayloadKeyId(legacyPayload)).toBe("old");
    expect(decryptValue(legacyPayload)).toBe("legacy-value");
  });

  it("throws a clear error when a payload references an unknown key id", () => {
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "old",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    const ctOld = encryptValue("oops");

    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_B,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "new",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    expect(() => decryptValue(ctOld)).toThrow(/keyId "old"/);
  });

  it("rejects malformed MAIL_SETTINGS_ENCRYPTION_OLD_KEYS", () => {
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "v1",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: "not-json",
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: undefined,
    });
    expect(() => encryptValue("x")).toThrow(/MAIL_SETTINGS_ENCRYPTION_OLD_KEYS/);
  });

  it("rejects an unknown legacy key id", () => {
    setEnv({
      MAIL_SETTINGS_ENCRYPTION_KEY: KEY_A,
      MAIL_SETTINGS_ENCRYPTION_KEY_ID: "v1",
      MAIL_SETTINGS_ENCRYPTION_OLD_KEYS: undefined,
      MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID: "missing",
    });
    expect(() => encryptValue("x")).toThrow(/MAIL_SETTINGS_ENCRYPTION_LEGACY_KEY_ID/);
  });

  it("isEncrypted returns false for plaintext and getPayloadKeyId returns null", () => {
    expect(isEncrypted("plain")).toBe(false);
    expect(getPayloadKeyId("plain")).toBe(null);
    expect(getPayloadKeyId(null)).toBe(null);
  });
});
