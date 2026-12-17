import "server-only";

import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

const PAGE_SIZE = 100;

/**
 * Efface les fichiers d'un dossier de stockage et de ses sous-dossiers, sauf `keep`. Ne fait pas
 * échouer l'appelant, qui a déjà réussi ce qui comptait : un échec est signalé dans les journaux.
 */
export async function removeFolder(bucket: string, folder: string, keep: string | null = null): Promise<void> {
  const storage = createAdminSupabase().storage.from(bucket);
  const folders = [folder];
  const files: string[] = [];

  while (folders.length > 0) {
    const current = folders.pop()!;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await storage.list(current, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        logger.error("storage.folder_not_listed", { bucket, error });
        return;
      }
      for (const entry of data) {
        const path = `${current}/${entry.name}`;
        // Un sous-dossier n'a pas d'identifiant : seuls les fichiers en ont un.
        if (!entry.id) folders.push(path);
        else if (path !== keep) files.push(path);
      }
      if (data.length < PAGE_SIZE) break;
    }
  }

  // La suppression vient après la lecture : effacer pendant qu'on pagine ferait sauter des fichiers.
  for (let start = 0; start < files.length; start += PAGE_SIZE) {
    const { error } = await storage.remove(files.slice(start, start + PAGE_SIZE));
    if (error) logger.error("storage.files_not_removed", { bucket, error });
  }
}
