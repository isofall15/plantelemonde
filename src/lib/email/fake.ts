import type { Email, EmailProvider } from "./provider";

/** Adaptateur des tests : retient les messages au lieu de les envoyer. */
export class FakeEmailProvider implements EmailProvider {
  readonly sent: Email[] = [];
  /** Fait échouer les envois suivants, comme un service en panne. */
  failing = false;

  async send(email: Email): Promise<void> {
    if (this.failing) throw new Error("envoi refusé");
    this.sent.push(email);
  }
}
