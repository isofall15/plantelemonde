// Ce que la personne voit : bandeau hors ligne, état des envois, arbres gardés, installation, mise
// à jour, page de repli et formulaire sans réseau.
import "fake-indexeddb/auto";

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnsentWarning } from "@/components/auth/unsent-warning";
import { LocalTrees } from "@/components/dashboard/local-trees";
import { InstallPrompt } from "@/components/layout/install-prompt";
import { OfflineScreen } from "@/components/layout/offline-screen";
import { PwaShell } from "@/components/layout/pwa-shell";
import { RetryButton } from "@/components/layout/retry-button";
import { SyncStatus } from "@/components/layout/sync-status";
import { UpdatePrompt } from "@/components/layout/update-prompt";
import { OfflinePlanter } from "@/components/plantations/offline-planter";
import { RememberPlanter } from "@/components/plantations/remember-planter";
import { rememberUnsent } from "@/lib/offline/events";
import { readIdentity, rememberIdentity } from "@/lib/offline/identity";
import { createOutbox, type OutboxItem } from "@/lib/offline/outbox";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const mocks = vi.hoisted(() => ({
  register: vi.fn<(options: { onUpdate: (apply: () => void) => void }) => Promise<void>>(async () => {}),
  sync: vi.fn(async () => ({ sent: 0, retryAt: null })),
  install: { state: "none", install: vi.fn(async () => {}), dismiss: vi.fn() },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/fr" }));
vi.mock("@/lib/offline/service-worker", () => ({ registerServiceWorker: mocks.register }));
vi.mock("@/lib/offline/sync", () => ({ syncOutbox: mocks.sync }));
vi.mock("@/lib/offline/install", () => ({
  captureInstallPrompt: () => () => {},
  subscribeInstall: () => () => {},
  installState: () => mocks.install.state,
  install: mocks.install.install,
  dismissInstall: mocks.install.dismiss,
}));
vi.mock("@/components/plantations/plant-wizard", () => ({
  PlantWizard: ({ userId, planter }: { userId: string; planter: { name: string } }) => (
    <p>{`formulaire ${userId} ${planter.name}`}</p>
  ),
}));

const t = messages.fr.offline;
// Testing Library ramène les espaces insécables du français à des espaces ordinaires.
const shown = (text: string) => text.replace(/\s+/g, " ");

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = () => {};
  mocks.install.state = "none";
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.localStorage.clear();
  document.cookie = "ptm_signed_in=; Max-Age=0; Path=/";
});

async function keep(clientId: string, changes: Partial<OutboxItem> = {}) {
  await rememberIdentity("awa", { name: "Awa", countryCode: "SN" });
  await createOutbox().put({
    clientId,
    userId: "awa",
    createdAt: Date.UTC(2026, 11, 15),
    updatedAt: 0,
    data: { country_code: "SN", latitude: 1, longitude: 2, location_source: "manual", planted_on: "2026-12-15" },
    photo: { bytes: new ArrayBuffer(4), type: "image/webp" },
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    reason: null,
    ...changes,
  });
}

describe("état des envois", () => {
  it("ne dit rien quand il n'y a rien à envoyer", () => {
    const { container } = renderWithIntl(<SyncStatus />);

    expect(container.querySelector("[data-sync-status]")).toBeEmptyDOMElement();
  });

  it("compte les arbres à envoyer et mène à la liste", async () => {
    await keep("a");
    await keep("b");
    renderWithIntl(<SyncStatus />);

    expect(await screen.findByText("2 arbres à envoyer")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.sync.see })).toHaveAttribute("href", "/fr/dashboard/plantations");
  });

  it.each([
    ["sending", t.sync.sending],
    ["rejected", t.sync.problem],
    ["abandoned", t.sync.problem],
  ] as const)("arbre « %s » : %s", async (status, text) => {
    await keep("a", { status });
    renderWithIntl(<SyncStatus />);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("session fermée : invite à se reconnecter, puis revient à la liste", async () => {
    await keep("a", { status: "needsLogin" });
    renderWithIntl(<SyncStatus />);

    expect(await screen.findByRole("link", { name: t.sync.logIn })).toHaveAttribute(
      "href",
      "/fr/connexion?next=%2Ffr%2Fdashboard%2Fplantations",
    );
  });

  it("ne montre pas les arbres d'un autre compte", async () => {
    await keep("a", { userId: "moussa" });
    const { container } = renderWithIntl(<SyncStatus />);

    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(container.querySelector("[data-sync-status]")).toBeEmptyDOMElement();
  });
});

describe("arbres gardés sur le téléphone", () => {
  it("n'affiche rien quand la file est vide", () => {
    const { container } = renderWithIntl(<LocalTrees />);

    expect(container).toBeEmptyDOMElement();
  });

  it("montre chaque arbre, son état et ce qu'il faut faire", async () => {
    await keep("a", { createdAt: 1 });
    await keep("b", { createdAt: 2, status: "needsLogin" });
    await keep("c", { createdAt: 3, status: "rejected", reason: "photo" });
    await keep("d", { createdAt: 4, status: "rejected", reason: "suspended" });
    await keep("e", { createdAt: 5, status: "rejected", reason: "invalid" });
    await keep("f", { createdAt: 6, status: "abandoned", data: { ...(await base()), other_tree_label: "Fromager" } });
    renderWithIntl(<LocalTrees />);

    expect(await screen.findByRole("heading", { name: t.list.title })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    for (const help of ["needsLogin", "photo", "suspended", "invalid", "abandoned"] as const) {
      expect(screen.getByText(shown(t.list.help[help]))).toBeInTheDocument();
    }
    expect(screen.getByText(/Fromager/)).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: t.list.photo })).toHaveLength(6);
  });

  async function base() {
    return { country_code: "SN", latitude: 1, longitude: 2, location_source: "manual" as const, planted_on: "2026-12-15" };
  }

  it("« Réessayer » remet l'arbre en attente et relance l'envoi", async () => {
    await keep("a", { status: "abandoned", attempts: 8 });
    renderWithIntl(<LocalTrees />);

    fireEvent.click(await screen.findByRole("button", { name: t.list.retry }));

    await waitFor(() => expect(mocks.sync).toHaveBeenCalled());
    expect((await createOutbox().get("a"))?.status).toBe("pending");
  });

  it("un envoi en cours ne se relance pas", async () => {
    await keep("a", { status: "sending" });
    renderWithIntl(<LocalTrees />);

    await screen.findByText(t.list.status.sending);
    expect(screen.queryByRole("button", { name: t.list.retry })).toBeNull();
  });

  it("supprimer demande confirmation, et l'on peut garder", async () => {
    await keep("a");
    renderWithIntl(<LocalTrees />);
    const remove = () => fireEvent.click(screen.getByRole("button", { name: t.list.delete }));

    await screen.findByRole("button", { name: t.list.delete });
    remove();
    fireEvent.click(screen.getByRole("button", { name: t.list.cancel }));
    expect(await createOutbox().all()).toHaveLength(1);

    remove();
    fireEvent.click(screen.getByRole("button", { name: t.list.confirm }));

    await waitFor(async () => expect(await createOutbox().all()).toHaveLength(0));
    await waitFor(() => expect(screen.queryByRole("heading", { name: t.list.title })).toBeNull());
  });

  it("prévient quand le téléphone est presque plein", async () => {
    await keep("a");
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { estimate: async () => ({ quota: 100, usage: 99 }) },
    });

    renderWithIntl(<LocalTrees />);

    expect(await screen.findByText(t.list.lowStorage)).toBeInTheDocument();
    Reflect.deleteProperty(navigator, "storage");
  });
});

