import "server-only";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";

/** La liste publique et les fiches changent tout de suite, pas à la minute suivante. */
export const refreshPublicProducts = () => revalidateTag(cacheTags.products, { expire: 0 });
