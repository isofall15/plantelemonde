// L'envoi d'e-mails, vu par le reste de l'application : une seule opération, quel que soit le service.

/** Un e-mail à envoyer. Texte brut seulement : rien de ce qu'écrit un visiteur n'est interprété. */
export type Email = {
  to: string;
  subject: string;
  text: string;
  /** Adresse à qui « Répondre » écrit. */
  replyTo?: string;
};

export interface EmailProvider {
  /** Lève une erreur si le service n'a pas accepté le message. */
  send(email: Email): Promise<void>;
}
