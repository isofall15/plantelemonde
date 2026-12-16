import { Leaf } from "lucide-react";

import { colorPairs, colors, derivedColors, officialColors } from "@/constants/color-pairs";
import { contrastRatio } from "@/lib/utils/contrast";

import { Card } from "../card";
import { Section } from "./section";

function Swatches({ title, palette }: { title: string; palette: Record<string, string> }) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-h3">{title}</h3>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        {Object.entries(palette).map(([token, hex]) => (
          <li key={token} className="flex flex-col gap-2">
            <span
              aria-hidden
              className="h-16 rounded-md border border-border"
              style={{ backgroundColor: hex }}
            />
            <span className="text-caption">
              <span className="block font-medium break-words">{token}</span>
              <span className="text-gray">{hex}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Pairs() {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-h3">Paires autorisées</h3>
      <ul className="grid gap-4 md:grid-cols-2">
        {colorPairs.map((pair) => {
          const ratio = contrastRatio(colors[pair.foreground], colors[pair.background]);
          return (
            <li
              key={`${pair.foreground}-${pair.background}-${pair.kind}`}
              className="flex items-center gap-4"
            >
              <span
                aria-hidden={pair.kind === "text" ? undefined : true}
                className="flex size-16 shrink-0 items-center justify-center rounded-md border border-border text-button"
                style={{ color: colors[pair.foreground], backgroundColor: colors[pair.background] }}
              >
                {pair.kind === "text" ? "Aa" : <Leaf className="size-8" />}
              </span>
              <span className="min-w-0 text-caption">
                <span className="block font-medium break-words">
                  {pair.foreground} sur {pair.background} : {ratio.toFixed(2).replace(".", ",")}:1
                </span>
                <span className="text-gray">{pair.usage}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const scale = [
  { name: "h1", className: "text-h1", spec: "32 / 48 / 56 px, graisse 700, interligne 1,2" },
  { name: "h2", className: "text-h2", spec: "26 / 32 / 36 px, graisse 600, interligne 1,25" },
  { name: "h3", className: "text-h3", spec: "22 / 24 / 28 px, graisse 600, interligne 1,3" },
  { name: "body", className: "text-body", spec: "16 / 18 px, graisse 400, interligne 1,6" },
  { name: "button", className: "text-button", spec: "16 px, graisse 600" },
  { name: "caption", className: "text-caption", spec: "14 px, graisse 400" },
] as const;

const radii = [
  { name: "sm", className: "rounded-sm", spec: "8 px : petits éléments, étiquettes" },
  { name: "md", className: "rounded-md", spec: "12 px : boutons, champs" },
  { name: "lg", className: "rounded-lg", spec: "16 px : cartes et images" },
  { name: "xl", className: "rounded-xl", spec: "24 px : modales, grandes illustrations" },
  { name: "full", className: "rounded-full", spec: "cercle : avatars, pastilles" },
] as const;

export function Foundations() {
  return (
    <>
      <Section id="colors" title="Couleurs">
        <Swatches title="Palette officielle" palette={officialColors} />
        <Swatches title="Variantes dérivées" palette={derivedColors} />
        <Pairs />
      </Section>

      <Section id="typography" title="Typographie" description="Poppins, sur une seule échelle.">
        <ul className="flex flex-col gap-6">
          {scale.map((step) => (
            <li key={step.name} className="flex flex-col gap-1">
              <span data-testid={`type-${step.name}`} className={step.className}>
                Ensemble, reboisons le monde
              </span>
              <span className="text-caption text-gray">
                {step.className} : {step.spec}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-body">
          Un paragraphe ne dépasse pas soixante-cinq caractères par ligne. Au-delà, l’œil perd le
          début de la ligne suivante, surtout quand on lit lentement ou sur un petit écran. Pour en
          savoir plus, <a href="#typography">voici un lien, souligné au repos</a>.
        </p>
      </Section>

      <Section id="shapes" title="Rayons et ombres">
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          {radii.map((radius) => (
            <li key={radius.name} className="flex flex-col gap-2">
              <span
                aria-hidden
                data-testid={`radius-${radius.name}`}
                className={`size-24 border border-primary bg-primary-soft ${radius.className}`}
              />
              <span className="text-caption">
                <span className="block font-medium">{radius.className}</span>
                <span className="text-gray">{radius.spec}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <p className="text-body">shadow-card, l’ombre des cartes.</p>
          </Card>
          <div className="rounded-xl bg-surface p-6 shadow-modal">
            <p className="text-body">shadow-modal, l’ombre des modales et des messages flottants.</p>
          </div>
        </div>
      </Section>
    </>
  );
}
