import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingNavBar } from "../../../../components/MarketingNavBar";
import { LandingFooter } from "../../../../components/LandingFooter";
import { ImageSizeGuideWidget } from "../../../../components/tools/ImageSizeGuideWidget";
import { IMAGE_SIZE_PLATFORMS } from "../../../../lib/imageSizes";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";

export function generateStaticParams() {
  return IMAGE_SIZE_PLATFORMS.map((p) => ({ platform: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ platform: string }> }): Promise<Metadata> {
  const { platform: platformId } = await params;
  const platform = IMAGE_SIZE_PLATFORMS.find((p) => p.id === platformId);
  if (!platform) return {};
  const title = `${platform.name} Image Size: ${platform.width}×${platform.height} | Posthive`;
  const description = `The recommended ${platform.name} image size is ${platform.width}×${platform.height}px (${platform.label}). Upload your image to check it instantly. Free, no sign-up.`;
  const canonical = `${WEB_URL}/tools/image-size-guide/${platform.id}`;
  return {
    title,
    description,
    keywords: [`${platform.name} image size`, `${platform.name} post size`, `${platform.name} dimensions`, "social media image size guide"],
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function PlatformImageSizeGuidePage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: platformId } = await params;
  const platform = IMAGE_SIZE_PLATFORMS.find((p) => p.id === platformId);
  if (!platform) notFound();

  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#0a0a0a", color: "#ededed" }}>
      <MarketingNavBar />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px 80px" }}>
        <ImageSizeGuideWidget highlightPlatform={platform.id} />
      </div>
      <LandingFooter />
    </main>
  );
}
