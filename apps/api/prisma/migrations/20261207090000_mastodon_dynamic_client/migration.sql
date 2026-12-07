-- AlterTable
ALTER TABLE "OAuthState" ADD COLUMN "mastodonClientId" TEXT;
ALTER TABLE "OAuthState" ADD COLUMN "mastodonClientSecret" TEXT;
