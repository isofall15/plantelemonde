// Liens de contact d'une boutique, à partir d'un numéro déjà validé (format E.164). Une valeur
// qui n'a pas ce format ne donne aucun lien.

const e164 = /^\+[1-9][0-9]{6,14}$/;

export function telUrl(phone: string): string | null {
  return e164.test(phone) ? `tel:${phone}` : null;
}

/** wa.me attend le numéro sans signe, et le message encodé. */
export function whatsappUrl(phone: string, message: string): string | null {
  return e164.test(phone) ? `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(message)}` : null;
}
