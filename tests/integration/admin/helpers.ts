/**
 * Ce que partagent les tests d'intégration de l'administration : personnes avec une vraie session,
 * arbres avec une vraie photo, appel de la route de modération.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";

import { POST as moderateRoute } from "@/app/api/plantations/[id]/moderation/route";

import { apiUrl, createActor, insertPlantation, service, sql, type Actor, type AppRole } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";

export type Person = Actor & { cookies: Cookie[]; ip: string };

/** Ce que verraient `cookies()` et `headers()` de Next.js pour la requête en cours. */
export type Incoming = { cookies: { name: string; value: string }[]; ip: string };

const origin = "http://localhost:3000";

const address = () => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  return `10.${octet()}.${octet()}.${octet()}`;
};

export async function person(roles: AppRole[] = []): Promise<Person> {
  const actor = await createActor(roles);
  // Une adresse par personne : les limites de débit se comptent aussi par adresse.
  return { ...actor, cookies: await sessionOf(actor), ip: address() };
}

export function requestAs(incoming: Incoming, who: Person | null): void {
  incoming.cookies = who ? [...who.cookies] : [];
  incoming.ip = who?.ip ?? address();
}

export function requestHeaders(incoming: Incoming): Headers {
  return new Headers({ origin, host: "localhost:3000", "x-vercel-forwarded-for": incoming.ip });
}

const picture = () =>
  sharp({ create: { width: 96, height: 72, channels: 3, background: "#2e9e65" } })
    .webp()
    .toBuffer();

type TreeFixture = Parameters<typeof insertPlantation>[1];

/** Un arbre posé en base pour cette personne, avec ses deux fichiers dans le bucket privé. */
export async function treeWithPhoto(userId: string, fixture: TreeFixture = {}) {
  const id = await insertPlantation(userId, fixture);
  const base = `${userId}/${id}/${randomUUID()}`;
  const paths = { medium: `${base}-960.webp`, thumbnail: `${base}-480.webp` };
  const file = await picture();
  for (const path of Object.values(paths)) {
    const stored = await service.storage.from("plantation-pending").upload(path, file, { contentType: "image/webp" });
    if (stored.error) throw stored.error;
  }
  const [photo] = await sql<{ id: string }>(
    `insert into public.plantation_photos
       (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
     values ($1, $2, $3, $2, 96, 72, $4) returning id`,
    [id, paths.medium, paths.thumbnail, file.byteLength],
  );
  await sql("update public.plantations set primary_photo_id = $2 where id = $1", [id, photo!.id]);
  return { id, paths };
}

export async function filesIn(bucket: string, userId: string, plantationId: string): Promise<string[]> {
  const { data, error } = await service.storage.from(bucket).list(`${userId}/${plantationId}`);
  if (error) throw error;
  return data.map((file) => file.name).sort();
}

export async function seenAt(id: string): Promise<string> {
  const { data, error } = await service.from("plantations").select("updated_at").eq("id", id).maybeSingle();
  if (error) throw error;
  return data?.updated_at ?? new Date().toISOString();
}

type Answer = { status: number; code: string | undefined };

/** Une décision de modération, envoyée à la route comme le ferait le navigateur. */
export async function decide(
  incoming: Incoming,
  who: Person | null,
  id: string,
  decision: Record<string, unknown>,
): Promise<Answer> {
  const body = JSON.stringify({ seen_at: await seenAt(id), ...decision });
  requestAs(incoming, who);
  const headers = requestHeaders(incoming);
  headers.set("content-type", "application/json");
  const response = await moderateRoute(
    new Request(`${origin}/api/plantations/${id}/moderation`, { method: "POST", body, headers }),
    { params: Promise.resolve({ id }) },
  );
  const answer = (await response.json()) as { error?: { code: string } };
  return { status: response.status, code: answer.error?.code };
}

export async function statusOf(id: string): Promise<string | undefined> {
  const rows = await sql<{ status: string }>("select status from public.plantations where id = $1", [id]);
  return rows[0]?.status;
}

export async function auditOf(action: string, entityId: string) {
  return sql<{ actor_id: string; metadata: Record<string, unknown> }>(
    "select actor_id, metadata from public.audit_logs where action = $1 and entity_id = $2 order by id",
    [action, entityId],
  );
}

export async function publicFileExists(path: string): Promise<boolean> {
  return (await fetch(`${apiUrl}/storage/v1/object/public/plantation-public/${path}`)).ok;
}
