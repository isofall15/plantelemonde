// L'assistant « Planter un arbre » : chaque étape, sa validation, le retour sans perte, et l'envoi.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlantWizard } from "@/components/plantations/plant-wizard";
import { forgetReferenceLists } from "@/components/plantations/use-reference-list";
import { createDraftStore, type PlantationFields, type PlantationFormDraft } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";
import type { PlantationSubmission, SubmitResult } from "@/lib/offline/submitter";
import { emptyFields } from "@/lib/validations/plantation-form";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const preparePhoto = vi.hoisted(() => vi.fn());
const submit = vi.hoisted(() => vi.fn());
const currentPosition = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());

vi.mock("@/lib/offline/prepare-photo", () => ({ preparePhoto }));
vi.mock("@/lib/offline/submitter", () => ({ getPlantationSubmitter: () => ({ submit }) }));
vi.mock("@/lib/geolocation/browser-position", () => ({ currentPosition }));
vi.mock("@/i18n/navigation", () => ({
  getPathname: () => "/fr/planter",
  useRouter: () => ({ replace }),
  Link: ({ href, ...props }: { href: string | { pathname: string; query?: Record<string, string> } }) => {
    const target = typeof href === "string" ? href : `${href.pathname}?${new URLSearchParams(href.query).toString()}`;
    return <a href={target} {...props} />;
  },
}));

const t = messages.fr.plant;
/** Les requêtes par texte ramènent les espaces insécables de la page à des espaces ordinaires. */
const plain = (text: string) => text.replace(/\s+/g, " ");
const userId = "awa";
const planter = { name: "Awa Diatta", countryCode: null as string | null };

const photo: PreparedPhoto = {
  blob: new Blob([new Uint8Array(100_000)], { type: "image/webp" }),
  width: 1280,
  height: 960,
  originalBytes: 4 * 1024 * 1024,
  location: { latitude: 12.9234, longitude: -16.7432 },
};

const trees = [
  { id: 4, name: "Baobab" },
  { id: 7, name: "Néré" },
  { id: 99, name: "Autre", other: true },
];
const countries = {
  countries: [
    { code: "GM", continent: "AF", name: "Gambie" },
    { code: "SN", continent: "AF", name: "Sénégal" },
  ],
  continents: { AF: "Afrique" },
};

/** Ce que répondent les adresses de `/api/references/`. `null` : la requête échoue. */
let server: { trees: unknown; countries: unknown; located: string | null };
const requests: string[] = [];

function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  requests.push(url);
  if (url.startsWith("/api/references/country-at")) {
    return server.located === null
      ? Promise.reject(new TypeError("Failed to fetch"))
      : Promise.resolve(Response.json({ data: { code: server.located } }));
  }
  const data = url.startsWith("/api/references/tree-types") ? server.trees : server.countries;
  return data === null
    ? Promise.resolve(new Response("", { status: 503 }))
    : Promise.resolve(Response.json({ data }));
}

function installVoice() {
  const voice = { lang: "fr-FR", localService: true, default: true, voiceURI: "fr-local" };
  vi.stubGlobal(
    "speechSynthesis",
    Object.assign(new EventTarget(), { getVoices: () => [voice], speak: vi.fn(), cancel: vi.fn() }),
  );
}

const start = (profileCountry: string | null = null) =>
  renderWithIntl(<PlantWizard userId={userId} planter={{ ...planter, countryCode: profileCountry }} />);

const heading = (name: string) => screen.findByRole("heading", { level: 2, name });
// Événements directs : simuler la frappe et le pointeur rendrait ce fichier assez lourd pour
// faire dépasser leur délai aux tests qui tournent en parallèle.
const click = (element: Element) => {
  fireEvent.click(element);
};
const write = (element: Element, value: string) => {
  fireEvent.change(element, { target: { value } });
};
const press = async (name: string) => click(screen.getByRole("button", { name }));
const next = () => press(t.next);
const back = () => press(t.back);
const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!;

async function choosePhoto() {
  fireEvent.change(fileInput(), { target: { files: [new File(["pixels"], "arbre.jpg", { type: "image/jpeg" })] } });
}

