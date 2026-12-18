"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { safeRedirectPath } from "@/lib/security/safe-redirect";

/** Redemande la page qui n'a pas pu s'afficher (paramètre `from`), sinon recharge. */
export function RetryButton({ label }: { label: string }) {
  function retry() {
    const from = safeRedirectPath(new URLSearchParams(window.location.search).get("from"), "");
    if (from) window.location.assign(from);
    else window.location.reload();
  }

  return (
    <Button size="lg" icon={RefreshCw} onClick={retry} className="min-h-16 w-full px-4">
      {label}
    </Button>
  );
}
