"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { useSignedInHint } from "@/components/auth/use-account";
import type { SocialCounts } from "@/lib/social/types";

import { CommentList } from "./comment-list";
import { ReactionBar } from "./reaction-bar";
import { ReportButton } from "./report-button";

/** La partie sociale de la fiche d'un arbre : réactions, commentaires, signalement. */
export function TreeSocial({ plantationId, initial }: { plantationId: string; initial: SocialCounts }) {
  const t = useTranslations("social");
  const signedIn = useSignedInHint();
  const [counts, setCounts] = useState(initial);

  return (
    <>
      <section aria-labelledby="tree-reactions" className="flex flex-col gap-3">
        <h2 id="tree-reactions" className="text-h3">
          {t("reactions.title")}
        </h2>
        <ReactionBar plantationId={plantationId} counts={counts} onCounts={setCounts} signedIn={signedIn} />
        <div className="flex flex-wrap items-center gap-3">
          <ReportButton
            target="plantation"
            targetId={plantationId}
            plantationId={plantationId}
            label={t("report.tree")}
            signedIn={signedIn}
          />
        </div>
      </section>
      <section aria-labelledby="tree-comments" className="flex flex-col gap-4">
        <h2 id="tree-comments" className="text-h3">
          {t("comments.title", { count: counts.comments })}
        </h2>
        <CommentList
          plantationId={plantationId}
          signedIn={signedIn}
          onChange={(delta) => setCounts((previous) => ({ ...previous, comments: Math.max(0, previous.comments + delta) }))}
        />
      </section>
    </>
  );
}
