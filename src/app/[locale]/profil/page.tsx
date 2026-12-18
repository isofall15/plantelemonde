import { redirect } from "@/i18n/navigation";
import { initLocale } from "@/i18n/server";

// Un profil public a toujours un identifiant : /profil/[id]. Sans lui, la liste des planteurs, c'est
// la galerie.
export default async function ProfileIndexPage({ params }: PageProps<"/[locale]/profil">) {
  const locale = await initLocale(params);
  redirect({ href: "/galerie", locale });
}
