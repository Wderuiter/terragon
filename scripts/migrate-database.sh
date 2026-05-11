#!/bin/bash
set -euo pipefail

TARGET_DB="${APP_DATABASE:-payment_capture}"

if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL not set"; exit 1
fi

SOURCE_DB=$(echo "$DATABASE_URL" | grep -oP '(?<=/)[^/?]+(?=\?|$)')
if [ "$SOURCE_DB" = "$TARGET_DB" ]; then
  echo "Source and target are the same database ($SOURCE_DB). Nothing to do."; exit 0
fi

TARGET_URL=$(echo "$DATABASE_URL" | sed "s|/$SOURCE_DB|/$TARGET_DB|")
TABLES="admin_users buyer_info child_info events mail_settings revoked_tickets tickets webhook_logs"

echo "=== Database Migration ==="
echo "Source: $SOURCE_DB"
echo "Target: $TARGET_DB"
echo ""

echo "Step 1: Create target database if it does not exist..."
DB_EXISTS=$(psql "$DATABASE_URL" -t -c "SELECT 1 FROM pg_database WHERE datname='$TARGET_DB';" 2>/dev/null | tr -d ' ')
if [ "$DB_EXISTS" = "1" ]; then
  echo "  Database '$TARGET_DB' already exists"
else
  psql "$DATABASE_URL" -c "CREATE DATABASE $TARGET_DB;" 2>/dev/null
  echo "  Created database '$TARGET_DB'"
fi

echo ""
echo "Step 2: Push schema to target database..."
APP_DATABASE="$TARGET_DB" pnpm --filter @workspace/db run push-force 2>&1

echo ""
echo "Step 3: Export data from source database..."
DUMP_FILE="/tmp/db-migration-dump.sql"
TABLE_ARGS=""
for t in $TABLES; do TABLE_ARGS="$TABLE_ARGS -t $t"; done
pg_dump "$DATABASE_URL" --data-only --inserts --no-owner --no-privileges --column-inserts $TABLE_ARGS > "$DUMP_FILE"
DUMP_LINES=$(wc -l < "$DUMP_FILE")
echo "  Exported $DUMP_LINES lines to $DUMP_FILE"

echo ""
echo "Step 4: Import data into target database..."
psql "$TARGET_URL" < "$DUMP_FILE" 2>&1 | grep -E "^(INSERT|ERROR)" || true

echo ""
echo "Step 5: Verify row counts..."
echo "  Source ($SOURCE_DB):"
for t in $TABLES; do
  COUNT=$(psql "$DATABASE_URL" -t -c "SELECT count(*) FROM $t;" 2>/dev/null | tr -d ' ')
  echo "    $t: $COUNT"
done

echo "  Target ($TARGET_DB):"
for t in $TABLES; do
  COUNT=$(psql "$TARGET_URL" -t -c "SELECT count(*) FROM $t;" 2>/dev/null | tr -d ' ')
  echo "    $t: $COUNT"
done

echo ""
echo "Step 6: Verify isolation..."
psql "$TARGET_URL" -c "INSERT INTO events (event_id, event_name) VALUES ('_migration_test', 'Test');" 2>/dev/null
LEAKED=$(psql "$DATABASE_URL" -t -c "SELECT count(*) FROM events WHERE event_id='_migration_test';" 2>/dev/null | tr -d ' ')
psql "$TARGET_URL" -c "DELETE FROM events WHERE event_id='_migration_test';" 2>/dev/null
if [ "$LEAKED" = "0" ]; then
  echo "  OK: Databases are fully isolated"
else
  echo "  FAIL: Data leaked between databases"; exit 1
fi

echo ""
echo "=== Migration complete ==="
echo "Set APP_DATABASE=$TARGET_DB in your environment to use the new database."
