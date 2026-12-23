"use client";

import { MessageCircle, RotateCw, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useAccount } from "@/components/auth/use-account";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useComments } from "@/hooks/use-comments";
import { useDataSaver } from "@/hooks/use-data-saver";
import { useInView } from "@/hooks/use-in-view";
import { Link } from "@/i18n/navigation";
import { socialRequest, type SocialFailure } from "@/lib/social/client";
import type { CommentItem } from "@/lib/social/types";
import { formatDate } from "@/lib/utils/format";

import { CommentForm } from "./comment-form";
import { LoginInvite } from "./login-invite";
import { ReportButton } from "./report-button";
import { SocialError } from "./social-error";

type CommentListProps = {
  plantationId: string;
  signedIn: boolean | null;
  /** Appelé après une publication (+1) ou un retrait (-1), pour le nombre affiché. */
  onChange: (delta: 1 | -1) => void;
};

function Comment({
  comment,
  plantationId,
  mine,
  signedIn,
  onDeleted,
}: {
  comment: CommentItem;
  plantationId: string;
  mine: boolean;
  signedIn: boolean | null;
  onDeleted: () => void;
}) {
  const t = useTranslations("social");
  const locale = useLocale();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SocialFailure | null>(null);
  const name = comment.author.name || t("comments.anonymous");

  async function remove() {
    setBusy(true);
    const result = await socialRequest<null>(`/api/comments/${comment.id}`, { method: "DELETE" });
    setBusy(false);
    if (result.ok) onDeleted();
    else setFailure(result);
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4" data-comment>
      <div className="flex items-center gap-3">
        <span aria-hidden className="shrink-0">
          <Avatar name={name} {...(comment.author.avatar ? { src: comment.author.avatar } : {})} size={48} />
        </span>
        <div className="flex min-w-0 flex-col">
          <Link
            href={{ pathname: "/profil/[id]", params: { id: comment.author.id } }}
            prefetch={false}
            className="text-button break-words"
          >
            {name}
          </Link>
          <time dateTime={comment.createdAt} className="text-caption text-gray">
            {formatDate(comment.createdAt, locale)}
          </time>
        </div>
      </div>
      {/* React échappe le texte : une balise écrite par quelqu'un s'affiche telle quelle. */}
      <p className="text-body break-words whitespace-pre-line">{comment.content}</p>
      <div className="flex flex-wrap items-center gap-2">
        {mine && !asking && (
          <Button variant="ghost" icon={Trash2} onClick={() => setAsking(true)}>
            {t("comments.delete")}
          </Button>
        )}
        {mine && asking && (
          <>
            <p className="basis-full text-body">{t("comments.deleteConfirm")}</p>
            <Button variant="destructive" loading={busy} onClick={() => void remove()}>
              {t("comments.confirm")}
            </Button>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              {t("comments.cancel")}
            </Button>
          </>
        )}
        {!mine && (
          <ReportButton
            target="comment"
            targetId={comment.id}
            plantationId={plantationId}
            label={t("report.comment")}
            signedIn={signedIn}
          />
        )}
      </div>
      <SocialError failure={failure} />
    </li>
  );
}

/**
 * Les commentaires d'un arbre. Rien n'est demandé avant que la section arrive à l'écran, et en
 * économie de données avant un appui.
 */
export function CommentList({ plantationId, signedIn, onChange }: CommentListProps) {
  const t = useTranslations("social.comments");
  const [saver] = useDataSaver();
  const account = useAccount();
  const section = useRef<HTMLDivElement>(null);
  const seen = useInView(section);
  const comments = useComments(plantationId);
  const { loaded, reload } = comments;
  const [deleted, setDeleted] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || saver || !seen) return;
    started.current = true;
    void reload();
  }, [saver, seen, reload]);

  return (
    <div ref={section} className="flex flex-col gap-4" data-comments>
      {signedIn && (
        <CommentForm
          plantationId={plantationId}
          onPublished={() => {
            setDeleted(false);
            onChange(1);
            void reload();
          }}
        />
      )}
      {signedIn === false && <LoginInvite plantationId={plantationId} />}

      <p role="status" className="sr-only">
        {comments.loading ? t("loading") : ""}
      </p>
      {deleted && <Alert variant="success" title={t("deleted")} />}

      {!loaded && !comments.loading && !comments.error && (
        <Button variant="secondary" icon={MessageCircle} onClick={() => void reload()} className="self-start">
          {t("show")}
        </Button>
      )}

      {loaded && comments.items.length === 0 && <p className="text-body text-gray">{t("empty")}</p>}
      {comments.items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {comments.items.map((comment) => (
            <Comment
              key={comment.id}
              comment={comment}
              plantationId={plantationId}
              mine={account?.id === comment.author.id}
              signedIn={signedIn}
              onDeleted={() => {
                comments.remove(comment.id);
                setDeleted(true);
                onChange(-1);
              }}
            />
          ))}
        </ul>
      )}

      {comments.error && (
        <>
          <SocialError failure={{ code: comments.error }} />
          <Button
            variant="secondary"
            icon={RotateCw}
            onClick={() => void (loaded ? comments.loadMore() : reload())}
            className="self-start"
          >
            {t("retry")}
          </Button>
        </>
      )}
      {comments.cursor && !comments.error && (
        <Button variant="secondary" loading={comments.loading} onClick={() => void comments.loadMore()} className="self-start">
          {t("more")}
        </Button>
      )}
    </div>
  );
}
