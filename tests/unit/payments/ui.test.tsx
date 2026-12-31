// Les écrans des dons : ce que la personne choisit, ce qui part au serveur, et ce que chaque état
// affiche. Aucune confirmation ne vient d'ici : tout est lu au serveur.
import type * as ZodResolvers from "@hookform/resolvers/zod";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DonationsScreen } from "@/components/dashboard/donations-screen";
import { DonateForm } from "@/components/donate/donate-form";
import { DonateScreen } from "@/components/donate/donate-screen";
import { DonationResult } from "@/components/donate/donation-result";
import { PrintButton } from "@/components/donate/print-button";
import { ReceiptScreen } from "@/components/donate/receipt-screen";
import { donationLimits } from "@/constants/limits";
import type { DonationView } from "@/services/payments/read";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const api = vi.hoisted(() => vi.fn());
// La validation se charge à l'envoi : un essai la rend introuvable.
const validation = vi.hoisted(() => ({ unreachable: false }));
vi.mock("@hookform/resolvers/zod", async (importOriginal) => {
  const actual = await importOriginal<typeof ZodResolvers>();
  const zodResolver = new Proxy(actual.zodResolver, {
    apply(target, self, args) {
      if (validation.unreachable) throw new Error("chargement impossible");
      return Reflect.apply(target, self, args);
    },
  });
  return { ...actual, zodResolver };
});
vi.mock("@/lib/social/client", () => ({ socialRequest: api }));
const turnstile = vi.hoisted(() => ({ token: "jeton" as string | null, renewed: 0 }));
vi.mock("@/components/auth/turnstile", () => ({
  TurnstileWidget: () => null,
  useTurnstile: () => ({ token: turnstile.token, round: 0, setToken: () => {}, reset: () => (turnstile.renewed += 1) }),
}));
type Href = string | { pathname: string; query?: Record<string, string> };
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, prefetch, ...props }: Omit<ComponentProps<"a">, "href"> & { href: Href; prefetch?: boolean }) => (
    <a
      data-prefetch={String(prefetch)}
      href={typeof href === "string" ? href : `${href.pathname}?${new URLSearchParams(href.query)}`}
      {...props}
    />
  ),
}));
// Le cadre de l'espace personnel a ses propres tests (dashboard/).
vi.mock("@/components/dashboard/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
// Le bouton d'écoute a ses propres tests (ui/) : ici, une voix locale est disponible.
vi.mock("@/hooks/use-local-voice", () => ({ useLocalVoice: () => "voix-locale" }));
vi.mock("@/components/donate/donate-messages", () => ({ DonateMessages: ({ children }: { children: ReactNode }) => children }));

const t = messages.fr.donate;
const plain = (text: string) => text.replace(/\s+/g, " ");
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((result, [key, value]) => result.replace(`{${key}}`, value), text);
const assign = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "cle-de-test");
  turnstile.token = "jeton";
  turnstile.renewed = 0;
  api.mockReset().mockResolvedValue({ ok: true, data: null });
  assign.mockReset();
  vi.stubGlobal("location", { ...window.location, assign });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  validation.unreachable = false;
});

const amounts = () => within(screen.getByRole("group", { name: /Choisissez un montant/ })).getAllByRole("radio");
const submitButton = () => screen.getByRole("button", { name: /Sponsoriser un arbre/ });

async function filled() {
  const user = userEvent.setup();
  renderWithIntl(<DonateForm />);
  await user.type(screen.getByLabelText(t.fields.name), "Awa Diatta");
  await user.type(screen.getByLabelText(t.fields.email), "awa@example.org");
  return user;
}

