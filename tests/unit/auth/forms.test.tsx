// Le comportement des formulaires dans le navigateur : erreurs, panne de réseau, double appui,
// captcha, renvoi du code, et la place du compte dans l'en-tête.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountArea } from "@/components/auth/account-area";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LogInForm } from "@/components/auth/log-in-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { RESEND_DELAY_SECONDS, VerifyForm } from "@/components/auth/verify-form";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));

const actions = vi.hoisted(() => ({
  signUpAction: vi.fn(),
  logInAction: vi.fn(),
  logOutAction: vi.fn(),
  verifyCodeAction: vi.fn(),
  resendCodeAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  resetPasswordAction: vi.fn(),
}));
vi.mock("@/services/auth/actions", () => actions);

const t = messages.fr.auth;
/** Un texte tel que Testing Library le lit : il ramène les espaces insécables à des espaces. */
const shown = (message: string) => message.replace(/\s+/g, " ");
const assign = vi.fn();
const realLocation = window.location;

/** Place la page à cette adresse, avec une navigation observable. */
function at(search: string) {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { search, assign },
  });
}

const success = (redirectTo: string) => ({ ok: true as const, data: { redirectTo } });
const failure = (code: string, retryAfterSeconds?: number) => ({
  ok: false as const,
  error: { code, retryAfterSeconds },
  requestId: "r1",
});

/** Turnstile, qui donne un jeton dès qu'il s'affiche. */
function stubTurnstile() {
  let issued = 0;
  const render = vi.fn((_element: HTMLElement, options: { callback: (token: string) => void }) => {
    issued += 1;
    options.callback(`jeton-${issued}`);
    return `widget-${issued}`;
  });
  window.turnstile = { render: render as never, remove: vi.fn() };
  return render;
}

const submitButton = (name: string) => screen.getByRole("button", { name });
const field = (label: string) => screen.getByLabelText(label, { selector: "input" });

beforeEach(() => {
  at("");
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "cle-de-site");
  stubTurnstile();
});

afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  delete window.turnstile;
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("inscription", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(field(t.fields.lastName), "Diatta");
    await user.type(field(t.fields.firstName), "Awa");
    await user.type(field(t.fields.email), "awa@exemple.sn");
    await user.type(field(t.fields.password), "Baobab2026");
    await user.type(field(t.fields.confirmPassword), "Baobab2026");
  }

  it("un envoi vide montre chaque erreur sous son champ, avec une icône, et va au premier", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);

    await user.click(submitButton(t.signUp.submit));

    const errors = await screen.findAllByText(t.validation.required);
    expect(errors).toHaveLength(5);
    for (const error of errors) expect(error.querySelector("svg")).not.toBeNull();
    expect(field(t.fields.lastName)).toHaveFocus();
    expect(field(t.fields.lastName)).toHaveAttribute("aria-invalid", "true");
    expect(actions.signUpAction).not.toHaveBeenCalled();
  });

  it("signale deux mots de passe différents", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);
    await user.type(field(t.fields.confirmPassword), "7");

    await user.click(submitButton(t.signUp.submit));

    expect(await screen.findByText(t.validation.passwordMismatch)).toBeInTheDocument();
    expect(field(t.fields.confirmPassword)).toHaveFocus();
  });

  it.each([
    ["abc", "weak"],
    ["baobab26", "medium"],
    ["Baobab-2026!", "strong"],
  ] as const)("dit en mots la solidité de « %s » : %s", async (password, level) => {
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);

    await user.type(field(t.fields.password), password);

    expect(screen.getByText(t.strength[level])).toBeInTheDocument();
  });

  it("montre puis cache le mot de passe", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    const input = field(t.fields.password);
    expect(input).toHaveAttribute("type", "password");

    await user.click(screen.getAllByRole("button", { name: t.showPassword })[0]!);
    expect(input).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: t.hidePassword }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("envoie la saisie avec la langue, le jeton et la destination, puis suit la redirection", async () => {
    at("?next=%2Ffr%2Fplanter");
    actions.signUpAction.mockResolvedValue(success("/fr/verification?email=awa%40exemple.sn"));
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/verification?email=awa%40exemple.sn"));
    expect(actions.signUpAction).toHaveBeenCalledWith({
      lastName: "Diatta",
      firstName: "Awa",
      email: "awa@exemple.sn",
      password: "Baobab2026",
      confirmPassword: "Baobab2026",
      locale: "fr",
      next: "/fr/planter",
      captchaToken: "jeton-1",
    });
  });

  it("une coupure de réseau le dit, et ne fait rien perdre", async () => {
    actions.signUpAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));

    expect(await screen.findByText(shown(t.errors.network))).toBeInTheDocument();
    expect(field(t.fields.lastName)).toHaveValue("Diatta");
    expect(field(t.fields.password)).toHaveValue("Baobab2026");
    expect(submitButton(t.signUp.submit)).toBeEnabled();
  });

  // Vu en ligne le 2026-12-22 : une page restée ouverte pendant une mise à jour disait « pas de
  // connexion », et chaque nouvel essai échouait pareil.
  it("après une mise à jour du site, propose de recharger la page au lieu d'accuser le réseau", async () => {
    const reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { search: "", assign, reload } });
    actions.signUpAction.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));

    expect(await screen.findByText(shown(t.errors.outdated))).toBeInTheDocument();
    expect(screen.queryByText(shown(t.errors.network))).toBeNull();
    await user.click(screen.getByRole("button", { name: t.errors.reload }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("le bouton est bloqué pendant l'envoi : deux appuis ne font qu'un compte", async () => {
    let finish!: (value: unknown) => void;
    actions.signUpAction.mockReturnValue(new Promise((done) => (finish = done)));
    const user = userEvent.setup();
    const { container } = renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));
    await waitFor(() => expect(submitButton(t.signUp.submit)).toBeDisabled());
    // Même un envoi qui ne passe pas par le bouton, une fois sa validation terminée.
    const form = container.querySelector("form")!;
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
      await new Promise((done) => setTimeout(done, 100));
    });
    expect(actions.signUpAction).toHaveBeenCalledOnce();

    // Et pendant que la page suivante se charge.
    await act(async () => finish(success("/fr/verification")));
    await act(async () => {
      fireEvent.submit(form);
      await new Promise((done) => setTimeout(done, 100));
    });
    expect(actions.signUpAction).toHaveBeenCalledOnce();
  });

  it("revenue par le bouton « précédent », la page est de nouveau utilisable", async () => {
    actions.signUpAction.mockResolvedValue(success("/fr/verification"));
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);
    await user.click(submitButton(t.signUp.submit));
    await waitFor(() => expect(assign).toHaveBeenCalledOnce());
    expect(submitButton(t.signUp.submit)).toBeDisabled();

    act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })));
    expect(submitButton(t.signUp.submit)).toBeDisabled();
    act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

    expect(submitButton(t.signUp.submit)).toBeEnabled();
  });

  it("après un refus, redemande un jeton : le précédent est consommé", async () => {
    actions.signUpAction.mockResolvedValueOnce(failure("SERVICE_UNAVAILABLE"));
    actions.signUpAction.mockResolvedValueOnce(success("/fr/verification"));
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));
    expect(await screen.findByText(t.errors.SERVICE_UNAVAILABLE)).toBeInTheDocument();
    await user.click(submitButton(t.signUp.submit));

    await waitFor(() => expect(actions.signUpAction).toHaveBeenCalledTimes(2));
    expect(actions.signUpAction).toHaveBeenLastCalledWith(expect.objectContaining({ captchaToken: "jeton-2" }));
  });

  it("sans jeton anti-robot, n'envoie rien et le dit", async () => {
    window.turnstile = { render: () => "muet", remove: vi.fn() };
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);
    await fill(user);

    await user.click(submitButton(t.signUp.submit));

    expect(await screen.findByText(t.errors.CAPTCHA_REQUIRED)).toBeInTheDocument();
    expect(actions.signUpAction).not.toHaveBeenCalled();
  });
});

