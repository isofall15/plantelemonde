// Un message reçu est montré en texte : rien n'y est cliquable. S'il contient une adresse, l'écran
// prévient avant qu'elle soit recopiée.

const ADDRESS = /(?:https?:\/\/|\bwww\.)\S|\b[a-z0-9-]{2,}\.(?:com|net|org|info|io|me|ly|sn|fr|co|xyz|top|link|app)\b/iu;

export const containsLink = (content: string): boolean => ADDRESS.test(content);
