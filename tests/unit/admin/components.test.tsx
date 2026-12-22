// Ce que les îlots clients de l'administration décident eux-mêmes : ce qu'ils exigent avant
// d'envoyer, ce qu'ils envoient, et où ils mènent. Les droits sont vérifiés par le serveur
// (tests/integration/admin/).
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { Trash2 } from "lucide-react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountControls } from "@/components/admin/account-controls";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { queueQuery } from "@/components/admin/queue-query";
import { ReviewActions } from "@/components/admin/review-actions";
import { ReviewKeys } from "@/components/admin/review-keys";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
const actions = vi.hoisted(() => ({
  removePlantationAction: vi.fn(),
  suspendAccountAction: vi.fn(),
  reactivateAccountAction: vi.fn(),
  grantRoleAction: vi.fn(),
  revokeRoleAction: vi.fn(),
}));

vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));
vi.mock("@/services/admin/actions", () => actions);

const t = messages.fr.admin;
const done = { ok: true, data: null };
const refused = (code: string) => ({ ok: false, error: { code } });

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const write = (text: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });

describe("boîte de confirmation", () => {
  const onSubmit = vi.fn();
  const open = () =>
    renderWithIntl(
      <ConfirmDialog
        title="Supprimer ?"
        submitLabel="Envoyer"
        icon={Trash2}
        field={{ label: "Motif", maxLength: 500, required: true }}
        confirmation="Je confirme"
        onSubmit={onSubmit}
        onClose={() => {}}
      />,
    );

  it("n'envoie rien sans motif", () => {
    open();
    write("   ");
    click("Envoyer");

    expect(screen.getByText(t.errors.required)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("n'envoie rien tant que la case n'est pas cochée", () => {
    open();
    write("Photo prise sur Internet");
    click("Envoyer");

    expect(screen.getByText(t.errors.confirm)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("envoie le motif sans ses espaces, et reste bloquée une fois que c'est fait", async () => {
    onSubmit.mockResolvedValue(null);
    open();
    write("  Fraude  ");
    fireEvent.click(screen.getByRole("checkbox"));
    click("Envoyer");

    await waitFor(() => expect(onSubmit).toHaveBeenCalledExactlyOnceWith("Fraude"));
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
  });

  it.each([
    ["CONFLICT", t.errors.conflict, true],
    ["NOT_FOUND", t.errors.notFound, true],
    ["FORBIDDEN", t.errors.forbidden, false],
    ["ACCOUNT_SUSPENDED", t.errors.forbidden, false],
    ["INTERNAL", t.errors.failed, false],
  ])("dit ce qui s'est passé pour %s", async (code, message, reload) => {
    onSubmit.mockResolvedValue(code);
    open();
    write("Fraude");
    fireEvent.click(screen.getByRole("checkbox"));
    click("Envoyer");

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("button", { name: t.errors.reload }) !== null).toBe(reload);
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeEnabled();
  });
});

describe("décisions sur une déclaration", () => {
  const id = "0b7f3f5e-5d59-4c2a-9a57-0a5a1f7f0a11";
  const seenAt = "2026-12-17T10:00:00+00:00";
  const can = { approve: true, reject: true, requestCorrection: true, flag: true };
  const t2 = t.review.actions;

  const show = (props: { own?: boolean; hasPhoto?: boolean; can?: typeof can } = {}) =>
    renderWithIntl(
      <ReviewActions
        id={id}
        seenAt={seenAt}
        can={props.can ?? can}
        own={props.own ?? false}
        hasPhoto={props.hasPhoto ?? true}
        back={{ pays: "SN" }}
      />,
    );

  function answer(status: number, body: unknown) {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  const bodyOf = (fetch: ReturnType<typeof answer>) =>
    JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as unknown;
  const backTo = (fait: string) => ({ pathname: "/admin/plantations", query: { pays: "SN", fait } });

  it("approuve d'un geste, puis ramène à la liste avec ses filtres", async () => {
    const fetch = answer(200, {});
    show();
    click(t2.approve);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(backTo("approve")));
    expect(bodyOf(fetch)).toEqual({ seen_at: seenAt, action: "approve" });
  });

  it("refuse avec un motif", async () => {
    const fetch = answer(200, {});
    show();
    click(t2.reject);
    write("On ne voit pas l’arbre");
    fireEvent.click(screen.getAllByRole("button", { name: t2.reject }).at(-1)!);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(backTo("reject")));
    expect(bodyOf(fetch)).toEqual({ seen_at: seenAt, action: "reject", reason: "On ne voit pas l’arbre" });
  });

  it("demande une correction avec un message", async () => {
    const fetch = answer(200, {});
    show();
    click(t2.correction);
    write("Quelle ville ?");
    click(t2.send);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(backTo("request_correction")));
    expect(bodyOf(fetch)).toEqual({ seen_at: seenAt, action: "request_correction", message: "Quelle ville ?" });
  });

  it.each([
    ["", { seen_at: seenAt, action: "flag" }],
    ["Déjà vue ailleurs", { seen_at: seenAt, action: "flag", reason: "Déjà vue ailleurs" }],
  ])("signale, avec la note « %s »", async (note, expected) => {
    const fetch = answer(200, {});
    show();
    click(t2.flag);
    write(note);
    fireEvent.click(screen.getAllByRole("button", { name: t2.flag }).at(-1)!);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(backTo("flag")));
    expect(bodyOf(fetch)).toEqual(expected);
  });

  it("supprime par l'action serveur, avec motif et confirmation", async () => {
    actions.removePlantationAction.mockResolvedValue(done);
    show();
    click(t2.remove);
    write("Fraude");
    fireEvent.click(screen.getByRole("checkbox"));
    click(t2.removeSubmit);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(backTo("remove")));
    expect(actions.removePlantationAction).toHaveBeenCalledExactlyOnceWith({ id, seen_at: seenAt, reason: "Fraude", confirm: true });
  });

  it("montre le refus d'une suppression", async () => {
    actions.removePlantationAction.mockResolvedValue(refused("CONFLICT"));
    show();
    click(t2.remove);
    write("Fraude");
    fireEvent.click(screen.getByRole("checkbox"));
    click(t2.removeSubmit);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.conflict);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("dit qu'une suppression n'est pas partie quand le réseau manque", async () => {
    actions.removePlantationAction.mockRejectedValue(new TypeError("réseau"));
    show();
    click(t2.remove);
    write("Fraude");
    fireEvent.click(screen.getByRole("checkbox"));
    click(t2.removeSubmit);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.failed);
  });

  it("après une mise à jour du site, propose de recharger au lieu d'accuser la connexion", async () => {
    actions.removePlantationAction.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    show();
    click(t2.remove);
    write("Fraude");
    fireEvent.click(screen.getByRole("checkbox"));
    click(t2.removeSubmit);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.outdated);
    expect(screen.getByRole("button", { name: t.errors.reload })).toBeInTheDocument();
  });

  it("montre le refus d'une approbation, et laisse réessayer", async () => {
    answer(409, { error: { code: "CONFLICT" } });
    show();
    click(t2.approve);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.conflict);
    expect(screen.getByRole("button", { name: t2.approve })).toBeEnabled();
  });

  it.each([
    ["sans réseau", () => Promise.reject(new TypeError("réseau"))],
    ["avec une réponse illisible", () => Promise.resolve(new Response("<html>", { status: 502 }))],
    ["avec une réponse sans code", () => Promise.resolve(new Response("{}", { status: 500 }))],
  ])("dit que cela n'a pas marché %s", async (_name, reply) => {
    vi.stubGlobal("fetch", vi.fn(reply));
    show();
    click(t2.approve);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.failed);
  });

  it("renvoie à la connexion quand la session a été fermée", async () => {
    answer(401, { error: { code: "UNAUTHENTICATED" } });
    show();
    click(t2.approve);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/connexion"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("n'offre pas d'approuver son propre arbre, et dit pourquoi", () => {
    show({ own: true, can: { ...can, approve: false } });

    expect(screen.queryByRole("button", { name: t2.approve })).not.toBeInTheDocument();
    expect(screen.getByText(t2.ownTree, { normalizer: (text) => text })).toBeInTheDocument();
  });

  it("dit qu'il manque une photo", () => {
    show({ hasPhoto: false, can: { ...can, approve: false } });

    expect(screen.getByText(t2.needsPhoto)).toBeInTheDocument();
  });

  it("ne propose que les décisions qui ont un sens", () => {
    show({ can: { approve: false, reject: false, requestCorrection: false, flag: false } });

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([t2.remove]);
  });
});

