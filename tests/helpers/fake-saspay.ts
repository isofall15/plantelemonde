/**
 * Un faux SasPay, fidèle à ce que décrit docs.saspay.me : ouverture d'une page de paiement, état de
 * la session, vérification d'une transaction, et webhook signé. Il sert aux essais d'intégration
 * (dans le même processus) et aux essais navigateur (lancé seul : `node tests/helpers/fake-saspay.ts`).
 */
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export type FakeSession = {
  id: string;
  amount: string;
  currency: string;
  description: string;
  returnUrl: string;
  status: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED";
  transactionId: string | null;
  /** Le corps reçu à l'ouverture, pour vérifier ce que l'application envoie. */
  request: Record<string, unknown>;
};

export type FakeTransaction = {
  id: string;
  reference: string;
  status: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED";
  requested_amount: string;
  currency: string;
  description: string;
  transaction_type: string;
  flow_direction: string;
  network_code: string;
  operation_msisdn: string;
};

export type FakeSaspay = Awaited<ReturnType<typeof startFakeSaspay>>;

/** Les en-têtes d'un webhook, signés comme SasPay le fait. */
export function webhookHeaders(body: string, secret: string, timestamp = Math.floor(Date.now() / 1000)) {
  return {
    "content-type": "application/json",
    "x-webhook-timestamp": String(timestamp),
    "x-webhook-signature": createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex"),
    "x-webhook-event": "transaction.success",
  };
}

export const webhookBody = (transaction: FakeTransaction, event = `transaction.${transaction.status.toLowerCase()}`) =>
  JSON.stringify({
    event,
    data: {
      id: transaction.id,
      reference: transaction.reference,
      status: transaction.status,
      amount: transaction.requested_amount,
      currency: transaction.currency,
      network: transaction.network_code,
      msisdn: transaction.operation_msisdn,
    },
  });

type Options = {
  port?: number;
  apiKey: string;
  /** Pour les essais navigateur : où et avec quel secret envoyer les webhooks. */
  webhook?: { url: string; secret: string };
};