function writePosition(latitude: string, longitude: string) {
  fireEvent.change(screen.getByLabelText(t.position.latitude), { target: { value: latitude } });
  fireEvent.change(screen.getByLabelText(t.position.longitude), { target: { value: longitude } });
}

/** Un brouillon complet, prêt à partir. */
const ready: PlantationFormDraft = {
  clientId: "6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b",
  step: 5,
  fields: {
    ...emptyFields(new Date()),
    latitude: "12,9234",
    longitude: "-16,7432",
    treeTypeId: 4,
    treeName: "Baobab",
    countryCode: "SN",
    countryName: "Sénégal",
    continentName: "Afrique",
    city: "Kafountine",
    message: "Pour mes enfants",
  },
};

const noPlace = { countryCode: "", countryName: "", continentName: "", city: "", message: "" };
const noTree = { ...noPlace, treeTypeId: null, treeName: "" };
const nothing = { ...noTree, latitude: "", longitude: "" };

/** Ouvre l'assistant sur une étape, comme après un rechargement : inutile de refaire le parcours. */
async function openAt(step: number, changes: Partial<PlantationFields> = {}, profileCountry: string | null = null) {
  const store = createDraftStore(userId);
  store.save({ ...ready, step, fields: { ...ready.fields, ...changes } });
  await store.savePhoto(photo);
  start(profileCountry);
}

const toPosition = () => openAt(1, nothing);
const toTree = () => openAt(2, noTree);
const toPlace = () => openAt(3, noPlace);
const toDetails = () => openAt(4, { message: "" });
const toSummary = () => openAt(5);

async function walkToSummary() {
  server.located = "SN";
  start();
  await choosePhoto();
  await screen.findByRole("img", { name: t.photo.alt });
  await next();
  writePosition("12,9234", "-16,7432");
  await next();
  click(await screen.findByRole("radio", { name: "Baobab" }));
  await next();
  await waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("SN"));
  fireEvent.change(screen.getByLabelText(t.place.city), { target: { value: "Kafountine" } });
  await next();
  fireEvent.change(await screen.findByLabelText(t.details.message), { target: { value: "Pour mes enfants" } });
  await next();
  await heading(t.summary.title);
}

const plant = () => press(t.summary.submit);
const sent = (call = 0) => submit.mock.calls[call]![0] as PlantationSubmission;
const failure = (reason: string, fields: string[] = []) => ({ status: "failed", reason, fields });

beforeEach(() => {
  server = { trees, countries, located: null };
  requests.length = 0;
  forgetReferenceLists();
  window.sessionStorage.clear();
  document.documentElement.lang = "fr";
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.stubGlobal("scrollTo", vi.fn());
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  preparePhoto.mockResolvedValue({ ok: true, photo });
  submit.mockResolvedValue({ status: "sent", id: "0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  document.documentElement.removeAttribute("lang");
});

describe("gabarit", () => {
  it("sur le serveur, ne rend qu'une place réservée : le brouillon est dans le navigateur", () => {
    const html = renderToString(<PlantWizard userId={userId} planter={planter} />);

    expect(html).toContain("aria-busy");
    expect(html).not.toContain(t.photo.title);
  });

  it("chaque étape a son titre, sa consigne, son bouton d'écoute et sa place dans le parcours", { timeout: 30_000 }, async () => {
    installVoice();
    server.located = "SN";
    start();

    const screens = [
      ["photo", choosePhoto],
      ["position", async () => writePosition("12,9234", "-16,7432")],
      ["tree", async () => click(await screen.findByRole("radio", { name: "Baobab" }))],
      ["place", () => waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("SN"))],
      ["details", async () => {}],
    ] as const;

    for (const [index, [id, fill]] of screens.entries()) {
      await heading(t[id].title);
      expect(screen.getByText(t[id].instruction)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: t.listen })).toBeInTheDocument();

      const steps = within(screen.getByRole("list", { name: t.steps.label })).getAllByRole("listitem");
      expect(steps).toHaveLength(6);
      expect(steps[index]).toHaveAttribute("aria-current", "step");
      expect(steps[index]).toHaveTextContent(t.steps[id]);
      expect(screen.getByText(new RegExp(`Étape ${index + 1} sur 6`))).toBeInTheDocument();

      await fill();
      if (id === "photo") await screen.findByRole("img", { name: t.photo.alt });
      await next();
    }

    await heading(t.summary.title);
    expect(screen.getByRole("button", { name: t.listen })).toBeInTheDocument();
    expect(screen.getByText(new RegExp("Étape 6 sur 6"))).toBeInTheDocument();
  });

  it("le titre de l'étape reçoit le focus quand elle s'ouvre, mais pas au chargement", async () => {
    start();
    expect(document.body).toHaveFocus();

    await choosePhoto();
    await screen.findByRole("img", { name: t.photo.alt });
    await next();

    expect(await heading(t.position.title)).toHaveFocus();
  });

  it("à la première étape, « Retour » ramène à l'accueil", () => {
    start();

    expect(screen.getByRole("link", { name: t.back })).toHaveAttribute("href", "/");
  });
});

