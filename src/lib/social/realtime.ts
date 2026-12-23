// L'écoute du canal d'une personne : un signal « il y a du nouveau », sans contenu. Ce qu'il y a
// de nouveau se relit par le serveur, avec la session.

type Channel = {
  on: (type: "broadcast", filter: { event: string }, callback: () => void) => Channel;
  subscribe: (callback: (status: string) => void) => unknown;
};

export type RealtimeLike = {
  channel: (name: string) => unknown;
  removeChannel: (channel: never) => unknown;
};

/**
 * Écoute `name`. `onStatus(true)` quand le temps réel est branché, `false` quand il ne l'est plus :
 * l'appelant reprend alors sa relecture espacée. Rend la fonction qui débranche.
 */
export function watchChannel(
  client: RealtimeLike,
  name: string,
  handlers: { onSignal: () => void; onStatus: (connected: boolean) => void; onMessage?: () => void },
): () => void {
  const channel = client.channel(name) as Channel;
  // La messagerie passe par le même canal : un signal de plus, sans contenu lui non plus.
  if (handlers.onMessage) channel.on("broadcast", { event: "message" }, handlers.onMessage);
  channel.on("broadcast", { event: "notification" }, handlers.onSignal);
  channel.subscribe((status) => handlers.onStatus(status === "SUBSCRIBED"));
  return () => void client.removeChannel(channel as never);
}
