-- Same reasoning as 20261205080000_rls_missing_tables: Prisma uses the service_role
-- key, which bypasses RLS, so app behavior is unaffected. This only blocks direct
-- anon/authenticated access via the Supabase API.

ALTER TABLE "PostReview" ENABLE ROW LEVEL SECURITY;
