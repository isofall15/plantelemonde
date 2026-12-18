// Mode économie de données, sur tout le site : détection, choix mémorisé, effets sur la page.
import { createHash } from "node:crypto";

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DataSaverSwitch } from "@/components/layout/data-saver-switch";
import { AnimatedCounter } from "@/components/statistics/animated-counter";
import fr from "@/i18n/messages/fr.json";
import { savesData } from "@/lib/offline/network";
import { contentSecurityPolicy } from "@/lib/security/headers";
import {
  applyDataSaver,
  DATA_SAVER_ATTRIBUTE,
  DATA_SAVER_BOOT_HASH,
  DATA_SAVER_BOOT_SCRIPT,
  dataSaverEnabled,
  STORAGE_KEY,
  type ConnectionInfo,
} from "@/lib/utils/data-saver";

const root = document.documentElement;
const saving = () => root.hasAttribute(DATA_SAVER_ATTRIBUTE);
const connect = (connection: ConnectionInfo | undefined) =>
  Object.defineProperty(navigator, "connection", { value: connection, configurable: true });
const boot = () => new Function(DATA_SAVER_BOOT_SCRIPT)() as unknown;
const settled = () => new Promise((done) => setTimeout(done, 0));

function image(loading: "lazy" | "eager"): HTMLImageElement {
  const img = document.createElement("img");
  img.setAttribute("loading", loading);
  img.setAttribute("sizes", "100vw");
  img.setAttribute("srcset", "petite.webp 480w, grande.webp 960w");
  img.setAttribute("src", "petite.webp");
  return img;
}

afterEach(() => {
  cleanup();
  root.removeAttribute(DATA_SAVER_ATTRIBUTE);
  document.body.innerHTML = "";
  window.localStorage.clear();
  connect(undefined);
  vi.unstubAllGlobals();
});

describe("avant le premier affichage", () => {
  it.each([
    [null, undefined],
    [null, { saveData: true }],
    [null, { effectiveType: "2g" }],
    [null, { effectiveType: "slow-2g" }],
    [null, { effectiveType: "3g" }],
    ["off", { saveData: true }],
    ["on", { effectiveType: "4g" }],
    ["on", undefined],
  ] as const)("choix %s, connexion %o : le script décide comme l'application", (choice, connection) => {
    if (choice) window.localStorage.setItem(STORAGE_KEY, choice);
    connect(connection);

    boot();

    expect(saving()).toBe(dataSaverEnabled(choice === null ? null : choice === "on", connection));
  });

  it("un navigateur qui refuse le stockage suit la connexion", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("refusé", "SecurityError");
    });
    connect({ saveData: true });

    boot();

    expect(saving()).toBe(true);
    vi.restoreAllMocks();
  });

  it("les photos différées qui arrivent ensuite ne demandent que leur petite version", async () => {
    connect({ saveData: true });
    boot();

    const card = document.createElement("div");
    const lazy = image("lazy");
    const main = image("eager");
    card.append(lazy, main);
    document.body.append(card);
    await settled();

    expect(lazy.hasAttribute("srcset")).toBe(false);
    expect(lazy.hasAttribute("sizes")).toBe(false);
    expect(lazy.getAttribute("src")).toBe("petite.webp");
    // La photo principale est déjà en route : la changer la ferait télécharger deux fois.
    expect(main.hasAttribute("srcset")).toBe(true);
  });

  it("ne touche à rien quand le mode est éteint", async () => {
    boot();
    const lazy = image("lazy");
    document.body.append(lazy);
    await settled();

    expect(lazy.hasAttribute("srcset")).toBe(true);
  });
});

describe("changé par la personne", () => {
  it("marque la page et allège les photos pas encore chargées, pas les autres", () => {
    const waiting = image("lazy");
    const loaded = image("lazy");
    Object.defineProperty(loaded, "complete", { value: true });
    Object.defineProperty(waiting, "complete", { value: false });
    document.body.append(waiting, loaded);

    applyDataSaver(true);

    expect(saving()).toBe(true);
    expect(waiting.hasAttribute("srcset")).toBe(false);
    expect(loaded.hasAttribute("srcset")).toBe(true);

    applyDataSaver(false);
    expect(saving()).toBe(false);
  });

  it("l'interrupteur du site change la page et mémorise le choix", async () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <DataSaverSwitch />
      </NextIntlClientProvider>,
    );
    const toggle = screen.getByRole("switch", { name: fr.saver.label });
    expect(toggle).not.toBeChecked();

    await userEvent.click(toggle);

    expect(toggle).toBeChecked();
    expect(saving()).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("on");
  });

  it("plus rien n'est préparé d'avance après ce choix, même sur une bonne connexion", () => {
    window.localStorage.setItem(STORAGE_KEY, "on");

    expect(savesData()).toBe(true);
  });
});

describe("le compteur", () => {
  it("affiche le chiffre sans l'animer", () => {
    root.setAttribute(DATA_SAVER_ATTRIBUTE, "");
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
        observe() {
          this.callback([{ isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const frames = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frames);

    const { container } = render(<AnimatedCounter value={12_480} locale="en" />);

    expect(container.querySelector("[data-counter]")).toHaveTextContent("12,480");
    expect(frames).not.toHaveBeenCalled();
  });
});

describe("politique de sécurité", () => {
  const directive = (policy: string) => policy.split("; ").find((part) => part.startsWith("script-src "))!;
  const hash = `'sha256-${createHash("sha256").update(DATA_SAVER_BOOT_SCRIPT).digest("base64")}'`;

  it("les pages privées n'autorisent que ce script-là, par son empreinte", () => {
    expect(`'${DATA_SAVER_BOOT_HASH}'`).toBe(hash);
    expect(directive(contentSecurityPolicy({ nonce: "abc", dev: false }))).toContain(hash);
  });

  it("les pages statiques ne portent pas d'empreinte, qui annulerait 'unsafe-inline'", () => {
    expect(directive(contentSecurityPolicy({ dev: false }))).not.toContain("sha256-");
  });
});
