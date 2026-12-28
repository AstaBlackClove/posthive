"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { PlatformPreview, PLATFORM_COLOR, PLATFORM_LIMIT, getCharLimit, MAX_IMAGES, countGraphemes, countHashtags } from "./PlatformPreview";
import type { Account, UploadedImage, PerAccountOverride } from "./PlatformPreview";
import { DateTimePicker } from "./DateTimePicker";
import { PlatformIcon } from "./PlatformIcon";
import { YoutubeFields } from "./composer/YoutubeFields";
import { PinterestFields } from "./composer/PinterestFields";
import { PixelfedFields } from "./composer/PixelfedFields";
import { InstagramTrialReelFields } from "./composer/InstagramTrialReelFields";
import { LinkedinFields } from "./composer/LinkedinFields";
import { BlueskyFields } from "./composer/BlueskyFields";
import { FirstComment } from "./composer/FirstComment";
import { WarningsBar } from "./composer/WarningsBar";
import { MediaSection } from "./composer/MediaSection";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const MAX_VIDEO_SIZE_MB = 100; // mirrors apps/api/src/routes/upload.ts

async function uploadErrorMessage(res: Response, fallback: string): Promise<string> {
  if (res.status === 413) return `File too large — the limit is ${MAX_VIDEO_SIZE_MB} MB.`;
  const b = await res.json().catch(() => ({})) as { error?: string };
  return b.error ?? fallback;
}

const pad = (n: number) => String(n).padStart(2, "0");
function toLocalInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface EditableJob {
  scheduledFor: string | null;
  status: string;
  content: string;
  commentText: string | null;
  targets: Array<{ accountId: string }>;
}

