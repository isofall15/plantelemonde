import "server-only";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";

/** Les pages publiques des boutiques changent tout de suite, pas à la minute suivante. */
export const refreshPublicShops = () => revalidateTag(cacheTags.shops, { expire: 0 });
