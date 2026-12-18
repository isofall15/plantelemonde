// Briques de l'authentification : destinations, solidité, témoin, preuve, pays, délai, ménage.
import { afterEach, describe, expect, it, vi } from "vitest";

import { authPagePath, destinationAfterAuth } from "@/lib/auth/destinations";
import { clearLocalData } from "@/lib/auth/local-data";
import { passwordStrength } from "@/lib/auth/password-strength";
import { matchGuestOnlyPage } from "@/lib/auth/private-paths";
import { hasSignedInHint } from "@/lib/auth/session-hint";
import {
  forgetProof,
  newProof,
  PROOF_COOKIE,
  proofDigest,
  proofMatches,
  readProof,
  rememberProof,
} from "@/lib/auth/signup-proof";
import { detectCountry } from "@/lib/geolocation/country";
import { atLeast } from "@/lib/utils/timing";

const store = vi.hoisted(() => ({
  set: vi.fn(),
  get: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => store }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("destinationAfterAuth", () => {
  it.each([
    [undefined, "fr", "/fr/dashboard"],
    [null, "en", "/en/dashboard"],
    ["", "fr", "/fr/dashboard"],
    ["/fr/planter", "fr", "/fr/planter"],
    ["/en/plant?arbre=manguier", "en", "/en/plant?arbre=manguier"],
    ["/fr/carte#haut", "fr", "/fr/carte#haut"],
  ] as const)("%j (%s) mène à %s", (next, locale, expected) => {
    expect(destinationAfterAuth(next, locale)).toBe(expected);
  });

  it.each([
    "//evil.com",
    "https://evil.com",
    "http://evil.com/fr/dashboard",
    "javascript:alert(1)",
    "/\\evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "evil.com",
  ])("%j n'est pas suivie", (next) => {
    expect(destinationAfterAuth(next, "fr")).toBe("/fr/dashboard");
  });

  it.each(["/fr/connexion", "/fr/connexion?next=%2Ffr%2Fadmin", "/en/login", "/fr/inscription#x", "/en/signup"])(
    "%s ramènerait à un écran de visiteur : l'espace personnel à la place",
    (next) => {
      expect(destinationAfterAuth(next, "fr")).toBe("/fr/dashboard");
    },
  );
});

describe("authPagePath", () => {
  it.each([
    [authPagePath("/connexion", "fr", {}), "/fr/connexion"],
    [authPagePath("/connexion", "fr", { etat: "mot-de-passe-change" }), "/fr/connexion?etat=mot-de-passe-change"],
    [authPagePath("/verification", "fr", { email: "awa+1@exemple.sn" }), "/fr/verification?email=awa%2B1%40exemple.sn"],
    [
      authPagePath("/verification", "fr", { email: "awa@exemple.sn", next: "/fr/planter" }),
      "/fr/verification?email=awa%40exemple.sn&next=%2Ffr%2Fplanter",
    ],
    [authPagePath("/verification", "fr", { email: "awa@exemple.sn", next: "//evil.com" }), "/fr/verification?email=awa%40exemple.sn"],
  ])("%s", (actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe("matchGuestOnlyPage", () => {
  it.each([
    ["/fr/connexion", "fr"],
    ["/fr/inscription", "fr"],
    ["/en/login", "en"],
    ["/en/signup", "en"],
    ["/en/connexion", "en"],
    ["/FR/Connexion/", "fr"],
    ["/fr//connexion", "fr"],
    ["/fr/%63onnexion", "fr"],
  ])("%s est une page de visiteur (%s)", (pathname, locale) => {
    expect(matchGuestOnlyPage(pathname)).toEqual({ locale });
  });

  it.each(["/", "/fr", "/fr/carte", "/fr/connexion-aide", "/fr/verification", "/fr/mot-de-passe-oublie", "/connexion", "/fr/%E0%A4%A"])(
    "%s n'en est pas une",
    (pathname) => {
      expect(matchGuestOnlyPage(pathname)).toBeNull();
    },
  );
});

describe("passwordStrength", () => {
  it.each([
    ["", "weak"],
    ["Ab1", "weak"],
    ["abcdefgh", "weak"],
    ["12345678", "weak"],
    ["aaaaaaa1", "weak"],
    ["abab1212", "weak"],
    ["baobab26", "medium"],
    ["Baobab2026", "medium"],
    ["baobab202612", "medium"],
    ["Baobab-2026!", "strong"],
    ["monbaobab2026afrique", "strong"],
  ])("%j : %s", (password, expected) => {
    expect(passwordStrength(password)).toBe(expected);
  });
});

describe("hasSignedInHint", () => {
  it.each([
    ["ptm_signed_in=1", true],
    ["NEXT_LOCALE=fr; ptm_signed_in=1", true],
    ["", false],
    ["NEXT_LOCALE=fr", false],
    ["ptm_signed_in=0", false],
    ["ptm_signed_in=", false],
    ["autre_ptm_signed_in=1", false],
  ])("%j : %s", (cookies, expected) => {
    expect(hasSignedInHint(cookies)).toBe(expected);
  });
});

describe("preuve d'inscription", () => {
  it("est longue, imprévisible, et différente à chaque fois", () => {
    const proofs = new Set(Array.from({ length: 50 }, newProof));
    expect(proofs.size).toBe(50);
    for (const proof of proofs) expect(proof).toMatch(/^[\w-]{43}$/);
  });

  it("correspond à sa propre empreinte, et à aucune autre", () => {
    const proof = newProof();
    expect(proofMatches(proof, proofDigest(proof))).toBe(true);
    expect(proofMatches(newProof(), proofDigest(proof))).toBe(false);
  });

  it.each([undefined, ""])("une preuve absente (%j) ne correspond à rien", (proof) => {
    expect(proofMatches(proof, proofDigest("x"))).toBe(false);
  });

  it.each(["", "trop-court", "é".repeat(64)])("une empreinte de forme inattendue (%j) ne correspond à rien", (digest) => {
    expect(proofMatches(newProof(), digest)).toBe(false);
  });

  it("se dépose en cookie HttpOnly, pour une journée", async () => {
    await rememberProof("preuve");

    expect(store.set).toHaveBeenCalledWith(
      PROOF_COOKIE,
      "preuve",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 86_400 }),
    );
  });

  it("se relit, ou manque", async () => {
    store.get.mockReturnValueOnce({ value: "preuve" });
    await expect(readProof()).resolves.toBe("preuve");

    store.get.mockReturnValueOnce(undefined);
    await expect(readProof()).resolves.toBeUndefined();
  });

  it("s'efface", async () => {
    await forgetProof();

    expect(store.delete).toHaveBeenCalledWith(PROOF_COOKIE);
  });
});

describe("detectCountry", () => {
  const from = (value: string | null) => detectCountry(new Headers(value === null ? {} : { "x-vercel-ip-country": value }));

  it.each([
    ["SN", "SN"],
    ["sn", "SN"],
    [" FR ", "FR"],
    ["SEN", null],
    ["1", null],
    ["", null],
    [null, null],
  ])("derrière Vercel, %j donne %j", (header, expected) => {
    vi.stubEnv("VERCEL", "1");

    expect(from(header)).toBe(expected);
  });

  it("ailleurs que derrière Vercel, l'en-tête est ignoré : le navigateur pourrait l'avoir écrit", () => {
    vi.stubEnv("VERCEL", "");

    expect(from("SN")).toBeNull();
  });
});

describe("atLeast", () => {
  it("retient une réponse trop rapide", async () => {
    vi.useFakeTimers();
    let settled = false;
    const result = atLeast(500, async () => "ok").finally(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe("ok");
  });

  it("retient aussi une erreur trop rapide", async () => {
    vi.useFakeTimers();
    let settled = false;
    const result = atLeast(500, async () => {
      throw new Error("refus");
    }).catch((error: unknown) => {
      settled = true;
      return error;
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual(new Error("refus"));
  });
});

describe("clearLocalData", () => {
  it("vide la session du navigateur, les clés du site et les caches, et laisse le reste", async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => ["pages", "images"], delete: remove });
    window.sessionStorage.setItem("brouillon", "1");
    window.localStorage.setItem("ptm:brouillon", "1");
    window.localStorage.setItem("autre", "1");

    await clearLocalData();

    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.getItem("ptm:brouillon")).toBeNull();
    expect(window.localStorage.getItem("autre")).toBe("1");
    expect(remove.mock.calls).toEqual([["pages"], ["images"]]);
    window.localStorage.clear();
  });

  it("garde les pages hors ligne installées d'avance, qui n'ont rien de personnel", async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => ["serwist-precache-v2-https://site/", "ptm-pages"], delete: remove });

    await clearLocalData();

    expect(remove.mock.calls).toEqual([["ptm-pages"]]);
  });

  it("efface la file des arbres à envoyer et la personne connue", async () => {
    const deleteDatabase = vi.fn(() => {
      const request = {} as IDBOpenDBRequest;
      queueMicrotask(() => request.onsuccess?.(new Event("success")));
      return request;
    });
    vi.stubGlobal("indexedDB", { deleteDatabase });

    await clearLocalData();

    expect(deleteDatabase).toHaveBeenCalledWith("ptm-offline");
  });

  it("fonctionne sans Cache Storage", async () => {
    delete (window as { caches?: unknown }).caches;

    await expect(clearLocalData()).resolves.toBeUndefined();
  });

  it("une étape refusée par le navigateur n'empêche pas les autres", async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => ["pages"], delete: remove });
    vi.spyOn(window.sessionStorage.__proto__, "clear").mockImplementationOnce(() => {
      throw new DOMException("refusé", "SecurityError");
    });

    await clearLocalData();

    expect(remove).toHaveBeenCalledWith("pages");
  });
});