interface Props {
  open: boolean;
  job: EditableJob;
  accounts: Account[];
  onSave: (text: string, commentText: string, scheduledFor: Date, mediaUrls: string[], accountIds: string[], perAccount: Record<string, PerAccountOverride>, mediaType?: "post" | "reel" | "story", youtubeType?: "short" | "video", youtubeVideoMode?: "upload" | "url", youtubeVideoUrl?: string, youtubeThumbnailUrl?: string, pixelfedSensitive?: boolean, pixelfedVisibility?: "public" | "unlisted" | "private", youtubeVisibility?: "public" | "unlisted" | "private", youtubeTags?: string[], youtubeMadeForKids?: boolean, linkedinVisibility?: "PUBLIC" | "CONNECTIONS", blueskyContentWarning?: string, instagramTrialReel?: boolean, instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE", instagramCoverUrl?: string, youtubePaidPromotion?: boolean) => Promise<void>;
  onClose: () => void;
}

export function EditPostDialog({ open, job, accounts, onSave, onClose }: Props) {
  const parsedContent = JSON.parse(job.content) as { text: string; mediaUrls?: string[]; mediaType?: "post" | "reel" | "story"; youtubeType?: "short" | "video"; youtubeVideoMode?: "upload" | "url"; youtubeVideoUrl?: string; youtubeThumbnailUrl?: string; perAccount?: Record<string, PerAccountOverride>; pixelfedSensitive?: boolean; pixelfedVisibility?: "public" | "unlisted" | "private"; linkedinVisibility?: "PUBLIC" | "CONNECTIONS"; blueskyContentWarning?: string; instagramTrialReel?: boolean; instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE"; instagramCoverUrl?: string; youtubePaidPromotion?: boolean };

  const [text, setText] = useState(parsedContent.text);
  const [commentText, setCommentText] = useState(job.commentText ?? "");
  const isDraft = job.status === "draft";
  const [scheduledFor, setScheduledFor] = useState(
    job.scheduledFor ? toLocalInput(new Date(job.scheduledFor)) : toLocalInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [igMediaType, setIgMediaType] = useState<"post" | "reel" | "story">(parsedContent.mediaType ?? "post");
  const [images, setImages] = useState<UploadedImage[]>(() => {
    const urls = parsedContent.mediaUrls ?? [];
    const ytVideoUrl = parsedContent.youtubeVideoUrl ?? "";
    const isVideo = (u: string) => /\.(mp4|mov|quicktime)$/i.test(u);
    return urls.filter(u => u !== ytVideoUrl && !isVideo(u)).map(url => ({
      url,
      previewUrl: url.startsWith("http") ? url : `${API_BASE}${url}`,
      name: url.split("/").pop() ?? "image",
    }));
  });
  const [video, setVideo] = useState<{ url: string; previewUrl: string; name: string } | null>(() => {
    const urls = parsedContent.mediaUrls ?? [];
    const ytVideoUrl = parsedContent.youtubeVideoUrl ?? "";
    const isVideo = (u: string) => /\.(mp4|mov|quicktime)$/i.test(u);
    const vUrl = urls.filter(u => u !== ytVideoUrl).find(isVideo);
    return vUrl ? { url: vUrl, previewUrl: vUrl.startsWith("http") ? vUrl : `${API_BASE}${vUrl}`, name: vUrl.split("/").pop() ?? "video" } : null;
  });
  const [selectedIds, setSelectedIds] = useState<string[]>(job.targets.map(t => t.accountId));
  const [perAccountOverrides, setPerAccountOverrides] = useState<Record<string, PerAccountOverride>>(parsedContent.perAccount ?? {});
  const [showReorder, setShowReorder] = useState(false);
  const [accountOrder, setAccountOrder] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("posthive_account_order") ?? "[]"); } catch { return []; }
  });
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiMenu, setShowAiMenu] = useState(false);

  // YouTube: init title/description from the first YouTube account's override
  const initYtOverride = (() => {
    const ytAccount = job.targets.find(t => accounts.find(a => a.id === t.accountId)?.platform === "youtube");
    const ytText = parsedContent.perAccount?.[ytAccount?.accountId ?? ""]?.text ?? "";
    const parts = ytText.split("\n\n");
    return { title: parts[0] ?? "", description: parts.slice(1).join("\n\n") };
  })();
  const [youtubeTitle, setYoutubeTitle] = useState(initYtOverride.title);
  const [youtubeDescription, setYoutubeDescription] = useState(initYtOverride.description);
  const [youtubeType, setYoutubeType] = useState<"short" | "video">(parsedContent.youtubeType ?? "short");
  const [youtubeVideoMode, setYoutubeVideoMode] = useState<"upload" | "url">(parsedContent.youtubeVideoMode ?? "upload");
  const [youtubeVideoUrl, setYoutubeVideoUrl] = useState(parsedContent.youtubeVideoUrl ?? "");
  const [youtubeThumbnailUrl, setYoutubeThumbnailUrl] = useState<string | null>(parsedContent.youtubeThumbnailUrl ?? null);
  const [youtubeThumbnailPreview, setYoutubeThumbnailPreview] = useState<string | null>(null);
  const [thumbnailUploading, setThumbnailUploading] = useState(false);
  const [youtubeVisibility, setYoutubeVisibility] = useState<"public" | "unlisted" | "private">((parsedContent as {youtubeVisibility?: "public" | "unlisted" | "private"}).youtubeVisibility ?? "public");
  const [youtubeTags, setYoutubeTags] = useState(((parsedContent as {youtubeTags?: string[]}).youtubeTags ?? []).join(", "));
  const [youtubeMadeForKids, setYoutubeMadeForKids] = useState((parsedContent as {youtubeMadeForKids?: boolean}).youtubeMadeForKids ?? false);
  const [youtubePaidPromotion, setYoutubePaidPromotion] = useState(parsedContent.youtubePaidPromotion ?? false);

  // Pinterest: init title/description from the first Pinterest account's override
  const initPinOverride = (() => {
    const pinAccount = job.targets.find(t => accounts.find(a => a.id === t.accountId)?.platform === "pinterest");
    const pinText = parsedContent.perAccount?.[pinAccount?.accountId ?? ""]?.text ?? "";
    const parts = pinText.split("\n\n");
    return { title: parts[0] ?? "", description: parts.slice(1).join("\n\n") };
  })();
  const [pinterestTitle, setPinterestTitle] = useState(initPinOverride.title);
  const [pinterestDescription, setPinterestDescription] = useState(initPinOverride.description);
  const [instagramTrialReel, setInstagramTrialReel] = useState(parsedContent.instagramTrialReel ?? false);
  const [instagramTrialGraduation, setInstagramTrialGraduation] = useState<"MANUAL" | "SS_PERFORMANCE">(parsedContent.instagramTrialGraduation ?? "MANUAL");
  const [instagramCoverUrl, setInstagramCoverUrl] = useState<string | null>(parsedContent.instagramCoverUrl ?? null);
  const [instagramCoverPreview, setInstagramCoverPreview] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [pixelfedSensitive, setPixelfedSensitive] = useState(parsedContent.pixelfedSensitive ?? false);
  const [pixelfedVisibility, setPixelfedVisibility] = useState<"public" | "unlisted" | "private">(parsedContent.pixelfedVisibility ?? "public");
  const [linkedinVisibility, setLinkedinVisibility] = useState<"PUBLIC" | "CONNECTIONS">(parsedContent.linkedinVisibility ?? "PUBLIC");
  const [blueskyContentWarning, setBlueskyContentWarning] = useState(parsedContent.blueskyContentWarning ?? "");
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const uploading = uploadProgress !== null;
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function runAiAction(action: string) {
    if (!text.trim()) return;
    setAiLoading(true);
    setShowAiMenu(false);
    try {
      const res = await fetch(`${API_BASE}/ai/caption`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, action }),
      });
      if (res.ok) {
        const data = await res.json() as { text: string };
        setText(data.text);
      }
    } finally {
      setAiLoading(false);
    }
  }
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const aiMenuRef = useRef<HTMLDivElement>(null);
  const ytVideoInputRef = useRef<HTMLInputElement>(null);

  function toggleOverride(accountId: string, defaultText: string, defaultComment: string) {
    setPerAccountOverrides(prev => {
      if (accountId in prev) {
        const next = { ...prev };
        delete next[accountId];
        return next;
      }
      return { ...prev, [accountId]: { text: defaultText, commentText: defaultComment } };
    });
  }
  function setOverrideField(accountId: string, field: keyof PerAccountOverride, value: string) {
    setPerAccountOverrides(prev => ({ ...prev, [accountId]: { ...prev[accountId], [field]: value } }));
  }

  function toggleAccount(id: string) {
    const account = accounts.find(a => a.id === id);
    setSelectedIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      if (account?.platform === "instagram" && !next.some(sid => accounts.find(a => a.id === sid)?.platform === "instagram")) {
        setIgMediaType("post");
      }
      return next;
    });
  }

  async function uploadFiles(files: File[]) {
    const toUpload = files.filter(f => f.type.startsWith("image/")).slice(0, MAX_IMAGES - images.length);
    if (!toUpload.length) return;
    setUploadProgress({ done: 0, total: toUpload.length });
    setUploadError(null);
    let done = 0;
    await Promise.all(toUpload.map(async (file) => {
      const previewUrl = URL.createObjectURL(file);
      const formData = new FormData();
      formData.append("file", file);
      try {
        const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData, credentials: "include" });
        if (!res.ok) {
          setUploadError(await uploadErrorMessage(res, "Upload failed"));
          URL.revokeObjectURL(previewUrl);
          return;
        }
        const { url } = await res.json() as { url: string };
        setImages(prev => [...prev, { url, previewUrl, name: file.name }]);
      } catch {
        setUploadError("Upload failed — is the API running?");
        URL.revokeObjectURL(previewUrl);
      }
      done++;
      setUploadProgress({ done, total: toUpload.length });
    }));
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function uploadVideo(file: File) {
    setUploadProgress({ done: 0, total: 1 }); setUploadError(null);
    const previewUrl = URL.createObjectURL(file);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        setUploadError(await uploadErrorMessage(res, "Upload failed"));
        URL.revokeObjectURL(previewUrl);
      } else {
        const { url } = await res.json() as { url: string };
        setVideo({ url, previewUrl, name: file.name });
      }
    } catch {
      setUploadError("Upload failed — is the API running?");
      URL.revokeObjectURL(previewUrl);
    }
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function uploadYtVideo(file: File) {
    setUploadProgress({ done: 0, total: 1 }); setUploadError(null);
    const previewUrl = URL.createObjectURL(file);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        setUploadError(await uploadErrorMessage(res, "Upload failed"));
        URL.revokeObjectURL(previewUrl);
      } else {
        const { url } = await res.json() as { url: string };
        setVideo({ url, previewUrl, name: file.name });
      }
    } catch {
      setUploadError("Upload failed — is the API running?");
      URL.revokeObjectURL(previewUrl);
    }
    setUploadProgress(null);
    if (ytVideoInputRef.current) ytVideoInputRef.current.value = "";
  }

  async function uploadThumbnail(file: File) {
    setThumbnailUploading(true);
    const previewUrl = URL.createObjectURL(file);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        setSaveError(await uploadErrorMessage(res, "Thumbnail upload failed"));
        URL.revokeObjectURL(previewUrl);
      } else {
        const { url } = await res.json() as { url: string };
        if (youtubeThumbnailPreview) URL.revokeObjectURL(youtubeThumbnailPreview);
        setYoutubeThumbnailUrl(url);
        setYoutubeThumbnailPreview(previewUrl);
      }
    } catch {
      setSaveError("Upload failed — is the API running?");
      URL.revokeObjectURL(previewUrl);
    }
    setThumbnailUploading(false);
  }

  function removeThumbnail() {
    if (youtubeThumbnailPreview) URL.revokeObjectURL(youtubeThumbnailPreview);
    setYoutubeThumbnailUrl(null);
    setYoutubeThumbnailPreview(null);
  }

  async function uploadCover(file: File) {
    setCoverUploading(true);
    const previewUrl = URL.createObjectURL(file);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        setSaveError(await uploadErrorMessage(res, "Cover upload failed"));
        URL.revokeObjectURL(previewUrl);
      } else {
        const { url } = await res.json() as { url: string };
        if (instagramCoverPreview) URL.revokeObjectURL(instagramCoverPreview);
        setInstagramCoverUrl(url);
        setInstagramCoverPreview(previewUrl);
      }
    } catch {
      setSaveError("Upload failed — is the API running?");
      URL.revokeObjectURL(previewUrl);
    }
    setCoverUploading(false);
  }

  function removeCover() {
    if (instagramCoverPreview) URL.revokeObjectURL(instagramCoverPreview);
    setInstagramCoverUrl(null);
    setInstagramCoverPreview(null);
  }

  function handlePaste(e: React.ClipboardEvent) {
    const files = Array.from(e.clipboardData.files).filter(f => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (!files.length) return;
    e.preventDefault();
    uploadFiles(files);
  }

  function removeImage(i: number) {
    setImages(prev => {
      const img = prev[i];
      if (img.previewUrl.startsWith("blob:")) URL.revokeObjectURL(img.previewUrl);
      return prev.filter((_, j) => j !== i);
    });
  }

  async function handleSave() {
    const _noPostTextNeeded = selectedIds.length > 0 && selectedIds.every(id => {
      const p = accounts.find(a => a.id === id)?.platform;
      return p === "youtube" || p === "pinterest";
    });
    if ((!text.trim() && !_noPostTextNeeded) || selectedIds.length === 0) return;
    const [dp, tp] = scheduledFor.split("T");
    const [y, mo, d] = dp.split("-").map(Number);
    const [h, m] = (tp ?? "09:00").split(":").map(Number);
    const date = new Date(y, mo - 1, d, h, m);
    if (isNaN(date.getTime())) return;
    const cleanOverrides = Object.fromEntries(
      Object.entries(perAccountOverrides).filter(([id]) => selectedIds.includes(id))
    );
    const hasInstagram = selectedAccounts.some(a => a.platform === "instagram");
    const hasYoutube = selectedAccounts.some(a => a.platform === "youtube");
    // mediaUrls = non-YouTube media (images for other platforms, or uploaded reel video)
    const mediaUrls = video ? [video.url] : images.map(i => i.url);
    setSaving(true); setSaveError(null);
    try {
      const hasLinkedin = selectedAccounts.some(a => a.platform === "linkedin");
      const hasBluesky = selectedAccounts.some(a => a.platform === "bluesky");
      await onSave(text.trim(), commentText.trim(), date, mediaUrls, selectedIds, cleanOverrides, hasInstagram ? igMediaType : undefined, hasYoutube ? youtubeType : undefined, hasYoutube ? youtubeVideoMode : undefined, hasYoutube ? (youtubeVideoMode === "url" ? youtubeVideoUrl.trim() : "") : undefined, hasYoutube && youtubeThumbnailUrl ? youtubeThumbnailUrl : undefined, pixelfedSelected ? pixelfedSensitive : undefined, pixelfedSelected ? pixelfedVisibility : undefined, hasYoutube ? youtubeVisibility : undefined, hasYoutube && youtubeTags.trim() ? youtubeTags.split(",").map(t => t.trim()).filter(Boolean) : undefined, hasYoutube ? youtubeMadeForKids : undefined, hasLinkedin ? linkedinVisibility : undefined, hasBluesky ? (blueskyContentWarning || undefined) : undefined, hasInstagram && igMediaType === "reel" ? instagramTrialReel : undefined, hasInstagram && igMediaType === "reel" ? instagramTrialGraduation : undefined, hasInstagram && igMediaType === "reel" ? (instagramCoverUrl ?? undefined) : undefined, hasYoutube ? youtubePaidPromotion : undefined);
      onClose();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message.replace(/^API PATCH.*→ \d+: /, "") : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const selectedAccounts = accounts.filter(a => selectedIds.includes(a.id));
  const instagramSelected = selectedAccounts.some(a => a.platform === "instagram");
  const threadsSelected = selectedAccounts.some(a => a.platform === "threads");
  const pixelfedSelected = selectedAccounts.some(a => a.platform === "pixelfed");
  const linkedinSelected = selectedAccounts.some(a => a.platform === "linkedin");
  const youtubeAccounts = selectedAccounts.filter(a => a.platform === "youtube");
  const youtubeSelected = youtubeAccounts.length > 0;
  const onlyYoutube = youtubeSelected && selectedAccounts.every(a => a.platform === "youtube");
  const pinterestAccounts = selectedAccounts.filter(a => a.platform === "pinterest");
  const onlyPinterest = pinterestAccounts.length > 0 && selectedAccounts.every(a => a.platform === "pinterest");
  const noPostTextNeeded = selectedAccounts.length > 0 && selectedAccounts.every(a => a.platform === "youtube" || a.platform === "pinterest");
  const NO_COMMENT_PLATFORMS = new Set(["pinterest", "telegram", "tumblr", "linkedin", "tiktok", "googlebusiness"]);
  const noCommentSupport = selectedAccounts.length > 0 && selectedAccounts.every(a => NO_COMMENT_PLATFORMS.has(a.platform));
  const youtubeSelectedWithNoVideo = youtubeSelected && (youtubeVideoMode === "upload" ? !video : !youtubeVideoUrl.trim());

  useEffect(() => {
    if (!showAiMenu) return;
    const handler = (e: MouseEvent) => {
      if (aiMenuRef.current && !aiMenuRef.current.contains(e.target as Node)) setShowAiMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAiMenu]);

  useEffect(() => {
    if (youtubeAccounts.length === 0) return;
    const combined = youtubeDescription ? `${youtubeTitle}\n\n${youtubeDescription}` : youtubeTitle;
    setPerAccountOverrides(prev => {
      const next = { ...prev };
      for (const a of youtubeAccounts) { next[a.id] = { ...next[a.id], text: combined }; }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youtubeTitle, youtubeDescription, selectedIds.join(",")]);

  useEffect(() => {
    if (pinterestAccounts.length === 0) return;
    const combined = pinterestDescription ? `${pinterestTitle}\n\n${pinterestDescription}` : pinterestTitle;
    setPerAccountOverrides(prev => {
      const next = { ...prev };
      for (const a of pinterestAccounts) {
        next[a.id] = { ...next[a.id], text: combined };
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinterestTitle, pinterestDescription, selectedIds.join(",")]);
  const platformLimits = selectedAccounts.filter(a => a.platform !== "youtube" && a.platform !== "pinterest").map(a => {
    const limit = getCharLimit(a, a.platform);
    const effectiveText = perAccountOverrides[a.id]?.text ?? text;
    const effectiveCount = countGraphemes(effectiveText);
    const effectiveComment = perAccountOverrides[a.id]?.commentText ?? commentText;
    const commentCount = countGraphemes(effectiveComment);
    const commentOver = commentCount > limit;
    return { id: a.id, platform: a.platform, limit, effectiveCount, over: effectiveCount > limit, commentCount, commentOver };
  });
  const overAnyLimit = platformLimits.some(p => p.over || p.commentOver);
  const instagramTooManyHashtags = selectedAccounts.some((a) => a.platform === "instagram" &&
    (countHashtags(perAccountOverrides[a.id]?.text ?? text) > 30 ||
     countHashtags(perAccountOverrides[a.id]?.commentText ?? commentText) > 30));

  // Twitter link block
  const urlPattern = /https?:\/\/[^\s]+|(?<![a-zA-Z0-9])(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+(?:com|co|io|ai|app|dev|net|org|xyz|me|gg|tv|fm|so|sh|ly|link|pro|studio|online|site|shop|store|tech|club|news|live|blog|media|social|chat|run|tools|uk|us|ca|au|de|fr|jp|br|in|nl|se|no|fi|dk|it|es|pl|ru|id|mx|ar|za|ph|sg|my|th|vn|eg|ng|ke|gh|tz|rw)[/a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=%]*/i;
  const twitterAccounts = selectedAccounts.filter(a => a.platform === "twitter");
  const twitterSelected = twitterAccounts.length > 0;
  const twitterTextHasLink = twitterSelected && twitterAccounts.some(a => urlPattern.test(perAccountOverrides[a.id]?.text ?? text));
  const twitterCommentHasLink = twitterSelected && twitterAccounts.some(a => urlPattern.test(perAccountOverrides[a.id]?.commentText ?? commentText));
  const twitterHasLink = twitterTextHasLink || twitterCommentHasLink;
  const blueskySelected = selectedAccounts.some((a) => a.platform === "bluesky");
  const blueskyFirstCommentTooLong = blueskySelected && selectedAccounts
    .filter((a) => a.platform === "bluesky")
    .some((a) => {
      const effective = perAccountOverrides[a.id]?.commentText !== undefined
        ? perAccountOverrides[a.id].commentText!
        : commentText;
      return effective.trim().length > 0 && [...new Intl.Segmenter().segment(effective)].length > 300;
    });

  // Footer warning logic
  const pinterestSelected = selectedAccounts.some(a => a.platform === "pinterest");
  const pinterestSelectedWithNoImage = pinterestSelected && images.length === 0;

  let mediaWarning: string | null = null;
  if (instagramSelected) {
    if (igMediaType === "story" && images.length === 0) mediaWarning = "⚠ Instagram Story requires an image";
    else if (igMediaType === "reel" && !video) mediaWarning = "⚠ Instagram Reel requires a video";
    else if (igMediaType === "post" && images.length === 0) mediaWarning = "⚠ Instagram Post requires an image";
  }
  if (!mediaWarning && pinterestSelectedWithNoImage) {
    mediaWarning = "⚠ Pinterest requires an image - the Pin will be skipped without one";
  }

  // Group accounts by platform for the selector
  const sortedAccounts = accountOrder.length
    ? [...accounts].sort((a, b) => {
        const ai = accountOrder.indexOf(a.id);
        const bi = accountOrder.indexOf(b.id);
        if (ai === -1 && bi === -1) return 0;
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      })
    : accounts;

  const groupedAccounts = sortedAccounts.reduce<Record<string, Account[]>>((acc, a) => {
    (acc[a.platform] ??= []).push(a); return acc;
  }, {});

  return (
    <Modal open={open} onClose={onClose} maxWidth={1400} onPaste={handlePaste}>

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 flex-shrink-0"
        style={{ borderBottom: "1px solid #2a2a2a", backgroundColor: "#0a0a0a" }}>
        <div>
          <h2 className="text-base font-bold" style={{ color: "#ededed" }}>Edit Post</h2>
          <p className="text-xs mt-0.5" style={{ color: "#555" }}>Edits apply to the pending scheduled post</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPreviewOpen(true)}
            className="sm:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold"
            style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a", color: "#ededed" }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            Preview
          </button>
          <button onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/10"
            style={{ color: "#666" }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Body — editor left, preview right */}
      <div className="flex min-h-0 overflow-hidden" style={{ height: "calc(90vh - 136px)" }}>

        {/* Left: editor */}
        <div className="flex flex-col flex-1 overflow-y-auto min-w-0"
          style={{ borderRight: "1px solid #2a2a2a", backgroundColor: "#0a0a0a" }}>

          {/* Platform selector */}
          <div className="px-6 pt-5 pb-4" style={{ borderBottom: "1px solid #1a1a1a" }}>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "#444" }}>Post to</p>
              {accounts.length > 1 && (
                <div className="flex items-center gap-3">
                  <button type="button"
                    onClick={() => {
                      const next = selectedIds.length === accounts.length ? [] : accounts.map(a => a.id);
                      if (!next.some(id => accounts.find(a => a.id === id)?.platform === "instagram")) setIgMediaType("post");
                      setSelectedIds(next);
                    }}
                    className="text-xs font-semibold" style={{ color: "#5b63d3" }}>
                    {selectedIds.length === accounts.length ? "Deselect all" : "Select all"}
                  </button>
                  <button type="button" onClick={() => setShowReorder(true)}
                    className="text-xs font-semibold" style={{ color: "#888" }}>
                    ⇅ Reorder
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(groupedAccounts).map(([platform, accs]) => (
                <div key={platform} className="flex items-center gap-1.5 flex-wrap">
                  <span className="flex items-center px-2 py-1 rounded-lg"
                    style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
                    <PlatformIcon platform={platform} size={11} />
                  </span>
                  {accs.map(a => {
                    const sel = selectedIds.includes(a.id);
                    const color = PLATFORM_COLOR[a.platform] ?? "#6b7280";
                    return (
                      <button key={a.id} type="button" onClick={() => toggleAccount(a.id)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all"
                        style={sel
                          ? { background: color + "18", border: `1px solid ${color}50`, color }
                          : { background: "#111111", border: "1px solid #2a2a2a", color: "#888" }}>
                        {a.avatarUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={a.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover flex-shrink-0" />
                        )}
                        <span className="truncate max-w-[96px]">{a.displayName}</span>
                        {sel && (
                          <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                  <div className="w-px h-5 self-center" style={{ backgroundColor: "#2a2a2a" }} />
                </div>
              ))}
            </div>
            {selectedIds.length === 0 && (
              <p className="mt-2 text-xs" style={{ color: "#ef4444" }}>Select at least one account</p>
            )}
          </div>

          {/* Caption */}
          <div className="px-6 py-5" style={{ display: noPostTextNeeded ? "none" : undefined }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#444" }}>Caption</span>
              <div className="flex items-center gap-3">
                {platformLimits.map(p => (
                  <span key={p.id} className="text-xs font-medium flex items-center gap-1"
                    style={{ color: p.over ? "#ef4444" : p.effectiveCount > p.limit * 0.8 ? "#f59e0b" : "#555" }}>
                    <PlatformIcon platform={p.platform} size={12} /> {p.effectiveCount}/{p.limit}
                  </span>
                ))}
              </div>
            </div>
            <textarea
              value={text}
              onChange={e => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
              ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } }}
              placeholder="What do you want to share?"
              className="w-full resize-none rounded-xl px-4 py-3 text-sm focus:outline-none transition"
              style={{
                minHeight: "140px", overflow: "hidden",
                border: overAnyLimit ? "1px solid #fca5a5" : "1px solid #2a2a2a",
                backgroundColor: "#111111", color: "#ededed",
              }}
            />
            {overAnyLimit && (
              <p className="mt-1 text-xs" style={{ color: "#ef4444" }}>
                Over the character limit for one of your selected platforms
              </p>
            )}
            {/* AI caption button */}
            <div ref={aiMenuRef} className="relative flex justify-end mt-1.5">
              <button type="button" onClick={() => setShowAiMenu(v => !v)} disabled={aiLoading || !text.trim()}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-40"
                style={{ backgroundColor: aiLoading ? "#2e2458" : "#1e1e2e", color: aiLoading ? "#ede9fe" : "#a5b4fc", border: `1px solid ${aiLoading ? "#6d28d9" : "#3d3d6b"}` }}>
                {aiLoading ? (
                  <>
                    <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                    Generating…
                  </>
                ) : (
                  <>
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5ZM18 1.5a.75.75 0 0 1 .728.568l.258 1.036a2.63 2.63 0 0 0 1.91 1.91l1.036.258a.75.75 0 0 1 0 1.456l-1.036.258a2.63 2.63 0 0 0-1.91 1.91l-.258 1.036a.75.75 0 0 1-1.456 0l-.258-1.036a2.63 2.63 0 0 0-1.91-1.91l-1.036-.258a.75.75 0 0 1 0-1.456l1.036-.258a2.63 2.63 0 0 0 1.91-1.91l.258-1.036A.75.75 0 0 1 18 1.5Z"/></svg>
                    AI
                  </>
                )}
              </button>
              {showAiMenu && (
                <div className="absolute top-full right-0 mt-1 rounded-xl overflow-hidden z-50 min-w-[180px]"
                  style={{ backgroundColor: "#111", border: "1px solid #2a2a2a", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
                  {[
                    { action: "fix_grammar",       label: "Fix Grammar",        color: "#a78bfa", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M20 6L9 17l-5-5"/></svg> },
                    { action: "concise",            label: "Make it Concise",    color: "#60a5fa", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 9l7-7 7 7M5 15l7 7 7-7"/></svg> },
                    { action: "expand",             label: "Expand",             color: "#34d399", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg> },
                    { action: "rephrase",           label: "Rephrase",           color: "#fb923c", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M1 4v6h6M23 20v-6h-6"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg> },
                    { action: "improve_structure",  label: "Improve Structure",  color: "#f472b6", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 10h10M4 14h12M4 18h8"/></svg> },
                    { action: "simplify",           label: "Simplify Language",  color: "#38bdf8", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg> },
                    { action: "polish",             label: "Polish my Caption",  color: "#fbbf24", icon: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2l1.5 4.5L18 8l-4.5 1.5L12 14l-1.5-4.5L6 8l4.5-1.5L12 2zM4.5 14L5.5 17 8.5 18l-3 1-1 3-1-3-3-1 3-1 1-3z"/></svg> },
                  ].map(({ action, label, color, icon }) => (
                    <button key={action} type="button" onClick={() => runAiAction(action)}
                      className="w-full text-left px-3 py-2 text-xs transition-colors hover:bg-white/5 flex items-center gap-2.5"
                      style={{ color: "#ededed" }}>
                      <span style={{ color }}>{icon}</span>
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* YouTube — dedicated Title + Description fields */}
          {youtubeSelected && (
            <YoutubeFields
              youtubeTitle={youtubeTitle} onTitleChange={setYoutubeTitle}
              youtubeDescription={youtubeDescription} onDescriptionChange={setYoutubeDescription}
              youtubeType={youtubeType} onTypeChange={setYoutubeType}
              youtubeVideoMode={youtubeVideoMode}
              onlyYoutube={onlyYoutube}
              video={video}
              youtubeVisibility={youtubeVisibility} onVisibilityChange={setYoutubeVisibility}
              youtubeTags={youtubeTags} onTagsChange={setYoutubeTags}
              youtubeMadeForKids={youtubeMadeForKids} onMadeForKidsChange={setYoutubeMadeForKids}
              youtubePaidPromotion={youtubePaidPromotion} onPaidPromotionChange={setYoutubePaidPromotion}
              youtubeThumbnailUrl={youtubeThumbnailUrl}
              youtubeThumbnailPreview={youtubeThumbnailPreview}
              onThumbnailUpload={uploadThumbnail}
              onThumbnailRemove={removeThumbnail}
              thumbnailUploading={thumbnailUploading}
            />
          )}

          {/* Pinterest — dedicated Title + Description fields */}
          {pinterestAccounts.length > 0 && (
            <PinterestFields
              pinterestTitle={pinterestTitle} onTitleChange={setPinterestTitle}
              pinterestDescription={pinterestDescription} onDescriptionChange={setPinterestDescription}
              onlyPinterest={onlyPinterest}
            />
          )}

          {/* Instagram — Cover + Trial Reel toggle (reel format only) */}
          {instagramSelected && igMediaType === "reel" && (
            <InstagramTrialReelFields
              trialReel={instagramTrialReel} onTrialReelChange={setInstagramTrialReel}
              graduation={instagramTrialGraduation} onGraduationChange={setInstagramTrialGraduation}
              coverUrl={instagramCoverUrl} coverPreview={instagramCoverPreview}
              onCoverUpload={uploadCover} onCoverRemove={removeCover}
              coverUploading={coverUploading}
            />
          )}

          {/* Pixelfed — NSFW toggle + audience */}
          {pixelfedSelected && (
            <PixelfedFields
              sensitive={pixelfedSensitive} onSensitiveChange={setPixelfedSensitive}
              visibility={pixelfedVisibility} onVisibilityChange={setPixelfedVisibility}
            />
          )}

          {linkedinSelected && (
            <LinkedinFields
              linkedinVisibility={linkedinVisibility} onVisibilityChange={setLinkedinVisibility}
            />
          )}

          {blueskySelected && (
            <BlueskyFields
              blueskyContentWarning={blueskyContentWarning} onContentWarningChange={setBlueskyContentWarning}
            />
          )}

          {/* First comment */}
          {!noCommentSupport && (
            <FirstComment value={commentText} onChange={setCommentText}
              platformLimits={platformLimits.map(p => ({ id: p.id, platform: p.platform, limit: p.limit, commentCount: p.commentCount, commentOver: p.commentOver }))} />
          )}

          {/* Media */}
          <MediaSection
            youtubeSelected={youtubeSelected}
            youtubeVideoMode={youtubeVideoMode}
            onYoutubeVideoModeChange={setYoutubeVideoMode}
            youtubeVideoUrl={youtubeVideoUrl}
            onYoutubeVideoUrlChange={setYoutubeVideoUrl}
            onlyYoutube={onlyYoutube}
            ytVideoInputRef={ytVideoInputRef}
            onYtVideoUpload={uploadYtVideo}
            images={images}
            video={video}
            onRemoveImage={removeImage}
            onRemoveVideo={() => setVideo(null)}
            instagramSelected={instagramSelected}
            threadsSelected={threadsSelected}
            igMediaType={igMediaType}
            onIgMediaTypeChange={(t) => {
              setIgMediaType(t);
              if (t === "story") setVideo(null);
              if (t === "reel") setImages([]);
            }}
            uploading={uploading}
            uploadProgress={uploadProgress}
            uploadError={uploadError}
            fileInputRef={fileInputRef}
            onFileUpload={uploadFiles}
            onVideoUpload={uploadVideo}
            maxVideoSizeMb={100}
          />

          {/* Per-platform overrides — YouTube and Pinterest have dedicated fields above, exclude them here */}
          {selectedAccounts.filter(a => a.platform !== "youtube" && a.platform !== "pinterest").length > 1 && (
            <div className="px-6 py-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#444" }}>Customize per platform</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ color: "#555", backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a" }}>optional</span>
              </div>
              <div className="space-y-2">
                {selectedAccounts.filter(a => a.platform !== "youtube" && a.platform !== "pinterest").map(a => {
                  const hasOverride = a.id in perAccountOverrides;
                  const override = perAccountOverrides[a.id];
                  const color = PLATFORM_COLOR[a.platform] ?? "#6b7280";
                  const limit = getCharLimit(a, a.platform);
                  const overrideCount = countGraphemes(override?.text ?? "");
                  return (
                    <div key={a.id} className="rounded-xl overflow-hidden" style={{ border: `1px solid ${hasOverride ? color + "40" : "#1f1f1f"}`, backgroundColor: "#0d0d0d" }}>
                      <button type="button" onClick={() => toggleOverride(a.id, text, commentText)}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left"
                        style={{ backgroundColor: hasOverride ? color + "10" : "transparent" }}>
                        <PlatformIcon platform={a.platform} size={14} />
                        <span className="text-xs font-medium flex-1" style={{ color: hasOverride ? color : "#666" }}>{a.displayName}</span>
                        {hasOverride ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{ backgroundColor: color + "20", color }}>Custom ✓</span>
                        ) : (
                          <span className="text-[10px]" style={{ color: "#444" }}>✎ Customize</span>
                        )}
                      </button>
                      {hasOverride && (
                        <div className="px-3 pb-3 space-y-2">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "#555" }}>Caption</span>
                              <span className="text-[10px]" style={{ color: overrideCount > limit ? "#ef4444" : "#444" }}>{overrideCount}/{limit}</span>
                            </div>
                            <textarea
                              value={override?.text ?? ""}
                              onChange={e => { setOverrideField(a.id, "text", e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
                              ref={el => { if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } }}
                              placeholder={`Custom caption for ${a.displayName}…`}
                              className="w-full resize-none rounded-lg px-3 py-2 text-xs focus:outline-none"
                              style={{ minHeight: 100, overflow: "hidden", backgroundColor: "#111111", border: `1px solid ${overrideCount > limit ? "#ef444480" : "#2a2a2a"}`, color: "#ededed" }}
                            />
                          </div>
                          {!NO_COMMENT_PLATFORMS.has(a.platform) && (
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wide block mb-1">First Comment</span>
                            <textarea
                              value={override?.commentText ?? ""}
                              onChange={e => { setOverrideField(a.id, "commentText", e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
                              ref={el => { if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } }}
                              placeholder={`Custom first comment for ${a.displayName}…`}
                              className="w-full resize-none rounded-lg px-3 py-2 text-xs focus:outline-none"
                              style={{ minHeight: 60, overflow: "hidden", backgroundColor: "#111111", border: "1px solid #2a2a2a", color: "#ededed" }}
                            />
                          </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: live previews — hidden on mobile, shown on sm+ */}
        <div className="hidden sm:flex flex-shrink-0 flex-col overflow-y-auto" style={{ width: 480, backgroundColor: "#0a0a0a" }}>
          <div className="px-5 pt-5 pb-3">
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#555" }}>Preview</p>
          </div>
          <div className="px-5 pb-5 space-y-4 flex-1">
            {selectedAccounts.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed p-10 text-center" style={{ borderColor: "#1f1f1f" }}>
                <p className="text-sm" style={{ color: "#444" }}>Select an account above to see a preview</p>
              </div>
            ) : (
              selectedAccounts.map(a => {
                const ov = perAccountOverrides[a.id];
                return (
                  <PlatformPreview
                    key={a.id}
                    account={a}
                    text={ov?.text !== undefined ? ov.text : text}
                    commentText={ov?.commentText !== undefined ? ov.commentText : commentText}
                    mediaItems={[...images, ...(video ? [{ ...video, isVideo: true }] : [])]}
                    igMediaType={a.platform === "instagram" ? igMediaType : undefined}
                    youtubeType={a.platform === "youtube" ? youtubeType : undefined}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-col gap-2 px-6 py-4 flex-shrink-0"
        style={{ borderTop: "1px solid #2a2a2a", backgroundColor: "#0a0a0a" }}>
        <WarningsBar
          youtubeSelectedWithNoVideo={youtubeSelectedWithNoVideo}
          pinterestSelectedWithNoImage={pinterestSelectedWithNoImage}
          pixelfedSelectedWithNoImage={pixelfedSelected && images.length === 0}
          instagramSelectedWithNoMedia={instagramSelected && images.length === 0 && igMediaType !== "story" && igMediaType !== "reel"}
          instagramStoryWithNoImage={instagramSelected && igMediaType === "story" && images.length === 0}
          instagramTooManyHashtags={instagramTooManyHashtags}
          twitterHasLink={twitterHasLink}
          blueskyFirstCommentTooLong={blueskyFirstCommentTooLong}
          igMediaType={igMediaType}
        />
        {(mediaWarning || saveError) && (
          <div className="flex flex-col gap-1">
            {mediaWarning && <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>{mediaWarning}</p>}
            {saveError && <p className="text-xs" style={{ color: "#ef4444" }}>{saveError}</p>}
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <DateTimePicker value={scheduledFor} onChange={setScheduledFor} min={new Date().toISOString().slice(0, 10)} />
          <div className="flex-1" />
          <div className="flex items-center gap-2 justify-end">
            <button onClick={onClose} disabled={saving}
              className="px-4 py-2 text-sm rounded-xl font-medium disabled:opacity-40"
              style={{ backgroundColor: "#1a1a1a", color: "#888", border: "1px solid #2a2a2a" }}>
              Cancel
            </button>
            <button onClick={handleSave}
              disabled={saving || (!text.trim() && !noPostTextNeeded) || selectedIds.length === 0 || overAnyLimit || uploading || youtubeSelectedWithNoVideo || pinterestSelectedWithNoImage || twitterHasLink || instagramTooManyHashtags}
              className="px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-40"
              style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}>
              {saving ? (isDraft ? "Scheduling…" : "Saving…") : isDraft ? "Schedule Post" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
      {/* Mobile preview bottom sheet */}
      {previewOpen && (
        <div className="sm:hidden fixed inset-0 z-[1100]" onClick={() => setPreviewOpen(false)}>
          <div className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,.6)" }} />
          <div
            className="absolute inset-x-0 bottom-0 rounded-t-2xl flex flex-col"
            style={{ backgroundColor: "#0a0a0a", border: "1px solid #2a2a2a", borderBottom: "none", maxHeight: "80vh" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-center pt-2.5 pb-1 flex-shrink-0">
              <div className="w-9 h-1 rounded-full" style={{ backgroundColor: "#2a2a2a" }} />
            </div>
            <div className="flex items-center justify-between px-5 pt-1 pb-3 flex-shrink-0" style={{ borderBottom: "1px solid #2a2a2a" }}>
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#555" }}>Preview</p>
              <button type="button" onClick={() => setPreviewOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/5"
                style={{ color: "#666" }}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                </svg>
              </button>
            </div>
            <div className="overflow-y-auto px-5 py-4 space-y-4">
              {selectedAccounts.length === 0 ? (
                <p className="text-sm text-center py-8" style={{ color: "#444" }}>Select an account to see a preview</p>
              ) : (
                selectedAccounts.map(a => {
                  const ov = perAccountOverrides[a.id];
                  return (
                    <PlatformPreview
                      key={a.id}
                      account={a}
                      text={ov?.text !== undefined ? ov.text : text}
                      commentText={ov?.commentText !== undefined ? ov.commentText : commentText}
                      mediaItems={[...images, ...(video ? [{ ...video, isVideo: true }] : [])]}
                      igMediaType={a.platform === "instagram" ? igMediaType : undefined}
                    />
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {showReorder && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}
          onClick={() => setShowReorder(false)}>
          <div className="rounded-2xl w-full max-w-sm overflow-hidden" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: "1px solid #2a2a2a" }}>
              <div>
                <p className="font-semibold text-sm" style={{ color: "#ededed" }}>Reorder Accounts</p>
                <p className="text-xs mt-0.5" style={{ color: "#888" }}>Drag to set the order they appear</p>
              </div>
              <button onClick={() => setShowReorder(false)} style={{ color: "#888", fontSize: 18, lineHeight: 1 }}>×</button>
            </div>
            <div className="p-4 space-y-1.5 max-h-96 overflow-y-auto">
              {sortedAccounts.map((a, idx) => (
                <div key={a.id}
                  draggable
                  onDragStart={e => e.dataTransfer.setData("text/plain", a.id)}
                  onDragOver={e => { e.preventDefault(); setDragOverId(a.id); }}
                  onDragLeave={() => setDragOverId(null)}
                  onDrop={e => {
                    e.preventDefault();
                    setDragOverId(null);
                    const fromId = e.dataTransfer.getData("text/plain");
                    if (fromId === a.id) return;
                    const ids = sortedAccounts.map(x => x.id);
                    const fromIdx = ids.indexOf(fromId);
                    const toIdx = ids.indexOf(a.id);
                    const next = [...ids];
                    next.splice(fromIdx, 1);
                    next.splice(toIdx, 0, fromId);
                    setAccountOrder(next);
                    localStorage.setItem("posthive_account_order", JSON.stringify(next));
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-grab select-none"
                  style={{
                    backgroundColor: dragOverId === a.id ? "#1e1e1e" : "#1a1a1a",
                    border: `1px solid ${dragOverId === a.id ? "#5b63d3" : "#2a2a2a"}`,
                  }}>
                  <span style={{ color: "#555", fontSize: 14 }}>⠿</span>
                  <PlatformIcon platform={a.platform} size={16} />
                  {a.avatarUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={a.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                    : null}
                  <span className="text-sm flex-1 truncate" style={{ color: "#ededed" }}>{a.displayName}</span>
                  <span className="text-xs" style={{ color: "#555" }}>{idx + 1}</span>
                </div>
              ))}
            </div>
            <div className="px-4 pb-4 pt-2 flex gap-2">
              <button onClick={() => { setAccountOrder([]); localStorage.removeItem("posthive_account_order"); }}
                className="flex-1 py-2 rounded-xl text-sm font-semibold"
                style={{ backgroundColor: "#1a1a1a", color: "#888", border: "1px solid #2a2a2a" }}>
                Reset order
              </button>
              <button onClick={() => setShowReorder(false)}
                className="flex-1 py-2 rounded-xl text-sm font-semibold"
                style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