describe("avertissement avant de quitter le compte", () => {
  it("n'apparaît que s'il reste des arbres à envoyer", () => {
    const { container, unmount } = renderWithIntl(<UnsentWarning />);
    expect(container).toBeEmptyDOMElement();
    unmount();

    rememberUnsent(1);
    renderWithIntl(<UnsentWarning />);
    expect(screen.getByText(messages.fr.dashboard.unsent)).toBeInTheDocument();
  });
});

describe("installation", () => {
  it("rien tant que le téléphone ne peut pas installer", () => {
    const { container } = renderWithIntl(<InstallPrompt />);

    expect(container).toBeEmptyDOMElement();
  });

  it("un gros bouton installe, ou l'on refuse", () => {
    mocks.install.state = "prompt";
    renderWithIntl(<InstallPrompt />);

    fireEvent.click(screen.getByRole("button", { name: t.install.button }));
    fireEvent.click(screen.getByRole("button", { name: t.install.later }));

    expect(mocks.install.install).toHaveBeenCalledOnce();
    expect(mocks.install.dismiss).toHaveBeenCalledOnce();
  });

  it("sur iPhone, montre le geste au lieu du bouton", () => {
    mocks.install.state = "ios";
    renderWithIntl(<InstallPrompt />);

    expect(screen.getByText(shown(t.install.ios))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.install.button })).toBeNull();
  });
});