describe("la page de don", () => {
  it("reprend le titre et le texte d'origine, avec le formulaire quand les dons sont ouverts", () => {
    renderWithIntl(<DonateScreen open />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Soutenez PlanteleMonde");
    expect(screen.getByText(t.lead)).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.listen })).toBeInTheDocument();
  });

  it("dit que les dons ouvrent bientôt, sans formulaire, tant que SasPay n'est pas configuré", () => {
    renderWithIntl(<DonateScreen open={false} />);

    expect(screen.getByText(t.closed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sponsoriser un arbre/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.call })).toHaveAttribute("href", "tel:+221771331482");
  });
});

describe("le formulaire de don", () => {
  it("propose la carte d'abord, en dollars, avec 25 $ choisi, et jamais PayPal", () => {
    renderWithIntl(<DonateForm />);

    expect(screen.getByRole("radio", { name: /Carte bancaire/ })).toBeChecked();
    expect(amounts()).toHaveLength(5);
    expect(amounts()[2]).toBeChecked();
    expect(plain(submitButton().textContent ?? "")).toBe("Sponsoriser un arbre : 25 $US");
    expect(screen.queryByText(/PayPal/i)).not.toBeInTheDocument();
  });

  it("passe en francs CFA avec le Mobile Money, et oublie le montant saisi dans l'autre devise", async () => {
    const user = userEvent.setup();
    renderWithIntl(<DonateForm />);
    await user.type(screen.getByLabelText(/Autre montant/), "40");

    await user.click(screen.getByRole("radio", { name: /Mobile Money/ }));

    expect(screen.getByLabelText(/Autre montant/)).toHaveValue("");
    expect(plain(submitButton().textContent ?? "")).toBe("Sponsoriser un arbre : 10 000 F CFA");
  });

  it("préfère le montant saisi au bouton, jusqu'à ce qu'on rechoisisse un bouton", async () => {
    const user = userEvent.setup();
    renderWithIntl(<DonateForm />);
    await user.type(screen.getByLabelText(/Autre montant/), "40");

    expect(amounts().every((radio) => !(radio as HTMLInputElement).checked)).toBe(true);
    expect(plain(submitButton().textContent ?? "")).toBe("Sponsoriser un arbre : 40 $US");

    await user.click(amounts()[0]!);
    expect(screen.getByLabelText(/Autre montant/)).toHaveValue("");
    expect(plain(submitButton().textContent ?? "")).toBe("Sponsoriser un arbre : 5 $US");
  });

  it("envoie le choix au serveur, puis mène à la page de paiement qu'il rend", async () => {
    api.mockImplementation(async (path: string) =>
      path === "/api/donations" ? { ok: true, data: { checkoutUrl: "https://pay.saspay.me/x" } } : { ok: true, data: null },
    );
    const user = await filled();
    await user.click(screen.getByRole("radio", { name: /Mobile Money/ }));

    await user.click(submitButton());

    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(api).toHaveBeenCalledWith("/api/donations", {
      method: "POST",
      body: {
        method: "mobileMoney",
        amount: 10_000,
        name: "Awa Diatta",
        email: "awa@example.org",
        locale: "fr",
        captchaToken: "jeton",
      },
    });
    expect(assign).toHaveBeenCalledExactlyOnceWith("https://pay.saspay.me/x");
    expect(turnstile.renewed).toBe(1);

    // Retour par « précédent » : le bouton redevient utilisable.
    act(() => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })));
    expect(submitButton()).toBeEnabled();
  });

  it("préremplit le nom et l'adresse d'une personne connectée, sans écraser sa saisie", async () => {
    api.mockResolvedValue({ ok: true, data: { name: "Awa Diatta", email: "awa@example.org" } });

    renderWithIntl(<DonateForm />);

    expect(await screen.findByDisplayValue("awa@example.org")).toBe(screen.getByLabelText(t.fields.email));
    expect(screen.getByLabelText(t.fields.name)).toHaveValue("Awa Diatta");
  });

  it("vérifie avant d'envoyer : champs vides et montant hors bornes", async () => {
    const user = userEvent.setup();
    renderWithIntl(<DonateForm />);
    await user.type(screen.getByLabelText(/Autre montant/), "1");

    await user.click(submitButton());

    expect(await screen.findAllByText(t.validation.required)).not.toHaveLength(0);
    expect(plain(screen.getByText(/Choisissez un montant entre/).textContent ?? "")).toBe(
      "Choisissez un montant entre 2 $US et 5 000 $US, sans virgule.",
    );
    expect(plain(submitButton().textContent ?? "")).toBe(t.submitEmpty);
    expect(api).not.toHaveBeenCalledWith("/api/donations", expect.anything());
  });

  it("le dit quand la vérification du formulaire ne peut pas être chargée", async () => {
    validation.unreachable = true;
    const user = await filled();

    await user.click(submitButton());

    expect(plain((await screen.findByRole("alert")).textContent ?? "")).toBe(plain(t.errors.network));
    expect(api).not.toHaveBeenCalledWith("/api/donations", expect.anything());
  });

  it("demande la vérification anti-robot avant d'envoyer", async () => {
    turnstile.token = null;
    const user = await filled();

    await user.click(submitButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.captcha);
    expect(api).not.toHaveBeenCalledWith("/api/donations", expect.anything());
  });

  it.each([
    ["network", t.errors.network],
    ["CAPTCHA_REQUIRED", t.errors.captcha],
    ["RATE_LIMITED", fill(t.errors.rateLimited, { minutes: "2" })],
    ["SERVICE_UNAVAILABLE", t.errors.unavailable],
    ["INTERNAL", t.errors.generic],
  ])("explique un refus « %s » et ne quitte pas la page", async (code, message) => {
    api.mockImplementation(async (path: string) =>
      path === "/api/donations" ? { ok: false, code, retryAfterSeconds: 90 } : { ok: true, data: null },
    );
    const user = await filled();

    await user.click(submitButton());

    expect(plain((await screen.findByRole("alert")).textContent ?? "")).toBe(plain(message));
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByLabelText(t.fields.name)).toHaveValue("Awa Diatta");
  });

  it("reste fermé sans clé anti-robot", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");

    renderWithIntl(<DonateForm />);

    expect(screen.getByRole("status")).toHaveTextContent(t.closed);
  });
});

