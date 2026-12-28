"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api";
import { useToast } from "../../components/Toast";
import { Modal } from "../../components/Modal";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const MAX_VIDEO_SIZE_MB = 100; // mirrors apps/api/src/routes/upload.ts

// A file over the multipart size cap gets a plain, non-JSON 413 before the
// route handler runs — res.json() would throw on it. Handle that explicitly.
async function uploadErrorMessage(res: Response, fallback: string): Promise<string> {
  if (res.status === 413) return `File too large — the limit is ${MAX_VIDEO_SIZE_MB} MB.`;
  const b = await res.json().catch(() => ({})) as { error?: string };
  return b.error ?? fallback;
}

const BG = "#0a0a0a";
const SURFACE = "#111111";
const BORDER = "#2a2a2a";
const TEXT = "#ededed";
const MUTED = "#888888";
const ACCENT = "#5b63d3";

interface MediaFolder {
  id: string;
  name: string;
}

interface StorageConnection {
  id: string;
  provider: string;
  accountEmail: string | null;
}

declare global {
  interface Window {
    gapi?: { load: (api: string, cb: () => void) => void };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: { picker: any };
  }
}

interface MediaAsset {
  id: string;
  url: string;
  filename: string;
  type: "image" | "video";
  size: number;
  tags: string[];
  folderId: string | null;
  createdAt: string;
}

function GoogleDriveIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

function DropboxIcon({ size }: { size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://www.google.com/s2/favicons?domain=dropbox.com&sz=64`} alt="Dropbox"
      width={size} height={size} className="rounded" />
  );
}

function CanvaIcon({ size }: { size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://www.google.com/s2/favicons?domain=canva.com&sz=64`} alt="Canva"
      width={size} height={size} className="rounded" />
  );
}

const STORAGE_PROVIDERS = [
  { id: "google-drive", name: "Google Drive", Icon: GoogleDriveIcon },
  { id: "dropbox", name: "Dropbox", Icon: DropboxIcon },
  { id: "canva", name: "Canva", Icon: CanvaIcon },
] as const;