describe("étape photo", () => {
  it("propose l'appareil photo et la galerie", async () => {
    const clicked: (string | null)[] = [];
    start();
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="file"]')) {
      input.addEventListener("click", () => clicked.push(input.getAttribute("capture")));
    }

    await press(t.photo.take);
    await press(t.photo.choose);

    expect(clicked).toEqual(["environment", null]);
  });

  it("sans photo, « Suivant » explique ce qui manque", async () => {
    start();

    await next();

    expect(screen.getByText(t.errors.photoRequired)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: t.photo.title })).toBeInTheDocument();
  });

  it("montre la photo, et son poids avant et après compression", async () => {
    start();

    await choosePhoto();

    expect(await screen.findByRole("img", { name: t.photo.alt })).toHaveAttribute("src", "blob:test");
    expect(screen.getByText(/Avant\s:\s4\s?Mo\. Après\s:\s98\s?ko\./)).toBeInTheDocument();
  });

  it("pendant la préparation, le dit et bloque les boutons", async () => {
    let finish!: (value: unknown) => void;
    preparePhoto.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    start();

    await choosePhoto();

    expect(screen.getByRole("status")).toHaveTextContent(t.photo.preparing);
    expect(screen.getByRole("button", { name: t.next })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.photo.take })).toBeDisabled();

    await act(async () => finish({ ok: true, photo }));
    expect(screen.getByRole("button", { name: t.next })).toBeEnabled();
  });

  it.each([
    ["tooHeavy", t.errors.photoTooHeavy],
    ["unreadable", t.errors.photoUnreadable],
  ])("photo refusée (%s) : « %s »", async (reason, message) => {
    preparePhoto.mockResolvedValue({ ok: false, reason });
    start();

    await choosePhoto();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: t.photo.alt })).not.toBeInTheDocument();
  });

  it("un choix annulé ne change rien", () => {
    start();

    fireEvent.change(fileInput(), { target: { files: [] } });

    expect(preparePhoto).not.toHaveBeenCalled();
  });
});

