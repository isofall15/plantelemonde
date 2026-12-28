/** Les trois premiers planteurs : leurs places, et ce qui dit que le podium a changé. */
export const PODIUM_SIZE = 3;

export type PodiumPlanter = { id: string; name: string; avatar: string | null; trees: number };

/** `position` : la marche, dans l'ordre du classement. `rank` : la médaille, partagée entre ex æquo. */
export type PodiumPlace = { position: number; rank: number; planter: PodiumPlanter | null };

/** Les planteurs arrivent rangés, du plus grand nombre d'arbres au plus petit. */
export function podiumPlaces(planters: readonly PodiumPlanter[]): PodiumPlace[] {
  return Array.from({ length: PODIUM_SIZE }, (_, index) => {
    const planter = planters[index] ?? null;
    // Ex æquo : le rang du premier qui a ce nombre d'arbres.
    const rank = planter ? planters.findIndex((other) => other.trees === planter.trees) + 1 : index + 1;
    return { position: index + 1, rank, planter };
  });
}

export function podiumSignature(planters: readonly PodiumPlanter[]): string {
  return JSON.stringify(planters.map(({ id, name, avatar, trees }) => [id, name, avatar, trees]));
}

const isPlanter = (value: unknown): value is PodiumPlanter => {
  const { id, name, avatar, trees } = (value ?? {}) as Partial<Record<keyof PodiumPlanter, unknown>>;
  return (
    typeof id === "string" && typeof name === "string" && (avatar === null || typeof avatar === "string") && typeof trees === "number"
  );
};

/** La réponse de `GET /api/statistics/podium`, vérifiée sans Zod : ce module part au navigateur. */
export function isPodium(value: unknown): value is PodiumPlanter[] {
  return Array.isArray(value) && value.every(isPlanter);
}
