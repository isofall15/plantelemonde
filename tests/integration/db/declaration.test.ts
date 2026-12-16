/**
 * Ce que la migration « déclaration des plantations » garantit en base, quel que soit le code
 * qui appelle : fonctions réservées au serveur, historique, signalements, fichiers hors de l'API.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { plantationLimits } from "@/constants/limits";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  declaration,
  expectPermissionDenied,
  insertPlantation,
  service,
  sql,
  type Actor,
  type Client,
} from "./helpers/db";

const PENDING = "plantation-pending";

let alice: Actor;
let bob: Actor;
let moderator: Actor;

beforeAll(async () => {
  [alice, bob, moderator] = await Promise.all([createActor(), createActor(), createActor(["moderator"])]);
});

afterAll(async () => {
  for (const actor of [alice, bob, moderator]) {
    const names = (await filesOf(actor.id)).map(({ name }) => name);
    if (names.length > 0) await service.storage.from(PENDING).remove(names);
  }
  await cleanup();
  await closePool();
});

function filesOf(userId: string) {
  return sql<{ name: string }>(
    "select name from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name",
    [PENDING, `${userId}/`],
  );
}

describe("limite par jour", () => {
  it("a la même valeur en base et dans src/constants/limits.ts", async () => {
    const [{ value }] = (await sql<{ value: number }>("select private.plantations_per_day() as value")) as [
      { value: number },
    ];
    expect(value).toBe(plantationLimits.perDay);
  });
});

describe("fonctions réservées au serveur", () => {
  const calls: [string, (client: Client) => PromiseLike<{ error: { code?: string } | null }>][] = [
    [
      "create_plantation",
      (client) =>
        client.rpc("create_plantation", {
          p_id: randomUUID(),
          p_user_id: alice.id,
          p_content: {},
          p_photo: {},
          p_review_reasons: [],
        }),
    ],
    [
      "revise_plantation",
      (client) => client.rpc("revise_plantation", { p_id: randomUUID(), p_user_id: alice.id, p_resubmit: true }),
    ],
    ["stale_pending_files", (client) => client.rpc("stale_pending_files", { p_user_id: alice.id, p_limit: 10 })],
  ];

  it.each(calls)("%s est fermée à une personne connectée", async (_name, call) => {
    expectPermissionDenied((await call(alice.client)).error);
  });

  it.each(calls)("%s est fermée à la modération", async (_name, call) => {
    expectPermissionDenied((await call(moderator.client)).error);
  });

  it.each(calls)("%s est fermée à un visiteur", async (_name, call) => {
    expectPermissionDenied((await call(anonClient())).error);
  });

  it("create_plantation refuse un compte suspendu, même appelée par le serveur", async () => {
    const suspended = await createActor();
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);

    const { error } = await service.rpc("create_plantation", {
      p_id: randomUUID(),
      p_user_id: suspended.id,
      p_content: {},
      p_photo: {},
      p_review_reasons: [],
    });

    expect(error?.code).toBe("PL403");
  });

  it("revise_plantation refuse un compte suspendu, même appelée par le serveur", async () => {
    const suspended = await createActor();
    const id = await insertPlantation(suspended.id, { status: "rejected" });
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);

    const { error } = await service.rpc("revise_plantation", { p_id: id, p_user_id: suspended.id, p_resubmit: true });

    expect(error?.code).toBe("PL403");
  });

  it("revise_plantation ne reprend que les colonnes de contenu de ce qu'on lui passe", async () => {
    const id = await insertPlantation(alice.id);

    const { error } = await service.rpc("revise_plantation", {
      p_id: id,
      p_user_id: alice.id,
      p_resubmit: false,
      p_content: { message: "repris", status: "approved", user_id: bob.id, approved_by: bob.id },
    });

    expect(error).toBeNull();
    expect(
      await sql("select message, status, user_id, approved_by from public.plantations where id = $1", [id]),
    ).toEqual([{ message: "repris", status: "pending", user_id: alice.id, approved_by: null }]);
  });

  it("revise_plantation refuse d'écrire par-dessus une version qu'on n'a pas lue", async () => {
    const id = await insertPlantation(alice.id);

    const { error } = await service.rpc("revise_plantation", {
      p_id: id,
      p_user_id: alice.id,
      p_resubmit: false,
      p_content: { message: "en retard" },
      p_expected_updated_at: "2020-01-01T00:00:00Z",
    });

    expect(error?.code).toBe("PL409");
  });
});

describe("signalements", () => {
  it("une personne ne les pose pas à la déclaration", async () => {
    const { error } = await alice.client
      .from("plantations")
      .insert({ ...(await declaration(alice.id)), review_reasons: ["country_mismatch"] });
    expectPermissionDenied(error);
  });

  it.each([
    ["son auteur", () => alice.client],
    ["la modération", () => moderator.client],
  ])("%s ne les efface pas depuis le navigateur", async (_name, client) => {
    const id = await insertPlantation(alice.id);
    await sql("update public.plantations set review_reasons = array['country_mismatch'] where id = $1", [id]);

    const { error } = await client().from("plantations").update({ review_reasons: [] }).eq("id", id);

    expectPermissionDenied(error);
  });

  it("seules les raisons connues s'enregistrent", async () => {
    const id = await insertPlantation(alice.id);
    await expect(
      sql("update public.plantations set review_reasons = array['au_hasard'] where id = $1", [id]),
    ).rejects.toMatchObject({ code: "23514" });
  });
});

describe("historique", () => {
  const historyOf = (id: string) =>
    sql<{ actor_id: string | null; previous: Record<string, unknown> }>(
      "select actor_id, previous from public.plantation_history where plantation_id = $1 order by id",
      [id],
    );

  it("une modification par l'auteur, depuis le navigateur, y entre à son nom", async () => {
    const id = await insertPlantation(alice.id, { message: "avant" });
    await alice.client.from("plantations").update({ message: "après" }).eq("id", id);
    expect(await historyOf(id)).toEqual([{ actor_id: alice.id, previous: { message: "avant" } }]);
  });

  it("une décision de modération y entre au nom de qui l'a prise", async () => {
    const id = await insertPlantation(alice.id);
    await moderator.client.from("plantations").update({ status: "rejected", moderation_note: "non" }).eq("id", id);
    expect(await historyOf(id)).toEqual([
      { actor_id: moderator.id, previous: { status: "pending", moderation_note: null } },
    ]);
  });

  it("une écriture qui ne change rien n'y entre pas", async () => {
    const id = await insertPlantation(alice.id, { message: "pareil" });
    await alice.client.from("plantations").update({ message: "pareil" }).eq("id", id);
    expect(await historyOf(id)).toEqual([]);
  });

  it("la première photo n'est pas une modification", async () => {
    const id = await insertPlantation(alice.id);
    const [photo] = await sql<{ id: string }>(
      `insert into public.plantation_photos (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
       values ($1, $2, $2, $2, 10, 10, 10) returning id`,
      [id, `essai/${randomUUID()}.webp`],
    );
    await sql("update public.plantations set primary_photo_id = $2 where id = $1", [id, photo!.id]);
    expect(await historyOf(id)).toEqual([]);
  });

  it("il part avec la déclaration", async () => {
    const id = await insertPlantation(alice.id, { message: "avant" });
    await alice.client.from("plantations").update({ message: "après" }).eq("id", id);
    await sql("delete from public.plantations where id = $1", [id]);
    expect(await historyOf(id)).toEqual([]);
  });

  it("l'auteur ne le lit pas, la modération oui", async () => {
    const id = await insertPlantation(alice.id, { message: "avant" });
    await alice.client.from("plantations").update({ message: "après" }).eq("id", id);

    expect((await alice.client.from("plantation_history").select("id").eq("plantation_id", id)).data).toEqual([]);
    expect((await moderator.client.from("plantation_history").select("id").eq("plantation_id", id)).data).toHaveLength(1);
  });
});

describe("fichiers déposés hors de l'API", () => {
  const upload = (actor: Actor) => {
    const path = `${actor.id}/${randomUUID()}.webp`;
    return actor.client.storage
      .from(PENDING)
      .upload(path, new Blob(["x"], { type: "image/webp" }), { contentType: "image/webp" });
  };

  async function reference(userId: string, path: string) {
    const id = await insertPlantation(userId);
    await sql(
      `insert into public.plantation_photos (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
       values ($1, $2, $2, $2, 10, 10, 10)`,
      [id, path],
    );
  }

  it("une personne n'en garde pas plus de vingt", async () => {
    for (let index = 0; index < 20; index++) expect((await upload(bob)).error).toBeNull();

    expect((await upload(bob)).error).not.toBeNull();
    expect(await filesOf(bob.id)).toHaveLength(20);
  });

  it("la photo d'une déclaration ne compte pas dans ces vingt", async () => {
    const [first] = await filesOf(bob.id);
    await reference(bob.id, first!.name);

    expect((await upload(bob)).error).toBeNull();
  });

  it("les fichiers d'une personne ne comptent pas pour une autre", async () => {
    expect((await upload(moderator)).error).toBeNull();
  });

  describe("ménage", () => {
    const stale = async (userId: string) => {
      const { data, error } = await service.rpc("stale_pending_files", { p_user_id: userId, p_limit: 100 });
      expect(error).toBeNull();
      return data;
    };

    it("un fichier récent n'est pas concerné", async () => {
      expect(await stale(bob.id)).toEqual([]);
    });

    it("un fichier de plus de 24 heures qui n'est la photo de rien l'est", async () => {
      const files = await filesOf(bob.id);
      const old = files[5]!.name;
      await sql("update storage.objects set created_at = now() - interval '25 hours' where bucket_id = $1 and name = $2", [PENDING, old]);

      expect(await stale(bob.id)).toEqual([old]);
      expect(await stale(alice.id)).toEqual([]);
    });

    it("la photo d'une déclaration ne l'est jamais, quel que soit son âge", async () => {
      const files = await filesOf(bob.id);
      const kept = files[8]!.name;
      await reference(bob.id, kept);
      await sql("update storage.objects set created_at = now() - interval '1 year' where bucket_id = $1 and name = $2", [PENDING, kept]);

      expect(await stale(bob.id)).not.toContain(kept);
    });
  });
});