describe("étape position", () => {
  it("explique la demande d'autorisation avant de la faire", async () => {
    await toPosition();

    expect(screen.getByText(plain(t.position.permission))).toBeInTheDocument();
    expect(currentPosition).not.toHaveBeenCalled();
  });

  it("remplit les deux champs avec la position du téléphone, et affiche sa précision", async () => {
    currentPosition.mockResolvedValue({ ok: true, latitude: 12.923456, longitude: -16.743219, accuracy: 8 });
    await toPosition();

    await press(t.position.use);

    expect(await screen.findByText(t.position.found)).toBeInTheDocument();
    expect(screen.getByText(/Précise à 8 m environ/)).toBeInTheDocument();
    expect(screen.getByLabelText(t.position.latitude)).toHaveValue("12,923456");
    expect(screen.getByLabelText(t.position.longitude)).toHaveValue("-16,743219");
  });

  it("une position corrigée à la main n'est plus celle du GPS", async () => {
    currentPosition.mockResolvedValue({ ok: true, latitude: 12.923456, longitude: -16.743219, accuracy: 8 });
    await toPosition();
    await press(t.position.use);
    await screen.findByText(t.position.found);

    write(screen.getByLabelText(t.position.latitude), "12,9234567");

    expect(screen.queryByText(t.position.found)).not.toBeInTheDocument();
  });

  it.each(["denied", "timeout", "unavailable"] as const)("%s : explique, et ouvre la saisie à la main", async (reason) => {
    currentPosition.mockResolvedValue({ ok: false, reason });
    await toPosition();
    expect(document.querySelector("details")).not.toHaveAttribute("open");

    await press(t.position.use);

    expect(await screen.findByText(t.position[reason])).toBeInTheDocument();
    expect(screen.getByText(t.position[`${reason}Help`])).toBeInTheDocument();
    expect(document.querySelector("details")).toHaveAttribute("open");
  });

  it("sans position, « Suivant » dit les deux façons d'en donner une", async () => {
    await toPosition();

    await next();

    expect(await screen.findByText(plain(t.errors.positionRequired))).toBeInTheDocument();
    expect(document.querySelector("details")).toHaveAttribute("open");
  });

  it.each([
    ["123", "-16,7", [t.errors.latitude]],
    ["12,9", "200", [t.errors.longitude]],
    ["nord", "ouest", [t.errors.latitude, t.errors.longitude]],
  ])("« %s » et « %s » sont refusés", async (latitude, longitude, expected) => {
    await toPosition();
    writePosition(latitude, longitude);

    await next();

    for (const message of expected) expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: t.position.title })).toBeInTheDocument();
  });

  it("l'erreur disparaît dès qu'on retouche le champ", async () => {
    await toPosition();
    writePosition("123", "-16,7");
    await next();
    await screen.findByText(t.errors.latitude);

    writePosition("12", "-16,7");

    expect(screen.queryByText(t.errors.latitude)).not.toBeInTheDocument();
  });
});

describe("étape arbre", () => {
  it("demande la liste à l'ouverture de l'étape seulement, dans la langue de la page", async () => {
    await toPosition();
    expect(requests).toEqual([]);

    writePosition("12,9234", "-16,7432");
    await next();

    await screen.findByRole("radio", { name: "Baobab" });
    expect(requests).toEqual(["/api/references/tree-types?locale=fr"]);
  });

  it("sans choix, « Suivant » le demande", async () => {
    await toTree();
    await screen.findByRole("radio", { name: "Baobab" });

    await next();

    expect(screen.getByText(t.errors.treeRequired)).toBeInTheDocument();
  });

  it("la recherche ignore les accents et garde « Autre »", async () => {
    await toTree();
    await screen.findByRole("radio", { name: "Baobab" });

    write(screen.getByLabelText(t.tree.search), "nere");

    expect(screen.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Néré", "Autre"]);
  });

  it("quand rien ne correspond, renvoie vers « Autre »", async () => {
    await toTree();
    await screen.findByRole("radio", { name: "Baobab" });

    write(screen.getByLabelText(t.tree.search), "zzz");

    expect(screen.getByText(plain(t.tree.none))).toBeInTheDocument();
  });

  it("« Autre » demande le nom de l'arbre", async () => {
    await toTree();
    click(await screen.findByRole("radio", { name: "Autre" }));

    await next();
    expect(await screen.findByText(t.errors.otherTreeRequired)).toBeInTheDocument();

    write(screen.getByLabelText(t.tree.otherLabel), "Ditakh");
    await next();
    expect(await heading(t.place.title)).toBeInTheDocument();
  });

  it("si la liste ne se charge pas, l'arbre s'écrit à la main", async () => {
    server.trees = null;
    await toTree();
    expect(await screen.findByText(t.lists.failed)).toBeInTheDocument();

    write(screen.getByLabelText(t.tree.otherLabel), "Ditakh");
    await next();

    expect(await heading(t.place.title)).toBeInTheDocument();
  });

  it("« Réessayer » redemande la liste", async () => {
    server.trees = null;
    await toTree();
    await screen.findByText(t.lists.failed);

    server.trees = trees;
    await press(t.lists.retry);

    expect(await screen.findByRole("radio", { name: "Baobab" })).toBeInTheDocument();
  });

  it("une liste déjà chargée n'est pas redemandée en revenant sur l'étape", async () => {
    await toTree();
    await screen.findByRole("radio", { name: "Baobab" });

    await back();
    await heading(t.position.title);
    await next();

    await screen.findByRole("radio", { name: "Baobab" });
    expect(requests.filter((url) => url.includes("tree-types"))).toHaveLength(1);
  });
});

describe("étape lieu", () => {
  it("propose le pays où se trouve la position, avec son continent", async () => {
    server.located = "SN";
    await toPlace();

    await waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("SN"));
    expect(screen.getByText(/Continent\s:\sAfrique/)).toBeInTheDocument();
  });

  it("à défaut, propose le pays du profil", async () => {
    await openAt(3, noPlace, "GM");

    await waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("GM"));
  });

  it("sans position reconnue ni profil, demande de choisir", async () => {
    await toPlace();
    await screen.findByLabelText(t.place.country);

    await next();

    expect(await screen.findByText(t.errors.countryRequired)).toBeInTheDocument();
  });

  it("le choix de la personne l'emporte et n'est pas écrasé au retour", async () => {
    server.located = "SN";
    await toPlace();
    await waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("SN"));

    write(screen.getByLabelText(t.place.country), "GM");
    await back();
    await heading(t.tree.title);
    await next();

    expect(await screen.findByLabelText(t.place.country)).toHaveValue("GM");
  });

  it("revenir à « Choisir un pays » vide aussi le continent", async () => {
    server.located = "SN";
    await toPlace();
    await waitFor(() => expect(screen.getByLabelText(t.place.country)).toHaveValue("SN"));
    server.located = null;

    write(screen.getByLabelText(t.place.country), "");

    expect(screen.queryByText(/Continent/)).not.toBeInTheDocument();
  });

  it("si la liste ne se charge pas, le dit et propose de réessayer", async () => {
    server.countries = null;
    await toPlace();
    expect(await screen.findByText(t.lists.failed)).toBeInTheDocument();

    server.countries = countries;
    await press(t.lists.retry);

    expect(await screen.findByLabelText(t.place.country)).toBeInTheDocument();
  });
});

