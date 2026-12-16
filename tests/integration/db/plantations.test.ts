import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  daysFromToday,
  declaration,
  expectPermissionDenied,
  insertPlantation,
  sql,
  treeTypeId,
  type Actor,
} from "./helpers/db";

let alice: Actor;
let bob: Actor;
let moderator: Actor;

beforeAll(async () => {
  [alice, bob, moderator] = await Promise.all([
    createActor(),
    createActor(),
    createActor(["moderator"]),
  ]);
});

beforeEach(async () => {
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [
    [alice.id, bob.id, moderator.id],
  ]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

const read = async (id: string) =>
  (
    await sql<{
      status: string;
      message: string | null;
      approved_at: Date | null;
      approved_by: string | null;
      correction_requested_at: Date | null;
      moderation_note: string | null;
      continent_code: string;
      public_latitude: number;
      public_longitude: number;
      exact_latitude: number;
      exact_longitude: number;
    }>(
      `select *,
              extensions.st_y(public_location::extensions.geometry) as public_latitude,
              extensions.st_x(public_location::extensions.geometry) as public_longitude,
              extensions.st_y(location::extensions.geometry) as exact_latitude,
              extensions.st_x(location::extensions.geometry) as exact_longitude
         from public.plantations where id = $1`,
      [id],
    )
  )[0]!;

describe("déclaration", () => {
  it("naît en attente, avec le continent déduit et une position publique arrondie", async () => {
    const { data, error } = await alice.client
      .from("plantations")
      .insert(await declaration(alice.id))
      .select("id")
      .single();
    expect(error).toBeNull();

    const row = await read(data!.id);
    expect(row.status).toBe("pending");
    expect(row.continent_code).toBe("AF");
    expect(row.approved_at).toBeNull();
    expect(row.approved_by).toBeNull();
    expect(row.exact_latitude).toBeCloseTo(12.923456, 6);
    expect(row.exact_longitude).toBeCloseTo(-16.743219, 6);
    expect(row.public_latitude).toBeCloseTo(12.92, 9);
    expect(row.public_longitude).toBeCloseTo(-16.74, 9);
  });

  it("prend le user_id de la session quand il n'est pas envoyé", async () => {
    const { data, error } = await alice.client
      .from("plantations")
      .insert({ ...(await declaration(alice.id)), user_id: undefined })
      .select("user_id")
      .single();
    expect(error).toBeNull();
    expect(data?.user_id).toBe(alice.id);
  });

  it("est refusée avec le user_id d'un autre", async () => {
    const { error } = await alice.client.from("plantations").insert(await declaration(bob.id));
    expectPermissionDenied(error);
    expect(await sql("select 1 from public.plantations where user_id = $1", [bob.id])).toEqual([]);
  });

  it.each([
    ["status", { status: "approved" }],
    ["approved_at", { approved_at: new Date().toISOString() }],
    ["continent_code", { continent_code: "EU" }],
    ["public_location", { public_location: "SRID=4326;POINT(0 0)" }],
    ["declared_at", { declared_at: "2000-01-01T00:00:00Z" }],
    ["moderation_note", { moderation_note: "déjà vérifiée" }],
  ])("est refusée quand le client fournit %s", async (_column, extra) => {
    const { error } = await alice.client
      .from("plantations")
      .insert({ ...(await declaration(alice.id)), ...extra } as never);
    expectPermissionDenied(error);
  });

  it("est refusée pour un compte suspendu", async () => {
    const suspended = await createActor();
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);
    const { error } = await suspended.client
      .from("plantations")
      .insert(await declaration(suspended.id));
    expectPermissionDenied(error);
  });
});

describe("contraintes", () => {
  const insert = async (changes: Record<string, unknown>) =>
    alice.client.from("plantations").insert({ ...(await declaration(alice.id)), ...changes });

  it.each([
    ["latitude au-dessus de 90", { latitude: 90.01 }],
    ["latitude en dessous de -90", { latitude: -90.01 }],
    ["longitude au-dessus de 180", { longitude: 180.01 }],
    ["longitude en dessous de -180", { longitude: -180.01 }],
    ["date de plantation future", { planted_on: daysFromToday(2) }],
    ["date de plantation de plus de 365 jours", { planted_on: daysFromToday(-367) }],
    ["message de 501 caractères", { message: "a".repeat(501) }],
    ["précision négative", { accuracy_m: -1 }],
    ["ville vide", { city: "" }],
  ])("refuse : %s", async (_label, changes) => {
    const { error } = await insert(changes);
    expect(error?.code).toBe("23514");
  });

  it.each([
    ["latitude 90", { latitude: 90 }],
    ["latitude -90", { latitude: -90 }],
    ["longitude 180", { longitude: 180 }],
    ["longitude -180", { longitude: -180 }],
    ["plantation aujourd'hui", { planted_on: daysFromToday(0) }],
    ["plantation il y a 364 jours", { planted_on: daysFromToday(-364) }],
    ["message de 500 caractères", { message: "a".repeat(500) }],
  ])("accepte : %s", async (_label, changes) => {
    const { error } = await insert(changes);
    expect(error).toBeNull();
  });

  it("refuse un pays inconnu", async () => {
    const { error } = await insert({ country_code: "XX" });
    expect(error).not.toBeNull();
  });

  it("refuse le type « Autre » sans libellé", async () => {
    const { error } = await insert({ tree_type_id: await treeTypeId("other") });
    expect(error?.code).toBe("23514");
  });

  it("garde le libellé du type « Autre »", async () => {
    const { data, error } = await alice.client
      .from("plantations")
      .insert({
        ...(await declaration(alice.id)),
        tree_type_id: await treeTypeId("other"),
        other_tree_label: "Ditax",
      })
      .select("other_tree_label")
      .single();
    expect(error).toBeNull();
    expect(data?.other_tree_label).toBe("Ditax");
  });

  it("efface un libellé « Autre » envoyé avec un type connu", async () => {
    const { data, error } = await alice.client
      .from("plantations")
      .insert({ ...(await declaration(alice.id)), other_tree_label: "Ditax" })
      .select("other_tree_label")
      .single();
    expect(error).toBeNull();
    expect(data?.other_tree_label).toBeNull();
  });

  it("reste modérable longtemps après la plantation : la fenêtre part de la déclaration", async () => {
    const id = await insertPlantation(alice.id);
    await sql(
      `update public.plantations
          set declared_at = now() - interval '500 days', planted_on = current_date - 700
        where id = $1`,
      [id],
    );
    const { error } = await moderator.client
      .from("plantations")
      .update({ status: "approved" })
      .eq("id", id);
    expect(error).toBeNull();
    expect((await read(id)).status).toBe("approved");
  });
});

describe("idempotence par (user_id, client_id)", () => {
  const countFor = async (clientId: string) =>
    (await sql("select 1 from public.plantations where client_id = $1", [clientId])).length;

  it("une deuxième insertion ne crée pas de deuxième ligne", async () => {
    const values = await declaration(alice.id);
    expect((await alice.client.from("plantations").insert(values)).error).toBeNull();
    expect((await alice.client.from("plantations").insert(values)).error?.code).toBe("23505");
    expect(await countFor(values.client_id)).toBe(1);
  });

  it("cinq envois simultanés ne créent qu'une ligne", async () => {
    const values = await declaration(alice.id);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => alice.client.from("plantations").insert(values)),
    );
    expect(results.filter((result) => result.error === null)).toHaveLength(1);
    expect(await countFor(values.client_id)).toBe(1);
  });

  it("deux personnes peuvent avoir le même client_id", async () => {
    const clientId = randomUUID();
    const first = { ...(await declaration(alice.id)), client_id: clientId };
    const second = { ...(await declaration(bob.id)), client_id: clientId };
    expect((await alice.client.from("plantations").insert(first)).error).toBeNull();
    expect((await bob.client.from("plantations").insert(second)).error).toBeNull();
    expect(await countFor(clientId)).toBe(2);
  });
});