describe("anti-robot", () => {
  it("un script arrivé sans son objet compte pour un échec", async () => {
    delete window.turnstile;
    const append = vi.spyOn(document.head, "append").mockImplementation((node) => {
      queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event("load")));
    });
    renderWithIntl(<SignUpForm />);

    expect(await screen.findByText(shown(t.captcha.loadError))).toBeInTheDocument();
    append.mockRestore();
  });

  it("charge le script de Cloudflare quand il n'est pas là, et propose de réessayer s'il ne vient pas", async () => {
    delete window.turnstile;
    const append = vi.spyOn(document.head, "append").mockImplementation((node) => {
      queueMicrotask(() => (node as HTMLScriptElement).onerror?.(new Event("error")));
    });
    const user = userEvent.setup();
    renderWithIntl(<SignUpForm />);

    expect(await screen.findByText(shown(t.captcha.loadError))).toBeInTheDocument();
    expect((append.mock.calls[0]![0] as HTMLScriptElement).src).toContain("challenges.cloudflare.com/turnstile/");

    append.mockImplementation((node) => {
      queueMicrotask(() => {
        stubTurnstile();
        (node as HTMLScriptElement).onload?.(new Event("load"));
      });
    });
    await user.click(screen.getByRole("button", { name: t.captcha.retry }));

    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalled());
    append.mockRestore();
  });

  it.each([
    [400, "flexible"],
    [300, "flexible"],
    [280, "compact"],
  ])("avec %i px de place, le widget est « %s »", async (available, size) => {
    // Tant qu'il est vide, le conteneur est masqué : sa propre largeur est nulle.
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.getAttribute("role") === "group" ? 0 : available;
    });
    const render = stubTurnstile();
    try {
      renderWithIntl(<SignUpForm />);

      await waitFor(() => expect(render).toHaveBeenCalled());
      expect(render.mock.calls[0]![1]).toMatchObject({ size });
    } finally {
      width.mockRestore();
    }
  });

  it("un jeton expiré ou en erreur n'est plus envoyé", async () => {
    for (const event of ["expired-callback", "error-callback"] as const) {
      let options!: Record<string, (value?: string) => void>;
      window.turnstile = {
        render: (_element, given) => {
          options = given as typeof options;
          return "w";
        },
        remove: vi.fn(),
      };
      const user = userEvent.setup();
      const { unmount } = renderWithIntl(<ForgotPasswordForm />);
      await waitFor(() => expect(options).toBeDefined());
      act(() => options.callback!("jeton"));
      act(() => options[event]!());

      await user.type(field(t.fields.email), "awa@exemple.sn");
      await user.click(submitButton(t.forgot.submit));

      expect(await screen.findByText(t.errors.CAPTCHA_REQUIRED)).toBeInTheDocument();
      unmount();
    }
    expect(actions.requestPasswordResetAction).not.toHaveBeenCalled();
  });
});

