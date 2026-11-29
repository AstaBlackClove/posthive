"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { PlatformIcon } from "../PlatformIcon";
import { IMAGE_SIZE_PLATFORMS } from "../../lib/imageSizes";

interface UploadedImage {
  width: number;
  height: number;
  name: string;
}

// Only for displaying the uploaded image's own ratio — unlike the platform
// specs, a user's photo has no named ratio to look up, and real camera/export
// resolutions almost always reduce cleanly (3024x4032 -> 3:4), so gcd works here.
function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
function uploadedRatioLabel(w: number, h: number): string {
  const d = gcd(w, h);
  return `${w / d}:${h / d}`;
}

// Three tiers: pixel-exact, ratio-exact (same shape, different resolution —
// still displays correctly with no crop), and merely close (will get cropped).
function matchTier(uploaded: UploadedImage, width: number, height: number): "exact" | "sameRatio" | "close" | "different" {
  if (uploaded.width === width && uploaded.height === height) return "exact";
  const diff = Math.abs(uploaded.width / uploaded.height - width / height);
  if (diff < 0.005) return "sameRatio";
  if (diff < 0.03) return "close";
  return "different";
}

const TIER_LABEL: Record<ReturnType<typeof matchTier>, string> = {
  exact: "✓ Exact match",
  sameRatio: "✓ Same ratio",
  close: "Close ratio",
  different: "Different ratio",
};
const TIER_COLOR: Record<ReturnType<typeof matchTier>, string> = {
  exact: "#4ade80",
  sameRatio: "#4ade80",
  close: "#f59e0b",
  different: "#ef4444",
};

function SizeRow({ id, name, width, height, label, ratio, uploaded, pinned }: { id: string; name: string; width: number; height: number; label: string; ratio: string; uploaded: UploadedImage | null; pinned?: boolean }) {
  const tier = uploaded ? matchTier(uploaded, width, height) : null;

  return (
    <div style={{ padding: "12px 16px", borderBottom: "1px solid #1e1e1e", backgroundColor: pinned ? "#141428" : "transparent" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <PlatformIcon platform={id} size={16} />
          <span style={{ fontSize: 14, color: "#ededed", fontWeight: 500 }}>{name}</span>
        </div>
        <span style={{ fontSize: 13, color: "#ededed", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
          {width.toLocaleString()} × {height.toLocaleString()}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 12, color: "#555" }}>{label} · {ratio}</span>
        {tier && (
          <span style={{ fontSize: 11, fontWeight: 700, color: TIER_COLOR[tier] }}>
            {TIER_LABEL[tier]}
          </span>
        )}
      </div>
    </div>
  );
}

export function ImageSizeGuideWidget({ highlightPlatform }: { highlightPlatform?: string }) {
  const [uploaded, setUploaded] = useState<UploadedImage | null>(null);
  const [uploadError, setUploadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const highlighted = highlightPlatform ? IMAGE_SIZE_PLATFORMS.find((p) => p.id === highlightPlatform) : undefined;
  const platforms = highlighted
    ? [highlighted, ...IMAGE_SIZE_PLATFORMS.filter((p) => p.id !== highlightPlatform)]
    : IMAGE_SIZE_PLATFORMS;

  function handleFile(file: File) {
    setUploadError(false);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploaded({ width: img.naturalWidth, height: img.naturalHeight, name: file.name });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setUploadError(true);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  return (
    <>
      <style>{`
        .isg-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }
        @media (max-width: 640px) {
          .isg-grid { grid-template-columns: 1fr; }
          .isg-h1 { font-size: 24px !important; }
        }
      `}</style>

      <div style={{ marginBottom: 32 }}>
        <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", color: "#5b63d3", textTransform: "uppercase", marginBottom: 8 }}>
          Free Tool
        </p>
        <h1 className="isg-h1" style={{ fontSize: 32, fontWeight: 800, color: "#ededed", margin: "0 0 10px", lineHeight: 1.2 }}>
          {highlighted ? `${highlighted.name} Image Size Guide` : "Social Media Image Size Guide"}
        </h1>
        <p style={{ fontSize: 16, color: "#888", margin: 0, lineHeight: 1.6 }}>
          {highlighted
            ? `The recommended size for a ${highlighted.name} ${highlighted.label.toLowerCase()} is ${highlighted.width}×${highlighted.height}px. Upload your image to check it instantly.`
            : "Recommended image dimensions for every major platform. Upload an image to check it against each one instantly."}
        </p>
      </div>

      <div className="isg-grid">
        <div>
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload an image to check its size"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
            style={{
              border: "1px dashed #2a2a2a",
              borderRadius: 12,
              padding: 32,
              textAlign: "center",
              cursor: "pointer",
              backgroundColor: "#111",
              minHeight: 200,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            {uploaded ? (
              <>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#ededed", fontVariantNumeric: "tabular-nums" }}>
                  {uploaded.width.toLocaleString()} × {uploaded.height.toLocaleString()}
                </div>
                <div style={{ fontSize: 13, color: "#555" }}>{uploaded.name} · {uploadedRatioLabel(uploaded.width, uploaded.height)}</div>
                <div style={{ fontSize: 12, color: "#5b63d3", marginTop: 8 }}>Click or drop another image to check it</div>
              </>
            ) : uploadError ? (
              <>
                <div style={{ fontSize: 15, color: "#ef4444", fontWeight: 600 }}>That file isn&apos;t a readable image</div>
                <div style={{ fontSize: 13, color: "#555" }}>Try a JPG, PNG, WebP, or GIF file</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 15, color: "#ededed", fontWeight: 600 }}>Click or drop an image here</div>
                <div style={{ fontSize: 13, color: "#555" }}>Nothing uploaded anywhere, read in your browser only</div>
              </>
            )}
          </div>

          <div style={{ marginTop: 24, backgroundColor: "#0d0f1f", border: "1px solid #3a3a5a", borderRadius: 12, padding: 18 }}>
            <p style={{ fontSize: 14, fontWeight: 700, color: "#ededed", margin: "0 0 4px" }}>Schedule this image with Posthive</p>
            <p style={{ fontSize: 13, color: "#888", margin: "0 0 12px", lineHeight: 1.5 }}>
              Posthive handles per-platform formatting automatically when you schedule to 14 platforms at once.
            </p>
            <Link
              href="/register"
              style={{ fontSize: 13, fontWeight: 600, color: "#0a0a0a", backgroundColor: "#ffffff", padding: "8px 16px", borderRadius: 8, textDecoration: "none", display: "inline-block" }}
            >
              Start free trial →
            </Link>
          </div>
        </div>

        <div style={{ backgroundColor: "#111", border: "1px solid #1e1e1e", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #1e1e1e" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#555", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Recommended Sizes
            </span>
          </div>
          {platforms.map((p) => (
            <SizeRow key={p.id} {...p} uploaded={uploaded} pinned={p.id === highlightPlatform} />
          ))}
        </div>
      </div>

      <div style={{ marginTop: 64, borderTop: "1px solid #1e1e1e", paddingTop: 48 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: "#ededed", marginBottom: 24 }}>More free tools</h2>
        <Link href="/tools/character-counter" style={{ fontSize: 14, color: "#5b63d3", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "#333" }}>→</span> Social media character counter
        </Link>
      </div>
    </>
  );
}
