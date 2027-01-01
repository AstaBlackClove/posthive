"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import { useToast } from "./Toast";
import { Modal } from "./Modal";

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

/** A real switch, not a text button -- on/off should be readable at a glance. */
function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      className="relative inline-flex items-center flex-shrink-0 disabled:opacity-40"
      style={{
        width: 38, height: 22, borderRadius: 999,
        backgroundColor: checked ? "#4ade80" : "#2a2a2a",
        transition: "background-color .15s",
      }}
    >
      <span
        style={{
          position: "absolute", top: 2, left: checked ? 18 : 2,
          width: 18, height: 18, borderRadius: "50%", backgroundColor: "#fff",
          transition: "left .15s",
        }}
      />
    </button>
  );
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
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
    <div className="rounded-xl p-4 flex flex-col gap-4" style={{ backgroundColor: "#111111", border: `1px solid #5b63d3` }}>
      <div className="flex items-center gap-2" style={{ fontSize: 11, letterSpacing: ".06em", color: "#9ba2ee", textTransform: "uppercase", fontWeight: 600 }}>
        1. When a comment says…
      </div>
      <input
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        placeholder="e.g. CODE, price, link"
        style={inputStyle}
        maxLength={100}
        autoFocus
      />

      <div className="flex items-center gap-2" style={{ fontSize: 11, letterSpacing: ".06em", color: "#9ba2ee", textTransform: "uppercase", fontWeight: 600 }}>
        2. On which post
      </div>
      <MediaPicker accountId={accountId} value={media} onChange={setMedia} />
      <p className="text-xs -mt-2" style={{ color: MUTED }}>
        Leave as &ldquo;Any post&rdquo; to match comments everywhere on this account, or pick one post to
        only react there.
      </p>

      <div className="flex items-center gap-2" style={{ fontSize: 11, letterSpacing: ".06em", color: "#9ba2ee", textTransform: "uppercase", fontWeight: 600 }}>
        3. Then do this
      </div>

      <div className="rounded-lg p-3 flex flex-col gap-2" style={{ backgroundColor: "#0a0a0a", border: `1px solid ${BORDER}` }}>
        <Checkbox checked={dmEnabled} onChange={setDmEnabled} label="📩 Send a private DM to the commenter" />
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

      <div className="rounded-lg p-3 flex flex-col gap-2" style={{ backgroundColor: "#0a0a0a", border: `1px solid ${BORDER}` }}>
        <Checkbox checked={replyEnabled} onChange={setReplyEnabled} label="💬 Reply to the comment publicly" />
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

      {!dmEnabled && !replyEnabled && (
        <p className="text-xs" style={{ color: "#f59e0b" }}>Turn on at least one action above.</p>
      )}

      <div className="flex gap-2 justify-end pt-1">
        <button
          onClick={onCancel}
          disabled={saving}
          className="px-3.5 py-1.5 text-sm rounded-lg font-medium disabled:opacity-40"
          style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
        >
          Cancel
        </button>
        <button
          onClick={() => onSave({ keyword: keyword.trim(), dmEnabled, dmMessage: dmMessage.trim(), replyEnabled, replyMessage: replyEnabled ? replyMessage.trim() : null, mediaId: media?.id ?? null })}
          disabled={!canSave || saving}
          className="px-3.5 py-1.5 text-sm rounded-lg font-semibold disabled:opacity-40"
          style={{ backgroundColor: "#5b63d3", color: "#fff" }}
        >
          {saving ? "Saving…" : "Save rule"}
        </button>
      </div>
    </div>
  );
}