describe("état et rôles d'un compte", () => {
  const id = "0b7f3f5e-5d59-4c2a-9a57-0a5a1f7f0a11";
  const t3 = t.account;
  const account = {
    id,
    status: "active",
    roles: ["user", "moderator"],
    self: false,
    canChangeStatus: true,
    manageableRoles: ["moderator", "admin", "superadmin"],
  } as const;

  const show = (changes: Partial<Parameters<typeof AccountControls>[0]["account"]> = {}) =>
    renderWithIntl(
      <AccountControls account={{ ...account, roles: [...account.roles], manageableRoles: [...account.manageableRoles], ...changes }} />,
    );
  const roleButton = (role: string) =>
    fireEvent.click(document.querySelector<HTMLButtonElement>(`[data-role="${role}"] button`)!);

  it("suspend avec un motif, et l'annonce", async () => {
    actions.suspendAccountAction.mockResolvedValue(done);
    show();
    click(t3.status.suspend);
    write("Faux arbres");
    click(t3.status.suspendSubmit);

    expect(await screen.findByText(t3.status.suspended)).toBeInTheDocument();
    expect(actions.suspendAccountAction).toHaveBeenCalledExactlyOnceWith({ id, reason: "Faux arbres" });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("réactive avec un motif", async () => {
    actions.reactivateAccountAction.mockResolvedValue(done);
    show({ status: "suspended" });
    click(t3.status.reactivate);
    write("Erreur de notre part");
    click(t3.status.reactivateSubmit);

    expect(await screen.findByText(t3.status.reactivated)).toBeInTheDocument();
    expect(actions.reactivateAccountAction).toHaveBeenCalledExactlyOnceWith({ id, reason: "Erreur de notre part" });
  });

  it("n'offre aucun bouton d'état quand le compte est hors d'atteinte", () => {
    show({ canChangeStatus: false, manageableRoles: [] });

    expect(screen.getByText(t3.status.locked)).toBeInTheDocument();
    expect(screen.getByText(t3.roles.locked)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("donne un rôle après confirmation", async () => {
    actions.grantRoleAction.mockResolvedValue(done);
    show();
    roleButton("admin");
    expect(actions.grantRoleAction).not.toHaveBeenCalled();
    click(t3.roles.confirm);

    expect(await screen.findByText(t3.roles.granted)).toBeInTheDocument();
    expect(actions.grantRoleAction).toHaveBeenCalledExactlyOnceWith({ id, role: "admin" });
  });

  it("retire un rôle à quelqu'un d'autre sans case à cocher", async () => {
    actions.revokeRoleAction.mockResolvedValue(done);
    show();
    roleButton("moderator");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    click(t3.roles.confirm);

    expect(await screen.findByText(t3.roles.revoked)).toBeInTheDocument();
    expect(actions.revokeRoleAction).toHaveBeenCalledExactlyOnceWith({ id, role: "moderator" });
  });

  it("ne retire pas un rôle à soi-même sans la case cochée", async () => {
    actions.revokeRoleAction.mockResolvedValue(done);
    show({ self: true });
    roleButton("moderator");
    click(t3.roles.confirm);
    expect(screen.getByText(t.errors.confirm)).toBeInTheDocument();
    expect(actions.revokeRoleAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    click(t3.roles.confirm);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard"));
    expect(actions.revokeRoleAction).toHaveBeenCalledExactlyOnceWith({ id, role: "moderator", confirm_self: true });
  });

  it("explique pourquoi le dernier superadministrateur garde son rôle", async () => {
    actions.revokeRoleAction.mockResolvedValue(refused("CONFLICT"));
    show({ roles: ["user", "superadmin"] });
    roleButton("superadmin");
    click(t3.roles.confirm);

    expect(await screen.findByText(t3.roles.lastSuperadmin, { normalizer: (text) => text })).toBeInTheDocument();
  });

  it("montre un refus dans la boîte, qui reste ouverte", async () => {
    actions.grantRoleAction.mockResolvedValue(refused("FORBIDDEN"));
    show();
    roleButton("admin");
    click(t3.roles.confirm);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.forbidden);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("renvoie à la connexion quand la session a été fermée", async () => {
    actions.grantRoleAction.mockResolvedValue(refused("UNAUTHENTICATED"));
    show();
    roleButton("admin");
    click(t3.roles.confirm);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/connexion"));
  });

  it("dit que cela n'a pas marché quand le réseau manque", async () => {
    actions.grantRoleAction.mockRejectedValue(new TypeError("réseau"));
    show();
    roleButton("admin");
    click(t3.roles.confirm);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.failed);
  });

  it("après une mise à jour du site, propose de recharger la page", async () => {
    actions.grantRoleAction.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    show();
    roleButton("admin");
    click(t3.roles.confirm);

    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.outdated);
    expect(screen.getByRole("button", { name: t.errors.reload })).toBeInTheDocument();
  });
});

describe("flèches du clavier", () => {
  const query = { pays: "SN" };
  const show = () => renderWithIntl(<ReviewKeys previous="avant" next="apres" query={query} />);
  const press = (key: string, target: Element | Document = document, init: KeyboardEventInit = {}) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
    });
  const to = (id: string) => ({ pathname: "/admin/plantations/[id]", params: { id }, query });

  afterEach(() => {
    document.documentElement.removeAttribute("dir");
    document.querySelectorAll("[data-test-element]").forEach((element) => element.remove());
  });

  it.each([
    ["ArrowRight", "apres"],
    ["ArrowLeft", "avant"],
  ])("%s mène à %s", (key, id) => {
    show();
    press(key);
    expect(router.push).toHaveBeenCalledExactlyOnceWith(to(id));
  });

  it("de droite à gauche, la suivante est à gauche", () => {
    document.documentElement.dir = "rtl";
    show();
    press("ArrowLeft");
    expect(router.push).toHaveBeenCalledExactlyOnceWith(to("apres"));
  });

  it.each([
    ["une autre touche", "a", {}],
    ["avec Ctrl", "ArrowRight", { ctrlKey: true }],
    ["avec Alt", "ArrowRight", { altKey: true }],
    ["touche maintenue", "ArrowRight", { repeat: true }],
  ])("ne bouge pas : %s", (_name, key, init) => {
    show();
    press(key, document, init);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("ne bouge pas pendant qu'on écrit", () => {
    show();
    const field = document.body.appendChild(document.createElement("textarea"));
    field.dataset.testElement = "";
    press("ArrowRight", field);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("ne bouge pas quand une boîte de dialogue est ouverte", () => {
    show();
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    dialog.dataset.testElement = "";
    press("ArrowRight");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("ne bouge pas au bout de la liste", () => {
    renderWithIntl(<ReviewKeys previous={null} next={null} query={query} />);
    press("ArrowRight");
    press("ArrowLeft");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("adresse de la liste", () => {
  it.each([
    [{ statut: "pending" }, {}],
    [{ statut: "flagged", suite: "abc" }, { statut: "flagged" }],
    [{ statut: "pending", pays: "SN", arbre: 3, verifier: "1" }, { pays: "SN", arbre: "3", verifier: "1" }],
  ] as const)("%o donne %o", (search, query) => {
    expect(queueQuery(search)).toEqual(query);
  });
});
