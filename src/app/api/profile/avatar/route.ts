import { avatarLimits } from "@/constants/limits";
import { withApi } from "@/lib/security/api-handler";
import { avatarFieldsSchema } from "@/lib/validations/profile";
import { removeAvatar, saveAvatar } from "@/services/profile/avatar";

export const dynamic = "force-dynamic";

export const PUT = withApi(
  {
    route: "PUT /api/profile/avatar",
    schema: { body: avatarFieldsSchema },
    upload: { field: "photo", maxBytes: avatarLimits.maxBytes, required: true },
  },
  async ({ user, file }) => ({ data: await saveAvatar(user.id, file) }),
);

export const DELETE = withApi({ route: "DELETE /api/profile/avatar" }, async ({ user }) => {
  await removeAvatar(user.id);
  return { data: null };
});