describe("étape date et message", () => {
  it("propose la date du jour", async () => {
    await toDetails();

    expect(screen.getByLabelText(t.details.date)).toHaveValue(emptyFields(new Date()).plantedOn);
  });

  it("compte les caractères du message", async () => {
    await toDetails();
    expect(screen.getByText(/^0\s\/\s500$/)).toBeInTheDocument();

    write(screen.getByLabelText(t.details.message), "Merci 🌳");

    expect(screen.getByText(/^7\s\/\s500$/)).toBeInTheDocument();
  });

  it("refuse une date à venir", async () => {
    await toDetails();

    fireEvent.change(screen.getByLabelText(t.details.date), { target: { value: "2999-01-01" } });
    await next();

    expect(await screen.findByText(t.errors.dateInFuture)).toBeInTheDocument();
  });

  it("refuse un message de plus de 500 caractères", async () => {
    await toDetails();

    fireEvent.change(screen.getByLabelText(t.details.message), { target: { value: "a".repeat(501) } });
    await next();

    expect(await screen.findByText(t.errors.tooLong)).toBeInTheDocument();
  });
});

describe("retour", () => {
  it("revenir jusqu'à la photo ne fait rien perdre", { timeout: 30_000 }, async () => {
    await walkToSummary();

    await back();
    expect(await screen.findByLabelText(t.details.message)).toHaveValue("Pour mes enfants");
    await back();
    expect(await screen.findByLabelText(t.place.city)).toHaveValue("Kafountine");
    expect(screen.getByLabelText(t.place.country)).toHaveValue("SN");
    await back();
    expect(await screen.findByRole("radio", { name: "Baobab" })).toBeChecked();
    await back();
    expect(await screen.findByLabelText(t.position.latitude)).toHaveValue("12,9234");
    expect(screen.getByLabelText(t.position.longitude)).toHaveValue("-16,7432");
    await back();
    expect(await screen.findByRole("img", { name: t.photo.alt })).toBeInTheDocument();
  });
});

