import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import request from "supertest";

import buyerFormRouter from "./buyer-form.js";

const LOGO_PATH = path.resolve(
  import.meta.dirname,
  "../../../../lib/brand-assets/src/terragon-logo.png",
);

function makeApp() {
  const app = express();
  app.use(buyerFormRouter);
  return app;
}

describe("buyer-form brand header", () => {
  it("ships the Terragon logo asset in the shared brand-assets package", () => {
    expect(
      existsSync(LOGO_PATH),
      `Expected Terragon logo at ${LOGO_PATH}. The shared @workspace/brand-assets package must contain the source PNG.`,
    ).toBe(true);
  });

  it("embeds the Terragon logo as a base64 data URI in the buyer page", async () => {
    const res = await request(makeApp()).get("/webhooks/buyer/test-hash-123");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toMatch(
      /<header class="brand-header">[\s\S]*<img src="data:image\/png;base64,[A-Za-z0-9+/=]+"[^>]*class="brand-logo"/,
    );
  });

  it("includes the Terragon brand name and tagline in the header", async () => {
    const res = await request(makeApp()).get("/webhooks/buyer/test-hash-123");
    expect(res.text).toContain("Terragon Nature Lab");
    expect(res.text).toContain("Regenerative thinking for the next generation");
  });
});

describe("buyer-form per-event UI shell", () => {
  it("ships the per-event accordion machinery (toggleEvent + event-card markup)", async () => {
    const res = await request(makeApp()).get("/webhooks/buyer/test-hash-456");
    expect(res.status).toBe(200);
    // The page is hydrated client-side, but the script source must contain
    // the per-event helpers and CSS hooks the new design relies on.
    expect(res.text).toContain("function toggleEvent(");
    expect(res.text).toContain("function buildEventRow(");
    expect(res.text).toContain("function getEventStatus(");
    expect(res.text).toContain(".event-card ");
    expect(res.text).toContain("event-badge-complete");
    expect(res.text).toContain("event-badge-partial");
    expect(res.text).toContain("/api/webhooks/buyer/' + BUYER_HASH + '/tickets'");
  });

  it("getEventStatus returns 'Booking complete' when every child is filled and transport is assigned", async () => {
    const res = await request(makeApp()).get("/webhooks/buyer/test-hash-status");
    const html = res.text;
    // Pull the whole getEventStatus + isChildComplete pair out of the inline
    // script so we can exercise the real frontend logic without a browser.
    const fnMatch = html.match(/function getEventStatus\(group\)[\s\S]*?\n {4}\}/);
    expect(fnMatch).not.toBeNull();
    const evaluator = new Function(
      "group",
      "savedChildren",
      "var isChildComplete = function(c) { return !!(c && c.firstName && c.lastName); };" +
      fnMatch![0] +
      "; return getEventStatus(group);"
    );

    const completeGroup = {
      dayWeekTickets: [{ ticket_id: "c1" }, { ticket_id: "c2" }],
      transportTickets: [{ ticket_id: "tr1" }],
    };
    const completeChildren = {
      c1: { firstName: "A", lastName: "B", transportTicketId: "tr1" },
      c2: { firstName: "C", lastName: "D" },
    };
    expect(evaluator(completeGroup, completeChildren)).toEqual({
      label: "Booking complete",
      complete: true,
      kind: "complete",
    });

    const partial = evaluator(
      completeGroup,
      { c1: { firstName: "A", lastName: "B", transportTicketId: "tr1" } },
    );
    expect(partial.kind).toBe("partial");
    expect(partial.label).toBe("1 of 2 children registered");

    const transportOnly = evaluator(
      { dayWeekTickets: [], transportTickets: [{ ticket_id: "tr1" }] },
      {},
    );
    expect(transportOnly.kind).toBe("transport-only");
    expect(transportOnly.complete).toBe(true);

    // 'other'-only group must NOT count as a child registration; with no
    // dayWeek and no transport, it's just 'No tickets'.
    const otherOnly = evaluator(
      { dayWeekTickets: [], transportTickets: [] },
      {},
    );
    expect(otherOnly.kind).toBe("empty");
  });
});

