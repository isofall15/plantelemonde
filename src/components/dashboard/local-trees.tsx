"use client";

import { CircleAlert, Clock, CloudUpload, LogIn, RefreshCw, Trash2, type LucideIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MediaFrame } from "@/components/ui/media-frame";
import { useObjectUrl } from "@/components/plantations/use-object-url";
import { useLocalTrees } from "@/hooks/use-local-trees";
import type { OutboxItem, OutboxStatus } from "@/lib/offline/outbox";
import { readStorageLow } from "@/lib/offline/storage-quota";

type BadgeLook = { variant: "info" | "warning" | "error"; icon: LucideIcon };

const looks: Record<OutboxStatus, BadgeLook> = {
  pending: { variant: "info", icon: Clock },
  sending: { variant: "info", icon: CloudUpload },
  needsLogin: { variant: "warning", icon: LogIn },
  rejected: { variant: "error", icon: CircleAlert },
  abandoned: { variant: "warning", icon: CircleAlert },
};

/** Ce qu'il faut faire, quand l'arbre ne partira pas tout seul. */
function helpKey({ status, reason }: OutboxItem) {
  if (status === "needsLogin" || status === "abandoned") return status;
  if (status !== "rejected") return null;
  if (reason === "photo" || reason === "suspended") return reason;
  return "invalid";
}

function LocalTree({ tree }: { tree: OutboxItem }) {
  const t = useTranslations("offline.list");
  const format = useFormatter();
  const [confirming, setConfirming] = useState(false);
  const [photo] = useState(() => new Blob([tree.photo.bytes], { type: tree.photo.type }));
  const url = useObjectUrl(photo);
  const look = looks[tree.status];
  const help = helpKey(tree);

  async function retry() {
    const { createOutbox } = await import("@/lib/offline/outbox");
    await createOutbox().retry(tree.clientId);
    const { syncOutbox } = await import("@/lib/offline/sync");
    await syncOutbox().catch(() => null);
  }

  async function remove() {
    const { createOutbox } = await import("@/lib/offline/outbox");
    await createOutbox().remove(tree.clientId);
  }

  return (
    <li data-local-tree={tree.status}>
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          {url && (
            <MediaFrame src={url} alt={t("photo")} ratio="1/1" width={80} height={80} className="w-20 shrink-0" />
          )}
          <div className="flex min-w-0 flex-col items-start gap-2">
            <p className="text-button text-dark">
              {tree.data.other_tree_label ?? t("other")}
              {" · "}
              {format.dateTime(tree.createdAt, { dateStyle: "medium" })}
            </p>
            <Badge variant={look.variant} icon={look.icon}>
              {t(`status.${tree.status}`)}
            </Badge>
          </div>
        </div>
        {help && <p className="text-body text-dark">{t(`help.${help}`)}</p>}
        {confirming ? (
          <div className="flex flex-col gap-3 rounded-lg border border-error bg-error-soft p-3">
            <p className="text-button text-dark">{t("confirmTitle")}</p>
            <p className="text-body text-dark">{t("confirmDescription")}</p>
            <Button variant="destructive" size="lg" icon={Trash2} onClick={remove}>
              {t("confirm")}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setConfirming(false)}>
              {t("cancel")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {tree.status !== "sending" && (
              <Button icon={RefreshCw} onClick={retry} className="flex-1">
                {t("retry")}
              </Button>
            )}
            <Button variant="secondary" icon={Trash2} onClick={() => setConfirming(true)} className="flex-1">
              {t("delete")}
            </Button>
          </div>
        )}
      </Card>
    </li>
  );
}

/** Les arbres gardés sur ce téléphone, pas encore envoyés. Rien quand il n'y en a pas. */
export function LocalTrees() {
  const t = useTranslations("offline.list");
  const trees = useLocalTrees();
  const [lowStorage, setLowStorage] = useState(false);
  const count = trees.length;

  useEffect(() => {
    if (count > 0) void readStorageLow().then(setLowStorage);
  }, [count]);

  if (count === 0) return null;

  return (
    <section aria-labelledby="local-trees" className="flex w-full flex-col gap-3">
      <h2 id="local-trees" className="text-h3">
        {t("title")}
      </h2>
      <p className="text-body text-gray">{t("description")}</p>
      {lowStorage && <Alert variant="warning" title={t("lowStorage")} />}
      <ul className="flex flex-col gap-3">
        {trees.map((tree) => (
          <LocalTree key={tree.clientId} tree={tree} />
        ))}
      </ul>
    </section>
  );
}
