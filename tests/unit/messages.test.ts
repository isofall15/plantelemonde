// @vitest-environment node
import { describe, expect, it } from "vitest";

import { pickNamespaces, withFallback } from "@/lib/utils/messages";
import { searchParamsToQuery } from "@/lib/utils/search-params";

describe("pickNamespaces", () => {
  const messages = { home: { title: "Accueil" }, plant: { submit: "Envoyer" }, admin: { ban: "Suspendre" } };

  it("ne garde que les espaces de noms demandés", () => {
    expect(pickNamespaces(messages, ["plant"])).toEqual({ plant: { submit: "Envoyer" } });
    expect(pickNamespaces(messages, ["home", "plant"])).toEqual({
      home: { title: "Accueil" },
      plant: { submit: "Envoyer" },
    });
  });

  it("peut ne garder qu'une partie d'un espace de noms", () => {
    const nested = { offline: { banner: "Sans réseau", list: { pending: "En attente" }, sync: "Envoi" }, plant: {} };

    expect(pickNamespaces(nested, ["offline.banner", "offline.sync", "plant"])).toEqual({
      offline: { banner: "Sans réseau", sync: "Envoi" },
      plant: {},
    });
  });

  it("ne garde rien si rien n'est demandé", () => {
    expect(pickNamespaces(messages, [])).toEqual({});
  });
});

describe("withFallback", () => {
  const reference = { home: { slogan: "Reboisons", signature: "Un arbre" }, about: { title: "À propos" } };

  it("complète clé par clé une traduction partielle", () => {
    expect(withFallback(reference, { home: { slogan: "لنشجّر" } })).toEqual({
      home: { slogan: "لنشجّر", signature: "Un arbre" },
      about: { title: "À propos" },
    });
  });

  it("ne modifie pas les messages de référence", () => {
    const before = structuredClone(reference);
    withFallback(reference, { home: { slogan: "لنشجّر" } });
    expect(reference).toEqual(before);
  });
});

describe("searchParamsToQuery", () => {
  it.each([
    ["", {}],
    ["source=affiche", { source: "affiche" }],
    ["espece=baobab&espece=manguier", { espece: ["baobab", "manguier"] }],
    ["q=arbre+de+vie&page=2", { q: "arbre de vie", page: "2" }],
    ["vide=", { vide: "" }],
  ])("%j donne %j", (search, expected) => {
    expect(searchParamsToQuery(new URLSearchParams(search))).toEqual(expected);
  });

  it("traite « __proto__ » comme un paramètre ordinaire", () => {
    const query = searchParamsToQuery(new URLSearchParams("__proto__=x"));
    expect(Object.getPrototypeOf(query)).toBe(Object.prototype);
    expect(Object.keys(query)).toEqual(["__proto__"]);
  });
});
