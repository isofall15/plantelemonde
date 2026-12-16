// Lecture des e-mails de test dans Mailpit, fourni par le Supabase local (supabase/config.toml).
const api = "http://127.0.0.1:57324/api/v1";

export type TestMail = {
  subject: string;
  /** Le code à six chiffres du message, ou `null` s'il n'en porte pas. */
  code: string | null;
  text: string;
};

async function search(to: string): Promise<{ count: number; newest: string | null }> {
  const response = await fetch(`${api}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  if (!response.ok) throw new Error(`Mailpit a répondu ${response.status} : le Supabase local est-il démarré ?`);

  const body = (await response.json()) as { messages_count: number; messages: { ID: string }[] | null };
  return { count: body.messages_count, newest: body.messages?.[0]?.ID ?? null };
}

/** Nombre d'e-mails reçus par cette adresse. */
export async function countMails(to: string): Promise<number> {
  return (await search(to)).count;
}

/** Attend que l'adresse ait reçu au moins `count` e-mails, et rend le plus récent. */
export async function waitForMail(to: string, count = 1, timeoutMs = 15_000): Promise<TestMail> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = await search(to);
    if (found.count >= count && found.newest) {
      const response = await fetch(`${api}/message/${found.newest}`);
      const message = (await response.json()) as { Subject: string; Text: string };
      return {
        subject: message.Subject,
        text: message.Text,
        code: /(?<![#\d])\d{6}(?!\d)/.exec(message.Text)?.[0] ?? null,
      };
    }
    if (Date.now() > deadline) throw new Error(`Aucun e-mail n° ${count} reçu pour ${to} en ${timeoutMs} ms`);
    await new Promise((done) => setTimeout(done, 200));
  }
}
