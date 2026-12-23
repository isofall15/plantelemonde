// @vitest-environment node
// Côté serveur, les clés et les messages signalés : ce qui est demandé à la base, et ce qui est
// refusé. Le chiffrement est le vrai ; la base est simulée.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { createKeyPair, deriveMessageKey, importPrivateKey, sealMessage } from "@/lib/messaging/crypto";

const flags = vi.hoisted(() => ({ messaging: true }));
const db = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: unknown) => unknown>(),
  answers: new Map<string, unknown>(),
  tables: [] as string[],
}));
const audit = vi.hoisted(() => vi.fn<(entry: unknown) => Promise<void>>());
const fake = vi.hoisted(() => () => ({
  from: (table: string) => {
    db.tables.push(table);
    const answer = () => db.answers.get(table) ?? { data: null, error: null };
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => resolve(answer()),
      maybeSingle: async () => answer(),
    };
    for (const method of ["select", "eq", "in", "limit"]) query[method] = () => query;
    return query;
  },
  rpc: (name: string, args: unknown) => Promise.resolve(db.rpc(name, args)),
}));

vi.mock("@/constants/features", () => ({ features: flags }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => fake() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => fake() }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));

const { confirmKey, readOwnKey, saveKey } = await import("@/services/messaging/keys");
const { assertOpensMessage, readReportedMessages } = await import("@/services/messaging/reported");

const id = (n: number) => `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a${String(n).padStart(2, "0")}`;
const me = id(10);
const author = id(20);
const user = { id: me, status: "active", roles: ["user"] } as unknown as CurrentUser;
const headers = new Headers();

const ok = (data: unknown) => ({ data, error: null });
const refused = (code: string) => ({ data: null, error: { code, message: "refus" } });

/** Un message que `author` m'envoie, tel que la base le garde, et la clé que mon appareil en tire. */
let sealedRow: Record<string, unknown>;
let messageKey: string;
let publicKey: string;

beforeAll(async () => {
  const [theirs, mine] = await Promise.all([createKeyPair(), createKeyPair()]);
  publicKey = mine.publicKey;
  const context = { conversationId: id(1), authorId: author, clientId: id(2) };
  const { content, sealed } = await sealMessage({
    text: "Propos signalé",
    context,
    privateKey: await importPrivateKey(theirs.privateKey),
    peerPublicKey: mine.publicKey,
    senderKey: id(61),
    recipientKey: id(62),
  });
  messageKey = await deriveMessageKey(await importPrivateKey(mine.privateKey), theirs.publicKey, sealed.salt, context);
  sealedRow = {
    id: id(3),
    conversation_id: id(1),
    client_id: id(2),
    author_id: author,
    content,
    status: "visible",
    cipher_version: sealed.version,
    salt: sealed.salt,
    iv: sealed.iv,
    sender_key: sealed.senderKey,
    recipient_key: sealed.recipientKey,
  };
});

const legacyRow = () => ({
  ...sealedRow,
  id: id(4),
  content: "Ancien message en clair",
  cipher_version: null,
  salt: null,
  iv: null,
  sender_key: null,
  recipient_key: null,
});

beforeEach(() => {
  flags.messaging = true;
  db.rpc.mockReset().mockReturnValue(ok(null));
  db.answers.clear();
  db.tables.length = 0;
  audit.mockReset().mockResolvedValue();
});

const body = () => ({
  key_id: id(70),
  public_key: publicKey,
  wrapped_key: "a".repeat(200),
  salt: "s".repeat(24),
  iv: "i".repeat(16),
  iterations: 600_000,
  replace: false,
});

