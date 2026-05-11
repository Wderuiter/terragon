# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM (dedicated `payment_capture` database via `APP_DATABASE` env var). **CRITICAL: `DATABASE_URL` points to the default database, NOT the app database. For ALL manual psql/SQL operations, ALWAYS connect to `payment_capture` explicitly.** Use: `psql "$(echo $DATABASE_URL | sed 's|/[^/]*$|/payment_capture|')"`. Never use bare `$DATABASE_URL` for queries or updates.
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Architecture

- **admin-panel** (web artifact at `/`): Static HTML pages served by Vite — Payments (`/`), Overview (`/overview/`), Settings (`/settings/`), Raw Webhooks (`/webhooks/`). Pages fetch data from `/api/...` endpoints.
- **api-server** (API artifact at `/api`): Express server handling webhook ingestion, data APIs, buyer forms, mail settings. No HTML pages.

## Features

### UI Pages (admin-panel web artifact)
- **Payments page** (`/`) — grouped payments view by event → buyer with children, survey data, and ticket management
- **Overview page** (`/overview/`) — flat sortable/searchable table with CSV export
- **Settings page** (`/settings/`) — Mailchimp API key configuration and mailing list selection
- **Raw Webhooks page** (`/webhooks/`) — browse captured webhooks with auto-refresh

### API Endpoints (api-server)
- **Webhook endpoint**: `POST /api/webhooks/payment-notification` — captures all incoming payment notification data (headers, body, query params, method, IP)
- **Supports all HTTP methods** (GET, POST, PUT, etc.) on the same endpoint
- **Webhook logs API**: `GET /api/webhooks/logs` — returns captured webhooks, newest first (supports `limit` and `offset` query params)
- **Ticket revocation**: `POST /api/webhooks/revoke-ticket` — revoke individual tickets with confirmation dialog
- **Revoked tickets list**: `GET /api/webhooks/revoked-tickets` — returns map of revoked ticket IDs to revocation timestamps
- **Mailchimp integration**: Buyers who give email consent are auto-added to configured Mailchimp service list; newsletter subscribers are auto-added to newsletter list
- **Mail settings API**: `GET/PUT /api/webhooks/settings/mail`, `DELETE /api/webhooks/settings/mail/api-key`, `GET /api/webhooks/settings/mail/lists`
- **Authentication**: Session-based login protects all admin pages (Payments, Overview, Settings, Webhooks) and their API endpoints. The buyer form (edit children) remains public. Login rate limited to 10 attempts per minute per IP. Agent test account: credentials stored in `AGENT_TEST_EMAIL` and `AGENT_TEST_PASSWORD` env vars.
- **Login page**: `/login/` — redirects back to the original page after login
- **SSE real-time updates**: All pages auto-refresh data via Server-Sent Events at `/api/events/stream`
- **Structured tickets table**: `tickets` table with columns id, ticket_id (unique), ticket_name, price, buyer_email, buyer_name, payment_id, payment_amount, webhook_log_id, received_at, event_id — auto-populated on webhook arrival
- **Events table**: `events` table with columns id, event_id (unique), event_name, created_at, updated_at — auto-upserted when webhooks include event_id/event_name
- **Tickets API**: `GET /api/webhooks/tickets` — returns structured ticket data grouped by event → buyer → payment
- **Backfill script**: `pnpm --filter @workspace/scripts run backfill-tickets` — backfills tickets table from existing webhook_logs (updates event_id on conflict)
- **Database tables**: `webhook_logs`, `child_info`, `buyer_info` (incl. `buyer_name`), `revoked_tickets`, `mail_settings`, `admin_users`, `tickets`, `events`

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