describe("récapitulatif", () => {
  it("montre tout ce qui va partir, avec le nom du planteur", async () => {
    await toSummary();

    const list = screen.getByRole("list", { name: "" });
    for (const value of ["12,9234", "Baobab", "Kafountine", "Sénégal", "Afrique", "Pour mes enfants", "Awa Diatta"]) {
      expect(list).toHaveTextContent(value);
    }
  });

  it("le nom du planteur ne se modifie pas", async () => {
    await toSummary();

    const row = screen.getByText("Awa Diatta").closest("li")!;
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
    expect(within(row).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it.each([
    [t.summary.photo, t.photo.title],
    [t.summary.position, t.position.title],
    [t.summary.tree, t.tree.title],
    [t.summary.place, t.place.title],
    [t.summary.date, t.details.title],
    [t.summary.message, t.details.title],
  ])("le crayon « %s » rouvre « %s »", async (item, title) => {
    await toSummary();

    await press(t.summary.edit.replace("{item}", item));

    expect(await heading(title)).toBeInTheDocument();
  });
});

describe("envoi", () => {
  it("passe par le PlantationSubmitter, avec la photo, l'identifiant et les champs", async () => {
    await toSummary();

    await plant();

    expect(submit).toHaveBeenCalledOnce();
    expect(sent()).toEqual({
      clientId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
      photo: photo.blob,
      data: {
        tree_type_id: 4,
        country_code: "SN",
        city: "Kafountine",
        latitude: 12.9234,
        longitude: -16.7432,
        location_source: "manual",
        accuracy_m: null,
        planted_on: emptyFields(new Date()).plantedOn,
        message: "Pour mes enfants",
        photo_location: photo.location,
      },
    });
    // Jamais directement à l'API.
    expect(requests.filter((url) => url.startsWith("/api/plantations"))).toEqual([]);
  });

  it("confirme, avec le numéro de la plantation et les deux suites possibles", async () => {
    installVoice();
    await toSummary();

    await plant();

    expect(await heading(t.done.title)).toBeInTheDocument();
    expect(screen.getByText(t.done.pending)).toBeInTheDocument();
    expect(screen.getByText(t.done.counted)).toBeInTheDocument();
    expect(screen.getByTestId("plantation-id")).toHaveTextContent("0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33");
    expect(screen.getByRole("button", { name: t.done.again })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.done.list })).toHaveAttribute("href", "/fr/dashboard");
    expect(screen.getByRole("button", { name: t.listen })).toBeInTheDocument();
  });

  it("une déclaration gardée pour plus tard est annoncée comme telle", async () => {
    submit.mockResolvedValue({ status: "queued" });
    await toSummary();

    await plant();

    expect(await heading(t.done.queuedTitle)).toBeInTheDocument();
    expect(screen.getByText(t.done.queued)).toBeInTheDocument();
    expect(screen.queryByTestId("plantation-id")).not.toBeInTheDocument();
  });

  it("le bouton est désactivé pendant l'envoi, et un second appui ne part pas", async () => {
    let finish!: (result: SubmitResult) => void;
    submit.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await toSummary();
    const button = screen.getByRole("button", { name: t.summary.submit });

    act(() => {
      button.click();
      button.click();
    });

    expect(submit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: new RegExp(t.summary.submit) })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.back })).toBeDisabled();

    await act(async () => finish({ status: "sent", id: "un" }));
    expect(submit).toHaveBeenCalledOnce();
  });

  it("« Planter un autre arbre » repart de zéro, avec un nouvel identifiant d'envoi", async () => {
    await toSummary();
    await plant();
    await heading(t.done.title);
    const first = sent().clientId;

    await press(t.done.again);

    expect(await heading(t.photo.title)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: t.photo.alt })).not.toBeInTheDocument();
    const stored = createDraftStore(userId).load();
    expect(stored?.draft.clientId).not.toBe(first);
    expect(stored?.draft.fields).toEqual(emptyFields(new Date()));
  });
});