describe("connexion", () => {
  async function tryToLogIn() {
    const user = userEvent.setup();
    if (!field(t.fields.email).getAttribute("value")) {
      await user.type(field(t.fields.email), "awa@exemple.sn");
      await user.type(field(t.fields.password), "Baobab2026");
    }
    await user.click(submitButton(t.logIn.submit));
    return user;
  }

  it("aucun anti-robot au premier essai", async () => {
    actions.logInAction.mockResolvedValue(success("/fr/dashboard"));
    renderWithIntl(<LogInForm />);
    expect(screen.queryByRole("group", { name: t.captcha.label })).toBeNull();

    await tryToLogIn();

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/dashboard"));
    expect(actions.logInAction).toHaveBeenCalledWith(expect.objectContaining({ captchaToken: undefined }));
  });

  it("il apparaît quand le serveur le demande, et l'essai suivant porte son jeton", async () => {
    actions.logInAction.mockResolvedValueOnce(failure("CAPTCHA_REQUIRED"));
    actions.logInAction.mockResolvedValueOnce(success("/fr/dashboard"));
    renderWithIntl(<LogInForm />);

    const user = await tryToLogIn();
    expect(await screen.findByRole("group", { name: t.captcha.label })).toBeInTheDocument();
    await user.click(submitButton(t.logIn.submit));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/dashboard"));
    expect(actions.logInAction).toHaveBeenLastCalledWith(expect.objectContaining({ captchaToken: "jeton-1" }));
  });

  it("une fois demandé, sans jeton, rien ne part", async () => {
    window.turnstile = { render: () => "muet", remove: vi.fn() };
    actions.logInAction.mockResolvedValueOnce(failure("CAPTCHA_REQUIRED"));
    renderWithIntl(<LogInForm />);

    const user = await tryToLogIn();
    await screen.findByRole("group", { name: t.captcha.label });
    await user.click(submitButton(t.logIn.submit));

    expect(actions.logInAction).toHaveBeenCalledOnce();
  });

  it.each([
    ["INVALID_CREDENTIALS", t.errors.INVALID_CREDENTIALS],
    ["ACCOUNT_SUSPENDED", t.errors.ACCOUNT_SUSPENDED],
    ["INTERNAL", t.errors.generic],
  ])("%s s'affiche en clair", async (code, message) => {
    actions.logInAction.mockResolvedValue(failure(code));
    renderWithIntl(<LogInForm />);

    await tryToLogIn();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    [900, "15 minutes"],
    [61, "2 minutes"],
    [20, "1 minute"],
    [undefined, "1 minute"],
  ])("trop d'essais, %s s à attendre : « %s »", async (seconds, wait) => {
    actions.logInAction.mockResolvedValue(failure("RATE_LIMITED", seconds));
    renderWithIntl(<LogInForm />);

    await tryToLogIn();

    expect(await screen.findByText(new RegExp(`Réessayez dans ${wait}\\.`))).toBeInTheDocument();
  });

  it("confirme un mot de passe qui vient d'être changé", () => {
    at("?etat=mot-de-passe-change");
    renderWithIntl(<LogInForm />);

    expect(screen.getByText(t.logIn.passwordChanged)).toBeInTheDocument();
  });

  it("transmet la destination au lien d'inscription", () => {
    at("?next=%2Ffr%2Fplanter");
    renderWithIntl(<LogInForm />);

    expect(screen.getByRole("link", { name: t.logIn.createAccount })).toHaveAttribute("href", "/fr/inscription?next=%2Ffr%2Fplanter");
  });
});

