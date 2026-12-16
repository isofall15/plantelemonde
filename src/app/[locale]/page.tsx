import { SITE_NAME } from "@/constants/site";

// Page provisoire : l'accueil définitif est construit au Prompt 15.
export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <h1 className="text-3xl font-semibold">{SITE_NAME}</h1>
    </main>
  );
}
