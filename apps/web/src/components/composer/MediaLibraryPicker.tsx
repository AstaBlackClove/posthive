"use client";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

interface MediaAsset {
  id: string;
  url: string;
  filename: string;
  type: "image" | "video";
}

function resolveUrl(url: string): string {
  return url.startsWith("http") ? url : `${API_BASE}${url}`;
}

export function MediaLibraryPicker({ onPick, onClose }: {
  onPick: (asset: MediaAsset) => void;
  onClose: () => void;
}) {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ assets: MediaAsset[]; hasMore: boolean }>("/media?page=1")
      .then((d) => { setAssets(d.assets); setHasMore(d.hasMore); })
      .finally(() => setLoading(false));
  }, []);

  async function loadMore() {
    const next = page + 1;
    const d = await apiFetch<{ assets: MediaAsset[]; hasMore: boolean }>(`/media?page=${next}`);
    setAssets((prev) => [...prev, ...d.assets]);
    setHasMore(d.hasMore);
    setPage(next);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <div className="w-full max-w-lg max-h-[70vh] flex flex-col rounded-2xl overflow-hidden"
        style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid #2a2a2a" }}>
          <h2 className="text-sm font-semibold" style={{ color: "#ededed" }}>Media Library</h2>
          <button onClick={onClose} className="text-xs" style={{ color: "#888" }}>✕</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <p className="text-sm" style={{ color: "#888" }}>Loading…</p>
          ) : assets.length === 0 ? (
            <p className="text-sm" style={{ color: "#888" }}>No media yet. Upload something on the Media page first.</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {assets.map((a) => (
                <button key={a.id} onClick={() => onPick(a)}
                  className="aspect-square rounded-lg overflow-hidden hover:opacity-80"
                  style={{ backgroundColor: "#1a1a1a" }}>
                  {a.type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={resolveUrl(a.url)} alt={a.filename} className="w-full h-full object-cover" />
                  ) : (
                    <video src={resolveUrl(a.url)} className="w-full h-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}
          {hasMore && (
            <div className="flex justify-center mt-3">
              <button onClick={loadMore} className="text-xs font-medium px-3 py-1.5 rounded-lg"
                style={{ backgroundColor: "#1a1a1a", color: "#ededed", border: "1px solid #2a2a2a" }}>
                Load more
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
