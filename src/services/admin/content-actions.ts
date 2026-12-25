"use server";

// Actions de l'administration des contenus, de la marketplace, des finances et des réglages. Le
// rôle, la confirmation du mot de passe et la limite de débit sont dans route-policy.ts.

import { withAction } from "@/lib/security/action-handler";
import {
  articleSchema,
  categorySchema,
  deleteCommentSchema,
  deleteContentSchema,
  moderateCommentSchema,
  moderateProductSchema,
  moderateShopSchema,
  pageSectionSchema,
  partnerSchema,
  photoVisibilitySchema,
  refundSchema,
  rejectProductSchema,
  settingSchema,
  teamMemberSchema,
  verifyShopSchema,
} from "@/lib/validations/admin-tools";

import { deleteCommentAsStaff, moderateComment } from "./comments";
import { deleteArticle, deleteTeamMember, saveArticle, saveCategory, savePageSection, saveTeamMember } from "./content";
import { recordRefund } from "./finances";
import { setPhotoVisibility } from "./gallery";
import { savePartner } from "./partners";
import { saveSetting } from "./settings";
import { moderateProduct, moderateShop, rejectProduct, verifyShop } from "./shops";

export const setPhotoVisibilityAction = withAction(
  { action: "admin.setPhotoVisibility", schema: photoVisibilitySchema },
  async ({ user, input, headers }) => {
    await setPhotoVisibility(user, input, headers);
    return { data: null };
  },
);

export const moderateCommentAction = withAction(
  { action: "admin.moderateComment", schema: moderateCommentSchema },
  async ({ user, input, headers }) => {
    await moderateComment(user, input, headers);
    return { data: null };
  },
);

export const deleteCommentAction = withAction(
  { action: "admin.deleteComment", schema: deleteCommentSchema },
  async ({ user, input, headers }) => {
    await deleteCommentAsStaff(user, input, headers);
    return { data: null };
  },
);

export const moderateShopAction = withAction(
  { action: "admin.moderateShop", schema: moderateShopSchema },
  async ({ user, input, headers }) => {
    await moderateShop(user, input, headers);
    return { data: null };
  },
);

export const verifyShopAction = withAction(
  { action: "admin.verifyShop", schema: verifyShopSchema },
  async ({ user, input, headers }) => {
    await verifyShop(user, input, headers);
    return { data: null };
  },
);

export const moderateProductAction = withAction(
  { action: "admin.moderateProduct", schema: moderateProductSchema },
  async ({ user, input, headers }) => {
    await moderateProduct(user, input, headers);
    return { data: null };
  },
);

export const rejectProductAction = withAction(
  { action: "admin.rejectProduct", schema: rejectProductSchema },
  async ({ user, input, headers }) => {
    await rejectProduct(user, input, headers);
    return { data: null };
  },
);

export const saveArticleAction = withAction(
  { action: "admin.saveArticle", schema: articleSchema },
  async ({ user, input, headers }) => ({ data: { id: await saveArticle(user, input, headers) } }),
);

export const deleteArticleAction = withAction(
  { action: "admin.deleteArticle", schema: deleteContentSchema },
  async ({ user, input, headers }) => {
    await deleteArticle(user, input, headers);
    return { data: null };
  },
);

export const saveTeamMemberAction = withAction(
  { action: "admin.saveTeamMember", schema: teamMemberSchema },
  async ({ user, input, headers }) => ({ data: { id: await saveTeamMember(user, input, headers) } }),
);

export const deleteTeamMemberAction = withAction(
  { action: "admin.deleteTeamMember", schema: deleteContentSchema },
  async ({ user, input, headers }) => {
    await deleteTeamMember(user, input, headers);
    return { data: null };
  },
);

export const savePartnerAction = withAction(
  { action: "admin.savePartner", schema: partnerSchema },
  async ({ user, input, headers }) => ({ data: { id: await savePartner(user, input, headers) } }),
);

export const savePageSectionAction = withAction(
  { action: "admin.savePageSection", schema: pageSectionSchema },
  async ({ user, input, headers }) => {
    await savePageSection(user, input, headers);
    return { data: null };
  },
);

export const saveCategoryAction = withAction(
  { action: "admin.saveCategory", schema: categorySchema },
  async ({ user, input, headers }) => {
    await saveCategory(user, input, headers);
    return { data: null };
  },
);

export const recordRefundAction = withAction(
  { action: "admin.recordRefund", schema: refundSchema },
  async ({ user, input, headers }) => {
    await recordRefund(user, input, headers);
    return { data: null };
  },
);

export const saveSettingAction = withAction(
  { action: "admin.saveSetting", schema: settingSchema },
  async ({ user, input, headers }) => {
    await saveSetting(user, input, headers);
    return { data: null };
  },
);