describe("la page de retour", () => {
  const ref = "DON-AAAAAAAAAAAAAAAA";
  const tick = () => act(() => vi.advanceTimersByTimeAsync(donationLimits.pollMs));

  it("interroge le serveur tant que le don attend, puis propose le reçu", async () => {
    vi.useFakeTimers();
    api
      .mockResolvedValueOnce({ ok: false, code: "network" })
      .mockResolvedValue({ ok: true, data: { status: "succeeded" } });
    renderWithIntl(<DonationResult txRef={ref} token="jeton-signe" initial="pending" />);
    expect(screen.getByRole("status")).toHaveTextContent(t.result.pending);

    await tick();
    await tick();

    expect(api.mock.calls[0]![0]).toBe(`/api/donations/status?ref=${ref}&t=jeton-signe`);
    expect(screen.getByRole("status")).toHaveTextContent(plain(t.result.succeeded));
    expect(screen.getByRole("link", { name: t.result.receipt })).toHaveAttribute("href", `/sponsoring/recu?ref=${ref}&t=jeton-signe`);

    await tick();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("finit par renvoyer vers l'e-mail, sans interroger sans fin", async () => {
    vi.useFakeTimers();
    api.mockResolvedValue({ ok: true, data: { status: "pending" } });
    renderWithIntl(<DonationResult txRef={ref} token={undefined} initial="pending" />);

    for (let turn = 0; turn < donationLimits.pollTries + 3; turn += 1) await tick();

    expect(api).toHaveBeenCalledTimes(donationLimits.pollTries);
    expect(api.mock.calls[0]![0]).toBe(`/api/donations/status?ref=${ref}`);
    expect(screen.getByRole("status")).toHaveTextContent(plain(t.result.slow));
  });

  it.each([
    ["failed", t.result.failed, t.result.retry],
    ["anomaly", t.result.anomaly, t.result.home],
    ["refunded", t.result.refunded, t.result.home],
  ] as const)("« %s » : le dit, sans proposer de reçu", (status, message, link) => {
    renderWithIntl(<DonationResult txRef={ref} token="x" initial={status} />);

    expect(screen.getByRole("status")).toHaveTextContent(plain(message));
    expect(screen.getByRole("link", { name: link })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t.result.receipt })).not.toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });
});

