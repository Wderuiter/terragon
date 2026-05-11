import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const settingsStore = new Map<string, string>();

vi.mock("@workspace/db", () => {
  const where = (_cond: unknown) => Promise.resolve([] as Array<{ value: string }>);
  const fromChain = { where };
  const selectChain = { from: () => fromChain };
  const updateChain = { set: () => ({ where: () => Promise.resolve() }) };
  const deleteChain = { where: () => Promise.resolve() };
  const insertChain = { values: () => Promise.resolve() };
  return {
    db: {
      select: () => selectChain,
      update: () => updateChain,
      delete: () => deleteChain,
      insert: () => insertChain,
    },
  };
});

vi.mock("@workspace/db/schema", () => ({
  mailSettingsTable: { key: "key" },
}));

vi.mock("drizzle-orm", () => ({
  eq: (_a: unknown, _b: unknown) => ({}),
}));

import router, { mapSmtpError, encryptionToTransportOptions } from "./mail-settings.js";

describe("mapSmtpError", () => {
  beforeEach(() => settingsStore.clear());

  it("maps EDNS to SMTP_HOST_NOT_FOUND (502)", () => {
    const r = mapSmtpError({ code: "EDNS" });
    expect(r.code).toBe("SMTP_HOST_NOT_FOUND");
    expect(r.status).toBe(502);
    expect(r.error).toMatch(/host name/i);
  });

  it("maps ENOTFOUND to SMTP_HOST_NOT_FOUND", () => {
    const r = mapSmtpError({ code: "ENOTFOUND" });
    expect(r.code).toBe("SMTP_HOST_NOT_FOUND");
    expect(r.status).toBe(502);
  });

  it("maps ECONNREFUSED to SMTP_CONNECTION_REFUSED (502)", () => {
    const r = mapSmtpError({ code: "ECONNREFUSED" });
    expect(r.code).toBe("SMTP_CONNECTION_REFUSED");
    expect(r.status).toBe(502);
    expect(r.error).toMatch(/refused/i);
  });

  it.each(["ETIMEDOUT", "ECONNECTION", "ESOCKET"])(
    "maps %s to SMTP_CONNECTION_FAILED (504)",
    (code) => {
      const r = mapSmtpError({ code });
      expect(r.code).toBe("SMTP_CONNECTION_FAILED");
      expect(r.status).toBe(504);
    },
  );

  it("maps EAUTH to SMTP_AUTH_FAILED (401)", () => {
    const r = mapSmtpError({ code: "EAUTH" });
    expect(r.code).toBe("SMTP_AUTH_FAILED");
    expect(r.status).toBe(401);
    expect(r.error).toMatch(/username and password/i);
  });

  it.each([535, 530])("maps responseCode %i to SMTP_AUTH_FAILED", (responseCode) => {
    const r = mapSmtpError({ responseCode });
    expect(r.code).toBe("SMTP_AUTH_FAILED");
    expect(r.status).toBe(401);
  });

  it("maps EENVELOPE to SMTP_RECIPIENT_REJECTED (400)", () => {
    const r = mapSmtpError({ code: "EENVELOPE" });
    expect(r.code).toBe("SMTP_RECIPIENT_REJECTED");
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/sender or recipient/i);
  });

  it.each([550, 553, 554])("maps responseCode %i to SMTP_RECIPIENT_REJECTED", (responseCode) => {
    const r = mapSmtpError({ responseCode });
    expect(r.code).toBe("SMTP_RECIPIENT_REJECTED");
    expect(r.status).toBe(400);
  });

  it("maps EMESSAGE to SMTP_MESSAGE_REJECTED (400)", () => {
    const r = mapSmtpError({ code: "EMESSAGE" });
    expect(r.code).toBe("SMTP_MESSAGE_REJECTED");
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/rejected the message/i);
  });

  it("falls back to SMTP_UNKNOWN_ERROR (502) for unknown codes", () => {
    const r = mapSmtpError({ code: "ESOMETHINGELSE" });
    expect(r.code).toBe("SMTP_UNKNOWN_ERROR");
    expect(r.status).toBe(502);
  });

  it("falls back to SMTP_UNKNOWN_ERROR for empty error object", () => {
    const r = mapSmtpError({});
    expect(r.code).toBe("SMTP_UNKNOWN_ERROR");
  });

  it("does not leak the raw error message", () => {
    const raw = "Error: connect ECONNREFUSED 127.0.0.1:25 with secret token abc123";
    const r = mapSmtpError({ code: "ECONNREFUSED", message: raw });
    expect(r.error).not.toContain("ECONNREFUSED");
    expect(r.error).not.toContain("abc123");
    expect(r.error).not.toContain("127.0.0.1");
  });
});

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use(router);
  return app;
}

describe("PUT /webhooks/settings/smtp validation", () => {
  it("rejects empty host with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ host: "" });
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
    expect(res.body.error).toMatch(/host/i);
    expect(res.body.error).toMatch(/required/i);
  });

  it("rejects whitespace-only host with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ host: "   " });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/host/i);
  });

  it("rejects port 0 with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ port: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/port/i);
    expect(res.body.error).toMatch(/1 and 65535/);
  });

  it("rejects port above 65535 with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ port: 70000 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/port/i);
  });

  it("rejects non-integer port with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ port: "abc" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/port/i);
  });

  it("rejects invalid from email with a friendly 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ fromEmail: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/email/i);
  });

  it("does not leak raw error text in validation responses", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ port: -1 });
    expect(res.status).toBe(400);
    expect(res.body.error).not.toMatch(/stack|TypeError|Error:/);
  });

  it.each(["starttls", "ssl", "none"])(
    "accepts encryption=%s",
    async (encryption) => {
      const res = await request(makeApp())
        .put("/webhooks/settings/smtp")
        .send({ encryption });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("saved");
    },
  );

  it("rejects unknown encryption value with 400 + field/code", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ encryption: "foo" });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe("encryption");
    expect(res.body.code).toBe("SMTP_ENCRYPTION_INVALID");
    expect(res.body.error).toMatch(/encryption/i);
  });

  it("rejects empty-string encryption with 400", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ encryption: "" });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe("encryption");
  });
});

describe("legacy migration derivation", () => {
  it("legacy secure=true => ssl regardless of port", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ secure: true });
    expect(res.status).toBe(200);
  });

  it("legacy secure=false => starttls", async () => {
    const res = await request(makeApp())
      .put("/webhooks/settings/smtp")
      .send({ secure: false });
    expect(res.status).toBe(200);
  });
});

describe("encryptionToTransportOptions", () => {
  it("maps ssl to { secure: true }", () => {
    const opts = encryptionToTransportOptions("ssl");
    expect(opts.secure).toBe(true);
    expect(opts.requireTLS).toBeUndefined();
    expect(opts.ignoreTLS).toBeUndefined();
  });

  it("maps starttls to { secure: false, requireTLS: true }", () => {
    const opts = encryptionToTransportOptions("starttls");
    expect(opts.secure).toBe(false);
    expect(opts.requireTLS).toBe(true);
    expect(opts.ignoreTLS).toBeUndefined();
  });

  it("maps none to { secure: false, ignoreTLS: true }", () => {
    const opts = encryptionToTransportOptions("none");
    expect(opts.secure).toBe(false);
    expect(opts.ignoreTLS).toBe(true);
    expect(opts.requireTLS).toBeUndefined();
  });
});