describe("envoi qui échoue", () => {
  it("réseau coupé : message clair, saisie intacte, et le second essai garde le même identifiant", async () => {
    submit.mockResolvedValueOnce(failure("network"));
    await toSummary();

    await plant();

    expect(await screen.findByText(t.failure.network)).toBeInTheDocument();
    expect(screen.getByText(plain(t.failure.networkHelp))).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "" })).toHaveTextContent("Pour mes enfants");
    expect(createDraftStore(userId).load()?.draft.fields.city).toBe("Kafountine");

    await plant();

    expect(await heading(t.done.title)).toBeInTheDocument();
    expect(sent(1).clientId).toBe(sent(0).clientId);
    expect(sent(1).data).toEqual(sent(0).data);
  });

  it.each([
    ["unavailable", t.failure.unavailable],
    ["suspended", t.failure.suspended],
    ["rateLimited", t.failure.rateLimited],
  ])("%s : « %s »", async (reason, message) => {
    submit.mockResolvedValue(failure(reason));
    await toSummary();

    await plant();

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("la limite du jour est dite en nombre d'arbres", async () => {
    submit.mockResolvedValue(failure("rateLimited"));
    await toSummary();

    await plant();

    expect(await screen.findByText(/50 arbres par jour/)).toBeInTheDocument();
  });

  it("session expirée : un lien vers la connexion, qui ramènera ici", async () => {
    submit.mockResolvedValue(failure("unauthenticated"));
    await toSummary();

    await plant();

    expect(await screen.findByRole("link", { name: t.failure.logIn })).toHaveAttribute(
      "href",
      "/connexion?next=%2Ffr%2Fplanter",
    );
  });

  it("photo refusée : un bouton ramène à la photo", async () => {
    submit.mockResolvedValue(failure("photo"));
    await toSummary();

    await plant();
    click(await screen.findByRole("button", { name: t.failure.changePhoto }));

    expect(await heading(t.photo.title)).toBeInTheDocument();
  });

  it.each([
    [["body.city"], t.place.title],
    [["body.latitude"], t.position.title],
    [["body.planted_on"], t.details.title],
  ])("champ refusé %j : « Corriger » rouvre « %s »", async (fields, title) => {
    submit.mockResolvedValue(failure("invalid", fields));
    await toSummary();

    await plant();
    click(await screen.findByRole("button", { name: t.failure.fix }));

    expect(await heading(title)).toBeInTheDocument();
  });

  it("le message d'échec ne suit pas la personne sur une autre étape", async () => {
    submit.mockResolvedValue(failure("network"));
    await toSummary();
    await plant();
    await screen.findByText(t.failure.network);

    await back();
    await heading(t.details.title);
    await next();

    await heading(t.summary.title);
    expect(screen.queryByText(t.failure.network)).not.toBeInTheDocument();
  });
});

describe("brouillon", () => {
  const draft = ready;

  it("après un rechargement, reprend à la même étape avec le même identifiant d'envoi", async () => {
    const store = createDraftStore(userId);
    store.save(draft);
    await store.savePhoto(photo);

    start();

    expect(screen.getByRole("heading", { level: 2, name: t.summary.title })).toBeInTheDocument();
    await plant();
    expect(sent().clientId).toBe(draft.clientId);
  });

  it("sans sa photo, reprend à la photo en gardant le reste", async () => {
    createDraftStore(userId).save(draft);

    start();
    expect(screen.getByRole("heading", { level: 2, name: t.photo.title })).toBeInTheDocument();

    await choosePhoto();
    await screen.findByRole("img", { name: t.photo.alt });
    await next();
    expect(await screen.findByLabelText(t.position.latitude)).toHaveValue("12,9234");
  });

  it("une étape hors du parcours est ramenée au récapitulatif", async () => {
    const store = createDraftStore(userId);
    store.save({ ...draft, step: 40 });
    await store.savePhoto(photo);

    start();

    expect(screen.getByRole("heading", { level: 2, name: t.summary.title })).toBeInTheDocument();
  });

  it("un brouillon incomplet ne part pas : « Planter » rouvre l'étape à compléter", async () => {
    const store = createDraftStore(userId);
    store.save({ ...draft, fields: { ...draft.fields, treeTypeId: null } });
    await store.savePhoto(photo);
    start();

    await plant();

    expect(submit).not.toHaveBeenCalled();
    expect(await heading(t.tree.title)).toBeInTheDocument();
    expect(await screen.findByText(t.errors.treeRequired)).toBeInTheDocument();
  });

  it("l'identifiant d'envoi est tiré dès l'entrée dans l'assistant", () => {
    start();

    expect(createDraftStore(userId).load()?.draft.clientId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("après un envoi réussi, il ne reste rien", async () => {
    const store = createDraftStore(userId);
    store.save(draft);
    await store.savePhoto(photo);
    start();

    await plant();

    await heading(t.done.title);
    expect(createDraftStore(userId).load()).toBeNull();
  });
});