describe("colonnes protégées, côté propriétaire", () => {
  it.each([
    ["status", { status: "approved" }],
    ["moderation_note", { moderation_note: "rien à signaler" }],
    ["correction_requested_at", { correction_requested_at: new Date().toISOString() }],
    ["approved_at", { approved_at: new Date().toISOString() }],
    ["approved_by", { approved_by: randomUUID() }],
    ["user_id", { user_id: randomUUID() }],
    ["continent_code", { continent_code: "EU" }],
    ["public_location", { public_location: "SRID=4326;POINT(0 0)" }],
  ])("ne peut pas modifier %s", async (_column, changes) => {
    const id = await insertPlantation(alice.id);
    const before = await read(id);
    const { error } = await alice.client
      .from("plantations")
      .update(changes as never)
      .eq("id", id);
    expectPermissionDenied(error);
    expect(await read(id)).toEqual(before);
  });

  it("changer de pays recalcule le continent", async () => {
    const id = await insertPlantation(alice.id);
    const { error } = await alice.client
      .from("plantations")
      .update({ country_code: "FR" })
      .eq("id", id);
    expect(error).toBeNull();
    expect((await read(id)).continent_code).toBe("EU");
  });

  it("déplacer le point recalcule la position publique", async () => {
    const id = await insertPlantation(alice.id);
    await alice.client
      .from("plantations")
      .update({ latitude: 14.716677, longitude: -17.467686 })
      .eq("id", id);
    const row = await read(id);
    expect(row.public_latitude).toBeCloseTo(14.72, 9);
    expect(row.public_longitude).toBeCloseTo(-17.47, 9);
  });
});

