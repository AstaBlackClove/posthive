import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingNavBar } from "../../../../components/MarketingNavBar";
import { LandingFooter } from "../../../../components/LandingFooter";
import { CharacterCounterWidget } from "../../../../components/tools/CharacterCounterWidget";
import { CHAR_LIMIT_PLATFORMS } from "../../../../lib/characterLimits";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";

export function generateStaticParams() {
  return CHAR_LIMIT_PLATFORMS.map((p) => ({ platform: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ platform: string }> }): Promise<Metadata> {
  const { platform: platformId } = await params;
  const platform = CHAR_LIMIT_PLATFORMS.find((p) => p.id === platformId);
  if (!platform) return {};
  const title = `${platform.name} Character Counter | Posthive`;
  const description = `Count characters for your ${platform.name} post and see instantly if it fits the ${platform.limit.toLocaleString()}-character limit. Free, no sign-up required.`;
  const canonical = `${WEB_URL}/tools/character-counter/${platform.id}`;
  return {
    title,
    description,
    keywords: [`${platform.name} character counter`, `${platform.name} character limit`, "social media character counter"],
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function PlatformCharacterCounterPage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: platformId } = await params;
  const platform = CHAR_LIMIT_PLATFORMS.find((p) => p.id === platformId);
  if (!platform) notFound();

  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#0a0a0a", color: "#ededed" }}>
      <MarketingNavBar />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px 80px" }}>
        <CharacterCounterWidget highlightPlatform={platform.id} />
      </div>
      <LandingFooter />
    </main>
  );
}