function ActionLine({ icon, text }: { icon: string; text: string }) {
  return (
    <p className="text-xs flex items-start gap-1.5" style={{ color: MUTED }}>
      <span>{icon}</span>
      <span className="truncate">{text}</span>
    </p>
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
  const [confirmToggle, setConfirmToggle] = useState<AutoReplyRule | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AutoReplyRule | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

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

  async function confirmToggleRule() {
    if (!confirmToggle) return;
    setTogglingId(confirmToggle.id);
    try {
      const updated = await apiFetch<AutoReplyRule>(`/auto-reply-rules/${confirmToggle.id}`, {
        method: "PATCH", body: JSON.stringify({ enabled: !confirmToggle.enabled }),
      });
      setRules((r) => r.map((x) => (x.id === updated.id ? updated : x)));
      success(updated.enabled ? "Rule turned on" : "Rule turned off");
    } catch {
      toastError("Couldn't update the rule");
    } finally {
      setTogglingId(null);
      setConfirmToggle(null);
    }
  }

  async function confirmDeleteRule() {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/auto-reply-rules/${confirmDelete.id}`, { method: "DELETE" });
      setRules((r) => r.filter((x) => x.id !== confirmDelete.id));
      success("Rule deleted");
    } catch {
      toastError("Couldn't delete the rule");
    } finally {
      setConfirmDelete(null);
    }
  }

  return (
    <div>
      <p className="text-xs mb-4" style={{ color: MUTED }}>
        For @{accountName}. When a comment contains a keyword below, Posthive can DM the
        commenter privately and/or reply to the comment. Nothing fires until the Instagram
        permission for this is approved by Meta.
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
                className="rounded-xl p-3.5 flex flex-col gap-3"
                style={{
                  backgroundColor: "#111111",
                  border: `1px solid ${rule.enabled ? "#14532d" : BORDER}`,
                  opacity: rule.enabled ? 1 : 0.6,
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex items-start gap-2.5">
                    {rule.mediaThumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={rule.mediaThumbnail} alt="" className="w-11 h-11 rounded-lg object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 text-base" style={{ backgroundColor: BG, border: `1px solid ${BORDER}` }}>
                        🌐
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate" style={{ color: TEXT }}>
                        When a comment says &ldquo;{rule.keyword}&rdquo;
                      </p>
                      <p className="text-xs mt-0.5 truncate" style={{ color: MUTED }}>
                        {rule.mediaId ? `On: ${(rule.mediaCaption ?? "that post").slice(0, 36)}` : "On any post on this account"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs font-medium" style={{ color: rule.enabled ? "#4ade80" : MUTED }}>
                      {rule.enabled ? "On" : "Off"}
                    </span>
                    <Switch
                      checked={rule.enabled}
                      disabled={togglingId === rule.id}
                      onChange={() => setConfirmToggle(rule)}
                    />
                  </div>
                </div>

                <div className="pl-[54px] flex flex-col gap-0.5">
                  {rule.dmEnabled && <ActionLine icon="📩" text={`DM: "${rule.dmMessage}"`} />}
                  {rule.replyEnabled && rule.replyMessage && <ActionLine icon="💬" text={`Reply: "${rule.replyMessage}"`} />}
                </div>

                <div className="pl-[54px] flex gap-3">
                  <button onClick={() => setEditingId(rule.id)} className="text-xs font-medium" style={{ color: "#9ba2ee" }}>
                    Edit
                  </button>
                  <button onClick={() => setConfirmDelete(rule)} className="text-xs font-medium" style={{ color: "#f87171" }}>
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
              className="text-sm font-semibold px-3 py-2.5 rounded-lg text-center"
              style={{ backgroundColor: "#151515", color: "#9ba2ee", border: `1px dashed #5b63d3` }}
            >
              + Add a rule
            </button>
          )}

          {!rules.length && !adding && (
            <p className="text-sm text-center py-2" style={{ color: MUTED }}>No rules yet.</p>
          )}
        </div>
      )}

      {/* Confirm before flipping a rule on/off -- it changes what happens to real comments */}
      <Modal open={!!confirmToggle} onClose={() => setConfirmToggle(null)} maxWidth={420}>
        {confirmToggle && (
          <div className="p-5">
            <h2 className="text-sm font-semibold" style={{ color: TEXT }}>
              {confirmToggle.enabled ? "Turn off this rule?" : "Turn on this rule?"}
            </h2>
            <p className="text-sm mt-2" style={{ color: MUTED }}>
              {confirmToggle.enabled ? (
                <>Comments matching &ldquo;{confirmToggle.keyword}&rdquo; will stop getting a DM{confirmToggle.replyEnabled ? " or reply" : ""}.</>
              ) : (
                <>
                  Starting now, anyone who comments &ldquo;{confirmToggle.keyword}&rdquo;{" "}
                  {confirmToggle.mediaId ? "on that post" : "on any post on this account"} will
                  automatically get {confirmToggle.dmEnabled ? "a DM" : ""}
                  {confirmToggle.dmEnabled && confirmToggle.replyEnabled ? " and " : ""}
                  {confirmToggle.replyEnabled ? "a public reply" : ""}.
                </>
              )}
            </p>
            <div className="flex gap-2 mt-5 justify-end">
              <button
                onClick={() => setConfirmToggle(null)}
                disabled={togglingId === confirmToggle.id}
                className="px-3.5 py-1.5 text-sm rounded-xl font-medium disabled:opacity-40"
                style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
              >
                Cancel
              </button>
              <button
                onClick={confirmToggleRule}
                disabled={togglingId === confirmToggle.id}
                className="px-3.5 py-1.5 text-sm rounded-xl font-semibold disabled:opacity-40"
                style={{ backgroundColor: confirmToggle.enabled ? "#7f1d1d" : "#14532d", color: "#fff" }}
              >
                {togglingId === confirmToggle.id ? "…" : confirmToggle.enabled ? "Turn off" : "Turn on"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} maxWidth={420}>
        {confirmDelete && (
          <div className="p-5">
            <h2 className="text-sm font-semibold" style={{ color: TEXT }}>Delete this rule?</h2>
            <p className="text-sm mt-2" style={{ color: MUTED }}>
              The rule for &ldquo;{confirmDelete.keyword}&rdquo; will be gone. This can&apos;t be undone.
            </p>
            <div className="flex gap-2 mt-5 justify-end">
              <button
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-1.5 text-sm rounded-xl font-medium"
                style={{ backgroundColor: "#1a1a1a", color: MUTED, border: `1px solid ${BORDER}` }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteRule}
                className="px-3.5 py-1.5 text-sm rounded-xl font-semibold"
                style={{ backgroundColor: "#7f1d1d", color: "#fff" }}
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