function resolveUrl(url: string): string {
  return url.startsWith("http") ? url : `${API_BASE}${url}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(0)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

export default function MediaPage() {
  const { success, error: toastError, toast } = useToast();
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [uploading, setUploading] = useState(false);
  const [importingDrive, setImportingDrive] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [addingFolder, setAddingFolder] = useState(false);
  const [connections, setConnections] = useState<StorageConnection[]>([]);
  const [storageDialogOpen, setStorageDialogOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{ title: string; message: string; confirmLabel: string; onConfirm: () => Promise<void> } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [storageUsage, setStorageUsage] = useState<{ usedBytes: number; maxBytes: number | null } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    apiFetch<{ connections: StorageConnection[] }>("/storage").then((d) => setConnections(d.connections)).catch(() => {});
    const params = new URLSearchParams(window.location.search);
    if (params.get("storageConnected")) {
      success("Google Drive connected");
      window.history.replaceState({}, "", "/media");
      handleImportFromDrive();
    } else if (params.get("storageError")) {
      toastError("Could not connect Google Drive");
      window.history.replaceState({}, "", "/media");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleImportFromDrive() {
    setImportingDrive(true);
    try {
      const { accessToken, apiKey, clientId } = await apiFetch<{ accessToken: string; apiKey: string; clientId: string }>("/storage/google-drive/picker-token");
      if (!apiKey) {
        toastError("Google Picker API key not configured on the server.");
        return;
      }

      await new Promise<void>((resolve, reject) => {
        if (window.google?.picker) return resolve();
        const script = document.createElement("script");
        script.src = "https://apis.google.com/js/api.js";
        script.onload = () => window.gapi?.load("picker", () => resolve());
        script.onerror = () => reject(new Error("Could not load Google Picker"));
        document.body.appendChild(script);
      });

      const picker = new window.google!.picker.PickerBuilder()
        .addView(window.google!.picker.ViewId.DOCS_IMAGES_AND_VIDEOS)
        .enableFeature(window.google!.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(accessToken)
        .setDeveloperKey(apiKey)
        .setAppId(clientId.split("-")[0])
        .setCallback(async (data: { action: string; docs?: { id: string; name?: string }[] }) => {
          if (data.action === "cancel") {
            setImportingDrive(false);
            return;
          }
          if (data.action !== "picked" || !data.docs?.length) return;
          setImportingDrive(true);
          const label = data.docs.length === 1 ? (data.docs[0].name ?? "file") : `${data.docs.length} files`;
          toast(`Importing ${label} from Google Drive…`, "info");
          try {
            for (const doc of data.docs) {
              await apiFetch("/storage/google-drive/import", {
                method: "POST",
                body: JSON.stringify({ fileId: doc.id, folderId: activeFolder }),
              });
            }
            await fetchAssets(activeFolder, 1, false);
            success("Imported from Google Drive");
          } catch (err) {
            toastError(err instanceof Error ? err.message : "Import failed");
          } finally {
            setImportingDrive(false);
          }
        })
        .build();
      picker.setVisible(true);
      // Picker UI itself needs a beat to render before we stop showing the busy state —
      // the callback above takes over once the user actually picks or cancels.
      setImportingDrive(false);
    } catch (err) {
      setImportingDrive(false);
      toastError(err instanceof Error ? err.message : "Could not open Google Picker");
    }
  }

  async function fetchAssets(folderId: string | null, pageNum: number, append: boolean) {
    append ? setLoadingMore(true) : setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum) });
      if (folderId) params.set("folderId", folderId);
      const data = await apiFetch<{ assets: MediaAsset[]; folders: MediaFolder[]; hasMore: boolean; storage?: { usedBytes: number; maxBytes: number | null } }>(`/media?${params}`);
      setAssets((prev) => (append ? [...prev, ...data.assets] : data.assets));
      setFolders(data.folders);
      setHasMore(data.hasMore);
      setPage(pageNum);
      if (data.storage) setStorageUsage(data.storage);
    } finally {
      append ? setLoadingMore(false) : setLoading(false);
    }
  }

  useEffect(() => { fetchAssets(activeFolder, 1, false); setSelectedIds(new Set()); }, [activeFolder]);

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append("file", file);
        const qs = activeFolder ? `?folderId=${activeFolder}` : "";
        const res = await fetch(`${API_BASE}/media${qs}`, { method: "POST", body: formData, credentials: "include" });
        if (!res.ok) {
          toastError(await uploadErrorMessage(res, "Upload failed"));
        }
      }
      await fetchAssets(activeFolder, 1, false);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleDisconnectDrive() {
    const conn = connections.find((c) => c.provider === "google-drive");
    if (!conn) return;
    setConfirmDialog({
      title: "Disconnect Google Drive?",
      message: "You'll need to reconnect to import from it again.",
      confirmLabel: "Disconnect",
      onConfirm: async () => {
        await apiFetch(`/storage/${conn.id}`, { method: "DELETE" });
        setConnections((prev) => prev.filter((c) => c.id !== conn.id));
        success("Google Drive disconnected");
      },
    });
  }

  function handleDelete(id: string) {
    setConfirmDialog({
      title: "Delete this asset?",
      message: "This can't be undone.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        const deleted = assets.find((a) => a.id === id);
        await apiFetch(`/media/${id}`, { method: "DELETE" });
        setAssets((prev) => prev.filter((a) => a.id !== id));
        if (deleted) setStorageUsage((prev) => (prev ? { ...prev, usedBytes: prev.usedBytes - deleted.size } : prev));
        success("Asset deleted");
      },
    });
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    const folder = await apiFetch<MediaFolder>("/media/folders", {
      method: "POST",
      body: JSON.stringify({ name: newFolderName.trim() }),
    });
    setFolders((prev) => [...prev, folder]);
    setNewFolderName("");
    setAddingFolder(false);
  }

  function handleDeleteFolder(id: string) {
    setConfirmDialog({
      title: "Delete this folder?",
      message: "Its assets move to All media.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        await apiFetch(`/media/folders/${id}`, { method: "DELETE" });
        setFolders((prev) => prev.filter((f) => f.id !== id));
        if (activeFolder === id) setActiveFolder(null);
      },
    });
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 100) next.add(id);
      else toastError("Select at most 100 at a time");
      return next;
    });
  }

  function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    setConfirmDialog({
      title: `Delete ${ids.length} asset${ids.length === 1 ? "" : "s"}?`,
      message: "This can't be undone.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        const freedBytes = assets.filter((a) => selectedIds.has(a.id)).reduce((sum, a) => sum + a.size, 0);
        await apiFetch("/media/bulk", { method: "DELETE", body: JSON.stringify({ ids }) });
        setAssets((prev) => prev.filter((a) => !selectedIds.has(a.id)));
        setStorageUsage((prev) => (prev ? { ...prev, usedBytes: prev.usedBytes - freedBytes } : prev));
        setSelectedIds(new Set());
        setSelectMode(false);
        success(`${ids.length} asset${ids.length === 1 ? "" : "s"} deleted`);
      },
    });
  }

  async function handleAddTag(asset: MediaAsset) {
    const tag = prompt("Add tag");
    if (!tag?.trim()) return;
    const updated = await apiFetch<MediaAsset>(`/media/${asset.id}`, {
      method: "PATCH",
      body: JSON.stringify({ tags: [...asset.tags, tag.trim()] }),
    });
    setAssets((prev) => prev.map((a) => (a.id === asset.id ? updated : a)));
  }

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: BG }}>
      <div className="flex items-center justify-between pl-16 pr-4 md:px-8 flex-shrink-0"
        style={{ height: 65, borderBottom: `1px solid ${BORDER}`, backgroundColor: SURFACE }}>
        <div className="min-w-0">
          <h1 className="text-lg font-bold" style={{ color: TEXT }}>Media</h1>
          <p className="text-xs mt-0.5 truncate hidden sm:block" style={{ color: MUTED }}>Store and reuse your brand assets across posts.</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {selectMode ? (
            <>
              <span className="text-xs hidden sm:inline" style={{ color: MUTED }}>{selectedIds.size} selected</span>
              <button
                onClick={handleBulkDelete}
                disabled={selectedIds.size === 0}
                className="text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg disabled:opacity-50"
                style={{ backgroundColor: "#ef4444", color: "#fff" }}
              >
                Delete{selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
              </button>
              <button
                onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg hover:opacity-80"
                style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setSelectMode(true)}
                title="Select"
                className="flex items-center gap-1.5 text-xs font-medium px-2 sm:px-2.5 py-1.5 rounded-lg hover:opacity-80"
                style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
              >
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="hidden sm:inline">Select</span>
              </button>
              <button
                onClick={() => setView(view === "grid" ? "list" : "grid")}
                title={view === "grid" ? "List view" : "Grid view"}
                className="flex items-center gap-1.5 text-xs font-medium px-2 sm:px-2.5 py-1.5 rounded-lg hover:opacity-80"
                style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
              >
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                <span className="hidden sm:inline">{view === "grid" ? "List view" : "Grid view"}</span>
              </button>
              <button
                onClick={() => setStorageDialogOpen(true)}
                disabled={importingDrive}
                title="Connect"
                className="flex items-center gap-1.5 text-xs font-medium px-2 sm:px-2.5 py-1.5 rounded-lg hover:opacity-80 disabled:opacity-50"
                style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
              >
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <span className="hidden sm:inline">{importingDrive ? "Importing…" : "Connect"}</span>
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Upload"
                className="flex items-center gap-1.5 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg disabled:opacity-50"
                style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}
              >
                <svg className="w-4 h-4 flex-shrink-0 sm:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                <span className="hidden sm:inline">{uploading ? "Uploading…" : "Upload"}</span>
              </button>
            </>
          )}
          <input ref={fileInputRef} type="file" multiple accept="image/*,video/*" className="hidden"
            onChange={(e) => handleUpload(e.target.files)} />
        </div>
      </div>

      {/* Folder picker — mobile (sidebar below is desktop-only) */}
      <div className="flex md:hidden items-center gap-2 px-4 py-2 overflow-x-auto flex-shrink-0"
        style={{ borderBottom: `1px solid ${BORDER}` }}>
        <button
          onClick={() => setActiveFolder(null)}
          className="flex-shrink-0 text-xs font-medium px-3 py-1.5 rounded-full whitespace-nowrap"
          style={{
            backgroundColor: activeFolder === null ? "rgba(91,99,211,0.15)" : "#1a1a1a",
            color: activeFolder === null ? ACCENT : TEXT,
            border: `1px solid ${activeFolder === null ? ACCENT : BORDER}`,
          }}
        >
          All media
        </button>
        {folders.map((f) => (
          <span
            key={f.id}
            className="flex-shrink-0 flex items-center gap-1.5 text-xs font-medium pl-3 pr-1.5 py-1.5 rounded-full whitespace-nowrap"
            style={{
              backgroundColor: activeFolder === f.id ? "rgba(91,99,211,0.15)" : "#1a1a1a",
              color: activeFolder === f.id ? ACCENT : TEXT,
              border: `1px solid ${activeFolder === f.id ? ACCENT : BORDER}`,
            }}
          >
            <button onClick={() => setActiveFolder(f.id)}>{f.name}</button>
            <button
              onClick={() => handleDeleteFolder(f.id)}
              title="Delete folder"
              className="w-4 h-4 flex items-center justify-center rounded-full hover:text-red-400"
              style={{ color: MUTED }}
            >
              ✕
            </button>
          </span>
        ))}
        {addingFolder ? (
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
            onBlur={() => { if (!newFolderName.trim()) setAddingFolder(false); }}
            placeholder="Folder name"
            className="flex-shrink-0 w-28 text-xs rounded-full px-3 py-1.5 focus:outline-none"
            style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
          />
        ) : (
          <button
            onClick={() => setAddingFolder(true)}
            className="flex-shrink-0 text-xs font-medium px-3 py-1.5 rounded-full whitespace-nowrap"
            style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
          >
            + Folder
          </button>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Folder sidebar */}
        <div className="w-56 flex-shrink-0 hidden md:flex md:flex-col"
          style={{ borderRight: `1px solid ${BORDER}` }}>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="text-[10px] font-semibold tracking-wider uppercase px-2.5 mb-2" style={{ color: MUTED }}>Library</p>
          <button
            onClick={() => setActiveFolder(null)}
            className="w-full flex items-center gap-2 text-left text-sm px-2.5 py-1.5 rounded-lg mb-0.5"
            style={{
              backgroundColor: activeFolder === null ? "rgba(91,99,211,0.15)" : "transparent",
              color: activeFolder === null ? ACCENT : TEXT,
              fontWeight: activeFolder === null ? 600 : 400,
            }}
          >
            <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
            </svg>
            All media
          </button>
          {folders.map((f) => (
            <div key={f.id} className="group relative">
              <button
                onClick={() => setActiveFolder(f.id)}
                className="w-full flex items-center gap-2 text-left text-sm pl-2.5 pr-7 py-1.5 rounded-lg mb-0.5 truncate"
                style={{
                  backgroundColor: activeFolder === f.id ? "rgba(91,99,211,0.15)" : "transparent",
                  color: activeFolder === f.id ? ACCENT : TEXT,
                  fontWeight: activeFolder === f.id ? 600 : 400,
                }}
              >
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                </svg>
                <span className="truncate">{f.name}</span>
              </button>
              <button
                onClick={() => handleDeleteFolder(f.id)}
                title="Delete folder"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded opacity-0 group-hover:opacity-100 hover:text-red-400"
                style={{ color: MUTED }}
              >
                ✕
              </button>
            </div>
          ))}
          {addingFolder ? (
            <input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
              onBlur={() => { if (!newFolderName.trim()) setAddingFolder(false); }}
              placeholder="Folder name"
              className="w-full text-xs rounded-lg px-2.5 py-1.5 mt-1 focus:outline-none"
              style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
            />
          ) : (
            <button
              onClick={() => setAddingFolder(true)}
              className="w-full flex items-center gap-2 text-left text-sm px-2.5 py-1.5 rounded-lg mt-1 hover:opacity-80"
              style={{ color: MUTED }}
            >
              <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New folder
            </button>
          )}
        </div>
        {storageUsage && (
          <div className="px-4 py-3 flex-shrink-0" style={{ borderTop: `1px solid ${BORDER}` }}>
            {storageUsage.maxBytes ? (
              <>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "#1a1a1a" }}>
                  <div className="h-full rounded-full" style={{
                    width: `${Math.min(100, (storageUsage.usedBytes / storageUsage.maxBytes) * 100)}%`,
                    backgroundColor: storageUsage.usedBytes / storageUsage.maxBytes > 0.9 ? "#ef4444" : ACCENT,
                  }} />
                </div>
                <p className="text-[10px] mt-1.5" style={{ color: MUTED }}>
                  {formatSize(storageUsage.usedBytes)} of {formatSize(storageUsage.maxBytes)} used
                </p>
              </>
            ) : (
              <p className="text-[10px]" style={{ color: MUTED }}>{formatSize(storageUsage.usedBytes)} used</p>
            )}
          </div>
        )}
        </div>

        {/* Assets */}
        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
          {loading ? (
            <p className="text-sm" style={{ color: MUTED }}>Loading…</p>
          ) : assets.length === 0 ? (
            <p className="text-sm" style={{ color: MUTED }}>No media yet. Upload something to get started.</p>
          ) : view === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {assets.map((a) => (
                <div key={a.id} className="group rounded-xl overflow-hidden transition-colors hover:border-[#3d3d3d]"
                  onClick={() => selectMode && toggleSelected(a.id)}
                  style={{
                    backgroundColor: SURFACE,
                    border: `1px solid ${selectedIds.has(a.id) ? ACCENT : BORDER}`,
                    cursor: selectMode ? "pointer" : "default",
                  }}>
                  <div className="relative aspect-square flex items-center justify-center overflow-hidden" style={{ backgroundColor: "#1a1a1a" }}>
                    {a.type === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={resolveUrl(a.url)} alt={a.filename} className="w-full h-full object-cover" />
                    ) : (
                      <>
                        <video src={resolveUrl(a.url)} className="w-full h-full object-cover" />
                        <span className="absolute bottom-1.5 left-1.5 flex items-center justify-center w-5 h-5 rounded-full" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
                          <svg className="w-2.5 h-2.5" fill="white" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                        </span>
                      </>
                    )}
                    {selectMode ? (
                      <div className="absolute top-1.5 left-1.5 w-5 h-5 rounded-md flex items-center justify-center"
                        style={{
                          backgroundColor: selectedIds.has(a.id) ? ACCENT : "rgba(17,17,17,0.85)",
                          border: `1px solid ${selectedIds.has(a.id) ? ACCENT : "#3d3d3d"}`,
                        }}>
                        {selectedIds.has(a.id) && (
                          <svg className="w-3 h-3" fill="none" stroke="white" viewBox="0 0 24 24" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </div>
                    ) : (
                      <div className="absolute inset-0 flex items-start justify-end gap-1 p-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.5) 0%, transparent 35%)" }}>
                        <button onClick={() => handleAddTag(a)} title="Add tag"
                          className="flex items-center justify-center w-6 h-6 rounded-md hover:opacity-80"
                          style={{ backgroundColor: "rgba(17,17,17,0.85)", color: TEXT }}>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5.586a1 1 0 01.707.293l6.414 6.414a1 1 0 010 1.414l-7.586 7.586a1 1 0 01-1.414 0l-6.414-6.414A1 1 0 014 11.586V5a2 2 0 012-2z" />
                          </svg>
                        </button>
                        <button onClick={() => handleDelete(a.id)} title="Delete"
                          className="flex items-center justify-center w-6 h-6 rounded-md hover:text-red-400"
                          style={{ backgroundColor: "rgba(17,17,17,0.85)", color: TEXT }}>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-medium truncate" style={{ color: TEXT }}>{a.filename}</p>
                    <p className="text-[10px] mt-0.5" style={{ color: MUTED }}>{formatSize(a.size)}</p>
                    {a.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {a.tags.map((t) => (
                          <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ backgroundColor: "rgba(91,99,211,0.15)", color: "#a0a6ff" }}>{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden" style={{ border: `1px solid ${BORDER}` }}>
              {assets.map((a) => (
                <div key={a.id} className="group flex items-center gap-3 px-3 py-2 transition-colors hover:bg-white/5"
                  onClick={() => selectMode && toggleSelected(a.id)}
                  style={{
                    backgroundColor: selectedIds.has(a.id) ? "rgba(91,99,211,0.08)" : SURFACE,
                    borderBottom: `1px solid ${BORDER}`,
                    cursor: selectMode ? "pointer" : "default",
                  }}>
                  {selectMode && (
                    <div className="w-5 h-5 rounded-md flex-shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: selectedIds.has(a.id) ? ACCENT : "#1a1a1a",
                        border: `1px solid ${selectedIds.has(a.id) ? ACCENT : "#3d3d3d"}`,
                      }}>
                      {selectedIds.has(a.id) && (
                        <svg className="w-3 h-3" fill="none" stroke="white" viewBox="0 0 24 24" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  )}
                  <div className="relative w-10 h-10 rounded-lg flex-shrink-0 overflow-hidden" style={{ backgroundColor: "#1a1a1a" }}>
                    {a.type === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={resolveUrl(a.url)} alt={a.filename} className="w-full h-full object-cover" />
                    ) : (
                      <>
                        <video src={resolveUrl(a.url)} className="w-full h-full object-cover" />
                        <span className="absolute bottom-0.5 left-0.5 flex items-center justify-center w-3.5 h-3.5 rounded-full" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
                          <svg className="w-2 h-2" fill="white" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate" style={{ color: TEXT }}>{a.filename}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-xs" style={{ color: MUTED }}>{formatSize(a.size)} · {new Date(a.createdAt).toLocaleDateString()}</p>
                      {a.tags.map((t) => (
                        <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ backgroundColor: "rgba(91,99,211,0.15)", color: "#a0a6ff" }}>{t}</span>
                      ))}
                    </div>
                  </div>
                  {!selectMode && (
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => handleAddTag(a)} title="Add tag"
                        className="flex items-center justify-center w-7 h-7 rounded-md hover:opacity-80"
                        style={{ backgroundColor: "#1a1a1a", color: TEXT }}>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5.586a1 1 0 01.707.293l6.414 6.414a1 1 0 010 1.414l-7.586 7.586a1 1 0 01-1.414 0l-6.414-6.414A1 1 0 014 11.586V5a2 2 0 012-2z" />
                        </svg>
                      </button>
                      <button onClick={() => handleDelete(a.id)} title="Delete"
                        className="flex items-center justify-center w-7 h-7 rounded-md hover:text-red-400"
                        style={{ backgroundColor: "#1a1a1a", color: TEXT }}>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {hasMore && (
            <div className="flex justify-center mt-4">
              <button
                onClick={() => fetchAssets(activeFolder, page + 1, true)}
                disabled={loadingMore}
                className="text-xs font-medium px-3 py-1.5 rounded-lg disabled:opacity-50"
                style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </div>
      </div>

      <Modal open={!!confirmDialog} onClose={() => setConfirmDialog(null)} maxWidth={400}>
        {confirmDialog && (
          <div className="p-5">
            <h2 className="text-sm font-semibold" style={{ color: TEXT }}>{confirmDialog.title}</h2>
            <p className="text-sm mt-1.5" style={{ color: MUTED }}>{confirmDialog.message}</p>
            <div className="flex gap-2 mt-5 justify-end">
              <button
                onClick={() => setConfirmDialog(null)}
                disabled={confirming}
                className="px-3.5 py-1.5 text-sm rounded-xl font-medium disabled:opacity-40"
                style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  setConfirming(true);
                  try {
                    await confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  } catch (err) {
                    toastError(err instanceof Error ? err.message : "Action failed");
                  } finally {
                    setConfirming(false);
                  }
                }}
                disabled={confirming}
                className="px-3.5 py-1.5 text-sm rounded-xl font-semibold disabled:opacity-40"
                style={{ backgroundColor: "#ef4444", color: "#fff" }}
              >
                {confirming ? "Working…" : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {storageDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
          onClick={() => setStorageDialogOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl overflow-hidden"
            style={{ backgroundColor: SURFACE, border: `1px solid ${BORDER}` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-6 py-5" style={{ borderBottom: `1px solid ${BORDER}` }}>
              <div>
                <h2 className="text-sm font-semibold" style={{ color: TEXT }}>Import from storage</h2>
                <p className="text-xs mt-0.5" style={{ color: MUTED }}>Connect an account to bring in existing assets.</p>
              </div>
              <button onClick={() => setStorageDialogOpen(false)} className="flex-shrink-0 hover:opacity-70" style={{ color: MUTED }}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-3">
              {STORAGE_PROVIDERS.map((p) => {
                const conn = connections.find((c) => c.provider === p.id);
                const isDrive = p.id === "google-drive";
                return (
                  <div key={p.id} className="flex items-center gap-3 px-3 py-3.5 rounded-xl hover:bg-white/5">
                    <p.Icon size={28} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm" style={{ color: TEXT }}>{p.name}</p>
                      {conn?.accountEmail && <p className="text-xs truncate" style={{ color: MUTED }}>{conn.accountEmail}</p>}
                    </div>
                    {!isDrive ? (
                      <span className="text-[10px] px-2 py-1 rounded-full" style={{ backgroundColor: "#1a1a1a", color: MUTED }}>Coming soon</span>
                    ) : conn ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => { setStorageDialogOpen(false); handleImportFromDrive(); }}
                          disabled={importingDrive}
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg disabled:opacity-50"
                          style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}
                        >
                          {importingDrive ? "Importing…" : "Import"}
                        </button>
                        <button
                          onClick={handleDisconnectDrive}
                          className="text-xs font-medium px-2.5 py-1.5 rounded-lg hover:opacity-80"
                          style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
                        >
                          Disconnect
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => (window.location.href = `${API_BASE}/storage/connect/google-drive`)}
                        className="text-xs font-medium px-2.5 py-1.5 rounded-lg hover:opacity-80"
                        style={{ backgroundColor: "#1a1a1a", color: TEXT, border: `1px solid ${BORDER}` }}
                      >
                        Connect
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
