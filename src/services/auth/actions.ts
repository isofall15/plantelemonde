"use server";

import { authPagePath, destinationAfterAuth } from "@/lib/auth/destinations";
import { localizedPath } from "@/lib/auth/private-paths";
import { forgetProof, readProof, rememberProof } from "@/lib/auth/signup-proof";
import { withAction } from "@/lib/security/action-handler";
import {
  changePasswordRequestSchema,
  logInRequestSchema,
  logOutRequestSchema,
  requestPasswordResetRequestSchema,
  resendCodeRequestSchema,
  resetPasswordRequestSchema,
  signUpRequestSchema,
  verifyCodeRequestSchema,
} from "@/lib/validations/auth";

import { logIn } from "./login";
import { changePassword, requestPasswordReset, resetPassword } from "./password";
import { closeBrowserSession, closeEverySession, openBrowserSession } from "./session";
import { registerAccount } from "./signup";
import { confirmSignup, resendSignupCode } from "./verification";

export const signUpAction = withAction(
  { action: "auth.signUp", schema: signUpRequestSchema },
  async ({ input, headers }) => {
    const { proof } = await registerAccount(input, headers);
    await rememberProof(proof);
    return { data: { redirectTo: authPagePath("/verification", input.locale, { email: input.email, next: input.next }) } };
  },
);

export const verifyCodeAction = withAction(
  { action: "auth.verifyCode", schema: verifyCodeRequestSchema },
  async ({ input, headers }) => {
    const result = await confirmSignup(input, await readProof(), headers);
    await forgetProof();

    if (result.status === "choose_password") {
      return { data: { redirectTo: authPagePath("/mot-de-passe-oublie", input.locale, { email: input.email, etat: "adresse-confirmee" }) } };
    }
    await openBrowserSession(result.tokens);
    return { data: { redirectTo: destinationAfterAuth(input.next, input.locale) } };
  },
);

export const resendCodeAction = withAction(
  { action: "auth.resendCode", schema: resendCodeRequestSchema },
  async ({ input }) => {
    await resendSignupCode(input.email);
    return { data: null };
  },
);

export const logInAction = withAction(
  { action: "auth.logIn", schema: logInRequestSchema },
  async ({ input, headers }) => {
    const result = await logIn(input, headers);

    if (result.status === "unconfirmed") {
      await rememberProof(result.proof);
      return { data: { redirectTo: authPagePath("/verification", input.locale, { email: input.email, next: input.next }) } };
    }
    await openBrowserSession(result.tokens);
    return { data: { redirectTo: destinationAfterAuth(input.next, input.locale) } };
  },
);

export const logOutAction = withAction(
  { action: "auth.logOut", schema: logOutRequestSchema },
  async ({ input }) => {
    await closeBrowserSession();
    return { data: { redirectTo: localizedPath("/", input.locale) } };
  },
);

export const logOutEverywhereAction = withAction(
  {
    action: "auth.logOutEverywhere",
    schema: logOutRequestSchema,
    audit: { action: "auth.sessions.revoke", entity: "user" },
  },
  async ({ user, input }) => {
    await closeEverySession();
    return {
      data: { redirectTo: authPagePath("/connexion", input.locale, { etat: "deconnecte-partout" }) },
      entityId: user.id,
    };
  },
);

export const requestPasswordResetAction = withAction(
  { action: "auth.requestPasswordReset", schema: requestPasswordResetRequestSchema },
  async ({ input, headers }) => {
    await requestPasswordReset(input, headers);
    return { data: { redirectTo: authPagePath("/reinitialiser-mot-de-passe", input.locale, { email: input.email }) } };
  },
);

export const resetPasswordAction = withAction(
  { action: "auth.resetPassword", schema: resetPasswordRequestSchema },
  async ({ input, headers }) => {
    await resetPassword(input, headers);
    // Les sessions de la personne viennent d'être fermées, celle de ce navigateur comprise.
    await closeBrowserSession();
    return { data: { redirectTo: authPagePath("/connexion", input.locale, { etat: "mot-de-passe-change" }) } };
  },
);

export const changePasswordAction = withAction(
  { action: "auth.changePassword", schema: changePasswordRequestSchema },
  async ({ user, input, headers }) => {
    await openBrowserSession(await changePassword(user, input, headers));
    return { data: null };
  },
);
