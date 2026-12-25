// @vitest-environment node
// Le contenu rédigé et les exports : du texte structuré, jamais de HTML, et aucune formule dans un
// fichier ouvert au tableur. Le registre des actions du journal a un libellé dans chaque langue.
import { describe, expect, it } from "vitest";

import { auditActionNames } from "@/constants/audit";
import { blocksFor, blocksToText, parseBlocks, readLocalizedBlocks } from "@/lib/content/blocks";
import { toCsv } from "@/lib/utils/csv";
import { auditSearchSchema, partnerSchema, refundSchema, settingSchema } from "@/lib/validations/admin-tools";

import en from "../../../src/i18n/messages/en.json";
import fr from "../../../src/i18n/messages/fr.json";

describe("texte structuré", () => {
  const text = "# Titre\n\nUne ligne\nqui continue.\n\n- un\n• deux\nsuite\n\n\nFin";

  it("lit titres, paragraphes et listes", () => {
    expect(parseBlocks(text)).toEqual([
      { type: "heading", text: "Titre" },
      { type: "paragraph", text: "Une ligne qui continue." },
      { type: "list", items: ["un", "deux"] },
      { type: "paragraph", text: "suite" },
      { type: "paragraph", text: "Fin" },
    ]);
  });

  it("garde le HTML comme du texte, sans le lire", () => {
    expect(parseBlocks('<img src=x onerror="alert(1)">')).toEqual([{ type: "paragraph", text: '<img src=x onerror="alert(1)">' }]);
  });

  it("redonne les mêmes blocs après un aller-retour", () => {
    expect(parseBlocks(blocksToText(parseBlocks(text)))).toEqual(parseBlocks(text));
  });

  it("montre le français quand la traduction manque, et rien d'une valeur illisible", () => {
    const fr = [{ type: "paragraph", text: "Bonjour" }] as const;
    expect(blocksFor({ fr }, "en")).toEqual(fr);
    expect(blocksFor({ fr, en: [{ type: "paragraph", text: "Hello" }] }, "en")).toEqual([{ type: "paragraph", text: "Hello" }]);
    expect(blocksFor({ fr: [{ type: "html", text: "<b>x</b>" }] }, "fr")).toEqual([]);
    expect(readLocalizedBlocks(null)).toEqual({ fr: [], en: [] });
  });
});

describe("fichier CSV", () => {
  it("neutralise les formules, protège les séparateurs et les guillemets", () => {
    const csv = toCsv(["a", "b"], [["=1+1", "+33"], ['un;"deux"', null], ["@x", -5], ["\tx", true]]);

    expect(csv).toBe("\uFEFFa;b\r\n'=1+1;'+33\r\n\"un;\"\"deux\"\"\";\r\n'@x;-5\r\n'\tx;true\r\n");
  });
});

describe("registre du journal", () => {
  it.each([["fr", fr], ["en", en]] as const)("chaque action a son libellé en %s", (_locale, messages) => {
    const labels = Object.keys(messages.admin.journal.actions);
    const expected = auditActionNames.map((action) => action.replaceAll(".", "_"));

    expect(labels.sort()).toEqual(expected.sort());
  });
});

describe("saisies de l'administration", () => {
  it("n'accepte qu'un site en http ou https pour un partenaire", () => {
    const partner = { name: "x", descriptionFr: "y", descriptionEn: "", category: "ngo", position: 0, active: true };

    expect(partnerSchema.safeParse({ ...partner, website: "javascript:alert(1)" }).success).toBe(false);
    expect(partnerSchema.safeParse({ ...partner, website: "https://ecole.test" }).success).toBe(true);
  });

  it("n'accepte que les réglages de la liste, avec le bon type", () => {
    expect(settingSchema.safeParse({ key: "shops.open", value: false }).success).toBe(true);
    expect(settingSchema.safeParse({ key: "shops.open", value: 1 }).success).toBe(false);
    expect(settingSchema.safeParse({ key: "plantations.daily_limit", value: 0 }).success).toBe(false);
    expect(settingSchema.safeParse({ key: "secret", value: true }).success).toBe(false);
  });

  it("exige un motif pour un remboursement, et ignore un filtre inconnu du journal", () => {
    expect(refundSchema.safeParse({ transactionId: "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f", amount: "1", currency: "XOF", reference: "r", reason: " " }).success).toBe(false);
    expect(auditSearchSchema.parse({ action: "inconnue", depuis: "hier" })).toMatchObject({ action: undefined, depuis: undefined });
  });
});
