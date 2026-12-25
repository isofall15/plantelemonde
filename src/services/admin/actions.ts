"use server";

import { withAction } from "@/lib/security/action-handler";
import { accountStatusSchema, removePlantationSchema, roleChangeSchema } from "@/lib/validations/admin";
import { confirmIdentitySchema } from "@/lib/validations/admin-tools";
import { resolveReportSchema } from "@/lib/validations/social";

import { grantRole, reactivateAccount, revokeRole, suspendAccount } from "./accounts";
import { assertRecentAuth, confirmIdentity } from "./reauth";
import { removePlantation } from "./remove";
import { resolveReport } from "./reports";

// Les quatre décisions de modération passent par POST /api/plantations/[id]/moderation. Ici : le reste.

export const confirmIdentityAction = withAction(
  { action: "admin.confirmIdentity", schema: confirmIdentitySchema },
  async ({ user, input, headers }) => {
    await confirmIdentity(user, input.password, headers);
    return { data: null };
  },
);

export const removePlantationAction = withAction(
  { action: "admin.removePlantation", schema: removePlantationSchema },
  async ({ user, input, headers }) => {
    await removePlantation(user, input, headers);
    return { data: null };
  },
);

export const resolveReportAction = withAction(
  { action: "admin.resolveReport", schema: resolveReportSchema },
  async ({ user, input, headers }) => {
    if (input.action === "removed") await assertRecentAuth(user);
    await resolveReport(user, input, headers);
    return { data: null };
  },
);

export const suspendAccountAction = withAction(
  { action: "admin.suspendAccount", schema: accountStatusSchema },
  async ({ user, input, headers }) => {
    await suspendAccount(user, input, headers);
    return { data: null };
  },
);

export const reactivateAccountAction = withAction(
  { action: "admin.reactivateAccount", schema: accountStatusSchema },
  async ({ user, input, headers }) => {
    await reactivateAccount(user, input, headers);
    return { data: null };
  },
);

export const grantRoleAction = withAction(
  { action: "admin.grantRole", schema: roleChangeSchema },
  async ({ user, input, headers }) => {
    await grantRole(user, input, headers);
    return { data: null };
  },
);

export const revokeRoleAction = withAction(
  { action: "admin.revokeRole", schema: roleChangeSchema },
  async ({ user, input, headers }) => {
    await revokeRole(user, input, headers);
    return { data: null };
  },
);
