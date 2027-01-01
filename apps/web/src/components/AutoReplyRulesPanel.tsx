"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import { useToast } from "./Toast";

const BG = "#0a0a0a";
const BORDER = "#2a2a2a";
const TEXT = "#ededed";
const MUTED = "#888888";

export interface AutoReplyRule {
  id: string;
  keyword: string;
  enabled: boolean;
  dmEnabled: boolean;
  dmMessage: string;
  replyEnabled: boolean;
  replyMessage: string | null;
  mediaId: string | null;
  mediaCaption: string | null;
  mediaThumbnail: string | null;
  createdAt: string;
}

interface RecentMedia {
  id: string;
  caption?: string;
  mediaType: string;
  thumbnailUrl?: string;
  permalink?: string;
  timestamp: string;
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "8px 10px", borderRadius: 8, fontSize: 13.5,
  backgroundColor: "#151515", border: `1px solid ${BORDER}`, color: TEXT,
};

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none" style={{ fontSize: 13, color: TEXT }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-indigo-500" />
      {label}
    </label>
  );
}

function MediaPicker({ accountId, value, onChange }: {
  accountId: string;
  value: { id: string; caption: string | null; thumbnail: string | null } | null;
  onChange: (media: { id: string; caption: string | null; thumbnail: string | null } | null) => void;
}) {
  const { error: toastError } = useToast();
  const [media, setMedia] = useState<RecentMedia[] | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || media !== null) return;
    apiFetch<RecentMedia[]>(`/accounts/${accountId}/media`)
      .then(setMedia)
      .catch(() => { toastError("Couldn't load recent posts"); setMedia([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const label = value ? (value.caption ? value.caption.slice(0, 40) : "Selected post") : "Any post on this account";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 text-left"
        style={{ ...inputStyle, display: "flex", alignItems: "center" }}
      >
        {value?.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value.thumbnail} alt="" className="w-6 h-6 rounded object-cover flex-shrink-0" />
        )}
        <span className="truncate flex-1" style={{ color: value ? TEXT : MUTED }}>{label}</span>
        <span style={{ color: MUTED }}>▾</span>
      </button>

      {open && (
        <div
          className="absolute z-10 mt-1 w-full rounded-lg max-h-64 overflow-y-auto"
          style={{ backgroundColor: "#151515", border: `1px solid ${BORDER}` }}
        >
          <button
            type="button"
            onClick={() => { onChange(null); setOpen(false); }}
            className="w-full text-left px-3 py-2 text-sm hover:opacity-80"
            style={{ color: TEXT, borderBottom: `1px solid ${BORDER}` }}
          >
            Any post on this account
          </button>
          {media === null ? (
            <p className="px-3 py-2 text-sm" style={{ color: MUTED }}>Loading…</p>
          ) : media.length === 0 ? (
            <p className="px-3 py-2 text-sm" style={{ color: MUTED }}>No recent posts found.</p>
          ) : (
            media.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => { onChange({ id: m.id, caption: m.caption ?? null, thumbnail: m.thumbnailUrl ?? null }); setOpen(false); }}
                className="w-full flex items-center gap-2 text-left px-3 py-2 text-sm hover:opacity-80"
              >
                {m.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.thumbnailUrl} alt="" className="w-8 h-8 rounded object-cover flex-shrink-0" />
                ) : (
                  <span className="w-8 h-8 rounded flex-shrink-0" style={{ backgroundColor: BG }} />
                )}
                <span className="truncate flex-1" style={{ color: TEXT }}>
                  {m.caption ? m.caption.slice(0, 50) : "(no caption)"}
                </span>
                {m.mediaType === "REELS" || m.mediaType === "VIDEO" ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded flex-shrink-0" style={{ color: "#9ba2ee", backgroundColor: "#1a1a2e" }}>
                    video
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function RuleForm({
  accountId, initial, onSave, onCancel, saving,
}: {
  accountId: string;
  initial?: Partial<AutoReplyRule>;
  onSave: (data: { keyword: string; dmEnabled: boolean; dmMessage: string; replyEnabled: boolean; replyMessage: string | null; mediaId: string | null }) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [keyword, setKeyword] = useState(initial?.keyword ?? "");
  const [dmEnabled, setDmEnabled] = useState(initial?.dmEnabled ?? true);
  const [dmMessage, setDmMessage] = useState(initial?.dmMessage ?? "");
  const [replyEnabled, setReplyEnabled] = useState(initial?.replyEnabled ?? false);
  const [replyMessage, setReplyMessage] = useState(initial?.replyMessage ?? "");
  const [media, setMedia] = useState<{ id: string; caption: string | null; thumbnail: string | null } | null>(
    initial?.mediaId ? { id: initial.mediaId, caption: initial.mediaCaption ?? null, thumbnail: initial.mediaThumbnail ?? null } : null
  );

  const canSave = keyword.trim() && (dmEnabled || replyEnabled) && (!dmEnabled || dmMessage.trim()) && (!replyEnabled || replyMessage.trim());

  return (
    <div className="rounded-xl p-3.5 flex flex-col gap-3" style={{ backgroundColor: "#111111", border: `1px solid ${BORDER}` }}>
      <div>
        <label className="text-xs font-medium block mb-1" style={{ color: MUTED }}>
          Applies to
        </label>
        <MediaPicker accountId={accountId} value={media} onChange={setMedia} />
      </div>

      <div>
        <label className="text-xs font-medium block mb-1" style={{ color: MUTED }}>
          When a comment contains…
        </label>
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="e.g. CODE, price, link"
          style={inputStyle}
          maxLength={100}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Toggle checked={dmEnabled} onChange={setDmEnabled} label="Send a DM to the commenter" />
        {dmEnabled && (
          <textarea
            value={dmMessage}
            onChange={(e) => setDmMessage(e.target.value)}
            placeholder="Thanks for the comment! Here's the link: ..."
            rows={2}
            style={{ ...inputStyle, resize: "vertical" }}
            maxLength={1000}
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Toggle checked={replyEnabled} onChange={setReplyEnabled} label="Reply to the comment publicly" />
        {replyEnabled && (
          <textarea
            value={replyMessage ?? ""}
            onChange={(e) => setReplyMessage(e.target.value)}
            placeholder="Check your DMs! 📩"
            rows={2}
            style={{ ...inputStyle, resize: "vertical" }}
            maxLength={1000}
          />
        )}
      </div>

      <div className="flex gap-2 justify-end">
        <button
          onClick={onCancel}
          disabled={saving}
          className="px-3 py-1.5 text-sm rounded-lg font-medium disabled:opacity-40"
          style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
        >
          Cancel
        </button>
        <button
          onClick={() => onSave({ keyword: keyword.trim(), dmEnabled, dmMessage: dmMessage.trim(), replyEnabled, replyMessage: replyEnabled ? replyMessage.trim() : null, mediaId: media?.id ?? null })}
          disabled={!canSave || saving}
          className="px-3 py-1.5 text-sm rounded-lg font-semibold disabled:opacity-40"
          style={{ backgroundColor: "#5b63d3", color: "#fff" }}
        >
          {saving ? "Saving…" : "Save rule"}
        </button>
      </div>
    </div>
  );
}

/**
 * The rule list + add/edit form for one Instagram account. Plain content,
 * no Modal wrapper, so a page can lay it out however it wants.
 */
export function AutoReplyRulesPanel({ accountId, accountName }: { accountId: string; accountName: string }) {
  const { success, error: toastError } = useToast();
  const [rules, setRules] = useState<AutoReplyRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch<AutoReplyRule[]>(`/accounts/${accountId}/auto-reply-rules`)
      .then(setRules)
      .catch(() => toastError("Couldn't load auto-reply rules"))
      .finally(() => setLoading(false));
    setAdding(false);
    setEditingId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  async function createRule(data: { keyword: string; dmEnabled: boolean; dmMessage: string; replyEnabled: boolean; replyMessage: string | null; mediaId: string | null }) {
    setSaving(true);
    try {
      const rule = await apiFetch<AutoReplyRule>(`/accounts/${accountId}/auto-reply-rules`, {
        method: "POST", body: JSON.stringify(data),
      });
      setRules((r) => [...r, rule]);
      setAdding(false);
      success("Rule created");
    } catch {
      toastError("Couldn't create the rule");
    } finally { setSaving(false); }
  }

  async function updateRule(id: string, data: Partial<Pick<AutoReplyRule, "keyword" | "dmEnabled" | "dmMessage" | "replyEnabled" | "replyMessage" | "enabled" | "mediaId">>) {
    setSaving(true);
    try {
      const updated = await apiFetch<AutoReplyRule>(`/auto-reply-rules/${id}`, {
        method: "PATCH", body: JSON.stringify(data),
      });
      setRules((r) => r.map((x) => (x.id === id ? updated : x)));
      setEditingId(null);
      success("Rule updated");
    } catch {
      toastError("Couldn't update the rule");
    } finally { setSaving(false); }
  }

  async function deleteRule(id: string) {
    if (!confirm("Delete this rule?")) return;
    try {
      await apiFetch(`/auto-reply-rules/${id}`, { method: "DELETE" });
      setRules((r) => r.filter((x) => x.id !== id));
      success("Rule deleted");
    } catch {
      toastError("Couldn't delete the rule");
    }
  }

  return (
    <div>
      <p className="text-xs mb-4" style={{ color: MUTED }}>
        For @{accountName}. When a comment contains a keyword below, Posthive can DM the
        commenter privately and/or reply to the comment. Nothing fires until you turn it on,
        and nothing fires at all until the Instagram permission for this is approved.
      </p>

      {loading ? (
        <p className="text-sm" style={{ color: MUTED }}>Loading…</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rules.map((rule) =>
            editingId === rule.id ? (
              <RuleForm
                key={rule.id}
                accountId={accountId}
                initial={rule}
                saving={saving}
                onCancel={() => setEditingId(null)}
                onSave={(data) => updateRule(rule.id, data)}
              />
            ) : (
              <div
                key={rule.id}
                className="rounded-xl p-3 flex items-start justify-between gap-3"
                style={{ backgroundColor: "#111111", border: `1px solid ${BORDER}`, opacity: rule.enabled ? 1 : 0.5 }}
              >
                <div className="min-w-0 flex items-start gap-2">
                  {rule.mediaThumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={rule.mediaThumbnail} alt="" className="w-9 h-9 rounded object-cover flex-shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: TEXT }}>
                      &ldquo;{rule.keyword}&rdquo;
                    </p>
                    <p className="text-xs mt-0.5 truncate" style={{ color: MUTED }}>
                      {[rule.dmEnabled && "DM", rule.replyEnabled && "Comment reply"].filter(Boolean).join(" + ") || "No action set"}
                      {" · "}
                      {rule.mediaId ? `on "${(rule.mediaCaption ?? "that post").slice(0, 30)}"` : "on any post"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => updateRule(rule.id, { enabled: !rule.enabled })}
                    className="text-xs font-medium px-2 py-1 rounded-lg"
                    style={{ color: rule.enabled ? "#4ade80" : MUTED, backgroundColor: BG, border: `1px solid ${BORDER}` }}
                  >
                    {rule.enabled ? "On" : "Off"}
                  </button>
                  <button onClick={() => setEditingId(rule.id)} className="text-xs font-medium px-2 py-1" style={{ color: MUTED }}>
                    Edit
                  </button>
                  <button onClick={() => deleteRule(rule.id)} className="text-xs font-medium px-2 py-1" style={{ color: "#f87171" }}>
                    Delete
                  </button>
                </div>
              </div>
            )
          )}

          {adding ? (
            <RuleForm accountId={accountId} saving={saving} onCancel={() => setAdding(false)} onSave={createRule} />
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="text-sm font-medium px-3 py-2 rounded-lg text-center"
              style={{ backgroundColor: "#151515", color: "#9ba2ee", border: `1px dashed ${BORDER}` }}
            >
              + Add a rule
            </button>
          )}

          {!rules.length && !adding && (
            <p className="text-sm text-center py-2" style={{ color: MUTED }}>No rules yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
