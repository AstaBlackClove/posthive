"use client";

import { MarketingNavBar } from "../../../components/MarketingNavBar";
import { LandingFooter } from "../../../components/LandingFooter";
import { ImageSizeGuideWidget } from "../../../components/tools/ImageSizeGuideWidget";

export default function ImageSizeGuidePage() {
  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#0a0a0a", color: "#ededed" }}>
      <MarketingNavBar />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px 80px" }}>
        <ImageSizeGuideWidget />
      </div>
      <LandingFooter />
    </main>
  );
}