const view = (changes: Partial<DonationView> = {}): DonationView => ({
  txRef: "DON-AAAAAAAAAAAAAAAA",
  status: "succeeded",
  amountMinor: 1_000_000,
  currency: "XOF",
  createdAt: "2026-12-23T10:00:00Z",
  donorName: "Awa Diatta",
  receipt: { number: 7, issuedAt: "2026-12-23T10:05:00Z" },
  ...changes,
});

describe("le reçu", () => {
  it("donne numéro, date, montant, donateur et référence, et s'imprime", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const donation = view();
    renderWithIntl(<ReceiptScreen donation={{ ...donation, receipt: donation.receipt! }} />);

    for (const text of ["PLM-2026-000007", "23 décembre 2026", "Awa Diatta", donation.txRef, "plantelemonde@gmail.com"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/CFA/)).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: t.receipt.print }));
    expect(print).toHaveBeenCalledOnce();
  });

  it("n'imprime pas le bouton", () => {
    renderWithIntl(<PrintButton label="Imprimer" />);

    expect(screen.getByRole("button", { name: "Imprimer" })).toHaveAttribute("data-no-print");
  });
});

describe("mes dons", () => {
  const space = messages.fr.dashboard.donations;
  const render = (donations: ComponentProps<typeof DonationsScreen>["donations"], page = 1) =>
    renderWithIntl(
      <NextIntlClientProvider locale="fr" messages={messages.fr} timeZone="UTC">
        <DonationsScreen donations={donations} page={page} />
      </NextIntlClientProvider>,
    );

  it("invite à donner quand il n'y a rien", () => {
    render({ items: [], hasMore: false });

    expect(screen.getByText(plain(space.empty.replace("'", "’")))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: space.give })).toHaveAttribute("href", "/sponsoring");
  });

  it("montre l'état de chaque don, et un reçu seulement pour les dons confirmés", () => {
    render({
      items: [
        view(),
        view({ txRef: "DON-BBBBBBBBBBBBBBBB", status: "failed", receipt: null }),
        view({ txRef: "DON-CCCCCCCCCCCCCCCC", status: "pending", receipt: null }),
        view({ txRef: "DON-DDDDDDDDDDDDDDDD", status: "anomaly", receipt: null }),
        view({ txRef: "DON-EEEEEEEEEEEEEEEE", status: "refunded", receipt: null }),
      ],
      hasMore: false,
    });

    for (const label of Object.values(space.status)) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: space.receipt })).toHaveLength(1);
    expect(screen.getByRole("link", { name: space.receipt })).toHaveAttribute("href", "/sponsoring/recu?ref=DON-AAAAAAAAAAAAAAAA");
    expect(screen.queryByRole("link", { name: space.older })).not.toBeInTheDocument();
  });

  it.each([
    [2, "/dashboard/sponsoring?", "/dashboard/sponsoring?page=3"],
    [3, "/dashboard/sponsoring?page=2", "/dashboard/sponsoring?page=4"],
  ])("page %i : va vers les dons plus récents et plus anciens", (page, newer, older) => {
    render({ items: [view()], hasMore: true }, page);

    expect(screen.getByRole("link", { name: space.newer })).toHaveAttribute("href", newer);
    expect(screen.getByRole("link", { name: space.older })).toHaveAttribute("href", older);
  });
});
