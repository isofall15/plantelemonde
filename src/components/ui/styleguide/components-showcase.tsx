import {
  Camera,
  CircleAlert,
  CircleCheck,
  Clock,
  Info,
  Map,
  MapPin,
  Send,
  Sprout,
  Trash2,
  TreePine,
} from "lucide-react";

import { Alert } from "../alert";
import { Avatar } from "../avatar";
import { Badge } from "../badge";
import { Button, buttonVariants } from "../button";
import { Card } from "../card";
import { EmptyState } from "../empty-state";
import { IconLabel } from "../icon-label";
import { MediaFrame } from "../media-frame";
import { Skeleton } from "../skeleton";
import { SpeakButton } from "../speak-button";
import { Spinner } from "../spinner";
import { SponsorIcon } from "../sponsor-icon";
import { StepIndicator } from "../step-indicator";
import { FormDemo } from "./form-demo";
import { OverlayDemos } from "./overlay-demos";
import { Section } from "./section";

const variants = [
  { variant: "primary", label: "Planter", icon: Sprout },
  { variant: "secondary", label: "Voir la carte", icon: Map },
  { variant: "accent", label: "Sponsoriser un arbre", icon: SponsorIcon },
  { variant: "ghost", label: "Plus tard", icon: Clock },
  { variant: "destructive", label: "Supprimer", icon: Trash2 },
] as const;

const steps = [
  { label: "Photo", icon: Camera },
  { label: "Lieu", icon: MapPin },
  { label: "Envoi", icon: Send },
];

const ratios = ["1/1", "4/3", "16/9"] as const;
const sampleImage = "/images/styleguide/arbre.svg";

export function ComponentsShowcase() {
  return (
    <>
      <Section id="buttons" title="Boutons" description="Au repos, désactivé, en chargement.">
        <div className="flex flex-col gap-4">
          {variants.map(({ variant, label, icon }) => (
            <div key={variant} className="flex flex-wrap items-center gap-4">
              <Button variant={variant} icon={icon}>
                {label}
              </Button>
              <Button variant={variant} icon={icon} disabled>
                {label}
              </Button>
              <Button variant={variant} icon={icon} loading>
                {label}
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <Button size="lg" icon={TreePine}>
              Grand bouton
            </Button>
            <a href="#buttons" className={buttonVariants({ variant: "secondary" })}>
              Lien en forme de bouton
            </a>
          </div>
        </div>
      </Section>

      <Section
        id="actions"
        title="Pictogrammes et lecture vocale"
        description="Le bouton d’écoute n’apparaît que si l’appareil possède une voix française installée."
      >
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className={buttonVariants({ variant: "primary" })}>
            <IconLabel icon={Sprout} label="Planter" />
          </button>
          <button type="button" className={buttonVariants({ variant: "secondary" })}>
            <IconLabel icon={Map} label="Carte" />
          </button>
          <button type="button" className={buttonVariants({ variant: "accent" })}>
            <IconLabel icon={SponsorIcon} label="Sponsoriser" />
          </button>
          <SpeakButton
            text="Ensemble, reboisons le monde."
            label="Écouter"
            stopLabel="Arrêter la lecture"
            lang="fr"
          />
        </div>
      </Section>

      <Section id="forms" title="Formulaires">
        <FormDemo />
      </Section>

      <Section id="badges" title="Étiquettes de statut">
        <div className="flex flex-wrap gap-4">
          <Badge variant="info" icon={Info}>
            Brouillon
          </Badge>
          <Badge variant="warning" icon={Clock}>
            En attente
          </Badge>
          <Badge variant="success" icon={CircleCheck}>
            Approuvée
          </Badge>
          <Badge variant="error" icon={CircleAlert}>
            Refusée
          </Badge>
        </div>
      </Section>

      <Section id="alerts" title="Alertes">
        <div className="grid gap-4">
          <Alert variant="info" title="Information">
            La saison des plantations commence avec les premières pluies.
          </Alert>
          <Alert variant="success" title="C’est envoyé">
            Votre photo a bien été reçue.
          </Alert>
          <Alert variant="warning" title="Connexion faible">
            Vos données seront envoyées dès que le réseau reviendra.
          </Alert>
          <Alert variant="error" title="Envoi impossible">
            Vérifiez votre connexion, puis réessayez.
          </Alert>
        </div>
      </Section>

      <Section id="overlays" title="Modale et message flottant">
        <OverlayDemos />
      </Section>

      <Section id="loading" title="Attente">
        <div className="flex items-center gap-6">
          <Spinner label="Chargement en cours" />
          <div className="flex w-full max-w-sm flex-col gap-2">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-1/2" />
          </div>
        </div>
      </Section>

      <Section id="media" title="Images et avatars">
        <ul className="grid gap-6 md:grid-cols-3">
          {ratios.map((ratio) => (
            <li key={ratio} className="flex flex-col gap-2">
              <MediaFrame
                src={sampleImage}
                alt={`Illustration d’un arbre, cadrée en ${ratio}`}
                ratio={ratio}
                width={800}
                height={600}
              />
              <span className="text-caption text-gray">MediaFrame {ratio}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name="Awa Diatta" size={48} />
          <Avatar name="Lamine Sagna" size={64} />
          <Avatar name="Fatou Badji" size={96} />
          <Avatar name="Photo de profil" src={sampleImage} size={96} />
        </div>
      </Section>

      <Section id="steps" title="Étapes">
        <div className="max-w-lg">
          <StepIndicator steps={steps} current={1} label="Étapes de la plantation" completedLabel="terminée" />
        </div>
      </Section>

      <Section id="empty" title="État vide">
        <Card>
          <EmptyState
            icon={TreePine}
            title="Aucun arbre pour l’instant"
            description="Plantez le premier, il apparaîtra ici."
            action={<Button icon={Sprout}>Planter un arbre</Button>}
          />
        </Card>
      </Section>
    </>
  );
}
