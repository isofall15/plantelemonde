"use client";

import { Bell } from "lucide-react";

import { useNotificationFeed } from "@/hooks/use-notification-feed";
import { useTitleCount } from "@/hooks/use-title-count";
import { Link } from "@/i18n/navigation";

export type BellLabels = {
  title: string;
  /** Dit avant le nombre : « Non lues : 3 ». */
  unread: string;
};

/** La cloche de l'en-tête, avec le nombre de nouvelles non lues. */
export function NotificationBell({ labels }: { labels: BellLabels }) {
  const unread = useNotificationFeed();
  useTitleCount(unread);

  return (
    <Link
      href="/dashboard/notifications"
      prefetch={false}
      aria-label={unread > 0 ? `${labels.title}. ${labels.unread} ${unread}` : labels.title}
      className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-md text-dark hover:bg-primary-soft"
      data-bell
    >
      <Bell aria-hidden className="size-7" />
      {unread > 0 && (
        <span
          aria-hidden
          data-bell-count
          className="absolute end-0.5 top-0.5 flex min-w-5 items-center justify-center rounded-full bg-error px-1 text-caption leading-5 font-bold text-surface"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