// --- Tests for the GET /webhooks/buyer/:hash/tickets endpoint -------------
//
// The endpoint lives in routes/webhooks.ts and depends on @workspace/db. We
// mock the db layer so the tests have no DB requirement.

// Track the most recent eq() call so the mock's .where() can actually
// filter by buyer email. This catches regressions like leaking another
// buyer's tickets into the response.
let lastEq: { col: string; value: unknown } | null = null;

vi.mock("drizzle-orm", async () => {
  const actual = await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  return {
    ...actual,
    eq: (col: { name?: string }, value: unknown) => {
      lastEq = { col: col?.name ?? String(col), value };
      return { __eq: true, col, value };
    },
  };
});

vi.mock("@workspace/db", () => {
  type Row = Record<string, unknown>;
  type Table = { __name: string };
  const tables: Record<string, Row[]> = {
    buyer_info: [],
    tickets: [],
    events: [],
    revoked_tickets: [],
  };

  const fakeDb = {
    __setRows(name: string, rows: Row[]) {
      tables[name] = rows;
    },
    select(_cols?: Record<string, unknown>) {
      let primary: string | null = null;
      let joinTable: string | null = null;
      // Track join key so we can do a cheap left join in-memory
      let joinFn: ((left: Row, right: Row) => boolean) | null = null;
      let whereCol: string | null = null;
      let whereVal: unknown = null;
      const builder = {
        from(t: Table) {
          primary = t.__name;
          return builder;
        },
        leftJoin(t: Table, cond: unknown) {
          joinTable = t.__name;
          // Hard-coded shape: we only join tickets <-> events on event_id
          joinFn = (l, r) => l.event_id != null && l.event_id === r.event_id;
          void cond;
          return builder;
        },
        where(_cond: unknown) {
          if (lastEq) {
            whereCol = lastEq.col;
            whereVal = lastEq.value;
            lastEq = null;
          }
          return builder;
        },
        then(resolve: (v: Row[]) => void) {
          let left = primary ? tables[primary] : [];
          // Apply the .where(eq(col, value)) filter the endpoint actually uses
          if (whereCol) {
            left = left.filter(r => r[whereCol!] === whereVal);
          }
          if (!joinTable || !joinFn) {
            // Non-joined select: remap snake_case rows to the camelCase
            // shape the endpoint reads back (e.g. `buyer.buyerEmail`).
            if (primary === "revoked_tickets") {
              resolve(left.map(r => ({ ticketId: r.ticket_id })));
              return;
            }
            if (primary === "buyer_info") {
              resolve(left.map(r => ({ buyerEmail: r.buyer_email, nonce: r.nonce })));
              return;
            }
            resolve(left);
            return;
          }
          const right = tables[joinTable];
          const out: Row[] = [];
          for (const l of left) {
            const matches = right.filter(r => joinFn!(l, r));
            if (matches.length === 0) {
              out.push({
                ticketId: l.ticket_id,
                ticketName: l.ticket_name,
                ticketEventId: l.event_id,
                eventRowEventId: null,
                eventName: null,
              });
            } else {
              for (const r of matches) {
                out.push({
                  ticketId: l.ticket_id,
                  ticketName: l.ticket_name,
                  ticketEventId: l.event_id,
                  eventRowEventId: r.event_id,
                  eventName: r.event_name,
                });
              }
            }
          }
          resolve(out);
        },
      };
      // For un-joined select chains (.from(...).then), the .then above still
      // works. For revoked / buyer_info we still need column remapping.
      return builder;
    },
    insert() { return { values: async () => {} }; },
    update() { return { set: () => ({ where: async () => {} }) }; },
    delete() { return { where: async () => {} }; },
  };
  return { db: fakeDb };
});

vi.mock("@workspace/db/schema", () => ({
  buyerInfoTable: { __name: "buyer_info", buyerEmail: { name: "buyer_email" }, nonce: { name: "nonce" } },
  ticketsTable: { __name: "tickets", ticketId: { name: "ticket_id" }, ticketName: { name: "ticket_name" }, eventId: { name: "event_id" }, buyerEmail: { name: "buyer_email" } },
  eventsTable: { __name: "events", eventId: { name: "event_id" }, eventName: { name: "event_name" } },
  revokedTicketsTable: { __name: "revoked_tickets", ticketId: { name: "ticket_id" } },
  webhookLogsTable: { __name: "webhook_logs" },
  childInfoTable: { __name: "child_info" },
  mailSettingsTable: { __name: "mail_settings" },
  adminUsersTable: { __name: "admin_users" },
}));

