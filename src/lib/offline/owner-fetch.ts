import { OWNER_HEADER } from "@/constants/offline";

type Fetch = typeof fetch;

/** `fetch` qui dit à quel compte appartient l'arbre envoyé. */
export function ownerFetch(userId: string, fetcher: Fetch = (input, init) => fetch(input, init)): Fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set(OWNER_HEADER, userId);
    return fetcher(input, { ...init, headers });
  };
}
