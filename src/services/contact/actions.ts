"use server";

import { withAction } from "@/lib/security/action-handler";
import { contactRequestSchema } from "@/lib/validations/contact";

import { sendContactMessage } from "./send";

export const sendContactAction = withAction(
  { action: "contact.send", schema: contactRequestSchema },
  async ({ input, headers }) => {
    await sendContactMessage(input, headers);
    // Rien de ce qui a été saisi ne revient au navigateur.
    return { data: null };
  },
);