describe("modération et correction", () => {
  it("l'approbation date et signe la décision", async () => {
    const id = await insertPlantation(alice.id);
    const { error } = await moderator.client
      .from("plantations")
      .update({ status: "approved" })
      .eq("id", id);
    expect(error).toBeNull();
    const row = await read(id);
    expect(row.approved_at).toBeInstanceOf(Date);
    expect(row.approved_by).toBe(moderator.id);
  });

  it("quitter l'état approuvé efface la date et la signature", async () => {
    const id = await insertPlantation(alice.id);
    await moderator.client.from("plantations").update({ status: "approved" }).eq("id", id);
    await moderator.client.from("plantations").update({ status: "flagged" }).eq("id", id);
    const row = await read(id);
    expect(row.status).toBe("flagged");
    expect(row.approved_at).toBeNull();
    expect(row.approved_by).toBeNull();
  });

  it.each([
    ["le message", { message: "réécrit par la modération" }],
    ["la position", { latitude: 1 }],
    ["la date de plantation", { planted_on: daysFromToday(-30) }],
  ])("la modération ne peut pas réécrire %s", async (_label, changes) => {
    const id = await insertPlantation(alice.id);
    const before = await read(id);
    const { error } = await moderator.client.from("plantations").update(changes).eq("id", id);
    expectPermissionDenied(error);
    expect(await read(id)).toEqual(before);
  });

  it("une plantation refusée sans demande de correction n'est plus modifiable", async () => {
    const id = await insertPlantation(alice.id, { status: "rejected" });
    await alice.client.from("plantations").update({ message: "encore" }).eq("id", id);
    expect((await read(id)).message).toBeNull();
  });

  it("une correction demandée rouvre la plantation, et la corriger la remet en attente", async () => {
    const id = await insertPlantation(alice.id);
    const request = await moderator.client
      .from("plantations")
      .update({
        status: "rejected",
        moderation_note: "La photo est floue.",
        correction_requested_at: new Date().toISOString(),
      })
      .eq("id", id);
    expect(request.error).toBeNull();

    const { error } = await alice.client
      .from("plantations")
      .update({ message: "Nouvelle photo" })
      .eq("id", id);
    expect(error).toBeNull();

    const row = await read(id);
    expect(row.status).toBe("pending");
    expect(row.correction_requested_at).toBeNull();
    expect(row.moderation_note).toBe("La photo est floue.");
  });

  it("une plantation approuvée reste fermée, même avec une date de correction", async () => {
    const id = await insertPlantation(alice.id, { status: "approved" });
    await sql("update public.plantations set correction_requested_at = now() where id = $1", [id]);
    await alice.client.from("plantations").update({ message: "après coup" }).eq("id", id);
    const row = await read(id);
    expect(row.message).toBeNull();
    expect(row.status).toBe("approved");
  });

  it("le propriétaire ne peut pas supprimer une plantation approuvée", async () => {
    const id = await insertPlantation(alice.id, { status: "approved" });
    await alice.client.from("plantations").delete().eq("id", id);
    expect((await read(id)).status).toBe("approved");
  });

  it("un modérateur suspendu perd ses pouvoirs aussitôt, avec le même jeton", async () => {
    const other = await createActor(["moderator"]);
    const id = await insertPlantation(alice.id);
    await sql("update public.profiles set status = 'suspended' where id = $1", [other.id]);
    await other.client.from("plantations").update({ status: "approved" }).eq("id", id);
    expect((await read(id)).status).toBe("pending");
  });
});

describe("rôle planteur", () => {
  const roles = async (userId: string) =>
    (
      await sql<{ role: string }>(
        "select r.role::text as role from public.user_roles r where r.user_id = $1 order by r.role",
        [userId],
      )
    ).map((row) => row.role);

  it("n'est pas donné à la déclaration", async () => {
    const actor = await createActor();
    await insertPlantation(actor.id);
    expect(await roles(actor.id)).toEqual(["user"]);
  });

  it("n'est pas donné par un refus", async () => {
    const actor = await createActor();
    const id = await insertPlantation(actor.id);
    await moderator.client.from("plantations").update({ status: "rejected" }).eq("id", id);
    expect(await roles(actor.id)).toEqual(["user"]);
  });

  it("est donné une seule fois, à la première approbation", async () => {
    const actor = await createActor();
    const first = await insertPlantation(actor.id);
    const second = await insertPlantation(actor.id);
    await moderator.client.from("plantations").update({ status: "approved" }).eq("id", first);
    expect(await roles(actor.id)).toEqual(["user", "planter"]);
    await moderator.client.from("plantations").update({ status: "approved" }).eq("id", second);
    expect(await roles(actor.id)).toEqual(["user", "planter"]);
  });
});

