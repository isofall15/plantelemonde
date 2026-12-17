"use server";

import { authPagePath } from "@/lib/auth/destinations";
import { localizedPath } from "@/lib/auth/private-paths";
import { withAction } from "@/lib/security/action-handler";
import { deleteAccountRequestSchema, updateProfileRequestSchema } from "@/lib/validations/profile";
import { closeBrowserSession } from "@/services/auth/session";

import { deleteOwnAccount } from "./account";
import { rememberLocale, updateOwnProfile } from "./profile";

export const updateProfileAction = withAction(
  { action: "profile.update", schema: updateProfileRequestSchema },
  async ({ user, input }) => {
    await updateOwnProfile(user.id, input);
    await rememberLocale(input.locale);
    // La page revient dans la langue choisie, avec le nouveau prénom dans l'en-tête.
    return { data: { redirectTo: `${localizedPath("/dashboard/parametres", input.locale)}?etat=enregistre` } };
  },
);

export const deleteAccountAction = withAction(
  { action: "profile.deleteAccount", schema: deleteAccountRequestSchema },
  async ({ user, input, headers }) => {
    await deleteOwnAccount(user, input.password, headers);
    await closeBrowserSession();
    return { data: { redirectTo: authPagePath("/connexion", input.locale, { etat: "compte-supprime" }) } };
  },
);