describe("coquille de l'application", () => {
  const offline = (value: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(!value);

  it("en développement, n'installe pas de Service Worker", () => {
    offline(false);
    renderWithIntl(<PwaShell />);

    expect(mocks.register).not.toHaveBeenCalled();
    expect(screen.queryByText(shown(t.banner))).toBeNull();
    // Aucune région « status » tant qu'il n'y a rien à dire.
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sans réseau, affiche le bandeau", () => {
    offline(true);
    renderWithIntl(<PwaShell />);

    expect(screen.getByText(shown(t.banner))).toBeInTheDocument();
  });

  it("propose la nouvelle version, sans l'imposer", async () => {
    vi.stubEnv("NODE_ENV", "production");
    offline(false);
    renderWithIntl(<PwaShell />);
    const apply = vi.fn();
    const { onUpdate } = mocks.register.mock.calls[0]![0];

    act(() => onUpdate(apply));
    fireEvent.click(screen.getByRole("button", { name: t.update.later }));
    expect(screen.queryByText(t.update.title)).toBeNull();

    act(() => onUpdate(apply));
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t.update.button }));
    expect(apply).toHaveBeenCalledOnce();
  });

  it("le bouton de mise à jour montre qu'il travaille", () => {
    renderWithIntl(<UpdatePrompt onApply={() => {}} onLater={() => {}} />);
    const button = screen.getByRole("button", { name: t.update.button });

    fireEvent.click(button);

    expect(button).toBeDisabled();
  });
});

describe("page de repli", () => {
  it("explique, propose de planter et liste les pages déjà vues, dans la langue", () => {
    renderWithIntl(<OfflineScreen />, "en");
    const page = messages.en.offline.page;
    const main = screen.getByRole("main");

    expect(within(main).getByRole("heading", { level: 1, name: page.title })).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: page.plant })).toHaveAttribute("href", "/en/offline/plant");
    expect(within(main).getByRole("link", { name: page.gallery })).toHaveAttribute("href", "/en/gallery");
    expect(within(main).getByRole("link", { name: page.map })).toHaveAttribute("href", "/en/map");
  });

  it.each([
    ["?from=%2Ffr%2Fdashboard", "/fr/dashboard", 0],
    ["?from=https%3A%2F%2Fpirate.example", "", 1],
    ["", "", 1],
  ])("« Réessayer » avec %j ne sort jamais du site", (search, target, reloads) => {
    const assign = vi.fn();
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { search, assign, reload } });

    renderWithIntl(<RetryButton label="Réessayer" />);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));

    Object.defineProperty(window, "location", { configurable: true, value: original });
    expect(assign.mock.calls).toEqual(target ? [[target]] : []);
    expect(reload).toHaveBeenCalledTimes(reloads);
  });
});

describe("formulaire sans réseau", () => {
  it("note qui plante, puis ouvre le formulaire à son nom", async () => {
    renderWithIntl(<RememberPlanter userId="awa" planter={{ name: "Awa Diop", countryCode: "SN" }} />);
    await waitFor(async () => expect((await readIdentity())?.userId).toBe("awa"));
    document.cookie = "ptm_signed_in=1; Path=/";

    renderWithIntl(<OfflinePlanter />);

    expect(await screen.findByText("formulaire awa Awa Diop")).toBeInTheDocument();
  });

  it.each([
    ["sans connexion passée", false, false],
    ["après une déconnexion", true, false],
    ["jamais venue sur le formulaire", false, true],
  ])("%s, invite à se connecter d'abord", async (_name, known, signedIn) => {
    if (known) await rememberIdentity("awa", { name: "Awa", countryCode: null });
    if (signedIn) document.cookie = "ptm_signed_in=1; Path=/";

    renderWithIntl(<OfflinePlanter />);

    expect(await screen.findByRole("heading", { name: t.planter.needsLogin })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.planter.home })).toHaveAttribute("href", "/fr");
  });

  it("une base illisible invite aussi à se connecter", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("refusée");
    });

    renderWithIntl(<OfflinePlanter />);

    expect(await screen.findByRole("heading", { name: t.planter.needsLogin })).toBeInTheDocument();
  });
});