describe("photo principale", () => {
  const insertPhoto = async (plantationId: string) =>
    (
      await sql<{ id: string }>(
        `insert into public.plantation_photos
           (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
         values ($1, $2, $3, $4, 960, 720, 1000) returning id`,
        [plantationId, `${randomUUID()}/o.webp`, `${randomUUID()}/480.webp`, `${randomUUID()}/960.webp`],
      )
    )[0]!.id;

  it("doit appartenir à la plantation", async () => {
    const mine = await insertPlantation(alice.id);
    const theirs = await insertPlantation(bob.id);
    const photo = await insertPhoto(theirs);
    await expect(
      sql("update public.plantations set primary_photo_id = $1 where id = $2", [photo, mine]),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("redevient vide quand la photo est supprimée", async () => {
    const id = await insertPlantation(alice.id);
    const photo = await insertPhoto(id);
    await sql("update public.plantations set primary_photo_id = $1 where id = $2", [photo, id]);
    await sql("delete from public.plantation_photos where id = $1", [photo]);
    expect(await sql("select primary_photo_id from public.plantations where id = $1", [id])).toEqual([
      { primary_photo_id: null },
    ]);
  });
});

describe("ce que voient les autres", () => {
  it("un utilisateur ne lit pas les plantations d'un autre, même approuvées", async () => {
    const pending = await insertPlantation(alice.id);
    const approved = await insertPlantation(alice.id, { status: "approved" });
    const { data } = await bob.client
      .from("plantations")
      .select("id")
      .in("id", [pending, approved]);
    expect(data).toEqual([]);
  });

  it("un utilisateur ne lit pas la position exacte d'un autre", async () => {
    const id = await insertPlantation(alice.id, { status: "approved" });
    const { data } = await bob.client
      .from("plantations")
      .select("latitude, longitude, location")
      .eq("id", id);
    expect(data).toEqual([]);
  });

  it.each(["latitude", "longitude", "location", "accuracy_m", "user_id", "moderation_note"])(
    "la vue publique n'a pas de colonne %s",
    async (column) => {
      const { error } = await anonClient()
        .from("public_plantations")
        .select(column as "id");
      expect(error?.code).toBe("42703");
    },
  );

  it("la vue publique ne montre que les plantations approuvées", async () => {
    const approved = await insertPlantation(alice.id, { status: "approved" });
    const hidden = await Promise.all([
      insertPlantation(alice.id, { status: "pending" }),
      insertPlantation(alice.id, { status: "rejected" }),
      insertPlantation(alice.id, { status: "flagged" }),
    ]);
    const { data, error } = await anonClient()
      .from("public_plantations")
      .select("id")
      .in("id", [approved, ...hidden]);
    expect(error).toBeNull();
    expect(data).toEqual([{ id: approved }]);
  });

  it("la vue publique ne donne que la position arrondie", async () => {
    const id = await insertPlantation(alice.id, { status: "approved" });
    const { data } = await anonClient()
      .from("public_plantations")
      .select("*")
      .eq("id", id)
      .single();
    expect(data?.public_latitude).toBeCloseTo(12.92, 9);
    expect(data?.public_longitude).toBeCloseTo(-16.74, 9);
    expect(JSON.stringify(data)).not.toContain("12.9234");
    expect(JSON.stringify(data)).not.toContain("16.7432");
  });

  it("la vue publique donne le planteur, sauf s'il est suspendu", async () => {
    const actor = await createActor();
    const id = await insertPlantation(actor.id, { status: "approved" });
    const fetchRow = () =>
      anonClient()
        .from("public_plantations")
        .select("planter_id, planter_first_name, planter_last_name")
        .eq("id", id)
        .single();

    expect((await fetchRow()).data).toEqual({
      planter_id: actor.id,
      planter_first_name: "Awa",
      planter_last_name: "Diatta",
    });
    await sql("update public.profiles set status = 'suspended' where id = $1", [actor.id]);
    expect((await fetchRow()).data).toEqual({
      planter_id: null,
      planter_first_name: null,
      planter_last_name: null,
    });
  });

  it("supprimer le compte garde l'arbre approuvé, sans son planteur", async () => {
    const actor = await createActor();
    const id = await insertPlantation(actor.id, { status: "approved" });
    await sql("delete from auth.users where id = $1", [actor.id]);
    expect(await sql("select user_id from public.plantations where id = $1", [id])).toEqual([
      { user_id: null },
    ]);
    await sql("delete from public.plantations where id = $1", [id]);
  });
});
