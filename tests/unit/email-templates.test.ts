// @vitest-environment node
// L'attente des modèles d'e-mails avant les tests d'intégration : sur une machine qui vient de
// démarrer, Supabase Auth envoie d'abord ses modèles par défaut, sans code.
import { afterEach, describe, expect, it, vi } from "vitest";

import { waitForEmailTemplates } from "../helpers/email-templates";

const local = { apiUrl: "http://127.0.0.1:57321", serviceRoleKey: "cle-de-test" };
const byDefault = "Confirm your email address";
const ours = "Votre code PlanteleMonde · Your PlanteleMonde code";

/** Supabase Auth et Mailpit simulés : chaque inscription reçoit l'objet suivant de la liste. */
function stub(subjects: readonly string[]) {
  const created: string[] = [];
  const deleted: string[] = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (input.endsWith("/auth/v1/signup")) {
      created.push(`compte-${created.length + 1}`);
      return Response.json({ id: created.at(-1) });
    }
    if (input.includes("/auth/v1/admin/users/") && init?.method === "DELETE") {
      deleted.push(input.split("/").at(-1)!);
      return Response.json({});
    }
    if (input.includes("/search?")) return Response.json({ messages_count: 1, messages: [{ ID: "message" }] });
    return Response.json({ Subject: subjects[created.length - 1] ?? subjects.at(-1), Text: "" });
  });
  return { created, deleted };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("waitForEmailTemplates", () => {
  it("rend la main tout de suite quand les modèles du projet sont chargés", async () => {
    const { created } = stub([ours]);

    await waitForEmailTemplates(local, { retryMs: 0 });

    expect(created).toHaveLength(1);
  });

  it("réessaie tant que l'e-mail part avec le modèle par défaut", async () => {
    const { created } = stub([byDefault, byDefault, byDefault, ours]);

    await waitForEmailTemplates(local, { retryMs: 0 });

    expect(created).toHaveLength(4);
  });

  it("supprime chaque compte créé pour essayer", async () => {
    const { created, deleted } = stub([byDefault, ours]);

    await waitForEmailTemplates(local, { retryMs: 0 });

    expect(deleted).toEqual(created);
  });

  it("abandonne après le délai, en disant ce qui est parti", async () => {
    stub([byDefault]);

    await expect(waitForEmailTemplates(local, { retryMs: 5, timeoutMs: 40 })).rejects.toThrow(byDefault);
  });
});
