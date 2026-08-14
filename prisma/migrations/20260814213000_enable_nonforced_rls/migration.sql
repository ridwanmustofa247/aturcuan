-- Defense in depth for the server-only Prisma application.
--
-- RLS is intentionally not forced: the current Prisma connection uses the
-- table-owning database role, so existing server-side traffic keeps working.
-- Supabase Data API must remain disabled until explicit policies are added.
DO $$
DECLARE
  table_record record;
BEGIN
  FOR table_record IN
    SELECT namespace.nspname AS schema_name, relation.relname AS table_name
    FROM pg_class AS relation
    INNER JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',
      table_record.schema_name,
      table_record.table_name
    );
    EXECUTE format(
      'ALTER TABLE %I.%I NO FORCE ROW LEVEL SECURITY',
      table_record.schema_name,
      table_record.table_name
    );
  END LOOP;
END
$$;
