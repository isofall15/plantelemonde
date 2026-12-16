import { SITE_NAME } from "@/constants/site";

import { ComponentsShowcase } from "./components-showcase";
import { Foundations } from "./foundations";

// Outil de travail interne, absent de la production : ses textes restent en français
// et ne passent pas par next-intl.
export function Styleguide() {
  return (
    <main className="container-page section-y flex flex-col gap-20">
      <header className="flex flex-col gap-4">
        <h1 className="text-h1">Design system {SITE_NAME}</h1>
        <p className="text-body text-gray">
          Couleurs, typographie et composants de l’application. Les règles d’usage sont dans
          docs/DESIGN.md.
        </p>
      </header>
      <Foundations />
      <ComponentsShowcase />
    </main>
  );
}
