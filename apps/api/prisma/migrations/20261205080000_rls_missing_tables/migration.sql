-- Tables added since 20260701_rls_policies that never got RLS enabled.
-- Same reasoning as that migration: Prisma uses the service_role key, which
-- bypasses RLS, so app behavior is unaffected. This only blocks direct
-- anon/authenticated access via the Supabase API.

ALTER TABLE "PostStats" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MediaFolder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MediaAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StorageConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccountGroup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccountGroupMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContentLibrary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LibraryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OAuthClient" ENABLE ROW LEVEL SECURITY;
