// Les images montrées quand un lien du site est partagé (public/images/partage-fr.jpg et -en.jpg).
// Elles sont dessinées ici, avec la police, l'emblème et le paysage du site, puis enregistrées dans
// le dépôt : rien n'est produit pendant la visite.
//
// Usage, site lancé : node scripts/build-share-images.mjs http://localhost:3000
import { readFileSync } from "node:fs";

import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const locales = ["fr", "en"];
const messages = Object.fromEntries(
  locales.map((locale) => [locale, JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8"))]),
);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

for (const locale of locales) {
  // La page du site fournit la police et les fichiers ; son contenu est remplacé par le dessin.
  await page.goto(new URL(`/${locale}`, base).href, { waitUntil: "networkidle" });
  const { slogan, signature } = messages[locale].home;
  await page.evaluate(
    async ({ slogan, signature }) => {
      const family = getComputedStyle(document.body).fontFamily;
      document.documentElement.removeAttribute("data-saver");
      document.body.innerHTML = `
        <div style="position:fixed;inset:0;width:1200px;height:630px;overflow:hidden;text-align:center;
             background:linear-gradient(to bottom,#FFFFFF,#F8FAF9 60%);color:#1A2B22;font-family:${family.replaceAll('"', "'")}">
          <img src="/images/decor/feuillage.svg" alt="" style="position:absolute;top:0;left:0;width:260px">
          <img src="/images/decor/feuillage.svg" alt="" style="position:absolute;top:0;right:0;width:260px;transform:scaleX(-1)">
          <img src="/images/decor/paysage.svg" alt="" style="position:absolute;bottom:0;left:0;width:1200px;height:190px;object-fit:cover;object-position:bottom">
          <div style="position:relative;display:flex;flex-direction:column;align-items:center;padding-top:52px">
            <img src="/logos/globe-240.webp" alt="" style="width:150px;height:150px;object-fit:contain">
            <p style="margin:6px 0 0;font-size:80px;font-weight:700;line-height:1.15">Plante<span style="color:#1A7A4A">le</span>Monde</p>
            <p style="margin:6px 0 0;font-size:38px;font-weight:600;color:#14613B">${slogan.replace(" 🌍", "")}</p>
            <p style="margin:10px 0 0;font-size:25px;font-weight:400;color:#4A5568">${signature}</p>
          </div>
        </div>`;
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode()));
    },
    { slogan, signature },
  );
  await page.screenshot({ path: `public/images/partage-${locale}.jpg`, type: "jpeg", quality: 85 });
  console.log(`public/images/partage-${locale}.jpg`);
}

await browser.close();
