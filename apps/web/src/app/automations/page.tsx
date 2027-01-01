"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "../../lib/api";
import { useToast } from "../../components/Toast";
import { AutoReplyRulesPanel } from "../../components/AutoReplyRulesPanel";

const BG = "#0a0a0a";
const BORDER = "#2a2a2a";
const TEXT = "#ededed";
const MUTED = "#888888";
const ACCENT = "#5b63d3";

interface Account {
  id: string;
  platform: string;
  displayName: string;
  avatarUrl: string | null;
}

function AccountAvatar({ account, size }: { account: Account; size: number }) {
  if (account.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={account.avatarUrl}
        alt={account.displayName}
        width={size}
        height={size}
        className="rounded-full object-cover flex-shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full flex items-center justify-center font-bold text-white flex-shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.45, backgroundColor: "#e1306c" }}
    >
      {account.displayName[0]?.toUpperCase()}
    </div>
  );
}

export default function AutomationsPage() {
  const { error: toastError } = useToast();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Account[]>("/accounts")
      .then((all) => {
        const ig = all.filter((a) => a.platform === "instagram");
        setAccounts(ig);
        setSelectedId((id) => id ?? ig[0]?.id ?? null);
      })
      .catch(() => toastError("Couldn't load accounts"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = accounts?.find((a) => a.id === selectedId) ?? null;

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: BG, color: TEXT }}>
      {/* Header */}
      <div className="pl-16 pr-4 md:px-8 flex-shrink-0 flex items-center justify-between" style={{ height: 65, borderBottom: `1px solid ${BORDER}` }}>
        <div className="min-w-0">
          <h1 className="text-lg font-bold" style={{ color: TEXT }}>Auto-DM &amp; comment reply</h1>
          <p className="text-xs mt-0.5 hidden sm:block" style={{ color: MUTED }}>
            When a comment contains a keyword, DM the commenter and/or reply to the comment. Instagram only, for now.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        {accounts === null ? (
          <p className="text-sm" style={{ color: MUTED }}>Loading…</p>
        ) : accounts.length === 0 ? (
          <div className="max-w-md mx-auto text-center py-16">
            <p className="text-sm mb-3" style={{ color: MUTED }}>
              This needs a connected Instagram account. It&apos;s the only platform with the
              private-reply API this relies on.
            </p>
            <Link href="/accounts" className="text-sm font-semibold underline" style={{ color: ACCENT }}>
              Connect Instagram
            </Link>
          </div>
        ) : (
          <div className="max-w-xl mx-auto">
            {accounts.length > 1 && (
              <div className="flex gap-2 mb-5 flex-wrap">
                {accounts.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className="flex items-center gap-2 text-sm font-medium px-3 py-1.5 rounded-lg"
                    style={{
                      backgroundColor: a.id === selectedId ? ACCENT : "#151515",
                      color: a.id === selectedId ? "#fff" : MUTED,
                      border: `1px solid ${a.id === selectedId ? ACCENT : BORDER}`,
                    }}
                  >
                    <AccountAvatar account={a} size={20} />
                    @{a.displayName}
                  </button>
                ))}
              </div>
            )}
            {selected && (
              <>
                <div className="flex items-center gap-2.5 mb-4">
                  <AccountAvatar account={selected} size={32} />
                  <p className="text-sm font-semibold" style={{ color: TEXT }}>@{selected.displayName}</p>
                </div>
                <AutoReplyRulesPanel accountId={selected.id} accountName={selected.displayName} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