describe("vérification du code", () => {
  const search = "?email=awa%40exemple.sn&next=%2Ffr%2Fplanter";

  it("sans adresse dans l'URL, propose de se connecter au lieu d'un formulaire sans issue", () => {
    at("");
    renderWithIntl(<VerifyForm />);

    expect(screen.getByText(t.verify.missingEmail)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.fields.code)).toBeNull();
  });

  it.each(["123 456", "Votre code : 123456", "123-456"])("collé « %s », le champ garde 123456", async (pasted) => {
    at(search);
    const user = userEvent.setup();
    renderWithIntl(<VerifyForm />);

    await user.click(field(t.fields.code));
    await user.paste(pasted);

    expect(field(t.fields.code)).toHaveValue("123456");
  });

  it("envoie le code avec l'adresse et la destination de l'URL", async () => {
    at(search);
    actions.verifyCodeAction.mockResolvedValue(success("/fr/planter"));
    const user = userEvent.setup();
    renderWithIntl(<VerifyForm />);

    await user.type(field(t.fields.code), "123456");
    await user.click(submitButton(t.verify.submit));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/planter"));
    expect(actions.verifyCodeAction).toHaveBeenCalledWith({ code: "123456", email: "awa@exemple.sn", locale: "fr", next: "/fr/planter" });
  });

  it("un code trop court est signalé sans déranger le serveur", async () => {
    at(search);
    const user = userEvent.setup();
    renderWithIntl(<VerifyForm />);

    await user.type(field(t.fields.code), "123");
    await user.click(submitButton(t.verify.submit));

    expect(await screen.findByText(t.validation.codeInvalid)).toBeInTheDocument();
    expect(actions.verifyCodeAction).not.toHaveBeenCalled();
  });

  it("un code refusé s'affiche", async () => {
    at(search);
    actions.verifyCodeAction.mockResolvedValue(failure("INVALID_CODE"));
    const user = userEvent.setup();
    renderWithIntl(<VerifyForm />);

    await user.type(field(t.fields.code), "123456");
    await user.click(submitButton(t.verify.submit));

    expect(await screen.findByText(t.errors.INVALID_CODE)).toBeInTheDocument();
  });

  describe("renvoi", () => {
    const resendButton = () => screen.getByRole("button", { name: new RegExp(`^${t.verify.resend}`) });
    const elapse = async (seconds: number) => {
      for (let second = 0; second < seconds; second++) {
        await act(() => vi.advanceTimersByTimeAsync(1000));
      }
    };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      at(search);
    });

    it("attend soixante secondes, en montrant le temps qui reste", async () => {
      renderWithIntl(<VerifyForm />);
      expect(resendButton()).toBeDisabled();
      expect(resendButton()).toHaveTextContent("60 s");

      await elapse(1);
      expect(resendButton()).toHaveTextContent("59 s");

      await elapse(RESEND_DELAY_SECONDS - 1);
      expect(resendButton()).toBeEnabled();
      expect(resendButton()).toHaveTextContent(t.verify.resend);
    });

    it("renvoie, le dit, et recommence à compter", async () => {
      actions.resendCodeAction.mockResolvedValue({ ok: true, data: null });
      renderWithIntl(<VerifyForm />);
      await elapse(RESEND_DELAY_SECONDS);

      await act(async () => fireEvent.click(resendButton()));

      expect(actions.resendCodeAction).toHaveBeenCalledWith({ email: "awa@exemple.sn" });
      expect(screen.getByText(t.verify.resent)).toBeInTheDocument();
      expect(resendButton()).toBeDisabled();
    });

    it("un renvoi qui échoue le dit, et reste possible", async () => {
      actions.resendCodeAction.mockRejectedValue(new TypeError("Failed to fetch"));
      renderWithIntl(<VerifyForm />);
      await elapse(RESEND_DELAY_SECONDS);

      await act(async () => fireEvent.click(resendButton()));

      expect(screen.getByText(shown(t.errors.network))).toBeInTheDocument();
      expect(screen.queryByText(shown(t.verify.resent))).toBeNull();
      expect(resendButton()).toBeEnabled();
    });
  });
});

describe("mot de passe oublié", () => {
  it("reprend l'adresse de l'URL, et confirme une adresse tout juste vérifiée", async () => {
    at("?email=awa%40exemple.sn&etat=adresse-confirmee");
    renderWithIntl(<ForgotPasswordForm />);

    await waitFor(() => expect(field(t.fields.email)).toHaveValue("awa@exemple.sn"));
    expect(screen.getByText(shown(t.forgot.addressConfirmed))).toBeInTheDocument();
  });

  it("envoie la demande avec le jeton", async () => {
    actions.requestPasswordResetAction.mockResolvedValue(success("/fr/reinitialiser-mot-de-passe?email=awa%40exemple.sn"));
    const user = userEvent.setup();
    renderWithIntl(<ForgotPasswordForm />);

    await user.type(field(t.fields.email), "awa@exemple.sn");
    await user.click(submitButton(t.forgot.submit));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/reinitialiser-mot-de-passe?email=awa%40exemple.sn"));
    expect(actions.requestPasswordResetAction).toHaveBeenCalledWith({ email: "awa@exemple.sn", locale: "fr", captchaToken: "jeton-1" });
  });
});

