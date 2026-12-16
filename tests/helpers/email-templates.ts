// À n'appeler que sur le Supabase local : crée puis supprime des comptes avec la clé Service Role.
import { randomUUID } from "node:crypto";

import { waitForMail } from "./mailpit";

type Target = { apiUrl: string; serviceRoleKey: string };

/** Envoie un e-mail de confirmation à une adresse jetable, et rend l'objet sous lequel il part. */
async function subjectSent({ apiUrl, serviceRoleKey }: Target): Promise<string> {
  const headers = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    "content-type": "application/json",
  };
  const email = `modeles-${randomUUID()}@plantelemonde.test`;

  const response = await fetch(`${apiUrl}/auth/v1/signup`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password: `Aa1-${randomUUID()}` }),
  });
  if (!response.ok) return `inscription refusée (${response.status})`;

  const body = (await response.json()) as { id?: string; user?: { id: string } };
  try {
    return (await waitForMail(email)).subject;
  } finally {
    const id = body.id ?? body.user?.id;
    if (id) await fetch(`${apiUrl}/auth/v1/admin/users/${id}`, { method: "DELETE", headers });
  }
}

/**
 * Attend que Supabase Auth envoie les e-mails du projet. Il charge ses modèles en tâche de fond,
 * à travers la passerelle : juste après `supabase start`, il envoie pendant quelques secondes ses
 * modèles par défaut, avec un lien et sans code.
 */
export async function waitForEmailTemplates(
  target: Target,
  { timeoutMs = 90_000, retryMs = 2_000 } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const subject = await subjectSent(target).catch((error: unknown) => String(error));
    if (subject.includes("PlanteleMonde")) return;

    if (Date.now() > deadline) {
      throw new Error(
        `Supabase Auth n'envoie pas les modèles d'e-mails du projet après ${timeoutMs / 1000} s ` +
          `(dernier essai : ${subject}). Vérifiez supabase/templates/ et supabase/config.toml.`,
      );
    }
    await new Promise((done) => setTimeout(done, retryMs));
  }
}
