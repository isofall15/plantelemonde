"use client";

import { RefreshCw } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Le site a changé depuis que la page est ouverte : un seul geste à proposer, la recharger. */
export function ReloadAlert({ title, action }: { title: string; action: string }) {
  return (
    <Alert variant="error" title={title}>
      <Button size="lg" icon={RefreshCw} onClick={() => window.location.reload()} className="mt-2 w-full px-4">
        {action}
      </Button>
    </Alert>
  );
}