describe("réinitialisation", () => {
  it("sans adresse dans l'URL, renvoie demander un code", () => {
    renderWithIntl(<ResetPasswordForm />);

    expect(screen.getByRole("link", { name: t.reset.askCode })).toHaveAttribute("href", "/fr/mot-de-passe-oublie");
  });

  it("envoie le code et le nouveau mot de passe", async () => {
    at("?email=awa%40exemple.sn");
    actions.resetPasswordAction.mockResolvedValue(success("/fr/connexion?etat=mot-de-passe-change"));
    const user = userEvent.setup();
    renderWithIntl(<ResetPasswordForm />);

    await user.type(field(t.fields.code), "123456");
    await user.type(field(t.fields.newPassword), "Fromager2026");
    await user.type(field(t.fields.confirmPassword), "Fromager2026");
    await user.click(submitButton(t.reset.submit));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr/connexion?etat=mot-de-passe-change"));
    expect(actions.resetPasswordAction).toHaveBeenCalledWith({
      code: "123456",
      password: "Fromager2026",
      confirmPassword: "Fromager2026",
      email: "awa@exemple.sn",
      locale: "fr",
    });
  });
});

describe("avant que la page sache lire son URL", () => {
  // Les pages sont statiques : sans adresse dans l'URL, le formulaire sera remplacé par un message.
  // Affiché avant l'hydratation, il disparaîtrait sous les doigts de la personne.
  it.each([
    ["la vérification", <VerifyForm key="verification" />],
    ["la réinitialisation", <ResetPasswordForm key="reinitialisation" />],
  ])("%s garde son formulaire invisible", (_, form) => {
    const page = document.createElement("div");
    page.innerHTML = renderToString(
      <NextIntlClientProvider locale="fr" messages={messages.fr} timeZone="UTC">
        {form}
      </NextIntlClientProvider>,
    );

    expect(page.querySelector("form")).toHaveClass("invisible");
  });

  it("une fois l'adresse lue, le formulaire est visible", () => {
    at("?email=awa%40exemple.sn");
    const { container } = renderWithIntl(<VerifyForm />);

    expect(container.querySelector("form")).not.toHaveClass("invisible");
  });
});

