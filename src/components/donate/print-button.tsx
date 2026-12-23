"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PrintButton({ label }: { label: string }) {
  return (
    <Button variant="secondary" size="lg" icon={Printer} onClick={() => window.print()} data-no-print>
      {label}
    </Button>
  );
}