describe("ma clé", () => {
  it("rend la clé publique et le coffre, ou rien", async () => {
    expect(await readOwnKey(user)).toBeNull();
    db.answers.set(
      "messaging_vaults",
      ok({
        key_id: id(70),
        wrapped_key: "coffre",
        salt: "sel",
        iv: "vecteur",
        iterations: 600_000,
        confirmed_at: null,
        messaging_keys: { public_key: "publique" },
      }),
    );
    expect(await readOwnKey(user)).toEqual({
      keyId: id(70),
      publicKey: "publique",
      vault: { wrappedKey: "coffre", salt: "sel", iv: "vecteur", iterations: 600_000 },
      confirmed: false,
    });
  });

  it("laisse passer une panne en erreur, et n'existe pas quand la messagerie est coupée", async () => {
    db.answers.set("messaging_vaults", refused("XX000"));
    await expect(readOwnKey(user)).rejects.toMatchObject({ code: expect.any(String) });
    flags.messaging = false;
    await expect(readOwnKey(user)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveKey(user, body(), headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(confirmKey(user, id(70))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("enregistre la clé au nom de la personne connectée, et le note au journal", async () => {
    await saveKey(user, body(), headers);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("set_messaging_key", expect.objectContaining({ p_actor_id: me }));
    expect(audit).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "messaging.key_created", entityId: id(70), actorId: me }),
    );
    await saveKey(user, { ...body(), replace: true }, headers);
    expect(audit).toHaveBeenLastCalledWith(expect.objectContaining({ action: "messaging.key_replaced" }));
  });

  it("refuse une clé publique qui n'est pas sur la courbe, sans rien demander à la base", async () => {
    const bogus = { ...body(), public_key: "A".repeat(87) + "=" };
    await expect(saveKey(user, bogus, headers)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["body.public_key"],
    });
    expect(db.rpc).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("ne note rien quand la base refuse", async () => {
    db.rpc.mockReturnValue(refused("PL429"));
    await expect(saveKey(user, body(), headers)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(audit).not.toHaveBeenCalled();
  });

  it("confirme le code gardé, sauf si la clé n'est plus la sienne", async () => {
    db.rpc.mockReturnValue(ok(true));
    await expect(confirmKey(user, id(70))).resolves.toBeUndefined();
    db.rpc.mockReturnValue(ok(false));
    await expect(confirmKey(user, id(70))).rejects.toMatchObject({ code: "NOT_FOUND" });
    db.rpc.mockReturnValue(refused("XX000"));
    await expect(confirmKey(user, id(70))).rejects.toMatchObject({ code: expect.any(String) });
  });
});

describe("avant d'enregistrer un signalement", () => {
  const stored = (row: unknown, participant: unknown = { user_id: me }) => {
    db.answers.set("messages", ok(row));
    db.answers.set("conversation_participants", ok(participant));
  };

  it("accepte la clé qui ouvre le message, et un ancien message sans clé", async () => {
    stored(sealedRow);
    await expect(assertOpensMessage(me, id(3), messageKey)).resolves.toBeUndefined();
    stored(legacyRow());
    await expect(assertOpensMessage(me, id(4), undefined)).resolves.toBeUndefined();
  });

  it("refuse l'absence de clé et une clé qui n'ouvre rien", async () => {
    stored(sealedRow);
    for (const key of [undefined, `${"A".repeat(43)}=`]) {
      await expect(assertOpensMessage(me, id(3), key)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        fields: ["body.message_key"],
      });
    }
  });

  it("répond « introuvable » pour un message absent, le sien, ou d'une conversation d'autrui", async () => {
    stored(null);
    await expect(assertOpensMessage(me, id(3), messageKey)).rejects.toMatchObject({ code: "NOT_FOUND" });
    stored(sealedRow);
    await expect(assertOpensMessage(author, id(3), messageKey)).rejects.toMatchObject({ code: "NOT_FOUND" });
    stored(sealedRow, null);
    await expect(assertOpensMessage(me, id(3), messageKey)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("laisse passer une panne en erreur", async () => {
    db.answers.set("messages", refused("XX000"));
    await expect(assertOpensMessage(me, id(3), messageKey)).rejects.toMatchObject({ code: expect.any(String) });
    stored(sealedRow);
    db.answers.set("conversation_participants", refused("XX000"));
    await expect(assertOpensMessage(me, id(3), messageKey)).rejects.toMatchObject({ code: expect.any(String) });
  });
});

describe("ce que la modération lit", () => {
  it("ouvre les messages dont la clé a été remise, et eux seuls", async () => {
    db.answers.set(
      "messages",
      ok([sealedRow, legacyRow(), { ...sealedRow, id: id(5), status: "hidden" }]),
    );
    db.answers.set("reported_message_keys", ok([{ message_id: id(3), message_key: messageKey }]));
    expect(await readReportedMessages([id(3), id(4), id(5)])).toEqual([
      { id: id(3), authorId: author, text: "Propos signalé", visible: true },
      { id: id(4), authorId: author, text: "Ancien message en clair", visible: true },
      { id: id(5), authorId: author, text: null, visible: false },
    ]);
  });

  it("ne demande rien sans message, et laisse passer une panne en erreur", async () => {
    expect(await readReportedMessages([])).toEqual([]);
    expect(db.tables).toEqual([]);
    db.answers.set("messages", refused("XX000"));
    await expect(readReportedMessages([id(3)])).rejects.toMatchObject({ code: expect.any(String) });
    db.answers.set("messages", ok([]));
    db.answers.set("reported_message_keys", refused("XX000"));
    await expect(readReportedMessages([id(3)])).rejects.toMatchObject({ code: expect.any(String) });
  });
});