describe("la place du compte", () => {
  const labels = {
    menu: "Mon compte",
    dashboard: "Mon espace",
    logOut: "Me déconnecter",
    logOutFailed: "Encore connecté.",
    unsent: "Des arbres ne sont pas envoyés.",
    leave: "Me déconnecter quand même",
    stay: "Rester",
  };
  const visitor = <a href="#connexion">{"Connexion"}</a>;

  /** `use-account` garde son état pour la durée de la page : chaque test reçoit une page neuve. */
  async function freshArea() {
    vi.resetModules();
    return (await import("@/components/auth/account-area")).AccountArea;
  }

  function session(data: unknown, ok = true) {
    const fetch = vi.fn(async () => ({ ok, json: async () => ({ data }) }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "ptm_signed_in=; Max-Age=0; Path=/";
  });

  it("un visiteur voit ses liens, et le serveur n'est pas interrogé", () => {
    const fetch = session(null);
    renderWithIntl(<AccountArea labels={labels} variant="header">{visitor}</AccountArea>);

    expect(screen.getByRole("link", { name: "Connexion" })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("une personne connectée voit son prénom, son espace et la déconnexion", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: "Awa" });
    const Area = await freshArea();
    const { container } = renderWithIntl(<Area labels={labels} variant="header">{visitor}</Area>);

    await waitFor(() => expect(container.querySelector("[data-account-menu]")).not.toBeNull());
    const menu = within(container.querySelector<HTMLElement>("[data-account-menu]")!);
    expect(menu.getByText("Awa")).toBeInTheDocument();
    expect(menu.getByRole("link", { name: labels.dashboard, hidden: true })).toHaveAttribute("href", "/fr/dashboard");
    expect(menu.getByRole("button", { name: labels.logOut, hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Connexion" })).toBeNull();
  });

  it("sans prénom connu, le menu s'appelle « Mon compte »", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: null });
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="list">{visitor}</Area>);

    expect(await screen.findByText(labels.menu)).toBeInTheDocument();
  });

  it.each([
    ["Échap", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["un appui ailleurs", () => fireEvent.pointerDown(document.body)],
  ])("%s referme le menu", async (_name, close) => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: "Awa" });
    const Area = await freshArea();
    const { container } = renderWithIntl(<Area labels={labels} variant="header">{visitor}</Area>);
    await waitFor(() => expect(container.querySelector("details")).not.toBeNull());
    const details = container.querySelector("details")!;
    details.open = true;

    fireEvent.keyDown(document, { key: "a" });
    fireEvent.pointerDown(details);
    expect(details.open).toBe(true);
    close();

    expect(details.open).toBe(false);
  });

  it("session expirée : les liens de visiteur restent, et le témoin est retiré", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    const fetch = session(null);
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="header">{visitor}</Area>);

    await waitFor(() => expect(document.cookie).not.toContain("ptm_signed_in"));
    expect(fetch).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Connexion" })).toBeInTheDocument();
  });

  it.each([
    ["le serveur répond mal", () => session(null, false)],
    ["le réseau est coupé", () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))],
  ])("quand %s, les liens de visiteur restent et le témoin aussi", async (_name, arrange) => {
    document.cookie = "ptm_signed_in=1; Path=/";
    arrange();
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="header">{visitor}</Area>);
    await act(async () => {});

    expect(screen.getByRole("link", { name: "Connexion" })).toBeInTheDocument();
    expect(document.cookie).toContain("ptm_signed_in=1");
  });

  it("se déconnecter vide les données locales puis ramène à l'accueil", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: "Awa" });
    window.sessionStorage.setItem("brouillon", "1");
    actions.logOutAction.mockResolvedValue(success("/fr"));
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="list">{visitor}</Area>);

    fireEvent.click(await screen.findByRole("button", { name: labels.logOut }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr"));
    expect(actions.logOutAction).toHaveBeenCalledWith({ locale: "fr" });
    expect(window.sessionStorage.length).toBe(0);
  });

  it.each([
    ["le serveur refuse", () => actions.logOutAction.mockResolvedValue(failure("SERVICE_UNAVAILABLE"))],
    ["le réseau est coupé", () => actions.logOutAction.mockRejectedValue(new TypeError("Failed to fetch"))],
  ])("quand %s, dit qu'on est encore connecté et ne vide rien", async (_name, arrange) => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: "Awa" });
    window.sessionStorage.setItem("brouillon", "1");
    arrange();
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="list">{visitor}</Area>);

    fireEvent.click(await screen.findByRole("button", { name: labels.logOut }));

    expect(await screen.findByText(labels.logOutFailed)).toBeInTheDocument();
    expect(window.sessionStorage.getItem("brouillon")).toBe("1");
    expect(assign).not.toHaveBeenCalled();
    window.sessionStorage.clear();
  });

  it("avec des arbres pas encore envoyés, prévient avant de déconnecter", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    session({ firstName: "Awa" });
    window.localStorage.setItem("ptm:outbox", "2");
    actions.logOutAction.mockResolvedValue(success("/fr"));
    const Area = await freshArea();
    renderWithIntl(<Area labels={labels} variant="list">{visitor}</Area>);

    fireEvent.click(await screen.findByRole("button", { name: labels.logOut }));
    expect(screen.getByRole("alert")).toHaveTextContent(labels.unsent);
    expect(actions.logOutAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: labels.stay }));
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: labels.logOut }));
    fireEvent.click(screen.getByRole("button", { name: labels.leave }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/fr"));
    expect(window.localStorage.getItem("ptm:outbox")).toBeNull();
  });
});
