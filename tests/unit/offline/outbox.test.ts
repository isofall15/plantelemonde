// @vitest-environment node
// La base du téléphone et la file d'envoi : schéma, migrations, ajout, ordre et suppression.
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import { MAX_OFFLINE_DRAFTS } from "@/constants/offline";
import { deleteDatabase, migrations, openDatabase, withStore, type Migration } from "@/lib/offline/db";
import { readIdentity, rememberIdentity } from "@/lib/offline/identity";
import { createOutbox } from "@/lib/offline/outbox";
import type { PlantationSubmission } from "@/lib/offline/submitter";

let factory: IDBFactory;

beforeEach(() => {
  factory = new IDBFactory();
});

const draft = (clientId: string, pixels = "pixels"): PlantationSubmission => ({
  clientId,
  photo: new Blob([pixels], { type: "image/webp" }),
  data: {
    country_code: "SN",
    latitude: 12.9,
    longitude: -16.7,
    location_source: "gps",
    planted_on: "2026-12-15",
  },
});

describe("base locale", () => {
  it("crée les files et la personne connue, sans rien d'autre", async () => {
    const database = await openDatabase({ factory });

    expect([...database.objectStoreNames]).toEqual(["identity", "messages", "outbox"]);
    expect(database.version).toBe(migrations.length);
    database.close();
  });

  it("une nouvelle version ajoute ce qui manque sans perdre les arbres gardés", async () => {
    await createOutbox({ factory }).add("awa", draft("a"));
    const next: Migration = (database) => void database.createObjectStore("plus");

    const database = await openDatabase({ factory, steps: [...migrations, next] });

    expect([...database.objectStoreNames]).toEqual(["identity", "messages", "outbox", "plus"]);
    database.close();
    const kept = await withStore("outbox", "readonly", (store) => store.count(), {
      factory,
      steps: [...migrations, next],
    });
    expect(kept).toBe(1);
  });

  it("efface tout à la demande", async () => {
    await createOutbox({ factory }).add("awa", draft("a"));

    await deleteDatabase({ factory });

    expect(await createOutbox({ factory }).all()).toEqual([]);
  });

  it("s'efface même pendant qu'une autre page l'a ouverte", async () => {
    const database = await openDatabase({ factory });

    await expect(deleteDatabase({ factory })).resolves.toBeUndefined();
    database.close();
  });

  it("garde la dernière personne connue, sans adresse ni jeton", async () => {
    expect(await readIdentity({ factory })).toBeNull();

    await rememberIdentity("awa", { name: "Awa Diop", countryCode: "SN" }, { factory }, 1);
    await rememberIdentity("moussa", { name: "Moussa", countryCode: null }, { factory }, 2);

    expect(await readIdentity({ factory })).toEqual({
      userId: "moussa",
      planter: { name: "Moussa", countryCode: null },
      savedAt: 2,
    });
  });
});

describe("file d'envoi", () => {
  it("garde la déclaration et les octets de la photo, en attente", async () => {
    const outbox = createOutbox({ factory });

    expect(await outbox.add("awa", draft("a"), 1000)).toBe("added");

    const [item] = await outbox.all();
    expect(item).toMatchObject({
      clientId: "a",
      userId: "awa",
      status: "pending",
      attempts: 0,
      createdAt: 1000,
      nextAttemptAt: 1000,
      reason: null,
      data: draft("a").data,
    });
    expect(item!.photo.type).toBe("image/webp");
    expect(new TextDecoder().decode(item!.photo.bytes)).toBe("pixels");
  });

  it("rend les arbres dans l'ordre où ils ont été déclarés, pas dans celui des identifiants", async () => {
    const outbox = createOutbox({ factory });
    await outbox.add("awa", draft("z"), 1);
    await outbox.add("awa", draft("a"), 2);

    expect((await outbox.all()).map((item) => item.clientId)).toEqual(["z", "a"]);
  });

  it("le même identifiant d'envoi ne fait qu'un arbre, à sa place d'origine", async () => {
    const outbox = createOutbox({ factory });
    await outbox.add("awa", draft("a"), 1);

    await outbox.add("awa", draft("a", "autre"), 5);

    const items = await outbox.all();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ createdAt: 1, updatedAt: 5 });
    expect(new TextDecoder().decode(items[0]!.photo.bytes)).toBe("autre");
  });

  it("ne montre à chacun que ses arbres", async () => {
    const outbox = createOutbox({ factory });
    await outbox.add("awa", draft("a"), 1);
    await outbox.add("moussa", draft("b"), 2);

    expect((await outbox.list("moussa")).map((item) => item.clientId)).toEqual(["b"]);
  });

  it("supprime un arbre et un seul", async () => {
    const outbox = createOutbox({ factory });
    await outbox.add("awa", draft("a"), 1);
    await outbox.add("awa", draft("b"), 2);

    await outbox.remove("a");

    expect((await outbox.all()).map((item) => item.clientId)).toEqual(["b"]);
  });

  it("limite le nombre d'arbres gardés, sans refuser la mise à jour d'un arbre déjà là", async () => {
    const outbox = createOutbox({ factory });
    for (let index = 0; index < MAX_OFFLINE_DRAFTS; index += 1) await outbox.add("awa", draft(`t${index}`), index);

    expect(await outbox.add("awa", draft("de-trop"))).toBe("full");
    expect(await outbox.add("awa", draft("t0"))).toBe("added");
    expect(await outbox.all()).toHaveLength(MAX_OFFLINE_DRAFTS);
  });

  it("« Réessayer » repart de zéro tout de suite", async () => {
    const outbox = createOutbox({ factory });
    await outbox.add("awa", draft("a"), 1);
    const [item] = await outbox.all();
    await outbox.put({ ...item!, status: "abandoned", attempts: 8, reason: "network" });

    await outbox.retry("a", 99);

    expect(await outbox.get("a")).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: 99, reason: null });
  });

  it("« Réessayer » un arbre déjà parti ne fait rien", async () => {
    const outbox = createOutbox({ factory });

    await outbox.retry("parti");

    expect(await outbox.all()).toEqual([]);
  });
});
