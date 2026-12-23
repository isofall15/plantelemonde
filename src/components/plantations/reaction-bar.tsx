"use client";

import { Heart, PartyPopper, Sprout, ThumbsUp, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { reactionTypes, type ReactionType } from "@/constants/social";
import { socialRequest, type SocialFailure } from "@/lib/social/client";
import type { ReactionState, SocialCounts } from "@/lib/social/types";
import { cn } from "@/lib/utils/cn";

import { LoginInvite } from "./login-invite";
import { SocialError } from "./social-error";

const icons: Record<ReactionType, LucideIcon> = {
  encouragement: ThumbsUp,
  bravo: PartyPopper,
  seedling: Sprout,
  heart: Heart,
};

type ReactionBarProps = {
  plantationId: string;
  counts: SocialCounts;
  onCounts: (counts: SocialCounts) => void;
  /** `null` tant qu'on ne sait pas. */
  signedIn: boolean | null;
};

/** Quatre réactions, chacune avec son dessin et son nombre. Un appui pose, un second retire. */
export function ReactionBar({ plantationId, counts, onCounts, signedIn }: ReactionBarProps) {
  const t = useTranslations("social.reactions");
  const [own, setOwn] = useState<ReadonlySet<ReactionType>>(new Set());
  const [failure, setFailure] = useState<SocialFailure | null>(null);
  const [invite, setInvite] = useState(false);
  const sending = useRef(false);
  const [busy, setBusy] = useState<ReactionType | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    const abort = new AbortController();
    void socialRequest<ReactionType[]>(`/api/reactions?plantation=${plantationId}`, { signal: abort.signal }).then(
      (result) => {
        if (result.ok && !abort.signal.aborted) setOwn(new Set(result.data));
      },
    );
    return () => abort.abort();
  }, [plantationId, signedIn]);

  async function toggle(type: ReactionType) {
    if (!signedIn) {
      setInvite(true);
      return;
    }
    if (sending.current) return;
    sending.current = true;
    setBusy(type);
    setFailure(null);
    const result = await socialRequest<ReactionState>("/api/reactions", {
      method: "POST",
      body: { plantation_id: plantationId, type },
    });
    sending.current = false;
    setBusy(null);
    if (!result.ok) {
      setFailure(result);
      return;
    }
    setOwn((previous) => {
      const next = new Set(previous);
      if (result.data.active) next.add(type);
      else next.delete(type);
      return next;
    });
    onCounts(result.data.counts);
  }

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={t("title")} className="grid grid-cols-4 gap-2 md:flex" data-reactions>
        {reactionTypes.map((type) => {
          const Icon = icons[type];
          const active = own.has(type);
          return (
            <li key={type}>
              <button
                type="button"
                aria-pressed={active}
                aria-busy={busy === type || undefined}
                disabled={signedIn === null}
                onClick={() => void toggle(type)}
                data-reaction={type}
                className={cn(
                  "flex min-h-20 w-full min-w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-caption transition-colors",
                  active ? "border-primary bg-primary-soft font-bold text-primary" : "border-border bg-surface text-dark hover:bg-primary-soft",
                )}
              >
                <Icon aria-hidden className={cn("size-6 shrink-0", active && "fill-current")} />
                <span>{t(type)}</span>
                <span data-reaction-count>{counts[type]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {invite && signedIn === false && <LoginInvite plantationId={plantationId} />}
      <SocialError failure={failure} />
    </div>
  );
}
