#!/bin/bash
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL not set"
  exit 1
fi

if [ -z "$APP_DATABASE" ]; then
  echo "ERROR: APP_DATABASE not set"
  exit 1
fi

SOURCE_DB=$(echo "$DATABASE_URL" | grep -oP '(?<=/)[^/?]+(?=\?|$)')
NEW_URL=$(echo "$DATABASE_URL" | sed "s|/$SOURCE_DB|/$APP_DATABASE|")

echo "=== Verifying database: $APP_DATABASE ==="

echo ""
echo "1. Checking database exists..."
DB_EXISTS=$(psql "$DATABASE_URL" -t -c "SELECT 1 FROM pg_database WHERE datname='$APP_DATABASE';" 2>/dev/null | tr -d ' ')
if [ "$DB_EXISTS" = "1" ]; then
  echo "   OK: Database '$APP_DATABASE' exists"
else
  echo "   FAIL: Database '$APP_DATABASE' not found"
  exit 1
fi

echo ""
echo "2. Checking all 8 tables exist..."
TABLE_COUNT=$(psql "$NEW_URL" -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';" 2>/dev/null | tr -d ' ')
if [ "$TABLE_COUNT" = "8" ]; then
  echo "   OK: $TABLE_COUNT tables found"
else
  echo "   FAIL: Expected 8 tables, found $TABLE_COUNT"
  exit 1
fi

echo ""
echo "3. Row counts per table:"
psql "$NEW_URL" -c "
SELECT 'admin_users' as table_name, count(*) FROM admin_users UNION ALL
SELECT 'buyer_info', count(*) FROM buyer_info UNION ALL
SELECT 'child_info', count(*) FROM child_info UNION ALL
SELECT 'events', count(*) FROM events UNION ALL
SELECT 'mail_settings', count(*) FROM mail_settings UNION ALL
SELECT 'revoked_tickets', count(*) FROM revoked_tickets UNION ALL
SELECT 'tickets', count(*) FROM tickets UNION ALL
SELECT 'webhook_logs', count(*) FROM webhook_logs
ORDER BY table_name;" 2>/dev/null

echo ""
echo "4. Verifying isolation from heliumdb..."
psql "$NEW_URL" -c "INSERT INTO events (event_id, event_name) VALUES ('_isolation_test', 'Test');" 2>/dev/null
OLD_COUNT=$(psql "$DATABASE_URL" -t -c "SELECT count(*) FROM events WHERE event_id='_isolation_test';" 2>/dev/null | tr -d ' ')
psql "$NEW_URL" -c "DELETE FROM events WHERE event_id='_isolation_test';" 2>/dev/null
if [ "$OLD_COUNT" = "0" ]; then
  echo "   OK: Databases are fully isolated"
else
  echo "   FAIL: Data leaked to heliumdb"
  exit 1
fi

echo ""
echo "=== All checks passed ==="