export async function startFakeSaspay({ port = 0, apiKey, webhook }: Options) {
  const sessions = new Map<string, FakeSession>();
  const transactions = new Map<string, FakeTransaction>();
  /** Fait échouer les appels suivants, comme une panne du prestataire. */
  const state = { down: false, statusCalls: 0 };
  let base = "";

  /** La personne paie (ou échoue) sur la page : la transaction naît, la session s'en souvient. */
  function pay(sessionId: string, changes: Partial<FakeTransaction> = {}): FakeTransaction {
    const session = sessions.get(sessionId);
    if (!session) throw new Error("session inconnue");
    const transaction: FakeTransaction = {
      id: randomUUID(),
      reference: `TXN-${Math.floor(Math.random() * 1e8)}`,
      status: "SUCCESS",
      requested_amount: session.amount,
      currency: session.currency,
      description: session.description,
      transaction_type: "PAIEMENT",
      flow_direction: "INBOUND",
      network_code: session.currency === "USD" ? "card" : "wave_sn",
      operation_msisdn: "221770000000",
      ...changes,
    };
    transactions.set(transaction.id, transaction);
    session.transactionId = transaction.id;
    if (transaction.status === "SUCCESS") session.status = "PAID";
    return transaction;
  }

  async function notify(transaction: FakeTransaction) {
    if (!webhook) return;
    const body = webhookBody(transaction);
    await fetch(webhook.url, { method: "POST", headers: webhookHeaders(body, webhook.secret), body });
  }

  const json = (response: ServerResponse, status: number, data: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ success: status < 400, data, code: status }));
  };

  const page = (response: ServerResponse, body: string) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width"><title>Faux SasPay</title><main>${body}</main></html>`);
  };

  async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
    let text = "";
    for await (const chunk of request) text += chunk;
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  }

  async function api(request: IncomingMessage, response: ServerResponse, path: string) {
    if (request.headers.authorization !== `Bearer ${apiKey}`) return json(response, 401, null);
    if (state.down) return json(response, 503, null);

    if (request.method === "POST" && path === "/checkout-sessions/") {
      const body = await readJson(request);
      const id = randomUUID();
      sessions.set(id, {
        id,
        amount: String(body.amount),
        currency: String(body.currency),
        description: String(body.description ?? ""),
        returnUrl: String(body.return_url ?? ""),
        status: "PENDING",
        transactionId: null,
        request: body,
      });
      return json(response, 201, { id, checkout_url: `${base}/pay/${id}`, status: "PENDING", transaction: null });
    }

    const status = /^\/checkout-sessions\/([^/]+)\/status\/$/.exec(path);
    if (status?.[1]) {
      state.statusCalls += 1;
      const session = sessions.get(status[1]);
      if (!session) return json(response, 404, null);
      const transaction = session.transactionId ? transactions.get(session.transactionId) : undefined;
      return json(response, 200, {
        id: session.id,
        status: session.status,
        transaction_id: session.transactionId,
        transaction_status: transaction?.status ?? null,
      });
    }

    // La page garde le montant et la devise demandés, même quand la personne a payé autrement.
    const detail = /^\/checkout-sessions\/([^/]+)\/$/.exec(path);
    if (detail?.[1]) {
      const session = sessions.get(detail[1]);
      if (!session) return json(response, 404, null);
      const { id, amount, currency } = session;
      return json(response, 200, { id, amount, currency, status: session.status, transaction: session.transactionId });
    }

    const verify = /^\/payments\/([^/]+)\/verify\/$/.exec(path);
    const transaction = verify?.[1] ? transactions.get(verify[1]) : undefined;
    return transaction ? json(response, 200, transaction) : json(response, 404, null);
  }

  /** La « page hébergée » des essais navigateur : payer, échouer, ou repartir sans rien faire. */
  async function hosted(request: IncomingMessage, response: ServerResponse, path: string) {
    const match = /^\/pay\/([^/]+)(\/success|\/failure)?$/.exec(path);
    const session = match?.[1] ? sessions.get(match[1]) : undefined;
    if (!session) return page(response, "<h1>Page de paiement introuvable</h1>");

    if (request.method === "POST" && match?.[2]) {
      const failed = match[2] === "/failure";
      await notify(pay(session.id, failed ? { status: "FAILED" } : {}));
      // SasPay ne renvoie vers le site qu'après un succès ; après un échec, la personne reste là.
      if (!failed) {
        response.writeHead(303, { location: session.returnUrl });
        return response.end();
      }
      return page(response, `<h1>Paiement refusé</h1><a href="${session.returnUrl.replaceAll("&", "&amp;")}">Revenir au site</a>`);
    }

    return page(
      response,
      `<h1>Faux SasPay</h1><p>${session.amount} ${session.currency}</p>
       <form method="post" action="/pay/${session.id}/success"><button>Payer</button></form>
       <form method="post" action="/pay/${session.id}/failure"><button>Faire échouer</button></form>
       <a href="${session.returnUrl.replaceAll("&", "&amp;")}">Abandonner</a>`,
    );
  }

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://fake").pathname;
    const handled = path.startsWith("/api/v1/")
      ? api(request, response, path.slice("/api/v1".length))
      : hosted(request, response, path);
    Promise.resolve(handled).catch(() => json(response, 500, null));
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`;

  return {
    apiUrl: `${base}/api/v1`,
    sessions,
    transactions,
    state,
    pay,
    /** La dernière page de paiement ouverte. */
    lastSession: () => [...sessions.values()].at(-1),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// Lancé seul, pour les essais navigateur.
if (process.argv[1]?.endsWith("fake-saspay.ts")) {
  const { FAKE_SASPAY_PORT, FAKE_SASPAY_KEY, FAKE_SASPAY_WEBHOOK_URL, FAKE_SASPAY_WEBHOOK_SECRET } = process.env;
  void startFakeSaspay({
    port: Number(FAKE_SASPAY_PORT),
    apiKey: FAKE_SASPAY_KEY ?? "",
    webhook: { url: FAKE_SASPAY_WEBHOOK_URL ?? "", secret: FAKE_SASPAY_WEBHOOK_SECRET ?? "" },
  });
}
