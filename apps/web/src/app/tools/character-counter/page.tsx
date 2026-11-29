"use client";

import { MarketingNavBar } from "../../../components/MarketingNavBar";
import { LandingFooter } from "../../../components/LandingFooter";
import { CharacterCounterWidget } from "../../../components/tools/CharacterCounterWidget";

export default function CharacterCounterPage() {
  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#0a0a0a", color: "#ededed" }}>
      <MarketingNavBar />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px 80px" }}>
        <CharacterCounterWidget />
      </div>
      <LandingFooter />
    </main>
  );
}
