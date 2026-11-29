import type { Metadata } from "next";
import type { ReactNode } from "react";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";

export const metadata: Metadata = {
  title: "Social Media Image Size Guide: Free Tool | Posthive",
  description: "Recommended image dimensions for Instagram, X, LinkedIn, Facebook, TikTok, YouTube, Pinterest, and more. Upload an image to check it instantly, free, no sign-up.",
  keywords: ["social media image size guide", "instagram post size", "image size checker", "social media image dimensions", "twitter image size", "linkedin image size"],
  alternates: { canonical: `${WEB_URL}/tools/image-size-guide` },
  openGraph: {
    title: "Social Media Image Size Guide: Free Tool",
    description: "Recommended image dimensions for every major platform. Upload an image to check it instantly, free, no sign-up.",
    url: `${WEB_URL}/tools/image-size-guide`,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Social Media Image Size Guide: Free Tool",
    description: "Recommended image dimensions for Instagram, X, LinkedIn, Facebook, TikTok, YouTube, Pinterest, and more. Free, instant.",
  },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
