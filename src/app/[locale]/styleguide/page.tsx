import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Styleguide } from "@/components/ui/styleguide/styleguide";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

export default function StyleguidePage() {
  if (!isStyleguideEnabled(process.env)) notFound();

  // Page nue : ni en-tête, ni pied de page, ni barre de navigation (voir globals.css).
  return (
    <div data-site-bare className="contents">
      <Styleguide />
    </div>
  );
}
