// Chaque écran n'envoie au navigateur qu'une partie des textes : ces tests rendent les écrans
// avec cette seule partie, et échouent au premier texte manquant.
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider, type Messages } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReviseScreen } from "@/components/dashboard/revise-screen";
import { ClientMessages } from "@/components/layout/client-messages";
import { PwaShell } from "@/components/layout/pwa-shell";
import { SHELL_MESSAGES } from "@/constants/offline";
import { pickNamespaces } from "@/lib/utils/messages";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const missing = vi.hoisted(() => vi.fn());
const trees = vi.hoisted(() => ({ current: [] as { status: string }[] }));

vi.mock("next/navigation", () => ({ usePathname: () => "/fr" }));
vi.mock("@/hooks/use-online", () => ({ useOnline: () => false }));
vi.mock("@/hooks/use-local-trees", () => ({ useLocalTrees: () => trees.current }));
vi.mock("@/lib/offline/sync-triggers", () => ({ startSyncTriggers: () => ({ run: async () => {}, stop: () => {} }) }));
vi.mock("@/lib/offline/service-worker", () => ({
  registerServiceWorker: async ({ onUpdate }: { onUpdate: (apply: () => void) => void }) => onUpdate(() => {}),
}));

// Le composant réel est un composant serveur : ici, le même filtre, sans le serveur.
vi.mock("@/components/layout/client-messages", () => ({
  ClientMessages: ({ namespaces, children }: { namespaces: (keyof Messages)[]; children: ReactNode }) => (
    <NextIntlClientProvider locale="fr" messages={pickNamespaces(messages.fr, namespaces)} onError={missing}>
      {children}
    </NextIntlClientProvider>
  ),
}));
vi.mock("@/components/dashboard/dashboard-shell", () => ({
  DashboardShell: ({ children }: { children: ReactNode }) => children,
}));
// Du formulaire, seule compte ici la proposition d'installation qui suit l'envoi.
vi.mock("@/components/plantations/plant-wizard", async () => {
  const { InstallPrompt } = await import("@/components/layout/install-prompt");
  return { PlantWizard: () => <InstallPrompt /> };
});
vi.mock("@/lib/offline/install", () => ({
  installState: () => "prompt",
  subscribeInstall: () => () => {},
  captureInstallPrompt: () => () => {},
  install: vi.fn(),
  dismissInstall: vi.fn(),
}));

describe("« Corriger et renvoyer »", () => {
  it("a tous les textes de la proposition d'installation", () => {
    renderWithIntl(<ReviseScreen userId="awa" planter={{} as never} revision={{} as never} />);

    expect(screen.getByRole("button", { name: messages.fr.offline.install.button })).toBeInTheDocument();
    expect(missing).not.toHaveBeenCalled();
  });
});

describe("barre commune à toutes les pages", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([["pending"], ["sending"], ["needsLogin"], ["rejected"]])(
    "a tous ses textes : arbre « %s », sans réseau, nouvelle version",
    async (status) => {
      vi.stubEnv("NODE_ENV", "production");
      trees.current = [{ status }];
      render(await ClientMessages({ namespaces: SHELL_MESSAGES, children: <PwaShell /> }));

      expect(await screen.findByText(messages.fr.offline.update.title)).toBeInTheDocument();
      expect(document.querySelector("[data-sync-status]")).not.toBeEmptyDOMElement();
      expect(missing).not.toHaveBeenCalled();
    },
  );
});