vi.mock("./mail-settings", () => ({
  addToMailchimpList: async () => ({}),
  getSetting: async () => null,
}));

vi.mock("../lib/sse", () => ({ broadcast: () => {} }));

import { db as mockedDb } from "@workspace/db";
import webhooksRouter from "./webhooks.js";
import { createHash } from "node:crypto";

function tixApp() {
  const app = express();
  app.use((req, _res, next) => {
    // pino-http injects req.log; for these tests, a no-op logger is fine.
    (req as unknown as { log: { info: () => void; error: () => void } }).log = {
      info: () => {},
      error: () => {},
    };
    next();
  });
  app.use(webhooksRouter);
  return app;
}

function hashFor(email: string, nonce: string): string {
  return createHash("sha256").update(email.toLowerCase().trim() + ":" + nonce).digest("hex").slice(0, 16);
}

function setRows(name: string, rows: Record<string, unknown>[]) {
  (mockedDb as unknown as { __setRows: (n: string, r: Record<string, unknown>[]) => void }).__setRows(name, rows);
}

describe("GET /webhooks/buyer/:buyerHash/tickets", () => {
  beforeEach(() => {
    setRows("buyer_info", []);
    setRows("tickets", []);
    setRows("events", []);
    setRows("revoked_tickets", []);
  });

  it("returns 404 when no buyer matches the hash", async () => {
    setRows("buyer_info", [{ buyer_email: "alice@example.com", nonce: "n1" }]);
    const res = await request(tixApp()).get("/webhooks/buyer/no-such-hash/tickets");
    expect(res.status).toBe(404);
  });

  it("groups tickets by event and surfaces orphans in unassignedTickets", async () => {
    const email = "buyer@example.com";
    const nonce = "abc123";
    const hash = hashFor(email, nonce);
    setRows("buyer_info", [{ buyer_email: email, nonce }]);
    setRows("events", [
      { event_id: "evt-antwerp", event_name: "Camp Antwerp" },
      { event_id: "evt-ghent", event_name: "Camp Ghent" },
    ]);
    setRows("tickets", [
      { ticket_id: "t1", ticket_name: "Week 1", event_id: "evt-antwerp", buyer_email: email },
      { ticket_id: "t2", ticket_name: "Transport Monday", event_id: "evt-antwerp", buyer_email: email },
      { ticket_id: "t3", ticket_name: "Day Friday", event_id: "evt-ghent", buyer_email: email },
      { ticket_id: "t4", ticket_name: "Legacy Ticket", event_id: null, buyer_email: email },
      { ticket_id: "t5", ticket_name: "Orphan", event_id: "evt-unknown", buyer_email: email },
    ]);

    const res = await request(tixApp()).get(`/webhooks/buyer/${hash}/tickets`);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(email);
    expect(res.body.events).toHaveLength(2);

    const antwerp = res.body.events.find((e: { eventId: string }) => e.eventId === "evt-antwerp");
    expect(antwerp.eventName).toBe("Camp Antwerp");
    expect(antwerp.tickets.map((t: { ticketId: string }) => t.ticketId).sort()).toEqual(["t1", "t2"]);
    expect(antwerp.tickets.find((t: { ticketId: string }) => t.ticketId === "t1").category).toBe("week");
    expect(antwerp.tickets.find((t: { ticketId: string }) => t.ticketId === "t2").category).toBe("transport");

    const ghent = res.body.events.find((e: { eventId: string }) => e.eventId === "evt-ghent");
    expect(ghent.tickets).toHaveLength(1);
    expect(ghent.tickets[0].category).toBe("day");

    expect(res.body.unassignedTickets.map((t: { ticketId: string }) => t.ticketId).sort()).toEqual(["t4", "t5"]);
  });

  it("filters out revoked tickets from the grouped response", async () => {
    const email = "buyer2@example.com";
    const nonce = "n-rev";
    const hash = hashFor(email, nonce);
    setRows("buyer_info", [{ buyer_email: email, nonce }]);
    setRows("events", [{ event_id: "evt-1", event_name: "E1" }]);
    setRows("tickets", [
      { ticket_id: "keep", ticket_name: "Week 1", event_id: "evt-1", buyer_email: email },
      { ticket_id: "drop", ticket_name: "Week 2", event_id: "evt-1", buyer_email: email },
    ]);
    setRows("revoked_tickets", [{ ticket_id: "drop" }]);

    const res = await request(tixApp()).get(`/webhooks/buyer/${hash}/tickets`);
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].tickets.map((t: { ticketId: string }) => t.ticketId)).toEqual(["keep"]);
  });

  it("classifies non-week/day/transport names as 'other' (not as child tickets)", async () => {
    const email = "other@example.com";
    const nonce = "n-other";
    const hash = hashFor(email, nonce);
    setRows("buyer_info", [{ buyer_email: email, nonce }]);
    setRows("events", [{ event_id: "evt-x", event_name: "Camp X" }]);
    setRows("tickets", [
      { ticket_id: "child1", ticket_name: "Week 1", event_id: "evt-x", buyer_email: email },
      { ticket_id: "merch", ticket_name: "Camp T-shirt", event_id: "evt-x", buyer_email: email },
      { ticket_id: "donation", ticket_name: "Voluntary donation", event_id: "evt-x", buyer_email: email },
    ]);

    const res = await request(tixApp()).get(`/webhooks/buyer/${hash}/tickets`);
    expect(res.status).toBe(200);
    const evt = res.body.events[0];
    const cats: Record<string, string> = {};
    evt.tickets.forEach((t: { ticketId: string; category: string }) => { cats[t.ticketId] = t.category; });
    expect(cats.child1).toBe("week");
    expect(cats.merch).toBe("other");
    expect(cats.donation).toBe("other");
  });

  it("does not return another buyer's tickets (where-clause filtering is enforced)", async () => {
    const email = "mine@example.com";
    const otherEmail = "theirs@example.com";
    const nonce = "n-mine";
    const hash = hashFor(email, nonce);
    setRows("buyer_info", [
      { buyer_email: email, nonce },
      { buyer_email: otherEmail, nonce: "n-other" },
    ]);
    setRows("events", [{ event_id: "evt-shared", event_name: "Shared" }]);
    setRows("tickets", [
      { ticket_id: "mine-1", ticket_name: "Week 1", event_id: "evt-shared", buyer_email: email },
      { ticket_id: "theirs-1", ticket_name: "Week 1", event_id: "evt-shared", buyer_email: otherEmail },
    ]);

    const res = await request(tixApp()).get(`/webhooks/buyer/${hash}/tickets`);
    expect(res.status).toBe(200);
    const ids = res.body.events.flatMap((e: { tickets: { ticketId: string }[] }) => e.tickets.map(t => t.ticketId));
    expect(ids).toEqual(["mine-1"]);
  });

  it("returns a single event with the right shape when only one event exists", async () => {
    const email = "solo@example.com";
    const nonce = "n-solo";
    const hash = hashFor(email, nonce);
    setRows("buyer_info", [{ buyer_email: email, nonce }]);
    setRows("events", [{ event_id: "evt-only", event_name: "Solo Camp" }]);
    setRows("tickets", [
      { ticket_id: "c1", ticket_name: "Week 1", event_id: "evt-only", buyer_email: email },
      { ticket_id: "c2", ticket_name: "Week 2", event_id: "evt-only", buyer_email: email },
      { ticket_id: "tr1", ticket_name: "Transport Monday", event_id: "evt-only", buyer_email: email },
    ]);

    const res = await request(tixApp()).get(`/webhooks/buyer/${hash}/tickets`);
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.unassignedTickets).toHaveLength(0);
    const evt = res.body.events[0];
    expect(evt.eventId).toBe("evt-only");
    expect(evt.eventName).toBe("Solo Camp");
    expect(evt.tickets).toHaveLength(3);
    // Sort order: week before transport
    const cats = evt.tickets.map((t: { category: string }) => t.category);
    expect(cats.indexOf("week")).toBeLessThan(cats.indexOf("transport"));
  });
});
