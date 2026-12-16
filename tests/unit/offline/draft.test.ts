// Brouillon de l'assistant : ce qui est gardé, pour qui, et ce qui se passe quand le stockage flanche.
import { afterEach, describe, expect, it } from "vitest";

import { createDraftStore, type PlantationFormDraft } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";

const draft: PlantationFormDraft = {
  clientId: "6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b",
  step: 3,
  fields: {
    latitude: "12,9234",
    longitude: "-16,7432",
    locationSource: "gps",
    accuracy: 8,
    treeTypeId: 4,
    treeName: "Baobab",
    treeIsOther: false,
    otherTreeLabel: "",
    countryCode: "SN",
    countryName: "Sénégal",
    continentName: "Afrique",
    city: "Kafountine",
    plantedOn: "2026-12-15",
    message: "Pour mes enfants",
  },
};

const photoOf = (bytes: number, seed = 7): PreparedPhoto => ({
  blob: new Blob([Uint8Array.from({ length: bytes }, (_, index) => (index * seed) % 256)], { type: "image/webp" }),
  width: 1280,
  height: 960,
  originalBytes: 4_000_000,
  location: { latitude: 12.9234, longitude: -16.7432 },
});

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

afterEach(() => {
  window.sessionStorage.clear();
});

describe("brouillon", () => {
  it("il n'y en a pas au départ", () => {
    expect(createDraftStore("awa").load()).toBeNull();
  });

  it("rend les champs, l'étape et le même identifiant d'envoi après un rechargement", () => {
    createDraftStore("awa").save(draft);

    expect(createDraftStore("awa").load()).toEqual({ draft, photo: null });
  });

  it("rend la photo compressée, octet pour octet", async () => {
    // Plus d'une tranche d'encodage.
    const photo = photoOf(70_000);
    const store = createDraftStore("awa");
    store.save(draft);
    await store.savePhoto(photo);

    const restored = createDraftStore("awa").load();

    expect(restored?.photo).toMatchObject({ width: 1280, height: 960, originalBytes: 4_000_000, location: photo.location });
    expect(restored?.photo?.blob.type).toBe("image/webp");
    expect(await bytesOf(restored!.photo!.blob)).toEqual(await bytesOf(photo.blob));
  });

  it("chaque personne a le sien", () => {
    createDraftStore("awa").save(draft);

    expect(createDraftStore("ousmane").load()).toBeNull();
  });

  it("vit dans le stockage de session, sous la clé de l'application", async () => {
    const store = createDraftStore("awa");
    store.save(draft);
    await store.savePhoto(photoOf(10));

    expect(Object.keys(window.sessionStorage).sort()).toEqual(["ptm:plant:v1:awa", "ptm:plant:v1:awa:photo"]);
    expect(window.localStorage.length).toBe(0);
  });

  it("ne garde rien d'autre que les champs du formulaire", () => {
    createDraftStore("awa").save(draft);

    expect(JSON.parse(window.sessionStorage.getItem("ptm:plant:v1:awa")!)).toEqual(draft);
  });

  it("s'efface en entier", async () => {
    const store = createDraftStore("awa");
    store.save(draft);
    await store.savePhoto(photoOf(10));

    store.clear();

    expect(window.sessionStorage.length).toBe(0);
  });

  it("une photo encore en cours d'écriture ne revient pas après un effacement", async () => {
    const store = createDraftStore("awa");
    const writing = store.savePhoto(photoOf(10));

    store.clear();
    await writing;

    expect(window.sessionStorage.length).toBe(0);
  });

  it("de deux photos choisies à la suite, c'est la dernière qui reste", async () => {
    const store = createDraftStore("awa");
    store.save(draft);
    const second = photoOf(12, 3);

    await Promise.all([store.savePhoto(photoOf(90_000)), store.savePhoto(second)]);

    expect(await bytesOf(store.load()!.photo!.blob)).toEqual(await bytesOf(second.blob));
  });
});

describe("brouillon abîmé", () => {
  it.each([
    ["du texte qui n'est pas du JSON", "{"],
    ["une autre forme", JSON.stringify({ step: 1 })],
    ["un identifiant qui n'est pas un UUID", JSON.stringify({ ...draft, clientId: "1" })],
    ["une étape négative", JSON.stringify({ ...draft, step: -1 })],
    ["null", "null"],
  ])("%s : on repart de rien", (_name, stored) => {
    window.sessionStorage.setItem("ptm:plant:v1:awa", stored);

    expect(createDraftStore("awa").load()).toBeNull();
  });

  it.each([
    ["des octets illisibles", JSON.stringify({ data: "%%%", type: "image/webp", width: 1, height: 1, originalBytes: 1, location: null })],
    ["une autre forme", JSON.stringify({ data: 12 })],
  ])("photo avec %s : les champs restent, sans la photo", (_name, stored) => {
    window.sessionStorage.setItem("ptm:plant:v1:awa", JSON.stringify(draft));
    window.sessionStorage.setItem("ptm:plant:v1:awa:photo", stored);

    expect(createDraftStore("awa").load()).toEqual({ draft, photo: null });
  });
});

describe("stockage refusé", () => {
  const refuse = () => {
    throw new DOMException("refusé", "SecurityError");
  };

  it("navigateur qui interdit le stockage : rien ne lève", async () => {
    const store = createDraftStore("awa", refuse);

    expect(store.load()).toBeNull();
    store.save(draft);
    await store.savePhoto(photoOf(10));
    store.clear();
  });

  it("stockage plein : la photo ne tient pas, les champs restent", async () => {
    const values = new Map<string, string>();
    const full = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => void values.delete(key),
      setItem: (key: string, value: string) => {
        if (key.endsWith(":photo")) throw new DOMException("plein", "QuotaExceededError");
        values.set(key, value);
      },
    };
    const store = createDraftStore("awa", () => full);
    store.save(draft);

    await store.savePhoto(photoOf(10));

    expect(store.load()).toEqual({ draft, photo: null });
  });
});
